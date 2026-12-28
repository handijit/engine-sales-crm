import {
  ProgramRecordDialog,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import type { ProgramRecordDialogProps } from "@handijitcom/app-kit/program-react";
import type { ReactElement } from "react";
import { useState } from "react";

import { PeopleTicks, RecordPick, WORKING } from "../fields";
import type { Named, Page } from "../kit";

const textOf = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/** The only one who works here, whose every new record is; null: there are more, or nobody yet. */
const useOnlyOne = (
  isAsked: boolean
): { readonly isKnown: boolean; readonly id: string | null } => {
  const { call } = useEngine();
  const staff = useLoad(
    async () =>
      isAsked
        ? await call<Page<Named>>("staff.employee:list", {
            filters: WORKING,
            limit: 2,
          })
        : null,
    [isAsked]
  );
  const rows = staff.data?.rows ?? [];
  return {
    isKnown: !isAsked || staff.data !== null || staff.error !== null,
    id: rows.length === 1 ? (rows[0] as Named).id : null,
  };
};

/**
 * A record's form with this engine's choices: a customer or a person of the staff is written
 * without leaving it, the people are those of the customer chosen in it, and a new record is the
 * only worker's unless it is given to another.
 */
const RecordDialog = (
  dialog: ProgramRecordDialogProps
): ReactElement | null => {
  const isNew = dialog.row === undefined || dialog.row === null;
  const only = useOnlyOne(
    isNew &&
      dialog.fields?.includes("owner") === true &&
      textOf(dialog.initial?.["owner"]) === null
  );
  if (!only.isKnown) return null;
  return (
    <Dialog
      {...dialog}
      {...(isNew && only.id !== null
        ? { initial: { ...dialog.initial, owner: only.id } }
        : {})}
    />
  );
};

const Dialog = ({
  renderField,
  ...dialog
}: ProgramRecordDialogProps): ReactElement => {
  const [account, setAccount] = useState(
    textOf(dialog.row?.["account"]) ?? textOf(dialog.initial?.["account"])
  );
  return (
    <ProgramRecordDialog
      {...dialog}
      renderField={{
        account: ({ control, field, label, onChange, value }) => (
          <RecordPick
            control={control}
            label={label}
            record="party.account"
            value={textOf(value)}
            isClearable={field.required !== true}
            onChange={(id) => {
              setAccount(id);
              onChange(id);
            }}
          />
        ),
        owner: ({ control, field, label, onChange, value }) => (
          <RecordPick
            control={control}
            label={label}
            record="staff.employee"
            filters={WORKING}
            value={textOf(value)}
            isClearable={field.required !== true}
            onChange={onChange}
          />
        ),
        contact: ({ control, label, onChange, value }) => (
          <RecordPick
            control={control}
            label={label}
            record="party.contact-person"
            value={textOf(value)}
            isClearable
            onChange={onChange}
            {...(account === null ? {} : { filters: { account: [account] } })}
          />
        ),
        ...(dialog.record === "opportunity"
          ? {
              people: ({ onChange, value }) => (
                <PeopleTicks
                  account={account}
                  value={(value ?? []) as readonly string[]}
                  onChange={onChange}
                />
              ),
            }
          : {}),
        ...renderField,
      }}
    />
  );
};

export { RecordDialog };
