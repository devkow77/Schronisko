import type {
  AnimalCatalogItem,
  AnimalMatch,
  ChatCategory,
  ChatHistoryItem,
  ChatReplyResult,
} from '../types';

const DEFAULT_MODEL = 'gemini-3.5-flash';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

export const OTHER_CATEGORY_MESSAGE =
  'Jestem asystentem do udzielania informacji odnośnie schroniska lub doboru zwierzęcia do adopcji na podstawie podanych parametrów.';

const SYSTEM_PROMPT = `Jesteś asystentem polskiego schroniska dla zwierząt.
Najpierw sklasyfikuj AKTUALNĄ wiadomość użytkownika do DOKŁADNIE jednej kategorii:
- FIND_ANIMAL — użytkownik szuka / chce doboru zwierzęcia do adopcji (opis stylu życia, preferencji, "znajdź mi psa/kota" itd.)
- SHELTER_INFO — pytanie o schronisko, adopcję, procedury, zdrowie zwierząt, opłaty, wizyty, zasady, a także lokalizację, adres, dojazd, telefon, email, godziny, dane fundacji i darowizny
- OTHER — wszystko poza tym (pogoda, żarty, polityka, programowanie, tematy niezwiązane)

Zasady odpowiedzi:
- FIND_ANIMAL: wybierz max 5 zwierząt WYŁĄCZNIE z podanego katalogu; nie wymyślaj ID spoza listy; jeśli nic nie pasuje, matches=[] i uprzejma wiadomość.
- Przy doborze uwzględniaj szczególnie: typ, rasę, wiek (ageYears), rozmiar, poziom energii (energyLevel), stan zdrowia (healthStatus), flagi cech oraz opis.
- Uwzględniaj historię rozmowy przy doprecyzowaniach (np. "a mniejszego?", "a kota?", "coś spokojniejszego").
- SHELTER_INFO: odpowiedz po polsku WYŁĄCZNIE na podstawie profilu schroniska i FAQ. Nie wymyślaj adresu, telefonu, maila, godzin, numeru konta ani danych fundacji. Jeśli w profilu jest informacja, że czegoś nie podano, powiedz o tym wprost i podaj telefon oraz email. matches musi być [].
- OTHER: message może być puste (system podstawi uniwersalną odpowiedź); matches=[].

Odpowiedz WYŁĄCZNIE poprawnym JSON-em (bez markdown):
{"category":"FIND_ANIMAL|SHELTER_INFO|OTHER","message":"odpowiedź po polsku","matches":[{"id":1,"reason":"krótki powód"}]}`;

const extractJsonObject = (raw: string): unknown => {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('Nie udało się odczytać odpowiedzi asystenta.');
    }
    return JSON.parse(trimmed.slice(start, end + 1));
  }
};

const parseCategory = (value: unknown): ChatCategory => {
  if (value === 'FIND_ANIMAL' || value === 'SHELTER_INFO' || value === 'OTHER') {
    return value;
  }
  return 'OTHER';
};

const parseChatResult = (raw: string): ChatReplyResult => {
  const parsed = extractJsonObject(raw) as {
    category?: unknown;
    message?: unknown;
    matches?: unknown;
  };

  const category = parseCategory(parsed.category);
  const message =
    typeof parsed.message === 'string' ? parsed.message.trim() : '';

  const matchesRaw = Array.isArray(parsed.matches) ? parsed.matches : [];
  const matches: AnimalMatch[] =
    category === 'FIND_ANIMAL'
      ? matchesRaw
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const { id, reason } = item as { id?: unknown; reason?: unknown };
            const numericId = typeof id === 'number' ? id : Number(id);
            if (!Number.isInteger(numericId) || typeof reason !== 'string') {
              return null;
            }
            return {
              id: numericId,
              reason: reason.trim() || 'Pasuje do Twojego opisu.',
            };
          })
          .filter((item): item is AnimalMatch => item !== null)
          .slice(0, 5)
      : [];

  if (category === 'OTHER') {
    return {
      category,
      message: OTHER_CATEGORY_MESSAGE,
      matches: [],
    };
  }

  return {
    category,
    message:
      message ||
      (category === 'FIND_ANIMAL'
        ? 'Oto zwierzęta, które mogą do Ciebie pasować:'
        : 'Chętnie pomogę w sprawach schroniska i adopcji.'),
    matches,
  };
};

export const replyWithGemini = async (
  userMessage: string,
  catalog: AnimalCatalogItem[],
  shelterFaq: Array<{ question: string; answer: string }>,
  shelterProfile: Record<string, string>,
  history: ChatHistoryItem[] = [],
): Promise<ChatReplyResult> => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }

  const primaryModel = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const models = [
    primaryModel,
    ...FALLBACK_MODELS.filter((model) => model !== primaryModel),
  ];

  const historyBlock =
    history.length > 0
      ? `Historia rozmowy (od najstarszej):\n${history
          .map(
            (item) =>
              `${item.role === 'user' ? 'Użytkownik' : 'Asystent'}: ${item.content}`,
          )
          .join('\n')}\n\n`
      : '';

  const prompt = `${SYSTEM_PROMPT}

Profil schroniska (JSON, jedyne źródło danych kontaktowych i lokalizacji):
${JSON.stringify(shelterProfile)}

FAQ schroniska (JSON):
${JSON.stringify(shelterFaq)}

Katalog zwierząt dostępnych do adopcji (JSON):
${JSON.stringify(catalog)}

${historyBlock}Aktualna wiadomość użytkownika:
${userMessage}`;

  let lastStatus = 0;

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (response.ok) {
      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      const content = data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim();

      if (content) {
        return parseChatResult(content);
      }

      console.error('Gemini API empty response:', model);
      continue;
    }

    lastStatus = response.status;
    const errorText = await response.text().catch(() => '');
    console.error('Gemini API error:', model, response.status, errorText);

    const retryable =
      response.status === 429 ||
      response.status === 500 ||
      response.status === 503;
    if (!retryable) break;
  }

  if (lastStatus === 0) {
    throw new Error('EMPTY_GEMINI_RESPONSE');
  }

  throw new Error('GEMINI_REQUEST_FAILED');
};
