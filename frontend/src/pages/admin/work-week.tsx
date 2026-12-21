import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Input,
  Label,
  Skeleton,
} from "@/components/ui";
import { toast } from "sonner";
import { useMemo, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UserAvatar,
  SingleValueSelector,
  MultiValueSelector,
  DashboardPage,
} from "@/components/shared";
import axios from "axios";
import type {
  AssignZoneConflictResponse,
  CageOptions,
  LabelValueType,
  User,
  WorkerZoneRow,
  WorkersZoneOverviewResponse,
  ZoneAssignmentConflict,
  ZoneCoverageRow,
  ZoneWeekAssignment,
  ZoneWeekCoverage,
} from "@/types";

const zoneOverviewQueryKey = ["zone-assignments", "workers-overview"] as const;
const weekCoverageStatusQueryKey = [
  "zone-assignments",
  "current-week-coverage-status",
] as const;
const workersQueryKey = ["users", "workers", "zone-assign"] as const;
const cageOptionsQueryKey = ["cages", "options"] as const;

const toLocalDateInputValue = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const todayDate = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
};

const minAssignableDate = toLocalDateInputValue(todayDate());

const startOfWeekMonday = (input = new Date()) => {
  const date = new Date(input);
  date.setHours(0, 0, 0, 0);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return date;
};

const maxAssignableDate = (() => {
  const currentMonday = startOfWeekMonday(todayDate());
  const nextWeekSunday = new Date(currentMonday);
  nextWeekSunday.setDate(currentMonday.getDate() + 13);
  return toLocalDateInputValue(nextWeekSunday);
})();

const assignmentSchema = z
  .object({
    workerIds: z
      .array(z.string())
      .min(1, "Wybierz co najmniej jednego pracownika."),
    zone: z
      .string()
      .trim()
      .regex(/^[A-Za-z]$/, "Strefa musi być jedną literą (np. A, B, C).")
      .transform((value) => value.toUpperCase()),
    dateFrom: z.string().min(1, "Podaj datę początkową."),
    dateTo: z.string().min(1, "Podaj datę końcową."),
  })
  .refine((data) => data.dateFrom <= data.dateTo, {
    message: "Data początkowa nie może być późniejsza niż końcowa.",
    path: ["dateTo"],
  })
  .refine((data) => data.dateFrom >= minAssignableDate, {
    message: "Nie można przypisywać stref do dni z przeszłości.",
    path: ["dateFrom"],
  })
  .refine((data) => data.dateTo >= minAssignableDate, {
    message: "Nie można przypisywać stref do dni z przeszłości.",
    path: ["dateTo"],
  })
  .refine((data) => data.dateFrom <= maxAssignableDate, {
    message:
      "Można przypisywać strefy maksymalnie do końca przyszłego tygodnia.",
    path: ["dateFrom"],
  })
  .refine((data) => data.dateTo <= maxAssignableDate, {
    message:
      "Można przypisywać strefy maksymalnie do końca przyszłego tygodnia.",
    path: ["dateTo"],
  })
  .refine(
    (data) => {
      const from = new Date(`${data.dateFrom}T00:00:00`);
      const to = new Date(`${data.dateTo}T00:00:00`);
      if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
        return true;
      }
      const dayCount =
        Math.floor((to.getTime() - from.getTime()) / 86_400_000) + 1;
      return dayCount <= 31;
    },
    {
      message: "Zakres może obejmować maksymalnie 31 dni.",
      path: ["dateTo"],
    },
  );

type AssignmentFormInput = z.input<typeof assignmentSchema>;
type AssignmentFormData = z.output<typeof assignmentSchema>;

const clampToTodayOrLater = (date: Date) => {
  const minDate = todayDate();
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value < minDate ? minDate : value;
};

const formatZoneList = (zones: ZoneWeekAssignment[]) =>
  zones.length === 0 ? "Brak przypisania" : zones.map((item) => item.label).join(", ");

const WeekLine = ({
  title,
  label,
  value,
  emphasize = false,
  alert = false,
}: {
  title: string;
  label: string;
  value: string;
  emphasize?: boolean;
  alert?: boolean;
}) => (
  <div className="flex flex-col gap-1 border-t border-gray-100 pt-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
    <div>
      <p className={`text-sm font-medium ${emphasize ? "text-green-900" : "text-gray-700"}`}>
        {title}
      </p>
      <p className="text-xs text-gray-500">{label}</p>
    </div>
    <p
      className={`text-sm sm:max-w-[60%] sm:text-right ${
        alert ? "font-medium text-red-700" : "font-medium"
      }`}
    >
      {value}
    </p>
  </div>
);

const coverageSummary = (coverage: ZoneWeekCoverage) => {
  if (coverage.workers.length === 0) return "Nie przypisano nikogo";
  const workers = coverage.workers.map((worker) => worker.label).join(", ");
  if (coverage.uncoveredDates.length === 0) return workers;
  return `${workers}. Brak: ${coverage.uncoveredLabel}`;
};

