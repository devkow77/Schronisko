import {
  DeleteAnimalDialog,
  Input,
  Label,
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { toast } from "sonner";
import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import axios from "axios";
import { getApiErrorMessage } from "@/lib/api-error";
import {
  formatAnimalStatus,
  formatAnimalHealthStatus,
  styleAnimalHealthStatus,
  styleAnimalStatus,
  formatAnimalGender,
  formatAnimalType,
  styleAnimalNeed,
  styleEmptyField,
  calculateAge,
  isVisitOverdue,
  isVisitWithinWeek,
} from "@/lib/utils";
import {
  MultiValueSelector,
  AgeSlider,
  AnimalAvatar,
  DashboardTableFooter,
  DashboardErrorState,
  DashboardTableSkeleton,
  TableRowActions,
  DashboardPage,
  FilterToolbar,
} from "@/components/shared";

import {
  animalTypeOptions,
  animalGenderOptions,
  animalStatusOptions,
  animalSizeOptions,
  animalTraitOptions,
  animalHealthStatusOptions,
} from "@/constants/animal.constants";
import type { AnimalListItem, PaginatedResponse } from "@/types";

const PAGE_SIZE = 8;
const adminAnimalsQueryKey = ["admin-animals"] as const;

type AnimalsFilters = {
  search: string;
  types: string[];
  genders: string[];
  statuses: string[];
  healthStatuses: string[];
  sizes: string[];
  traits: string[];
  ageRange: [number, number];
};

type SortDirection = "asc" | "desc";
type AnimalSortColumn = "needs" | "visit" | "age";
type ColumnSort = {
  column: AnimalSortColumn;
  direction: SortDirection;
} | null;

const SORT_FIELDS: Record<AnimalSortColumn, string> = {
  needs: "needsCount",
  visit: "nextVisitDate",
  age: "age",
};

const getAnimalsPage = async ({
  page,
  filters,
  columnSort,
}: {
  page: number;
  filters: AnimalsFilters;
  columnSort: ColumnSort;
}) => {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(PAGE_SIZE),
  });

  if (filters.search.trim()) {
    params.set("search", filters.search.trim());
  }
  if (filters.types.length > 0) {
    params.set("type", filters.types.join(","));
  }
  if (filters.genders.length > 0) {
    params.set("gender", filters.genders.join(","));
  }
  if (filters.statuses.length > 0) {
    params.set("status", filters.statuses.join(","));
  }
  if (filters.healthStatuses.length > 0) {
    params.set("healthStatus", filters.healthStatuses.join(","));
  }
  if (filters.sizes.length > 0) {
    params.set("size", filters.sizes.join(","));
  }
  if (filters.traits.length > 0) {
    params.set("traits", filters.traits.join(","));
  }
  if (filters.ageRange[0] !== 0 || filters.ageRange[1] !== 25) {
    params.set("ageMin", String(filters.ageRange[0]));
    params.set("ageMax", String(filters.ageRange[1]));
  }
  if (columnSort) {
    params.set(
      "sort",
      `${SORT_FIELDS[columnSort.column]}:${columnSort.direction}`,
    );
  }

  const res = await axios.get<PaginatedResponse<AnimalListItem>>(
    `/api/animals?${params.toString()}`,
  );
  return res.data;
};

const formatNeedsCount = (count: number) => {
  if (count === 0) return "Brak";
  if (count === 1) return "1 rzecz";
  return `${count} rzeczy`;
};

const SortHeader = ({
  label,
  column,
  sort,
  onToggle,
  className,
}: {
  label: string;
  column: AnimalSortColumn;
  sort: ColumnSort;
  onToggle: (column: AnimalSortColumn) => void;
  className?: string;
}) => (
  <TableHead className={className}>
    <button
      type="button"
      onClick={() => onToggle(column)}
      className="inline-flex items-center gap-1"
      aria-label={`Sortuj po: ${label}`}
    >
      {label}
      {sort?.column === column && sort.direction === "asc" ? (
        <ArrowUp className="size-4" />
      ) : sort?.column === column && sort.direction === "desc" ? (
        <ArrowDown className="size-4" />
      ) : (
        <ArrowUpDown className="size-4 opacity-50" />
      )}
    </button>
  </TableHead>
);

const AdminAnimalsPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAnimals, setSelectedAnimals] = useState<string[]>([]);
  const [selectedGender, setSelectedGender] = useState<string[]>([]);
  const [selectedStatutes, setSelectedStatutes] = useState<string[]>([]);
  const [selectedHealthStatus, setSelectedHealthStatus] = useState<string[]>(
    [],
  );
  const [selectedSize, setSelectedSize] = useState<string[]>([]);
  const [selectedTraits, setSelectedTraits] = useState<string[]>([]);
  const [ageRange, setAgeRange] = useState<[number, number]>([0, 25]);
  const [columnSort, setColumnSort] = useState<ColumnSort>(null);

  const filters: AnimalsFilters = {
    search: searchQuery,
    types: selectedAnimals,
    genders: selectedGender,
    statuses: selectedStatutes,
    healthStatuses: selectedHealthStatus,
    sizes: selectedSize,
    traits: selectedTraits,
    ageRange,
  };

  const {
    data,
    isLoading = true,
    error,
    isFetching,
  } = useQuery({
    queryKey: [...adminAnimalsQueryKey, page, filters, columnSort],
    queryFn: () => getAnimalsPage({ page, filters, columnSort }),
    placeholderData: keepPreviousData,
  });

  const animals = data?.data ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (page > totalPages) {
    setPage(totalPages);
  }

  const deleteAnimalMutation = useMutation({
    mutationFn: (id: number) => axios.delete(`/api/animals/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminAnimalsQueryKey });
      toast.success("Pomyślnie usunięto zwierzę!");
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, "Nie udało się usunąć zwierzęcia."));
    },
  });

  const resetFilters = () => {
    setSelectedAnimals([]);
    setSelectedGender([]);
    setSelectedStatutes([]);
    setSelectedHealthStatus([]);
    setSelectedSize([]);
    setSelectedTraits([]);
    setAgeRange([0, 25]);
    setSearchQuery("");
    setColumnSort(null);
    setPage(1);
  };

  const toggleColumnSort = (column: AnimalSortColumn) => {
    setColumnSort((current) => {
      if (current?.column !== column) return { column, direction: "asc" };
      if (current.direction === "asc") return { column, direction: "desc" };
      return null;
    });
    setPage(1);
  };

  const handleFilterChange = <T,>(setter: (value: T) => void, value: T) => {
    setter(value);
    setPage(1);
  };

  const handleDeleteAnimal = (id: number) => {
    deleteAnimalMutation.mutate(id);
  };

  const goToPage = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    setPage(nextPage);
  };

  return (
    <DashboardPage
      title="Zarządzaj zwierzętami"
      description="W tym panelu znajdują się wszystkie zwierzęta w schronisku."
    >
      {isLoading && (
        <DashboardTableSkeleton columns={9} showAvatar filters={11} />
      )}
      {error && (
        <DashboardErrorState
          title="Nie udało się załadować zwierząt"
          description="Wystąpił problem podczas pobierania listy zwierząt. Sprawdź połączenie z internetem i spróbuj ponownie."
        />
      )}

      {!isLoading && !error && (
        <section id="table">
          <FilterToolbar className="grid grid-cols-2 items-center md:sticky md:flex md:flex-wrap">
            <div className="col-span-2 flex flex-row items-center gap-x-2">
              <Label htmlFor="search-input">Wyszukaj</Label>
              <Input
                id="search-input"
                value={searchQuery}
                onChange={(e) =>
                  handleFilterChange(setSearchQuery, e.target.value)
                }
                placeholder="Szukaj po imieniu..."
              />
            </div>

            <MultiValueSelector
              items={animalTypeOptions}
              placeholder="Gatunek"
              value={selectedAnimals}
              onValueChange={(value) =>
                handleFilterChange(setSelectedAnimals, value)
              }
            />
            <MultiValueSelector
              items={animalGenderOptions}
              placeholder="Płeć"
              value={selectedGender}
              onValueChange={(value) =>
                handleFilterChange(setSelectedGender, value)
              }
            />
            <MultiValueSelector
              items={animalStatusOptions}
              placeholder="Status"
              value={selectedStatutes}
              onValueChange={(value) =>
                handleFilterChange(setSelectedStatutes, value)
              }
            />
            <MultiValueSelector
              items={animalHealthStatusOptions}
              placeholder="Stan zdrowia"
              value={selectedHealthStatus}
              onValueChange={(value) =>
                handleFilterChange(setSelectedHealthStatus, value)
              }
            />
            <MultiValueSelector
              items={animalSizeOptions}
              placeholder="Rozmiar"
              value={selectedSize}
              onValueChange={(value) =>
                handleFilterChange(setSelectedSize, value)
              }
            />
            <MultiValueSelector
              items={animalTraitOptions}
              placeholder="Cechy"
              value={selectedTraits}
              onValueChange={(value) =>
                handleFilterChange(setSelectedTraits, value)
              }
            />

            <AgeSlider
              value={ageRange}
              onChange={(value) => handleFilterChange(setAgeRange, value)}
            />

            <Button onClick={resetFilters} variant="destructive">
              Resetuj filtry
            </Button>

            <Button variant="success" asChild>
              <Link to="/pracownik/zwierzeta/dodaj">Dodaj zwierzę</Link>
            </Button>
          </FilterToolbar>
          <Table className={`${isFetching ? "opacity-60" : undefined}`}>
            <TableCaption>Lista zwierząt w schronisku</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Imię</TableHead>
                <TableHead className="hidden sm:table-cell">Gatunek</TableHead>
                <TableHead className="hidden md:table-cell">Płeć</TableHead>
                <TableHead className="hidden sm:table-cell">
                  Status adopcji
                </TableHead>
                <TableHead className="hidden lg:table-cell">
                  Stan zdrowia
                </TableHead>
                <SortHeader
                  label="Zapotrzebowanie"
                  column="needs"
                  sort={columnSort}
                  onToggle={toggleColumnSort}
                  className="hidden md:table-cell"
                />
                <SortHeader
                  label="Data następnej wizyty"
                  column="visit"
                  sort={columnSort}
                  onToggle={toggleColumnSort}
                  className="hidden lg:table-cell"
                />
                <SortHeader
                  label="Wiek"
                  column="age"
                  sort={columnSort}
                  onToggle={toggleColumnSort}
                  className="hidden sm:table-cell"
                />
                <TableHead className="w-0 text-right">Opcje</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {animals.length ? (
                animals.map((animal) => {
                  const detailsPath =
                    animal.status === "ADOPTOWANY"
                      ? `/pracownik/zwierzeta/${animal.id}/podglad`
                      : `/pracownik/zwierzeta/${animal.id}/edycja`;

                  return (
                  <TableRow
                    key={animal.id}
                    className="w-full cursor-pointer"
                    onClick={() => navigate(detailsPath)}
                  >
                    <TableCell className="align-middle font-medium">
                      <div className="flex items-center gap-x-4">
                        <AnimalAvatar
                          type={animal.type}
                          src={animal.imageUrl[0]}
                          alt={animal.name}
                        />
                        {animal.name}
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {formatAnimalType[animal.type]}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {formatAnimalGender(animal.gender)}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span
                        className={`${styleAnimalStatus(animal.status)} rounded-2xl px-4 py-2 text-xs`}
                      >
                        {formatAnimalStatus[animal.status]}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span
                        className={`${styleAnimalHealthStatus(animal.healthStatus)} rounded-2xl px-4 py-2 text-xs`}
                      >
                        {formatAnimalHealthStatus[animal.healthStatus]}
                      </span>
                    </TableCell>
                    <TableCell
                      className={`${styleAnimalNeed(animal.needsCount)} hidden md:table-cell`}
                    >
                      {formatNeedsCount(animal.needsCount)}
                    </TableCell>
                    <TableCell
                      className={`${
                        isVisitWithinWeek(animal.nextVisitDate)
                          ? "font-bold text-red-800"
                          : isVisitOverdue(animal.nextVisitDate)
                            ? "font-bold text-gray-500"
                            : styleEmptyField(animal.nextVisitDate)
                      } hidden lg:table-cell`}
                    >
                      {animal.nextVisitDate
                        ? `${new Date(animal.nextVisitDate).toLocaleDateString()} r.`
                        : "Brak"}
                    </TableCell>

                    <TableCell className="hidden sm:table-cell">
                      {calculateAge(animal.dateOfBirth)}
                    </TableCell>
                    <TableCell
                      className="w-0 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <TableRowActions
                        editTo={detailsPath}
                        editLabel={
                          animal.status === "ADOPTOWANY"
                            ? "Zobacz dane"
                            : "Edytuj dane"
                        }
                        deleteSlot={
                          animal.status === "ADOPTOWANY" ? undefined : (
                            <DeleteAnimalDialog
                              animalId={animal.id}
                              onConfirm={handleDeleteAnimal}
                            />
                          )
                        }
                      />
                    </TableCell>
                  </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="py-5 text-center font-medium"
                  >
                    Brak zwierząt o podanych filtrach.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
            <DashboardTableFooter
              columns={[
                "always",
                "sm",
                "md",
                "sm",
                "lg",
                "md",
                "lg",
                "sm",
                "always",
              ]}
              page={page}
              totalPages={totalPages}
              onPageChange={goToPage}
              sumLabel="Suma zwierząt"
              sumValue={total}
            />
          </Table>
        </section>
      )}
    </DashboardPage>
  );
};

export default AdminAnimalsPage;
