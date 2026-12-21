import { StatusCodes } from 'http-status-codes';
import prisma from '../prisma';
import { paginate } from '../utils/pagination';
import { type Request, type Response } from 'express';
import {
  createAdoptionSchema,
  editAdoptionStatusSchema,
} from '../validators/adoption.validator';
import {
  adoptionDetailInclude,
  adoptionListInclude,
} from '../selects/adoption.select';
import { AdoptionStatus, AnimalStatus, Role } from '../generated/prisma/enums';
import type { Prisma } from '../generated/prisma/client';
import { triggerAdoptionApplicationConfirmation, triggerAdoptionStatusChangeEmail } from '../services/emailService';
import type { AdoptionStatusEmailKind, AuthRequest } from '../types';
import {
  CANCELLED_BECAUSE_OTHER_ADOPTED_NOTE,
  RESUMED_AFTER_OTHER_FAILED_NOTE,
  SUSPENDED_BECAUSE_OTHER_ACCEPTED_NOTE,
} from '../constants/adoptionStatusNotes';

const DEFAULT_ADOPTIONS_PAGE_SIZE = 10;

const parseCsvParam = (value: unknown) => {
  if (typeof value !== 'string' || value.length === 0) return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

// 0. Utwórz nową adopcję
export const createAdoption = async (req: AuthRequest, res: Response) => {
  const parsedBody = createAdoptionSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg: 'Nieprawidłowy format danych!',
    });
  }

  if (!req.userId) {
    return res.status(StatusCodes.UNAUTHORIZED).json({
      msg: 'Brak autoryzacji użytkownika!',
    });
  }

  const { animalId, message } = parsedBody.data;

  try {
    const animal = await prisma.animal.findUnique({
      where: { id: animalId },
      select: { id: true, status: true, name: true },
    });

    if (!animal) {
      return res.status(StatusCodes.NOT_FOUND).json({
        msg: 'Zwierzę o podanym ID nie zostało znalezione!',
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: {
        email: true,
        fullName: true,
        gender: true,
        phoneNumber: true,
        city: true,
        postalCode: true,
        street: true,
        dateOfBirth: true,
        housingType: true,
        livingConditions: true,
      },
    });

    if (!user) {
      return res.status(StatusCodes.UNAUTHORIZED).json({
        msg: 'Brak autoryzacji użytkownika!',
      });
    }

    const hasCompleteProfile = Boolean(
      user.fullName?.trim() &&
        user.gender &&
        user.phoneNumber?.trim() &&
        user.city?.trim() &&
        user.postalCode?.trim() &&
        user.street?.trim() &&
        user.dateOfBirth &&
        user.housingType &&
        user.livingConditions?.trim(),
    );

    if (!hasCompleteProfile) {
      return res.status(StatusCodes.BAD_REQUEST).json({
        msg: 'Aby złożyć wniosek o adopcję, uzupełnij najpierw wszystkie dane osobowe w formularzu!',
      });
    }

    const existingAdoption = await prisma.adoption.findFirst({
      where: {
        userId: req.userId,
        animalId,
        status: {
          in: [
            AdoptionStatus.OCZEKUJACY,
            AdoptionStatus.OCZEKUJACY_NA_WIZYTE,
            AdoptionStatus.WSTRZYMANY,
            AdoptionStatus.ODRZUCONY,
          ],
        },
      },
      select: { id: true, status: true },
    });

    if (existingAdoption) {
      if (existingAdoption.status === AdoptionStatus.ODRZUCONY) {
        return res.status(StatusCodes.CONFLICT).json({
          msg: 'Twój poprzedni wniosek o adopcję tego zwierzęcia został odrzucony. Nie możesz złożyć ponownego wniosku.',
        });
      }

      if (existingAdoption.status === AdoptionStatus.WSTRZYMANY) {
        return res.status(StatusCodes.CONFLICT).json({
          msg: 'Twój wniosek o adopcję tego zwierzęcia jest wstrzymany, ponieważ schronisko rozpatruje inny wniosek. Poczekaj na wynik.',
        });
      }

      return res.status(StatusCodes.CONFLICT).json({
        msg: 'Masz już aktywny wniosek adopcyjny dla tego zwierzęcia!',
      });
    }

    if (animal.status !== AnimalStatus.SZUKA_DOMU) {
      return res.status(StatusCodes.BAD_REQUEST).json({
        msg: 'Dla tego zwierzęcia nie można utworzyć adopcji!',
      });
    }

    const adoption = await prisma.adoption.create({
      data: {
        userId: req.userId,
        animalId,
        message,
      },
    });

    triggerAdoptionApplicationConfirmation({
      email: user.email,
      userName: user.fullName,
      animalName: animal.name,
    });

    return res.status(StatusCodes.CREATED).json({
      msg: 'Wniosek adopcyjny został utworzony!',
      id: adoption.id,
    });
  } catch {
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      msg: 'Wewnętrzny błąd serwera!',
    });
  }
};

