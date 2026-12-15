import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxList,
  ComboboxItem,
} from "@/components/ui";
import type { LabelValueType } from "@/types";

type SelectorProps = {
  items: string[] | LabelValueType[];
  placeholder: string;
  value: string | null;
  onValueChange: (v: string | null) => void;
  className?: string;
  "aria-invalid"?: boolean;
};

const toOptions = (items: string[] | LabelValueType[]): LabelValueType[] =>
  items.map((item) =>
    typeof item === "string" ? { label: item, value: item } : item,
  );

const SingleValueSelector = ({
  items,
  placeholder,
  value,
  onValueChange,
  className,
  "aria-invalid": ariaInvalid,
}: SelectorProps) => {
  const options = toOptions(items);

  const itemToStringLabel = (itemValue: string | null) => {
    const candidate = itemValue as string | LabelValueType | null;
    if (candidate && typeof candidate === "object" && "label" in candidate) {
      return candidate.label;
    }

    const key = candidate == null ? "" : String(candidate);
    return options.find((option) => option.value === key)?.label ?? key;
  };

  return (
    <Combobox
      items={options}
      value={value}
      onValueChange={(val) => {
        if (typeof val === "string" || val == null) onValueChange(val);
      }}
      itemToStringLabel={itemToStringLabel}
    >
      <ComboboxChips className={className} aria-invalid={ariaInvalid}>
        <ComboboxChipsInput placeholder={placeholder} />
      </ComboboxChips>
      <ComboboxContent>
        <ComboboxEmpty>Brak dostępnych opcji</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item.value} value={item.value}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
};

export default SingleValueSelector;
