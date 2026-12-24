import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import {
  Checkbox,
  Combobox,
  DateField,
  Field,
  FormGridItem,
  Input,
  MoneyInput,
  RadioCard,
  Select,
  Textarea,
} from "@handijitcom/ui";
import type { FieldChildProps, FormGridSpan } from "@handijitcom/ui";
import type { ReactElement, ReactNode } from "react";
import { useState } from "react";

import type { PersonRow } from "./answers";
import { useNamed } from "./kit";
import type { Named, Page } from "./kit";

type Shared = {
  readonly label: string;
  readonly error?: string | undefined;
  readonly hint?: string;
  readonly isRequired?: boolean;
  readonly span?: FormGridSpan;
};
type Valued<Value> = Shared & {
  readonly value: Value;
  readonly onChange: (value: Value) => void;
};

/** A field of a dialog's or a wizard's form: its label, its control, what is wrong with it. */
const Entry = ({
  children,
  error,
  hint,
  isRequired = false,
  label,
  span = 12,
}: Shared & {
  readonly children: (control: FieldChildProps) => ReactNode;
}): ReactElement => (
  <FormGridItem span={span}>
    <Field
      label={label}
      isRequired={isRequired}
      {...(error === undefined ? {} : { error })}
      {...(hint === undefined ? {} : { hint })}
    >
      {children}
    </Field>
  </FormGridItem>
);

const TextField = ({
  maxLength = 300,
  onChange,
  value,
  ...shared
}: Valued<string> & { readonly maxLength?: number }): ReactElement => (
  <Entry {...shared}>
    {(control) => (
      <Input
        {...control}
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    )}
  </Entry>
);