// 1. Pobierz wszystkie adopcje (z opcjonalną paginacją i filtrami)
export const getAdoptions = async (req: AuthRequest, res: Response) => {
  const { userId, page, limit, status } = req.query;

  let numericUserId: number | undefined;

  if (userId !== undefined) {
    numericUserId = Number(userId);

    if (isNaN(numericUserId)) {
      return res.status(StatusCodes.BAD_REQUEST).json({
        msg: 'Nieprawidłowe ID użytkownika!',
      });
    }
  }

  try {
    const where: Prisma.AdoptionWhereInput = {};

    // Zwykły użytkownik widzi wyłącznie własne wnioski adopcyjne
    if (req.userRole === Role.UZYTKOWNIK) {
      where.userId = req.userId;
    } else if (numericUserId !== undefined) {
      where.userId = numericUserId;
    }

    const statusVals = parseCsvParam(status).filter((s) =>
      Object.values(AdoptionStatus).includes(s as AdoptionStatus),
    ) as AdoptionStatus[];
    if (statusVals.length > 0) {
      where.status = { in: statusVals };
    }

    let pageNumber: number | undefined;
    let pageSize = DEFAULT_ADOPTIONS_PAGE_SIZE;

    if (typeof page === 'string' && page.length > 0) {
      pageNumber = Number(page);
      if (!Number.isInteger(pageNumber) || pageNumber < 1) {
        return res.status(StatusCodes.BAD_REQUEST).json({
          msg: 'Nieprawidłowy parametr page!',
        });
      }
    }

    if (typeof limit === 'string' && limit.length > 0) {
      const parsedLimit = Number(limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        return res.status(StatusCodes.BAD_REQUEST).json({
          msg: 'Nieprawidłowy parametr limit!',
        });
      }
      pageSize = Math.min(parsedLimit, 50);
    }

    if (pageNumber !== undefined) {
      const skip = (pageNumber - 1) * pageSize;

      const [adoptions, total] = await Promise.all([
        prisma.adoption.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          include: adoptionListInclude,
          take: pageSize,
          skip,
        }),
        prisma.adoption.count({ where }),
      ]);

      return res
        .status(StatusCodes.OK)
        .json(paginate(adoptions, total, pageNumber, pageSize));
    }

    const adoptions = await prisma.adoption.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: adoptionListInclude,
    });

    return res.status(StatusCodes.OK).json(adoptions);
  } catch {
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      msg: 'Wewnętrzny błąd serwera!',
    });
  }
};

// 2. Pobierz adopcję po ID
export const getAdoptionById = async (req: Request, res: Response) => {
  const { id } = req.params;

  const numericId = Number(id);

  if (isNaN(numericId)) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg: 'Nieprawidłowe ID adopcji!',
    });
  }

  try {
    const adoption = await prisma.adoption.findUnique({
      where: {
        id: numericId,
      },
      include: adoptionDetailInclude,
    });

    if (!adoption) {
      return res.status(StatusCodes.NOT_FOUND).json({
        msg: 'Adopcja o podanym ID nie została znaleziona!',
      });
    }

    return res.status(StatusCodes.OK).json(adoption);
  } catch {
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      msg: 'Wewnętrzny błąd serwera!',
    });
  }
};

