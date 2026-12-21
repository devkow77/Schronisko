import { type Request, type Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import prisma from '../prisma';
import { AnimalStatus } from '../generated/prisma/enums';
import {
  animalBooleanTraitSelect,
  animalListSelect,
} from '../selects/animal.select';
import { mapAnimalListItem } from '../utils/animalHelpers';
import { chatMessageSchema } from '../validators/chat.validator';
import {
  OTHER_CATEGORY_MESSAGE,
  replyWithGemini,
} from '../services/geminiService';
import type { AnimalCatalogItem } from '../types';

const SHELTER_PROFILE = {
  nazwa: 'Fundacja Schronisko',
  adres: 'al. Tadeusz Rejtana 00',
  kodPocztowy: '00-000',
  miasto: 'Rzeszów',
  telefon: '+48 111 222 333',
  email: 'schronisko@example.com',
  krs: '0000000000',
  nip: '0000000000',
  kontoDarowizn: 'PL00 0000 0000 0000 0000 0000 0000',
  tytulDarowizny: 'Darowizna na zwierzęta',
  godzinyOtwarcia:
    'Poniedziałek–piątek 9:00–17:00, sobota 10:00–14:00, niedziela nieczynne.',
  kontakt:
    'Telefon, email albo formularz na stronie Kontakt. Zwierzę odbiera adoptujący osobiście w schronisku.',
  mediaSpolecznosciowe:
    'Facebook: https://facebook.com, Instagram: https://instagram.com, TikTok: https://tiktok.com.',
  wolontariat:
    'Zgłoszenie przez stronę Kontakt, formularz z danymi i doświadczeniem, wybór dni oraz potwierdzenie koordynatora wolontariatu.',
  daryRzeczowe:
    'Karma sucha i mokra, koce, ręczniki, posłania, zabawki, gryzaki, smycze, środki czystości oraz akcesoria weterynaryjne.',
  domTymczasowy:
    'Można zapewnić zwierzęciu opiekę tymczasową i pomóc mu przygotować się do adopcji.',
};

const SHELTER_FAQ = [
  {
    question: 'Gdzie znajduje się schronisko?',
    answer:
      'Fundacja Schronisko mieści się przy al. Tadeusz Rejtana 00, 00-000 Rzeszów.',
  },
  {
    question: 'Jak skontaktować się ze schroniskiem?',
    answer:
      'Telefon: +48 111 222 333. Email: schronisko@example.com. Można też napisać przez formularz na stronie Kontakt.',
  },
  {
    question: 'Jakie są godziny otwarcia?',
    answer:
      'Schronisko jest otwarte od poniedziałku do piątku w godzinach 9:00–17:00 oraz w soboty 10:00–14:00. W niedziele jest nieczynne.',
  },
  {
    question: 'Jakie są dane fundacji?',
    answer:
      'Fundacja Schronisko, al. Tadeusz Rejtana 00, 00-000 Rzeszów. KRS: 0000000000. NIP: 0000000000.',
  },
  {
    question: 'Jak przekazać darowiznę?',
    answer:
      'Darowiznę można wpłacić na konto PL00 0000 0000 0000 0000 0000 0000. W tytule przelewu wpisz „Darowizna na zwierzęta” i opcjonalnie swoje imię. Potwierdzenie wpłaty można wysłać na email schroniska, aby otrzymać podziękowanie.',
  },
  {
    question: 'Jak zostać wolontariuszem?',
    answer:
      'Napisz przez stronę Kontakt w sprawie wolontariatu, wypełnij formularz zgłoszeniowy z danymi i doświadczeniem, wybierz dostępne dni i godziny, a potem poczekaj na potwierdzenie koordynatora wolontariatu.',
  },
  {
    question: 'Jakie dary rzeczowe są potrzebne?',
    answer:
      'Potrzebna jest karma dla psów i kotów (mokra i sucha), koce, ręczniki, posłania, zabawki, gryzaki, smycze, środki czystości oraz akcesoria weterynaryjne, takie jak witaminy i środki przeciw pasożytom.',
  },
  {
    question: 'Czym jest dom tymczasowy?',
    answer:
      'Dom tymczasowy to opieka nad zwierzęciem do czasu adopcji. Pomaga mu przygotować się do stałego domu.',
  },
  {
    question: 'Gdzie jest schronisko w mediach społecznościowych?',
    answer:
      'Facebook: https://facebook.com. Instagram: https://instagram.com. TikTok: https://tiktok.com.',
  },
  {
    question: 'Jak wygląda proces adopcji?',
    answer:
      'Proces adopcji obejmuje wypełnienie ankiety przedadopcyjnej, rozmowę z pracownikiem lub wolontariuszem, wizytę zapoznawczą ze zwierzęciem oraz podpisanie umowy adopcyjnej.',
  },
  {
    question: 'Jakie dokumenty są potrzebne do adopcji?',
    answer:
      'Do podpisania umowy potrzebny jest dowód osobisty. Osoba adoptująca musi być pełnoletnia. Przy adopcji psa potrzebna jest własna obroża i smycz, a przy adopcji kota bezpieczny transporter.',
  },
  {
    question: 'Czy zwierzęta są zaszczepione i zdrowe?',
    answer:
      'Tak. Każde zwierzę opuszczające schronisko jest odrobaczone, odpchlone i ma aktualne szczepienia, w tym przeciw wściekliźnie u psów. Zwierzęta mają też mikroczip.',
  },
  {
    question: 'Czy trzeba wykastrować lub wysterylizować adoptowane zwierzę?',
    answer:
      'Większość podopiecznych jest już po zabiegu. Jeśli szczenię lub kocię jest za młode, umowa zobowiązuje opiekuna do kastracji lub sterylizacji w odpowiednim wieku. Schronisko często oferuje wtedy zabieg bezpłatnie.',
  },
  {
    question: 'Czy mogę adoptować zwierzę mieszkając w bloku?',
    answer:
      'Tak, wiele zwierząt świetnie odnajduje się w mieszkaniach. Pomagamy dobrać pupila do stylu życia.',
  },
  {
    question: 'Czy adopcja jest płatna?',
    answer:
      'Adopcja jest bezpłatna lub wiąże się z symboliczną opłatą na koszty opieki weterynaryjnej.',
  },
  {
    question: 'Czy mogę adoptować zwierzę, mieszkając w wynajmowanym mieszkaniu?',
    answer:
      'Tak, pod warunkiem że właściciel mieszkania wyraża zgodę. Przed adopcją warto sprawdzić umowę najmu.',
  },
  {
    question: 'Czy mogę najpierw poznać zwierzę?',
    answer:
      'Tak, zachęcamy do odwiedzin w schronisku i poznania zwierzęcia przed adopcją. Wizyta zapoznawcza jest częścią procesu.',
  },
  {
    question: 'Czy mogę przyjechać ze swoim psem na zapoznanie?',
    answer:
      'Tak. Spacer równoległy pozwala sprawdzić, czy obecny pies zaakceptuje nowego domownika. Spotkanie odbywa się pod okiem behawiorysty.',
  },
  {
    question: 'Jak przygotować dom na przybycie zwierzęcia?',
    answer:
      'Przygotuj legowisko, miski, karmę i zabawki. Kotom zabezpiecz okna, a psom teren posesji.',
  },
  {
    question: 'Czy są wizyty poadopcyjne?',
    answer:
      'Schronisko zastrzega sobie prawo do wizyt poadopcyjnych, żeby sprawdzić, jak zwierzę aklimatyzuje się w nowym domu.',
  },
  {
    question: 'Czy schronisko przywozi zwierzę do nowego domu?',
    answer:
      'Nie. Adoptujący odbiera zwierzę osobiście. Przy odbiorze dostaje instruktaż i dokumentację medyczną.',
  },
  {
    question: 'Czym jest adopcja wirtualna?',
    answer:
      'To regularne wpłaty na konkretnego psa lub kota dla osób, które nie mogą przyjąć zwierzęcia do domu. Wpłaty pokrywają koszty karmy lub leczenia.',
  },
  {
    question: 'Jak mogę pomóc, jeśli nie mogę adoptować?',
    answer:
      'Można zostać wolontariuszem, wpłacić darowiznę, przekazać karmę, koce lub ręczniki, zostać wirtualnym opiekunem albo zapewnić dom tymczasowy.',
  },
  {
    question: 'Czy mogę oddać zwierzę, jeśli sobie nie poradzę?',
    answer:
      'W wyjątkowych sytuacjach, także przy alergii u domownika, prosimy o kontakt. Priorytetem jest bezpieczeństwo zwierzęcia.',
  },
  {
    question: 'Czy mogę adoptować zwierzę, jeśli mam już inne?',
    answer:
      'Tak, ale najpierw trzeba zapoznać zwierzęta. Pracownicy pomogą ocenić, czy dany pupil pasuje do domu.',
  },
];

const truncateDescription = (description: string, max = 220) => {
  const trimmed = description.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
};

const getAgeYears = (dateOfBirth: Date) => {
  const today = new Date();
  let age = today.getFullYear() - dateOfBirth.getFullYear();
  const monthDiff = today.getMonth() - dateOfBirth.getMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && today.getDate() < dateOfBirth.getDate())
  ) {
    age -= 1;
  }
  return Math.max(0, age);
};

