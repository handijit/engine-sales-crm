import { ProgramRecordDialog } from "@handijitcom/app-kit/program-react";
import type { ProgramRecordDialogProps } from "@handijitcom/app-kit/program-react";
import type { ReactElement } from "react";
import { useState } from "react";

import { PeopleTicks, RecordPick, WORKING } from "../fields";

const textOf = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/**
 * A record's form with this engine's choices: whoever works here as the person responsible, and
 * the people of the customer chosen in the same form.
 */
const RecordDialog = ({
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
