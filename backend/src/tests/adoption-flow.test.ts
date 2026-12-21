import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { StatusCodes } from 'http-status-codes';
import bcrypt from 'bcrypt';
import app from '../app';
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

describe('Adopcja happy-path - Testy integracyjne', () => {
  let adminAgent: Agent;
  let userAgent: Agent;
  let animalId: number;
  let adoptionId: number;
  let otherAdoptionId: number;

  beforeAll(async () => {
    await clearDomainData();
    await usersSeed();
    await fillAdoptionProfile('michal@example.com');

    adminAgent = await loginAs('admin@example.com');
    userAgent = await loginAs('michal@example.com');

    const cage = await prisma.cage.create({ data: { zone: 'A', number: 1 } });
    const animalRes = await adminAgent.post('/api/animals').send(
      buildAnimalPayload({
        cageId: cage.id,
        status: 'SZUKA_DOMU',
        name: 'AdoptujMnie',
      }),
    );
    expect(animalRes.status).toBe(StatusCodes.CREATED);
    animalId = animalRes.body.id;
  });

  it('Użytkownik składa wniosek adopcyjny', async () => {
    const res = await userAgent.post('/api/adoptions').send({
      animalId,
      message: 'Chcę adoptować to zwierzę, mam odpowiednie warunki.',
    });

    expect(res.status).toBe(StatusCodes.CREATED);
    expect(res.body).toHaveProperty('id');
    adoptionId = res.body.id;
  });

  it('Drugi użytkownik też może złożyć wniosek na to samo zwierzę', async () => {
    const hashedPassword = await bcrypt.hash(SEED_PASSWORD, 10);
    await prisma.user.create({
      data: {
        fullName: 'Anna Nowak',
        email: 'anna@example.com',
        password: hashedPassword,
        role: Role.UZYTKOWNIK,
        gender: Gender.KOBIETA,
        isEmailVerified: true,
      },
    });
    await fillAdoptionProfile('anna@example.com');

    const otherUserAgent = await loginAs('anna@example.com');
    const res = await otherUserAgent.post('/api/adoptions').send({
      animalId,
      message: 'Też chcę adoptować to zwierzę.',
    });

    expect(res.status).toBe(StatusCodes.CREATED);
    otherAdoptionId = res.body.id;
  });

  it('Admin akceptuje wniosek — zaproszenie na spotkanie, nie finalna adopcja', async () => {
    const res = await adminAgent.patch(`/api/adoptions/${adoptionId}`).send({
      status: 'OCZEKUJACY_NA_WIZYTE',
      employeeNote: 'Warunki wstępne OK — zapraszamy na spotkanie.',
    });

    expect(res.status).toBe(StatusCodes.OK);
    expect(res.body.msg).toBe('Adopcja została zaktualizowana!');

    const adoption = await prisma.adoption.findUnique({
      where: { id: adoptionId },
    });
    expect(adoption?.status).toBe('OCZEKUJACY_NA_WIZYTE');

    const animal = await prisma.animal.findUnique({ where: { id: animalId } });
    expect(animal?.status).toBe('W_TRAKCIE_ADOPCJI');
  });

  it('Po akceptacji pozostałe oczekujące wnioski są wstrzymane', async () => {
    const otherAdoption = await prisma.adoption.findUnique({
      where: { id: otherAdoptionId },
    });

    expect(otherAdoption?.status).toBe('WSTRZYMANY');
    expect(otherAdoption?.employeeNote).toContain('Wniosek wstrzymany');
  });

  it('Po spotkaniu admin finalizuje adopcję', async () => {
    const res = await adminAgent.patch(`/api/adoptions/${adoptionId}`).send({
      status: 'ZAAKCEPTOWANY',
      employeeNote: 'Spotkanie przebiegło pomyślnie — adopcja sfinalizowana.',
    });

    expect(res.status).toBe(StatusCodes.OK);

    const adoption = await prisma.adoption.findUnique({
      where: { id: adoptionId },
    });
    expect(adoption?.status).toBe('ZAAKCEPTOWANY');

    const animal = await prisma.animal.findUnique({ where: { id: animalId } });
    expect(animal?.status).toBe('ADOPTOWANY');
    expect(animal?.cageId).toBeNull();

    const otherAdoption = await prisma.adoption.findUnique({
      where: { id: otherAdoptionId },
    });
    expect(otherAdoption?.status).toBe('ANULOWANY');
    expect(otherAdoption?.employeeNote).toContain('zostało adoptowane');
  });
});

describe('Przywracanie wstrzymanych wniosków', () => {
  let adminAgent: Agent;
  let animalId: number;
  let acceptedAdoptionId: number;
  let suspendedAdoptionId: number;

  beforeAll(async () => {
    await clearDomainData();
    await usersSeed();
    await fillAdoptionProfile('michal@example.com');
    await fillAdoptionProfile('katarzyna@example.com');

    adminAgent = await loginAs('admin@example.com');
    const firstUser = await loginAs('michal@example.com');
    const secondUser = await loginAs('katarzyna@example.com');

    const cage = await prisma.cage.create({ data: { zone: 'B', number: 1 } });
    const animalRes = await adminAgent.post('/api/animals').send(
      buildAnimalPayload({
        cageId: cage.id,
        status: 'SZUKA_DOMU',
        name: 'WracamDoKolejki',
      }),
    );
    expect(animalRes.status).toBe(StatusCodes.CREATED);
    animalId = animalRes.body.id;

    const firstRes = await firstUser.post('/api/adoptions').send({
      animalId,
      message: 'Pierwszy wniosek.',
    });
    const secondRes = await secondUser.post('/api/adoptions').send({
      animalId,
      message: 'Drugi wniosek.',
    });
    expect(firstRes.status).toBe(StatusCodes.CREATED);
    expect(secondRes.status).toBe(StatusCodes.CREATED);
    acceptedAdoptionId = firstRes.body.id;
    suspendedAdoptionId = secondRes.body.id;

    const acceptRes = await adminAgent
      .patch(`/api/adoptions/${acceptedAdoptionId}`)
      .send({
        status: 'OCZEKUJACY_NA_WIZYTE',
        employeeNote: 'Zapraszamy na spotkanie.',
      });
    expect(acceptRes.status).toBe(StatusCodes.OK);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('Anulowanie po spotkaniu przywraca wstrzymane wnioski', async () => {
    const res = await adminAgent
      .patch(`/api/adoptions/${acceptedAdoptionId}`)
      .send({
        status: 'ANULOWANY',
        employeeNote: 'Spotkanie nie doszło do skutku.',
      });

    expect(res.status).toBe(StatusCodes.OK);

    const suspended = await prisma.adoption.findUnique({
      where: { id: suspendedAdoptionId },
    });
    expect(suspended?.status).toBe('OCZEKUJACY');
    expect(suspended?.employeeNote).toContain('przywrócony');

    const animal = await prisma.animal.findUnique({ where: { id: animalId } });
    expect(animal?.status).toBe('SZUKA_DOMU');
  });
});
