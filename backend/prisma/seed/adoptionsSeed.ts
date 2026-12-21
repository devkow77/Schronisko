import prisma from '../../src/prisma';
import { AdoptionStatus, AnimalStatus } from '../../src/generated/prisma/enums';
import { SUSPENDED_BECAUSE_OTHER_ACCEPTED_NOTE } from '../../src/constants/adoptionStatusNotes';

const adoptionsSeed = async () => {
  console.log('Seedowanie adopcji...');

  await prisma.adoption.deleteMany();

  const users = await prisma.user.findMany({
    where: { role: 'UZYTKOWNIK', isBanned: false },
    orderBy: { id: 'asc' },
  });

  const workers = await prisma.user.findMany({
    where: { role: 'PRACOWNIK' },
    orderBy: { id: 'asc' },
  });

  const animals = await prisma.animal.findMany({ orderBy: { id: 'asc' } });

  const seekingHome = animals.filter(
    (animal) => animal.status === AnimalStatus.SZUKA_DOMU,
  );
  const inAdoption = animals.find(
    (animal) => animal.status === AnimalStatus.W_TRAKCIE_ADOPCJI,
  );
  const adopted = animals.find(
    (animal) => animal.status === AnimalStatus.ADOPTOWANY,
  );

  if (
    users.length < 2 ||
    workers.length < 1 ||
    seekingHome.length < 4 ||
    !inAdoption ||
    !adopted
  ) {
    throw new Error(
      'Brak użytkowników, pracowników lub zwierząt o wymaganych statusach do seedowania adopcji.',
    );
  }

  const worker = workers[0]!;
  const primaryUser = users[0]!;
  const secondaryUser = users[1]!;

  const adoptions = [
    {
      userId: primaryUser.id,
      animalId: seekingHome[0]!.id,
      status: AdoptionStatus.OCZEKUJACY,
      message: 'Mam duży ogród i doświadczenie z psami.',
    },
    {
      userId: secondaryUser.id,
      animalId: inAdoption.id,
      status: AdoptionStatus.OCZEKUJACY_NA_WIZYTE,
      message: 'Szukam spokojnego psa do domu z ogrodem.',
      employeeNote: 'Warunki wstępne OK — zapraszamy na spotkanie.',
      processedById: worker.id,
      acceptedAt: new Date(),
    },
    {
      userId: primaryUser.id,
      animalId: inAdoption.id,
      status: AdoptionStatus.WSTRZYMANY,
      message: 'Też chciałbym adoptować to zwierzę.',
      employeeNote: SUSPENDED_BECAUSE_OTHER_ACCEPTED_NOTE,
      processedById: worker.id,
    },
    {
      userId: primaryUser.id,
      animalId: seekingHome[1]!.id,
      status: AdoptionStatus.ODRZUCONY,
      message: 'Chciałbym adoptować królika dla dzieci.',
      employeeNote: 'Brak odpowiednich warunków hodowlanych.',
      processedById: worker.id,
    },
    {
      userId: secondaryUser.id,
      animalId: seekingHome[2]!.id,
      status: AdoptionStatus.ANULOWANY,
      message: 'Niestety zmieniła mi się sytuacja życiowa.',
      employeeNote: 'Anulowane na prośbę adoptującego.',
      processedById: worker.id,
    },
    {
      userId: primaryUser.id,
      animalId: adopted.id,
      status: AdoptionStatus.ZAAKCEPTOWANY,
      message: 'Zwierzę zostało odebrane — wszystko w porządku.',
      employeeNote: 'Odbiór potwierdzony, dokumentacja podpisana.',
      processedById: worker.id,
    },
    {
      userId: secondaryUser.id,
      animalId: seekingHome[3]!.id,
      status: AdoptionStatus.OCZEKUJACY,
      message: 'Mam doświadczenie z egzotycznymi zwierzętami.',
    },
  ];

  await prisma.adoption.createMany({ data: adoptions });

  console.log(`✓ Seedowanie zakończone. Dodano ${adoptions.length} adopcji.`);
};

export default adoptionsSeed;