export const handleChatMessage = async (req: Request, res: Response) => {
  const parsedBody = chatMessageSchema.safeParse(req.body);

  if (!parsedBody.success) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      msg: parsedBody.error.issues[0]?.message ?? 'Nieprawidłowy format danych!',
    });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(StatusCodes.SERVICE_UNAVAILABLE).json({
      msg: 'Asystent adopcji jest chwilowo niedostępny (brak konfiguracji GEMINI_API_KEY).',
    });
  }

  try {
    const animals = await prisma.animal.findMany({
      where: { status: AnimalStatus.SZUKA_DOMU },
      select: {
        ...animalListSelect,
        ...animalBooleanTraitSelect,
      },
      orderBy: { id: 'asc' },
      take: 80,
    });

    const catalog: AnimalCatalogItem[] = animals.map((animal) => ({
      id: animal.id,
      name: animal.name,
      type: animal.type,
      gender: animal.gender,
      size: animal.size,
      breed: animal.breed,
      energyLevel: animal.energyLevel,
      ageYears: getAgeYears(animal.dateOfBirth),
      healthStatus: animal.healthStatus,
      traits: animal.traits,
      description: truncateDescription(animal.description),
      isSterilized: animal.isSterilized,
      isVaccinated: animal.isVaccinated,
      isChildFriendly: animal.isChildFriendly,
      isTrained: animal.isTrained,
      lovesPlay: animal.lovesPlay,
      lovesWalks: animal.lovesWalks,
      acceptsDogs: animal.acceptsDogs,
      acceptsCats: animal.acceptsCats,
      lovesAffection: animal.lovesAffection,
      poorlyToleratesShelter: animal.poorlyToleratesShelter,
    }));

    const reply = await replyWithGemini(
      parsedBody.data.message,
      catalog,
      SHELTER_FAQ,
      SHELTER_PROFILE,
      parsedBody.data.history,
    );

    if (reply.category === 'OTHER') {
      return res.status(StatusCodes.OK).json({
        category: reply.category,
        message: OTHER_CATEGORY_MESSAGE,
        animals: [],
      });
    }

    if (reply.category === 'SHELTER_INFO') {
      return res.status(StatusCodes.OK).json({
        category: reply.category,
        message: reply.message,
        animals: [],
      });
    }

    if (animals.length === 0) {
      return res.status(StatusCodes.OK).json({
        category: 'FIND_ANIMAL',
        message:
          'Obecnie nie mamy zwierząt szukających domu. Sprawdź katalog później.',
        animals: [],
      });
    }

    const animalsById = new Map(animals.map((animal) => [animal.id, animal]));
    const matchedAnimals = reply.matches
      .map((match) => {
        const animal = animalsById.get(match.id);
        if (!animal) return null;

        return {
          ...mapAnimalListItem(animal),
          reason: match.reason,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return res.status(StatusCodes.OK).json({
      category: 'FIND_ANIMAL',
      message:
        reply.message ||
        (matchedAnimals.length > 0
          ? 'Oto zwierzęta, które mogą do Ciebie pasować:'
          : 'Nie znalazłem dobrego dopasowania. Spróbuj opisać potrzeby inaczej.'),
      animals: matchedAnimals,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '';

    if (message === 'MISSING_GEMINI_API_KEY') {
      return res.status(StatusCodes.SERVICE_UNAVAILABLE).json({
        msg: 'Asystent adopcji jest chwilowo niedostępny (brak konfiguracji GEMINI_API_KEY).',
      });
    }

    console.error('handleChatMessage error:', err);
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      msg:
        message === 'GEMINI_REQUEST_FAILED'
          ? 'Usługa AI jest chwilowo niedostępna. Sprawdź klucz/model Gemini na serwerze albo spróbuj za chwilę.'
          : message === 'EMPTY_GEMINI_RESPONSE'
            ? 'Asystent nie zwrócił odpowiedzi. Spróbuj ponownie.'
            : 'Nie udało się uzyskać odpowiedzi asystenta. Spróbuj ponownie.',
    });
  }
};
