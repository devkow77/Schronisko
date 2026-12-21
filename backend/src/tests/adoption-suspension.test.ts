import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { StatusCodes } from 'http-status-codes';
import bcrypt from 'bcrypt';
import prisma from '../prisma';
import usersSeed from '../../prisma/seed/usersSeed';
import { Gender, Role } from '../generated/prisma/enums';
import {
  type Agent,
  buildAnimalPayload,
  clearDomainData,
  fillAdoptionProfile,
  loginAs,
  SEED_PASSWORD,
} from './testHelpers';

vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({
      sendMail: vi.fn().mockResolvedValue({ messageId: 'test-id' }),
    }),
  },
}));

const createUser = async (fullName: string, email: string) => {
  const password = await bcrypt.hash(SEED_PASSWORD, 10);
  await prisma.user.create({
    data: {
      fullName,
      email,
      password,
      role: Role.UZYTKOWNIK,
      gender: Gender.KOBIETA,
      isEmailVerified: true,
    },
  });
  await fillAdoptionProfile(email);
  return loginAs(email);
};

describe('Wstrzymywanie wniosków adopcyjnych', () => {
  let admin: Agent;
  let michal: Agent;
  let katarzyna: Agent;
  let anna: Agent;
  let zosia: Agent;

  let animalAId: number;
  let animalBId: number;
  let michalAId: number;
  let katarzynaAId: number;
  let annaAId: number;
  let michalBId: number;
  let katarzynaBId: number;
  let michalASecondId: number;

  beforeAll(async () => {
    await clearDomainData();
    await usersSeed();
    await fillAdoptionProfile('michal@example.com');
    await fillAdoptionProfile('katarzyna@example.com');

    admin = await loginAs('admin@example.com');
    michal = await loginAs('michal@example.com');
    katarzyna = await loginAs('katarzyna@example.com');
    anna = await createUser('Anna Nowak', 'anna@example.com');
    zosia = await createUser('Zosia Lewandowska', 'zosia@example.com');

    const [cageA, cageB] = await Promise.all([
      prisma.cage.create({ data: { zone: 'A', number: 1 } }),
      prisma.cage.create({ data: { zone: 'B', number: 1 } }),
    ]);

    const animalA = await admin.post('/api/animals').send(
      buildAnimalPayload({
        cageId: cageA.id,
        status: 'SZUKA_DOMU',
        name: 'Azor',
      }),
    );
    const animalB = await admin.post('/api/animals').send(
      buildAnimalPayload({
        cageId: cageB.id,
        status: 'SZUKA_DOMU',
        name: 'Burek',
      }),
    );
    expect(animalA.status).toBe(StatusCodes.CREATED);
    expect(animalB.status).toBe(StatusCodes.CREATED);
    animalAId = animalA.body.id;
    animalBId = animalB.body.id;

    const applications = await Promise.all([
      michal.post('/api/adoptions').send({ animalId: animalAId, message: 'Michał A' }),
      katarzyna.post('/api/adoptions').send({ animalId: animalAId, message: 'Kasia A' }),
      anna.post('/api/adoptions').send({ animalId: animalAId, message: 'Anna A' }),
      michal.post('/api/adoptions').send({ animalId: animalBId, message: 'Michał B' }),
      katarzyna.post('/api/adoptions').send({ animalId: animalBId, message: 'Kasia B' }),
    ]);
    for (const res of applications) {
      expect(res.status).toBe(StatusCodes.CREATED);
    }
    [michalAId, katarzynaAId, annaAId, michalBId, katarzynaBId] = applications.map(
      (res) => res.body.id as number,
    );
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const statusOf = async (id: number) => {
    const adoption = await prisma.adoption.findUnique({
      where: { id },
      select: { status: true, employeeNote: true },
    });
    return adoption;
  };

  it('Anulowanie własnego wniosku nie rusza pozostałych wniosków o to samo zwierzę', async () => {
    const res = await anna.patch(`/api/adoptions/${annaAId}/cancel`);
    expect(res.status).toBe(StatusCodes.OK);

    expect((await statusOf(michalAId))?.status).toBe('OCZEKUJACY');
    expect((await statusOf(katarzynaAId))?.status).toBe('OCZEKUJACY');

    const animal = await prisma.animal.findUnique({ where: { id: animalAId } });
    expect(animal?.status).toBe('SZUKA_DOMU');
  });

  it('Po anulowaniu można złożyć wniosek ponownie, a odrzucenie nie wstrzymuje innych', async () => {
    const again = await anna.post('/api/adoptions').send({
      animalId: animalAId,
      message: 'Anna składa wniosek ponownie',
    });
    expect(again.status).toBe(StatusCodes.CREATED);
    annaAId = again.body.id;

    const rejected = await admin.patch(`/api/adoptions/${annaAId}`).send({
      status: 'ODRZUCONY',
      employeeNote: 'Brak warunków.',
    });
    expect(rejected.status).toBe(StatusCodes.OK);

    expect((await statusOf(michalAId))?.status).toBe('OCZEKUJACY');
    expect((await statusOf(katarzynaAId))?.status).toBe('OCZEKUJACY');
    expect((await statusOf(michalBId))?.status).toBe('OCZEKUJACY');

    const animal = await prisma.animal.findUnique({ where: { id: animalAId } });
    expect(animal?.status).toBe('SZUKA_DOMU');
  });

  it('Akceptacja wstrzymuje tylko oczekujące wnioski tego zwierzęcia', async () => {
    const res = await admin.patch(`/api/adoptions/${michalAId}`).send({
      status: 'OCZEKUJACY_NA_WIZYTE',
      employeeNote: 'Zapraszamy Michała na wizytę z Azorem.',
    });
    expect(res.status).toBe(StatusCodes.OK);

    const michalA = await statusOf(michalAId);
    const katarzynaA = await statusOf(katarzynaAId);
    const annaA = await statusOf(annaAId);

    expect(michalA?.status).toBe('OCZEKUJACY_NA_WIZYTE');
    expect(michalA?.employeeNote).toBe('Zapraszamy Michała na wizytę z Azorem.');
    expect(katarzynaA?.status).toBe('WSTRZYMANY');
    expect(katarzynaA?.employeeNote).toContain('Wniosek wstrzymany');
    expect(annaA?.status).toBe('ODRZUCONY');
    expect(annaA?.employeeNote).toBe('Brak warunków.');
    expect((await statusOf(michalBId))?.status).toBe('OCZEKUJACY');
    expect((await statusOf(katarzynaBId))?.status).toBe('OCZEKUJACY');

    const animal = await prisma.animal.findUnique({ where: { id: animalAId } });
    expect(animal?.status).toBe('W_TRAKCIE_ADOPCJI');
  });

  it('Nie można złożyć nowego wniosku, gdy zwierzę jest w trakcie adopcji', async () => {
    const res = await zosia.post('/api/adoptions').send({
      animalId: animalAId,
      message: 'Chcę dołączyć w trakcie',
    });
    expect(res.status).toBe(StatusCodes.BAD_REQUEST);
    expect(res.body.msg).toBe('Dla tego zwierzęcia nie można utworzyć adopcji!');
  });

  it('Wstrzymany wnioskodawca nie składa drugiego wniosku i nie anuluje wstrzymanego', async () => {
    const again = await katarzyna.post('/api/adoptions').send({
      animalId: animalAId,
      message: 'Drugi wniosek w trakcie wstrzymania',
    });
    expect(again.status).toBe(StatusCodes.CONFLICT);
    expect(again.body.msg).toBe(
      'Twój wniosek o adopcję tego zwierzęcia jest wstrzymany, ponieważ schronisko rozpatruje inny wniosek. Poczekaj na wynik.',
    );

    const cancel = await katarzyna.patch(`/api/adoptions/${katarzynaAId}/cancel`);
    expect(cancel.status).toBe(StatusCodes.BAD_REQUEST);
    expect(cancel.body.msg).toBe(
      'Możesz anulować tylko oczekujący wniosek adopcyjny!',
    );
    expect((await statusOf(katarzynaAId))?.status).toBe('WSTRZYMANY');
  });

  it('Pracownik nie może ręcznie zmienić statusu wstrzymanego wniosku', async () => {
    const res = await admin.patch(`/api/adoptions/${katarzynaAId}`).send({
      status: 'OCZEKUJACY_NA_WIZYTE',
      employeeNote: 'Próba ręcznego wznowienia.',
    });
    expect(res.status).toBe(StatusCodes.BAD_REQUEST);
    expect(res.body.msg).toBe('Niedozwolona zmiana statusu adopcji!');
    expect((await statusOf(katarzynaAId))?.status).toBe('WSTRZYMANY');
  });

  it('Decyzja o innym zwierzęciu nie zmienia wstrzymanych wniosków', async () => {
    const accepted = await admin.patch(`/api/adoptions/${michalBId}`).send({
      status: 'OCZEKUJACY_NA_WIZYTE',
      employeeNote: 'Zapraszamy Michała na wizytę z Burkiem.',
    });
    expect(accepted.status).toBe(StatusCodes.OK);

    const finalized = await admin.patch(`/api/adoptions/${michalBId}`).send({
      status: 'ZAAKCEPTOWANY',
      employeeNote: 'Burek adoptowany.',
    });
    expect(finalized.status).toBe(StatusCodes.OK);

    expect((await statusOf(katarzynaBId))?.status).toBe('ANULOWANY');
    expect((await statusOf(katarzynaBId))?.employeeNote).toContain(
      'zostało adoptowane',
    );
    expect((await statusOf(katarzynaAId))?.status).toBe('WSTRZYMANY');
    expect((await statusOf(michalAId))?.status).toBe('OCZEKUJACY_NA_WIZYTE');
    expect((await statusOf(annaAId))?.status).toBe('ODRZUCONY');

    const animalA = await prisma.animal.findUnique({ where: { id: animalAId } });
    const animalB = await prisma.animal.findUnique({ where: { id: animalBId } });
    expect(animalA?.status).toBe('W_TRAKCIE_ADOPCJI');
    expect(animalB?.status).toBe('ADOPTOWANY');
    expect(animalB?.cageId).toBeNull();
  });

  it('Anulowanie wizyty przywraca tylko wstrzymane wnioski tego zwierzęcia', async () => {
    const res = await admin.patch(`/api/adoptions/${michalAId}`).send({
      status: 'ANULOWANY',
      employeeNote: 'Michał nie przyszedł na wizytę.',
    });
    expect(res.status).toBe(StatusCodes.OK);

    const katarzynaA = await statusOf(katarzynaAId);
    expect(katarzynaA?.status).toBe('OCZEKUJACY');
    expect(katarzynaA?.employeeNote).toContain('przywrócony');
    expect((await statusOf(michalAId))?.status).toBe('ANULOWANY');
    expect((await statusOf(annaAId))?.status).toBe('ODRZUCONY');
    expect((await statusOf(katarzynaBId))?.status).toBe('ANULOWANY');

    const animal = await prisma.animal.findUnique({ where: { id: animalAId } });
    expect(animal?.status).toBe('SZUKA_DOMU');
  });

  it('Po nieudanej wizycie wnioskodawca może złożyć nowy wniosek i wraca do kolejki', async () => {
    const again = await michal.post('/api/adoptions').send({
      animalId: animalAId,
      message: 'Michał składa wniosek ponownie',
    });
    expect(again.status).toBe(StatusCodes.CREATED);
    michalASecondId = again.body.id;

    const accepted = await admin.patch(`/api/adoptions/${katarzynaAId}`).send({
      status: 'OCZEKUJACY_NA_WIZYTE',
      employeeNote: 'Tym razem zapraszamy Kasię.',
    });
    expect(accepted.status).toBe(StatusCodes.OK);

    expect((await statusOf(katarzynaAId))?.status).toBe('OCZEKUJACY_NA_WIZYTE');
    expect((await statusOf(michalASecondId))?.status).toBe('WSTRZYMANY');
    expect((await statusOf(annaAId))?.status).toBe('ODRZUCONY');
    expect((await statusOf(michalAId))?.status).toBe('ANULOWANY');
  });

  it('Finalizacja anuluje wstrzymane wnioski tego zwierzęcia i zostawia pozostałe', async () => {
    const res = await admin.patch(`/api/adoptions/${katarzynaAId}`).send({
      status: 'ZAAKCEPTOWANY',
      employeeNote: 'Azor adoptowany przez Kasię.',
    });
    expect(res.status).toBe(StatusCodes.OK);

    expect((await statusOf(katarzynaAId))?.status).toBe('ZAAKCEPTOWANY');
    expect((await statusOf(michalASecondId))?.status).toBe('ANULOWANY');
    expect((await statusOf(michalASecondId))?.employeeNote).toContain(
      'zostało adoptowane',
    );
    expect((await statusOf(annaAId))?.status).toBe('ODRZUCONY');
    expect((await statusOf(annaAId))?.employeeNote).toBe('Brak warunków.');
    expect((await statusOf(michalAId))?.employeeNote).toBe(
      'Michał nie przyszedł na wizytę.',
    );

    const animal = await prisma.animal.findUnique({ where: { id: animalAId } });
    expect(animal?.status).toBe('ADOPTOWANY');
    expect(animal?.cageId).toBeNull();

    const blocked = await zosia.post('/api/adoptions').send({
      animalId: animalAId,
      message: 'Po adopcji',
    });
    expect(blocked.status).toBe(StatusCodes.BAD_REQUEST);
  });
});