// 3. Anulowanie własnego oczekującego wniosku przez użytkownika
export const cancelOwnAdoption = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const numericId = Number(id);

  if (isNaN(numericId)) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg: 'Nieprawidłowe ID adopcji!',
    });
  }

  if (!req.userId) {
    return res.status(StatusCodes.UNAUTHORIZED).json({
      msg: 'Brak autoryzacji użytkownika!',
    });
  }

  try {
    const adoption = await prisma.adoption.findUnique({
      where: { id: numericId },
      select: { id: true, userId: true, status: true },
    });

    if (!adoption) {
      return res.status(StatusCodes.NOT_FOUND).json({
        msg: 'Adopcja o podanym ID nie została znaleziona!',
      });
    }

    if (adoption.userId !== req.userId) {
      return res.status(StatusCodes.FORBIDDEN).json({
        msg: 'Możesz anulować tylko własny wniosek adopcyjny!',
      });
    }

    if (adoption.status !== AdoptionStatus.OCZEKUJACY) {
      return res.status(StatusCodes.BAD_REQUEST).json({
        msg: 'Możesz anulować tylko oczekujący wniosek adopcyjny!',
      });
    }

    await prisma.adoption.update({
      where: { id: numericId },
      data: {
        status: AdoptionStatus.ANULOWANY,
        employeeNote: 'Wniosek anulowany przez wnioskodawcę.',
      },
    });

    return res.status(StatusCodes.OK).json({
      msg: 'Wniosek adopcyjny został anulowany!',
    });
  } catch {
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      msg: 'Wewnętrzny błąd serwera!',
    });
  }
};

