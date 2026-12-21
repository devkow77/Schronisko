import { toast } from "sonner";
import { useNavigate } from "react-router";
import { useEffect, useMemo, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Input, Label } from "@/components/ui";
import axios from "axios";
import { SingleValueSelector, DashboardPage } from "@/components/shared";
import type { CageOptions } from "@/types";
import { cn } from "@/lib/utils";

const cageSchema = z.object({
  zone: z
    .string()
    .trim()
    .regex(/^[A-Za-z]$/, "Strefa musi być jedną literą (np. A, B, C).")
    .transform((value) => value.toUpperCase()),
  number: z.coerce
    .number({ message: "Numer klatki jest wymagany." })
    .int("Numer klatki musi być liczbą całkowitą.")
    .min(1, "Numer klatki musi być co najmniej 1.")
    .max(99, "Numer klatki może mieć maksymalnie 2 cyfry."),
});

type CageFormInput = z.input<typeof cageSchema>;
type CageFormData = z.output<typeof cageSchema>;

const ALL_ZONES = Array.from({ length: 26 }, (_, index) =>
  String.fromCharCode(65 + index),
);

const formatCageNumber = (value: number) => String(value).padStart(2, "0");

const formatCageCount = (count: number) => {
  if (count === 1) return "1 klatka";
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} klatki`;
  }
  return `${count} klatek`;
};

const formatNumberRanges = (numbers: number[]) => {
  if (numbers.length === 0) return "brak";

  const sorted = [...numbers].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i <= sorted.length; i++) {
    const current = sorted[i];
    if (current === prev + 1) {
      prev = current;
      continue;
    }

    ranges.push(
      start === prev
        ? formatCageNumber(start)
        : `${formatCageNumber(start)}–${formatCageNumber(prev)}`,
    );
    start = current;
    prev = current;
  }

  return ranges.join(", ");
};

const getNextFreeNumber = (numbers: number[]) => {
  const taken = new Set(numbers);
  for (let i = 1; i <= 99; i++) {
    if (!taken.has(i)) return i;
  }
  return null;
};

const getCageOptions = async () => {
  const res = await axios.get<CageOptions>("/api/cages/options", {
    withCredentials: true,
  });
  return res.data;
};

const AddCagePage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: cageOptions } = useQuery({
    queryKey: ["cages", "options"],
    queryFn: getCageOptions,
  });

  const existingZones = useMemo(
    () => cageOptions?.zones ?? [],
    [cageOptions?.zones],
  );

  const zoneItems = useMemo(() => {
    const zones = new Set([...ALL_ZONES, ...existingZones]);
    return [...zones].sort();
  }, [existingZones]);

  const {
    register,
    handleSubmit,
    control,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CageFormInput, unknown, CageFormData>({
    resolver: zodResolver(cageSchema),
    defaultValues: {
      zone: "A",
      number: 1,
    },
  });

  const selectedZone = (watch("zone") ?? "A").toString().toUpperCase();
  const selectedZoneNumbers = cageOptions?.byZone?.[selectedZone] ?? [];
  const nextFreeNumber = getNextFreeNumber(selectedZoneNumbers);
  const didPrefillNumber = useRef(false);

  const applyZone = (zone: string) => {
    const normalized = zone.toUpperCase();
    setValue("zone", normalized, { shouldValidate: true });
    const nextNumber = getNextFreeNumber(cageOptions?.byZone?.[normalized] ?? []);
    if (nextNumber !== null) {
      setValue("number", nextNumber, { shouldValidate: true });
    }
  };

  useEffect(() => {
    if (!cageOptions || didPrefillNumber.current) return;
    didPrefillNumber.current = true;
    const nextNumber = getNextFreeNumber(cageOptions.byZone?.A ?? []);
    if (nextNumber !== null) {
      setValue("number", nextNumber);
    }
  }, [cageOptions, setValue]);

  const onSubmit = async (data: CageFormData) => {
    try {
      await axios.post("/api/cages", data, { withCredentials: true });
      void queryClient.invalidateQueries({ queryKey: ["cages", "options"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-cages"] });
      toast.success("Pomyślnie dodano klatkę!");
      navigate("/admin/klatki");
    } catch (err) {
      console.error(err);
      const message =
        axios.isAxiosError(err) && err.response?.data?.msg
          ? String(err.response.data.msg)
          : "Nie udało się dodać klatki.";
      toast.error(message);
    }
  };

  return (
    <DashboardPage
      title="Dodaj klatkę"
      description="Wprowadź strefę i numer nowej klatki poniżej. Pamiętaj, aby zapisać po zakończeniu."
      showNavbar={false}
    >
      {cageOptions?.byZone && Object.keys(cageOptions.byZone).length > 0 && (
        <section className="space-y-4">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-green-900 md:text-3xl">
              Istniejące klatki
            </h2>
            <p className="text-sm leading-6 font-medium md:text-base md:leading-7">
              Wybierz strefę, aby zobaczyć zajęte numery i uzupełnić formularz.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(cageOptions.byZone).map(([zone, numbers]) => {
              const isSelected = selectedZone === zone;
              const nextNumber = getNextFreeNumber(numbers);

              return (
                <button
                  key={zone}
                  type="button"
                  onClick={() => applyZone(zone)}
                  className={cn(
                    "cursor-pointer space-y-3 rounded-2xl border bg-white p-4 text-left shadow-sm transition-colors",
                    isSelected
                      ? "border-green-300 bg-green-100"
                      : "border-gray-200 hover:border-green-300 hover:bg-green-50",
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium whitespace-nowrap text-gray-500 md:text-sm">
                      Strefa {zone}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-2xl px-3 py-1 text-xs font-medium whitespace-nowrap",
                        isSelected
                          ? "border border-green-300 bg-white text-green-800"
                          : "border border-gray-200 bg-slate-50 text-gray-600",
                      )}
                    >
                      {formatCageCount(numbers.length)}
                    </span>
                  </div>
                  <p className="text-2xl font-bold text-green-900 md:text-3xl">
                    {zone}
                  </p>
                  <p className="text-xs leading-5 text-gray-500">
                    Numery: {formatNumberRanges(numbers)}
                  </p>
                  <p className="text-xs leading-5 font-medium text-green-800">
                    {nextNumber !== null
                      ? `Wolny numer: ${formatCageNumber(nextNumber)}`
                      : "Brak wolnych numerów"}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
                  onValueChange={(value) => applyZone(value ?? "A")}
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
            <Label htmlFor="number" required>
              Numer klatki
            </Label>
            <Input
              id="number"
              type="number"
              min={1}
              max={99}
              placeholder="np. 21"
              {...register("number")}
              className={errors.number ? "bg-red-600/20" : ""}
              aria-invalid={Boolean(errors.number)}
            />
            {errors.number && (
              <p className="text-xs font-medium text-red-600 lg:text-sm">
                {errors.number.message}
              </p>
            )}
          </div>
        </div>

        <p className="text-sm leading-6 font-medium md:text-base md:leading-7">
          {selectedZoneNumbers.length > 0 ? (
            <>
              W strefie {selectedZone} są już numery:{" "}
              {formatNumberRanges(selectedZoneNumbers)}.
              {nextFreeNumber !== null && (
                <>
                  {" "}
                  Najniższy wolny numer: {formatCageNumber(nextFreeNumber)}.
                </>
              )}
            </>
          ) : (
            <>
              Strefa {selectedZone} nie ma jeszcze żadnych klatek — możesz
              zacząć od numeru 01.
            </>
          )}
        </p>

        <Button
          type="submit"
          variant="success"
          disabled={isSubmitting}
          className="w-full lg:w-auto"
        >
          {isSubmitting ? "Dodawanie..." : "Dodaj klatkę"}
        </Button>
      </form>
    </DashboardPage>
  );
};

export default AddCagePage;