const LongTextField = ({
  onChange,
  value,
  ...shared
}: Valued<string>): ReactElement => (
  <Entry {...shared}>
    {(control) => (
      <Textarea
        {...control}
        rows={3}
        maxLength={2000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    )}
  </Entry>
);

const DayField = ({
  max,
  min,
  onChange,
  type = "date",
  value,
  ...shared
}: Valued<string> & {
  readonly type?: "date" | "datetime-local" | "time";
  readonly min?: string;
  readonly max?: string;
}): ReactElement => (
  <Entry {...shared}>
    {(control) => (
      <DateField
        {...control}
        type={type}
        value={value}
        {...(min === undefined ? {} : { min })}
        {...(max === undefined ? {} : { max })}
        onChange={(event) => onChange(event.target.value)}
      />
    )}
  </Entry>
);

const MoneyField = ({
  onChange,
  value,
  ...shared
}: Valued<number | null>): ReactElement => (
  <Entry {...shared}>
    {(control) => (
      <MoneyInput
        {...control}
        minorDigits={2}
        currency="TL"
        value={value}
        onChange={onChange}
      />
    )}
  </Entry>
);

type Option<Value extends string = string> = {
  readonly value: Value;
  readonly label: string;
};
const ChoiceField = <Value extends string>({
  onChange,
  options,
  placeholder = "Seçin",
  value,
  ...shared
}: Shared & {
  readonly value: Value | null;
  readonly onChange: (value: Value) => void;
  readonly options: readonly Option<Value>[];
  readonly placeholder?: string;
}): ReactElement => (
  <Entry {...shared}>
    {(control) => (
      <Select<Value>
        {...control}
        label={shared.label}
        placeholder={placeholder}
        options={[...options]}
        value={value}
        onChange={onChange}
      />
    )}
  </Entry>
);

/** One of a few, each on a card with a line under its name. */
const Choices = ({
  error,
  label,
  name,
  onChange,
  options,
  value,
}: {
  readonly label: string;
  /** The group's name in the form. */
  readonly name: string;
  readonly error?: string | undefined;
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly options: readonly (Option & { readonly hint: string })[];
}): ReactElement => (
  <Entry label={label} error={error}>
    {({ id, ...aria }) => (
      <div
        {...aria}
        id={id}
        className="crm-choices"
        role="radiogroup"
        aria-label={label}
      >
        {options.map((option) => (
          <RadioCard
            key={option.value}
            name={name}
            value={option.value}
            isSelected={value === option.value}
            onChange={() => onChange(option.value)}
          >
            <strong>{option.label}</strong>
            <span className="crm-hint">{option.hint}</span>
          </RadioCard>
        ))}
      </div>
    )}
  </Entry>
);

type FoundRow = Named & {
  readonly phone?: string | null;
  readonly title?: string | null;
  readonly account_name?: string | null;
};

/** A record picked by typing its name; whom it belongs to stands under it. */
const RecordPick = ({
  control,
  filters,
  isClearable = false,
  label,
  onChange,
  record,
  value,
}: {
  readonly control: FieldChildProps;
  readonly label: string;
  /** The record's channels' base ("party.account"). */
  readonly record: string;
  readonly filters?: Readonly<Record<string, unknown>>;
  readonly value: string | null;
  readonly onChange: (id: string | null, row: FoundRow | null) => void;
  readonly isClearable?: boolean;
}): ReactElement => {
  const { call } = useEngine();
  // The box itself waits for the typing to pause.
  const [search, setSearch] = useState("");
  const found = useLoad(
    () =>
      call<Page<FoundRow>>(`${record}:list`, {
        ...(search === "" ? {} : { search }),
        ...(filters === undefined ? {} : { filters }),
        limit: 20,
      }),
    [record, search, JSON.stringify(filters)]
  );
  const rows = found.data?.rows ?? [];
  // The one chosen may not be among those found.
  const isListed = value === null || rows.some(({ id }) => id === value);
  const chosen = useLoad(
    async () =>
      isListed ? null : await call<FoundRow | null>(`${record}:get`, value),
    [record, value, isListed]
  );
  const optionOf = (row: FoundRow) => {
    const description = [row.title, row.account_name].filter(Boolean);
    return {
      value: row.id,
      label: row.name,
      ...(description.length === 0
        ? {}
        : { description: description.join(" · ") }),
    };
  };
  const { id, ...aria } = control;
  return (
    <Combobox<string>
      {...aria}
      id={id}
      label={label}
      options={[
        ...(isListed || chosen.data === null ? [] : [optionOf(chosen.data)]),
        ...rows.map(optionOf),
      ]}
      value={value}
      onChange={(picked) =>
        onChange(picked, rows.find((row) => row.id === picked) ?? null)
      }
      onSearch={setSearch}
      isLoading={found.isLoading}
      isClearable={isClearable}
      labels={{
        placeholder: "Seçin",
        searchPlaceholder: "Yazarak arayın",
        emptyMessage: "Bulunamadı.",
        clearLabel: "Seçimi kaldır",
      }}
    />
  );
};

const RecordField = ({
  filters,
  isClearable,
  onChange,
  record,
  value,
  ...shared
}: Shared & {
  readonly record: string;
  readonly filters?: Readonly<Record<string, unknown>>;
  readonly isClearable?: boolean;
  readonly value: string | null;
  readonly onChange: (id: string | null, row: FoundRow | null) => void;
}): ReactElement => (
  <Entry {...shared}>
    {(control) => (
      <RecordPick
        control={control}
        label={shared.label}
        record={record}
        value={value}
        onChange={onChange}
        {...(filters === undefined ? {} : { filters })}
        {...(isClearable === undefined ? {} : { isClearable })}
      />
    )}
  </Entry>
);

const WORKING = { active: true } as const;

/** A customer's people, ticked (an opportunity's). */
const PeopleTicks = ({
  account,
  onChange,
  value,
}: {
  readonly account: string | null;
  readonly value: readonly string[];
  readonly onChange: (people: readonly string[]) => void;
}): ReactElement => {
  const people = useNamed<PersonRow>("party.contact-person", {
    account: [account ?? ""],
  });
  if (account === null)
    return <p className="crm-hint">Önce müşteriyi seçin.</p>;
  return (
    <div className="crm-ticks">
      {people.length === 0 && (
        <p className="crm-hint">Bu müşterinin kayıtlı yetkilisi yok.</p>
      )}
      {people.map(({ id, name, title }) => (
        <Checkbox
          key={id}
          label={title === null ? name : `${name}, ${title}`}
          checked={value.includes(id)}
          onChange={({ target }) =>
            onChange(
              target.checked
                ? [...value, id]
                : value.filter((each) => each !== id)
            )
          }
        />
      ))}
    </div>
  );
};

const EVERYBODY = "every";

/** Whose work a page shows; null is everybody's. */
const OwnerSelect = ({
  onChange,
  value,
}: {
  readonly value: string | null;
  readonly onChange: (owner: string | null) => void;
}): ReactElement => {
  const staff = useNamed("staff.employee", WORKING);
  return (
    <Select
      label="Sorumlu"
      options={[
        { value: EVERYBODY, label: "Herkes" },
        ...staff.map(({ id, name }) => ({ value: id, label: name })),
      ]}
      value={value ?? EVERYBODY}
      onChange={(picked) => onChange(picked === EVERYBODY ? null : picked)}
    />
  );
};

export type { Option };
export {
  ChoiceField,
  Choices,
  DayField,
  Entry,
  LongTextField,
  MoneyField,
  OwnerSelect,
  PeopleTicks,
  RecordField,
  RecordPick,
  TextField,
  WORKING,
};
