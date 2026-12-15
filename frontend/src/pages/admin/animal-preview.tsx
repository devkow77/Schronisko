import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { Button } from "@/components/ui";
import {
  AnimalAvatar,
  DashboardErrorState,
  DashboardPage,
} from "@/components/shared";
import type { Animal, AnimalTraitFlags } from "@/types";
import {
  calculateAge,
  formatAnimalEnergyLevel,
  formatAnimalGender,
  formatAnimalHealthStatus,
  formatAnimalSize,
  formatAnimalStatus,
  formatAnimalType,
  isVisitOverdue,
  isVisitWithinWeek,
  styleAnimalStatus,
  styleEmptyField,
} from "@/lib/utils";

const TRAIT_ITEMS: { key: keyof AnimalTraitFlags; label: string }[] = [
  { key: "isSterilized", label: "Sterylizacja/Kastracja" },
  { key: "isVaccinated", label: "Szczepienia" },
  { key: "isChildFriendly", label: "Przyjazny dzieciom" },
  { key: "isTrained", label: "Szkolony" },
  { key: "lovesPlay", label: "Uwielbia zabawę" },
  { key: "lovesWalks", label: "Uwielbia spacery" },
  { key: "acceptsDogs", label: "Akceptuje psy" },
  { key: "acceptsCats", label: "Akceptuje koty" },
  { key: "lovesAffection", label: "Uwielbia pieszczoty" },
  { key: "poorlyToleratesShelter", label: "Źle nosi pobyt w schronisku" },
];

const getAnimal = async (id: string) => {
  const res = await axios.get<Animal>(`/api/animals/${id}`);
  return res.data;
};

const formatDate = (value: string | Date | null | undefined) => {
  if (!value) return "Brak";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Brak";
  return `${date.toLocaleDateString()} r.`;
};

const visitDateClass = (value: string | Date | null | undefined) => {
  if (isVisitWithinWeek(value)) return "font-bold text-red-800";
  if (isVisitOverdue(value)) return "font-bold text-gray-500";
  return styleEmptyField(value);
};

const Field = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <div className="space-y-1">
    <dt className="text-sm font-medium text-gray-500">{label}</dt>
    <dd className="text-base font-medium">{children}</dd>
  </div>
);

const AnimalPreviewPage = () => {
  const { id } = useParams();

  const { data, isLoading, error } = useQuery({
    queryKey: ["animal", "preview", id],
    queryFn: () => getAnimal(id!),
    enabled: Boolean(id),
  });

  return (
    <DashboardPage
      title={data?.name ?? "Podgląd danych"}
      titleAddon={
        data ? (
          <span
            className={`${styleAnimalStatus(data.status)} inline-flex rounded-2xl px-4 py-2 text-sm font-medium`}
          >
            {formatAnimalStatus[data.status]}
          </span>
        ) : null
      }
      description="Dane zwierzęcia tylko do odczytu. Adoptowanego profilu nie można edytować."
      showNavbar={false}
    >
      {isLoading && (
        <p className="text-sm font-medium text-gray-500">Ładowanie danych...</p>
      )}
      {error && (
        <DashboardErrorState
          title="Nie udało się załadować zwierzęcia"
          description="Wystąpił problem podczas pobierania danych. Sprawdź połączenie i spróbuj ponownie."
        />
      )}
      {data && (
        <section className="space-y-8">
          <AnimalAvatar
            type={data.type}
            src={data.imageUrl[0]}
            alt={data.name}
            className="size-28 md:size-36"
            iconClassName="size-14 md:size-16"
          />

          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label="Gatunek">{formatAnimalType[data.type]}</Field>
            <Field label="Płeć">{formatAnimalGender(data.gender)}</Field>
            <Field label="Data urodzenia">
              {formatDate(data.dateOfBirth)} ({calculateAge(data.dateOfBirth)})
            </Field>
            <Field label="Rozmiar">{formatAnimalSize[data.size]}</Field>
            <Field label="Rasa">{data.breed || "Brak"}</Field>
            <Field label="Poziom energii">
              {formatAnimalEnergyLevel[data.energyLevel]}
            </Field>
            <Field label="Cechy">{data.traits || "Brak"}</Field>
            <Field label="Stan zdrowia">
              <span className="text-green-800">
                {formatAnimalHealthStatus[data.healthStatus]}
              </span>
            </Field>
            <Field label="Klatka">{data.cageNumber ?? "Brak"}</Field>
            <Field label="Znaleziony w miejscowości">
              {data.foundLocation || "Brak"}
            </Field>
            <Field label="Znaleziony w dniu">{formatDate(data.foundAt)}</Field>
            <Field label="Następna wizyta">
              <span className={visitDateClass(data.nextVisitDate)}>
                {formatDate(data.nextVisitDate)}
              </span>
            </Field>
          </dl>

          <div className="space-y-3">
            <h2 className="text-lg font-semibold text-green-900">Cechy</h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {TRAIT_ITEMS.map((trait) => (
                <li key={trait.key} className="text-sm font-medium md:text-base">
                  {trait.label}: {data[trait.key] ? "Tak" : "Nie"}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-semibold text-green-900">Opis</h2>
            <p className="text-sm leading-6 font-medium whitespace-pre-wrap md:text-base md:leading-7">
              {data.description || "Brak"}
            </p>
          </div>

          <Button variant="success" asChild className="w-full lg:w-auto">
            <Link to="/pracownik/zwierzeta">Wróć do listy</Link>
          </Button>
        </section>
      )}
    </DashboardPage>
  );
};

export default AnimalPreviewPage;
