import { fillFields } from "@handijitcom/app-kit";
import { useEngine } from "@handijitcom/app-kit/program-react";
import type { ProgramRecordDialogProps } from "@handijitcom/app-kit/program-react";
import { SuggestField } from "@handijitcom/app-kit/react";
import type { SuggestOption } from "@handijitcom/app-kit/react";
import { formatPhone } from "@handijitcom/tr";
import { Input } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useEffect, useState } from "react";

import type { AccountRow } from "../answers";
import type { Page } from "../kit";

type Slot = Parameters<
  NonNullable<ProgramRecordDialogProps["renderField"]>[string]
>[0];
type Texts = Readonly<Record<string, string>>;
/** The fields on view, each with its text and the way to write it. */
type Slots = Map<string, Pick<Slot, "onChange" | "value">>;
type Known = SuggestOption & { readonly row: AccountRow };

/** How many are offered under the field. */
const MOST = 8;
const textIn = (value: unknown): string =>
  typeof value === "string" ? value : "";
const phoneIn = ({ phone }: AccountRow): string =>
  phone === null ? "" : (formatPhone(phone) ?? phone);

const NAMES: readonly string[] = ["company_name", "person_name"];
/** What a customer writes into the form of a new lead; the name goes where it was looked for. */
const leadOf = (row: AccountRow, field: string): Texts => ({
  [NAMES.includes(field)
    ? field
    : row.kind === "person"
      ? "person_name"
      : "company_name"]: row.name,
  phone: phoneIn(row),
  email: row.email ?? "",
});

const KnownField = ({
  onKnown,
  slot,
  slots,
}: {
  readonly slot: Slot;
  readonly slots: Slots;
  readonly onKnown: (row: AccountRow, field: string) => void;
}): ReactElement => {
  const { call } = useEngine();
  const { control, field, label, name, onChange, value } = slot;
  useEffect(() => {
    slots.set(name, { onChange, value });
    return () => {
      slots.delete(name);
    };
  });
  // An address is not looked for; it is only written by a pick.
  if (field.kind === "email")
    return (
      <Input
        {...control}
        name={name}
        type="email"
        autoComplete="off"
        value={textIn(value)}
        onChange={({ target }) => onChange(target.value)}
      />
    );
  return (
    <SuggestField<Known>
      {...control}
      label={label}
      type={field.kind === "phone" ? "tel" : "text"}
      value={textIn(value)}
      onChange={(text) => onChange(text)}
      search={async (search) =>
        (
          await call<Page<AccountRow>>("party.account:list", {
            ...(search.trim() === "" ? {} : { search: search.trim() }),
            limit: MOST,
          })
        ).rows.map((row) => ({
          value: row.id,
          label: row.name,
          description: [phoneIn(row), row.city, row.owner_name]
            .filter(Boolean)
            .join(" · "),
          row,
        }))
      }
      onPick={({ row }) => onKnown(row, name)}
    />
  );
};

/**
 * The name, phone and address of a new record's form, looked for among the customers as they are
 * typed. One picked goes to `onPick`, or fills the form of a lead, never over what was typed.
 */
const useKnownFields = (
  onPick?: (account: string) => void
): NonNullable<ProgramRecordDialogProps["renderField"]> => {
  const [slots] = useState<Slots>(() => new Map());
  const [filled, setFilled] = useState<Texts>({});
  const known = (row: AccountRow, field: string): void => {
    if (onPick !== undefined) {
      onPick(row.id);
      return;
    }
    const texts: Texts = Object.fromEntries(
      [...slots].map(([key, { value }]) => [key, textIn(value)])
    );
    const next = fillFields(texts, leadOf(row, field), {
      filled,
      field,
    });
    setFilled(next.filled as Texts);
    for (const [key, text] of Object.entries(next.values))
      if (text !== texts[key]) slots.get(key)?.onChange(text);
  };
  const draw = (slot: Slot): ReactElement => (
    <KnownField slot={slot} slots={slots} onKnown={known} />
  );
  return {
    company_name: draw,
    person_name: draw,
    name: draw,
    phone: draw,
    email: draw,
  };
};

export { useKnownFields };
