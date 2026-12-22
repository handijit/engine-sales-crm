import { formatDay } from "@handijitcom/app-kit";
import { addDays } from "@handijitcom/date";
import { ACTIVITY_KINDS } from "@handijitcom/engine-sales-crm";
import type { ActivityKind } from "@handijitcom/engine-sales-crm";
import { Checkbox, FormGridItem } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { ActivityRow } from "../answers";
import { ChoiceField, DayField, LongTextField, TextField } from "../fields";
import { nowLocal, useRun } from "../kit";
import { ActionDialog } from "./action";
import { RecordDialog } from "./record";

const NEW_FIELDS = [
  "kind",
  "due_at",
  "subject",
  "account",
  "contact",
  "owner",
  "outcome",
] as const;

/** The next whole hour of today, where a new activity starts. */
const nextHour = (): string => {
  const now = nowLocal();
  const hour = Math.min(Number(now.slice(11, 13)) + 1, 23);
  return `${now.slice(0, 10)}T${String(hour).padStart(2, "0")}:00`;
};

/** Yeni aktivite, or one that is changed; `about` is the record it is written on. */
const ActivityDialog = ({
  about = {},
  activity = null,
  onClose,
  onSaved,
}: {
  readonly activity?: ActivityRow | null;
  readonly about?: Readonly<Record<string, unknown>>;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement => {
  const isOfLead = (activity?.lead ?? about["lead"] ?? null) !== null;
  return (
    <RecordDialog
      record="activity"
      row={activity}
      title={activity === null ? "Yeni aktivite" : "Aktiviteyi değiştir"}
      fields={NEW_FIELDS.filter(
        (field) => !isOfLead || (field !== "account" && field !== "contact")
      )}
      initial={{ kind: "call", due_at: nextHour(), ...about }}
      onClose={onClose}
      onSaved={() => {
        onSaved();
        onClose();
      }}
    />
  );
};

const NEXT_KINDS = ACTIVITY_KINDS.filter(({ value }) => value !== "note");
const NEEDS_OUTCOME: ReadonlySet<ActivityKind> = new Set(["call", "visit"]);

type Finished = Pick<
  ActivityRow,
  "account_name" | "id" | "kind" | "lead_name" | "subject"
>;

/** Sonucu yaz: what came of it and, when asked, the work that follows it. */
const CompleteDialog = ({
  activity,
  onClose,
  onDone,
}: {
  readonly activity: Finished;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement => {
  const { ask } = useRun();
  const who = activity.account_name ?? activity.lead_name;
  const [outcome, setOutcome] = useState("");
  const [hasNext, setNext] = useState(false);
  const [kind, setKind] = useState<ActivityKind>("call");
  const [subject, setSubject] = useState(
    who === null ? activity.subject : `Ara: ${who}`.slice(0, 200)
  );
  const [dueAt, setDueAt] = useState(
    `${addDays(nowLocal().slice(0, 10), 7)}T10:00`
  );
  const isAsked = NEEDS_OUTCOME.has(activity.kind);
  return (
    <ActionDialog
      title="Sonucu yaz"
      description={[activity.subject, who].filter(Boolean).join(" · ")}
      submitLabel="Yapıldı"
      fields={["outcome", "next.subject", "next.dueAt"]}
      testId="complete-dialog"
      onClose={onClose}
      check={() => ({
        outcome:
          isAsked && outcome.trim() === "" ? "Sonucunu yazın." : undefined,
        "next.subject":
          hasNext && subject.trim() === "" ? "Konusunu yazın." : undefined,
        "next.dueAt":
          hasNext && dueAt === "" ? "Tarih ve saati yazın." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "activities.activity.complete",
          {
            id: activity.id,
            outcome,
            next: hasNext ? { kind, subject, dueAt } : null,
          },
          {
            done: hasNext
              ? `Yapıldı; sonraki iş ${formatDay(dueAt.slice(0, 10))} gününe yazıldı.`
              : "Yapıldı olarak yazıldı.",
            onUndone: onDone,
          }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <>
          <LongTextField
            label="Sonuç"
            isRequired={isAsked}
            error={problem("outcome")}
            value={outcome}
            onChange={setOutcome}
          />
          <FormGridItem span={12}>
            <Checkbox
              label="Sonraki işi de yaz"
              checked={hasNext}
              onChange={({ target }) => setNext(target.checked)}
            />
          </FormGridItem>
          {hasNext && (
            <>
              <ChoiceField<ActivityKind>
                label="Tür"
                span={6}
                options={NEXT_KINDS}
                value={kind}
                onChange={setKind}
              />
              <DayField
                label="Tarih ve saat"
                span={6}
                type="datetime-local"
                isRequired
                error={problem("next.dueAt")}
                value={dueAt}
                onChange={setDueAt}
              />
              <TextField
                label="Konu"
                isRequired
                maxLength={200}
                error={problem("next.subject")}
                value={subject}
                onChange={setSubject}
              />
            </>
          )}
        </>
      )}
    </ActionDialog>
  );
};

/** Zamanını değiştir. */
const MoveDialog = ({
  activity,
  onClose,
  onDone,
}: {
  readonly activity: Pick<ActivityRow, "due_at" | "id" | "subject">;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement => {
  const { ask } = useRun();
  const [dueAt, setDueAt] = useState(activity.due_at ?? nextHour());
  return (
    <ActionDialog
      title="Zamanını değiştir"
      description={activity.subject}
      submitLabel="Kaydet"
      fields={["dueAt"]}
      onClose={onClose}
      check={() => ({
        dueAt: dueAt === "" ? "Tarih ve saati yazın." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "activities.activity.move",
          { id: activity.id, dueAt },
          { done: "Zamanı değişti.", onUndone: onDone }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <DayField
          label="Tarih ve saat"
          type="datetime-local"
          isRequired
          error={problem("dueAt")}
          value={dueAt}
          onChange={setDueAt}
        />
      )}
    </ActionDialog>
  );
};

export { ActivityDialog, CompleteDialog, MoveDialog };