// 4. Zmiana statusu adopcji
export const changeAdoptionStatus = async (req: Request, res: Response) => {
  const { id } = req.params;

  const numericId = Number(id);

  if (isNaN(numericId)) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg: 'Nieprawidłowe ID adopcji!',
    });
  }

  const parsedBody = editAdoptionStatusSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg: 'Nieprawidłowy format danych!',
    });
  }

  try {
    const findAdoption = await prisma.adoption.findUnique({
      where: {
        id: numericId,
      },
      select: {
        status: true,
        animalId: true,
        user: {
          select: {
            email: true,
            fullName: true,
          },
        },
        animal: {
          select: {
            name: true,
          },
        },
      },
    });

    if (!findAdoption) {
      return res.status(StatusCodes.BAD_REQUEST).json({
        msg: 'Adopcja nie istnieje!',
      });
    }

    const { status, employeeNote, message } = parsedBody.data;
    const currentStatus = findAdoption.status;

    const allowedTransitions: Record<string, AdoptionStatus[]> = {
      [AdoptionStatus.OCZEKUJACY]: [
        AdoptionStatus.OCZEKUJACY_NA_WIZYTE,
        AdoptionStatus.ODRZUCONY,
        AdoptionStatus.ANULOWANY,
      ],
      [AdoptionStatus.OCZEKUJACY_NA_WIZYTE]: [
        AdoptionStatus.ZAAKCEPTOWANY,
        AdoptionStatus.ANULOWANY,
      ],
    };

    const allowedNext = allowedTransitions[currentStatus];

    if (!allowedNext || !allowedNext.includes(status as AdoptionStatus)) {
      return res.status(StatusCodes.BAD_REQUEST).json({
        msg: 'Niedozwolona zmiana statusu adopcji!',
      });
    }

    const affectsOtherApplications =
      status === AdoptionStatus.OCZEKUJACY_NA_WIZYTE ||
      status === AdoptionStatus.ZAAKCEPTOWANY ||
      (status === AdoptionStatus.ANULOWANY &&
        currentStatus === AdoptionStatus.OCZEKUJACY_NA_WIZYTE);

    const otherApplicants = affectsOtherApplications
      ? await prisma.adoption.findMany({
          where: {
            animalId: findAdoption.animalId,
            status:
              status === AdoptionStatus.OCZEKUJACY_NA_WIZYTE
                ? AdoptionStatus.OCZEKUJACY
                : AdoptionStatus.WSTRZYMANY,
            id: { not: numericId },
          },
          select: {
            user: {
              select: {
                email: true,
                fullName: true,
              },
            },
          },
        })
      : [];

    await prisma.$transaction(async (tx) => {
      await tx.adoption.update({
        where: { id: numericId },
        data: {
          status,
          employeeNote,
          message,
          ...(status === AdoptionStatus.OCZEKUJACY_NA_WIZYTE
            ? { acceptedAt: new Date() }
            : {}),
        },
      });

      // Akceptacja wniosku → zaproszenie na spotkanie,
      // zwierzę w trakcie adopcji, pozostałe oczekujące wnioski wstrzymane
      if (status === AdoptionStatus.OCZEKUJACY_NA_WIZYTE) {
        await tx.animal.update({
          where: { id: findAdoption.animalId },
          data: { status: AnimalStatus.W_TRAKCIE_ADOPCJI },
        });

        await tx.adoption.updateMany({
          where: {
            animalId: findAdoption.animalId,
            status: AdoptionStatus.OCZEKUJACY,
            id: { not: numericId },
          },
          data: {
            status: AdoptionStatus.WSTRZYMANY,
            employeeNote: SUSPENDED_BECAUSE_OTHER_ACCEPTED_NOTE,
          },
        });
      }

      // Finalizacja po spotkaniu → zwierzę adoptowane, wstrzymane wnioski anulowane
      if (status === AdoptionStatus.ZAAKCEPTOWANY) {
        await tx.animal.update({
          where: { id: findAdoption.animalId },
          data: { status: AnimalStatus.ADOPTOWANY, cageId: null },
        });

        await tx.adoption.updateMany({
          where: {
            animalId: findAdoption.animalId,
            status: AdoptionStatus.WSTRZYMANY,
          },
          data: {
            status: AdoptionStatus.ANULOWANY,
            employeeNote: CANCELLED_BECAUSE_OTHER_ADOPTED_NOTE,
          },
        });
      }

      // Anulacja po akceptacji (np. nieudane spotkanie) → zwierzę znów szuka domu,
      // a wstrzymane wnioski wracają do rozpatrzenia
      if (
        status === AdoptionStatus.ANULOWANY &&
        currentStatus === AdoptionStatus.OCZEKUJACY_NA_WIZYTE
      ) {
        await tx.animal.update({
          where: { id: findAdoption.animalId },
          data: { status: AnimalStatus.SZUKA_DOMU },
        });

        await tx.adoption.updateMany({
          where: {
            animalId: findAdoption.animalId,
            status: AdoptionStatus.WSTRZYMANY,
          },
          data: {
            status: AdoptionStatus.OCZEKUJACY,
            employeeNote: RESUMED_AFTER_OTHER_FAILED_NOTE,
          },
        });
      }
    });

    const resolveEmailKind = (): AdoptionStatusEmailKind => {
      if (status === AdoptionStatus.OCZEKUJACY_NA_WIZYTE) return 'accepted';
      if (status === AdoptionStatus.ODRZUCONY) return 'rejected';
      if (status === AdoptionStatus.ZAAKCEPTOWANY) return 'completed';
      if (
        status === AdoptionStatus.ANULOWANY &&
        currentStatus === AdoptionStatus.OCZEKUJACY_NA_WIZYTE
      ) {
        return 'cancelled_after_meeting';
      }
      return 'cancelled';
    };

    triggerAdoptionStatusChangeEmail({
      email: findAdoption.user.email,
      userName: findAdoption.user.fullName,
      animalName: findAdoption.animal.name,
      kind: resolveEmailKind(),
      employeeNote,
    });

    const otherEmail =
      status === AdoptionStatus.OCZEKUJACY_NA_WIZYTE
        ? {
            kind: 'suspended_other_accepted' as const,
            employeeNote: SUSPENDED_BECAUSE_OTHER_ACCEPTED_NOTE,
          }
        : status === AdoptionStatus.ZAAKCEPTOWANY
          ? {
              kind: 'cancelled_other_adopted' as const,
              employeeNote: CANCELLED_BECAUSE_OTHER_ADOPTED_NOTE,
            }
          : status === AdoptionStatus.ANULOWANY &&
              currentStatus === AdoptionStatus.OCZEKUJACY_NA_WIZYTE
            ? {
                kind: 'resumed_after_other_failed' as const,
                employeeNote: RESUMED_AFTER_OTHER_FAILED_NOTE,
              }
            : null;

    if (otherEmail) {
      for (const other of otherApplicants) {
        triggerAdoptionStatusChangeEmail({
          email: other.user.email,
          userName: other.user.fullName,
          animalName: findAdoption.animal.name,
          kind: otherEmail.kind,
          employeeNote: otherEmail.employeeNote,
        });
      }
    }

    return res.status(StatusCodes.OK).json({
      msg: 'Adopcja została zaktualizowana!',
    });
  } catch {
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      msg: 'Wewnętrzny błąd serwera podczas aktualizacji!',
    });
  }
};