const ZoneBoard = ({
  zones,
  weeks,
}: {
  zones: ZoneCoverageRow[];
  weeks: WorkersZoneOverviewResponse["weeks"];
}) => {
  if (zones.length === 0) {
    return (
      <p className="py-4 text-center text-sm text-gray-500">
        Brak stref do wyświetlenia.
      </p>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {zones.map((zoneRow) => {
        const current = zoneRow.currentWeek;
        const needsCare =
          current.workers.length === 0 || current.uncoveredDates.length > 0;

        return (
          <article
            key={zoneRow.zone}
            className={`space-y-4 rounded-2xl border p-4 shadow-sm ${
              needsCare
                ? "border-red-200 bg-red-50"
                : "border-green-300 bg-green-50"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-gray-500">
                  {weeks.current.label}
                </p>
                <h3 className="text-2xl font-bold text-green-900">
                  Strefa {zoneRow.zone}
                </h3>
              </div>
              <span
                className={`rounded-2xl px-3 py-1 text-xs font-medium ${
                  needsCare
                    ? "border border-red-300 bg-white text-red-800"
                    : "border border-green-300 bg-white text-green-800"
                }`}
              >
                {needsCare ? "Wymaga opieki" : "Obsłużona"}
              </span>
            </div>

            <div className="space-y-1">
              {current.workers.length > 0 ? (
                current.workers.map((worker) => (
                  <p key={worker.id} className="text-sm font-medium">
                    {worker.label}
                  </p>
                ))
              ) : (
                <p className="text-sm font-medium text-red-700">
                  Nie przypisano nikogo
                </p>
              )}
              {current.uncoveredDates.length > 0 && (
                <p className="text-sm font-medium text-red-700">
                  Brak opieki: {current.uncoveredLabel}
                </p>
              )}
            </div>

            <div className="space-y-3">
              <WeekLine
                title="Przyszły tydzień"
                label={weeks.next.label}
                value={coverageSummary(zoneRow.nextWeek)}
              />
              <WeekLine
                title="Poprzedni tydzień"
                label={weeks.previous.label}
                value={coverageSummary(zoneRow.previousWeek)}
              />
              <WeekLine
                title="2 tygodnie temu"
                label={weeks.twoWeeksAgo.label}
                value={coverageSummary(zoneRow.twoWeeksAgo)}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
};

const WorkerBoard = ({
  workers,
  weeks,
}: {
  workers: WorkerZoneRow[];
  weeks: WorkersZoneOverviewResponse["weeks"];
}) => {
  if (workers.length === 0) {
    return (
      <p className="py-4 text-center text-sm text-gray-500">
        Brak pracowników do wyświetlenia.
      </p>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {workers.map((worker) => (
        <article
          key={worker.id}
          className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
        >
          <div className="flex items-center gap-x-3">
            <UserAvatar src={worker.imageUrl} alt={worker.fullName} />
            <div>
              <p className="font-medium">{worker.fullName}</p>
              <p className="text-xs text-gray-500">{weeks.current.label}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-green-50 px-4 py-3">
            <p className="text-xs font-medium text-green-800">Aktualny tydzień</p>
            <p className="mt-1 text-sm font-medium text-green-900">
              {formatZoneList(worker.currentWeekZones)}
            </p>
          </div>

          <div className="space-y-3">
            <WeekLine
              title="Przyszły tydzień"
              label={weeks.next.label}
              value={formatZoneList(worker.nextWeekZones)}
            />
            <WeekLine
              title="Poprzedni tydzień"
              label={weeks.previous.label}
              value={formatZoneList(worker.previousWeekZones)}
            />
            <WeekLine
              title="2 tygodnie temu"
              label={weeks.twoWeeksAgo.label}
              value={formatZoneList(worker.twoWeeksAgoZones)}
            />
          </div>
        </article>
      ))}
    </div>
  );
};
const getWorkers = async () => {
  const res = await axios.get<User[]>("/api/users/workers", {
    withCredentials: true,
  });
  return res.data;
};

const getCageOptions = async () => {
  const res = await axios.get<CageOptions>("/api/cages/options", {
    withCredentials: true,
  });
  return res.data;
};

const getWorkersZoneOverview = async () => {
  const res = await axios.get<WorkersZoneOverviewResponse>(
    "/api/zone-assignments/workers-overview",
    { withCredentials: true },
  );
  return res.data;
};

const assignZoneRange = async ({
  data,
  confirm = false,
}: {
  data: AssignmentFormData;
  confirm?: boolean;
}) => {
  const res = await axios.post(
    "/api/zone-assignments",
    {
      workerIds: data.workerIds.map((id) => Number(id)),
      zone: data.zone,
      dateFrom: data.dateFrom,
      dateTo: data.dateTo,
      confirm,
    },
    {
      withCredentials: true,
      validateStatus: (status) =>
        (status >= 200 && status < 300) || status === 409,
    },
  );

  if (res.status === 409) {
    return {
      type: "conflict" as const,
      ...(res.data as AssignZoneConflictResponse),
    };
  }

  return {
    type: "success" as const,
    ...(res.data as { msg: string }),
  };
};

const WorkWeekPage = () => {
  const queryClient = useQueryClient();
  const [pendingAssignment, setPendingAssignment] =
    useState<AssignmentFormData | null>(null);
  const [conflicts, setConflicts] = useState<ZoneAssignmentConflict[]>([]);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const weekStart = startOfWeekMonday();
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const defaultDateFrom = toLocalDateInputValue(clampToTodayOrLater(weekStart));
  const defaultDateTo = toLocalDateInputValue(clampToTodayOrLater(weekEnd));
  const minDate = minAssignableDate;
  const maxDate = maxAssignableDate;

  const { data: workers = [] } = useQuery({
    queryKey: workersQueryKey,
    queryFn: getWorkers,
  });

  const { data: cageOptions } = useQuery({
    queryKey: cageOptionsQueryKey,
    queryFn: getCageOptions,
  });

  const {
    data: overview,
    isLoading: isOverviewLoading,
    isError: isOverviewError,
    isFetching: isOverviewFetching,
  } = useQuery({
    queryKey: zoneOverviewQueryKey,
    queryFn: getWorkersZoneOverview,
    staleTime: 0,
  });

  const workerOptions: LabelValueType[] = useMemo(
    () =>
      workers
        .filter((worker) => worker.role === "PRACOWNIK")
        .map((worker) => ({
          label: worker.fullName,
          value: String(worker.id),
        })),
    [workers],
  );

  const zoneItems = useMemo(() => {
    const zones = cageOptions?.zones ?? [];
    return zones.length > 0 ? zones : ["A", "B", "C", "D"];
  }, [cageOptions?.zones]);

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<AssignmentFormInput, unknown, AssignmentFormData>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: {
      workerIds: [],
      zone: zoneItems[0] ?? "A",
      dateFrom: defaultDateFrom,
      dateTo: defaultDateTo,
    },
  });

  const assignMutation = useMutation({
    mutationFn: assignZoneRange,
    onSuccess: async (result) => {
      if (result.type === "conflict") {
        setConflicts(result.conflicts);
        setIsConfirmOpen(true);
        return;
      }

      toast.success(result.msg);
      setPendingAssignment(null);
      setConflicts([]);
      setIsConfirmOpen(false);
      await queryClient.invalidateQueries({ queryKey: zoneOverviewQueryKey });
      await queryClient.invalidateQueries({
        queryKey: weekCoverageStatusQueryKey,
      });
      await queryClient.refetchQueries({ queryKey: zoneOverviewQueryKey });
      reset({
        workerIds: [],
        zone: zoneItems[0] ?? "A",
        dateFrom: defaultDateFrom,
        dateTo: defaultDateTo,
      });
    },
    onError: (err) => {
      const message =
        axios.isAxiosError(err) && err.response?.data?.msg
          ? String(err.response.data.msg)
          : "Nie udało się przypisać strefy.";
      toast.error(message);
    },
  });

  const onSubmit = (data: AssignmentFormData) => {
    setPendingAssignment(data);
    assignMutation.mutate({ data, confirm: false });
  };

  const handleConfirmOverwrite = () => {
    if (!pendingAssignment) return;
    const data = pendingAssignment;
    assignMutation.mutate({ data, confirm: true });
  };

  return (
    <>
      <DashboardPage
        title="Zarządzaj tygodniem pracy"
        description="Przypisz pracownikowi opiekę nad wybraną strefą w podanym zakresie dat."
      >
        <section id="assign" className="space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-green-900 md:text-3xl">
              Nowe przypisanie
            </h2>
            <p className="text-sm leading-6 font-medium md:text-base md:leading-7">
              Wybierz jednego lub wielu pracowników, strefę oraz zakres dni.
              Pracownik może mieć kilka różnych stref. Tygodnie są niezależne.
              <br />
              Ponowne przypisanie tej samej strefy w tym samym tygodniu wymaga
              potwierdzenia i nadpisuje jej zakres tylko w tym tygodniu.
            </p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <Label required>Pracownicy</Label>
              <Controller
                name="workerIds"
                control={control}
                render={({ field }) => (
                  <MultiValueSelector
                    items={workerOptions}
                    placeholder="Wybierz pracowników"
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                )}
              />
              {errors.workerIds && (
                <p className="text-xs font-medium text-red-600 lg:text-sm">
                  {errors.workerIds.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label required>Strefa</Label>
              <Controller
                name="zone"
                control={control}
                render={({ field }) => (
                  <SingleValueSelector
                    items={zoneItems}
                    placeholder="Wybierz strefę"
                    value={field.value}
                    onValueChange={(value) =>
                      field.onChange(value?.toUpperCase() ?? "A")
                    }
                    className={errors.zone ? "bg-red-600/20" : undefined}
                    aria-invalid={Boolean(errors.zone)}
                  />
                )}
              />
              {errors.zone && (
                <p className="text-xs font-medium text-red-600 lg:text-sm">
                  {errors.zone.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="dateFrom" required>
                Od
              </Label>
              <Input
                id="dateFrom"
                type="date"
                min={minDate}
                max={maxDate}
                {...register("dateFrom")}
                className={errors.dateFrom ? "bg-red-600/20" : undefined}
                aria-invalid={Boolean(errors.dateFrom)}
              />
              {errors.dateFrom && (
                <p className="text-xs font-medium text-red-600 lg:text-sm">
                  {errors.dateFrom.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="dateTo" required>
                Do
              </Label>
              <Input
                id="dateTo"
                type="date"
                min={minDate}
                max={maxDate}
                {...register("dateTo")}
                className={errors.dateTo ? "bg-red-600/20" : undefined}
                aria-invalid={Boolean(errors.dateTo)}
              />
              {errors.dateTo && (
                <p className="text-xs font-medium text-red-600 lg:text-sm">
                  {errors.dateTo.message}
                </p>
              )}
            </div>

            </div>

            <Button
              type="submit"
              variant="success"
              disabled={assignMutation.isPending}
              className="w-full sm:w-auto"
            >
              {assignMutation.isPending ? "Zapisywanie..." : "Przypisz strefę"}
            </Button>
          </form>
        </section>

        <section id="zones-overview" className="space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-green-900 md:text-3xl">
              Aktualny tydzień
            </h2>
            <p className="text-sm leading-6 font-medium md:text-base md:leading-7">
              Każda strefa pokazuje, kto sprawuje opiekę w tym tygodniu. Czerwona
              karta oznacza brak przypisania albo dni bez opiekuna.
            </p>
          </div>

          {isOverviewLoading && <LoadingOverview />}
          {isOverviewError && (
            <p className="text-sm font-medium text-red-600">
              Nie udało się pobrać pokrycia stref.
            </p>
          )}

          {!isOverviewLoading && !isOverviewError && overview && (
            <div className={isOverviewFetching ? "opacity-60" : undefined}>
              <ZoneBoard zones={overview.zones ?? []} weeks={overview.weeks} />
            </div>
          )}
        </section>

        <section id="overview" className="space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-green-900 md:text-3xl">
              Przypisania pracowników
            </h2>
            <p className="text-sm leading-6 font-medium md:text-base md:leading-7">
              Przy każdym pracowniku widać strefy z aktualnego tygodnia oraz
              podsumowanie tygodnia przyszłego i dwóch poprzednich.
            </p>
          </div>

          {isOverviewLoading && <LoadingOverview />}
          {isOverviewError && (
            <p className="text-sm font-medium text-red-600">
              Nie udało się pobrać przypisań stref.
            </p>
          )}

          {!isOverviewLoading && !isOverviewError && overview && (
            <div className={isOverviewFetching ? "opacity-60" : undefined}>
              <WorkerBoard workers={overview.workers} weeks={overview.weeks} />
            </div>
          )}
        </section>
      </DashboardPage>

      <AlertDialog
        open={isConfirmOpen}
        onOpenChange={(open) => {
          setIsConfirmOpen(open);
          if (!open) {
            setConflicts([]);
            setPendingAssignment(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Czy na pewno chcesz nadpisać przypisania?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-muted-foreground space-y-3 text-sm">
                <p>
                  Wybrani pracownicy mają już przypisaną tę strefę w wybranym
                  tygodniu. Po potwierdzeniu jej zakres dat w tym tygodniu
                  zostanie nadpisany:
                </p>
                <ul className="text-foreground list-disc space-y-1 pl-5">
                  {conflicts.map((conflict) => (
                    <li key={conflict.workerId}>
                      <span className="font-medium">{conflict.fullName}:</span>{" "}
                      {conflict.currentLabel} → {conflict.newLabel}
                    </li>
                  ))}
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmOverwrite}
              className="cursor-pointer"
              disabled={assignMutation.isPending}
            >
              {assignMutation.isPending ? "Zapisywanie..." : "Tak, nadpisz"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

const LoadingOverview = () => (
  <div className="space-y-3">
    {Array.from({ length: 5 }).map((_, index) => (
      <Skeleton key={index} className="h-14 w-full rounded-2xl" />
    ))}
  </div>
);

export default WorkWeekPage;
