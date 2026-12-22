import { todayIso } from "@handijitcom/app-kit";
import { useNavigation } from "@handijitcom/app-kit/react";
import { addDays } from "@handijitcom/date";
import type { ReactElement } from "react";
import { useState } from "react";

import type { OpportunityRow } from "../answers";
import { ChoiceField, DayField, LongTextField, MoneyField } from "../fields";
import { dayText, useNamed, useRun } from "../kit";
import type { Route } from "../routes";
import { ActionDialog } from "./action";
import { RecordDialog } from "./record";

const FIELDS = [
  "account",
  "name",
  "amount",
  "decision_date",
  "owner",
  "product_group",
  "people",
  "note",
] as const;

/** Yeni fırsat, or one that is changed; its stage moves on its own page and on the board. */
const OpportunityDialog = ({
  about = {},
  onClose,
  onSaved,
  opportunity = null,
}: {
  readonly opportunity?: OpportunityRow | null;
  readonly about?: Readonly<Record<string, unknown>>;
  readonly onClose: () => void;
  readonly onSaved?: () => void;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  return (
    <RecordDialog
      record="opportunity"
      row={opportunity}
      title={opportunity === null ? "Yeni fırsat" : "Fırsatı düzenle"}
      fields={FIELDS}
      initial={{ decision_date: addDays(todayIso(), 30), ...about }}
      onClose={onClose}
      onSaved={({ id }) => {
        onClose();
        if (onSaved === undefined)
          navigation.navigate({ view: "opportunity", id: String(id) });
        else onSaved();
      }}
    />
  );
};

type ActProps = {
  readonly opportunity: Pick<OpportunityRow, "amount" | "id" | "name">;
  readonly onClose: () => void;
  readonly onDone: () => void;
};

/** Kazanıldı: the amount the job was agreed on. */
const WinDialog = ({
  onClose,
  onDone,
  opportunity,
}: ActProps): ReactElement => {
  const { ask } = useRun();
  const [amount, setAmount] = useState(opportunity.amount);
  return (
    <ActionDialog
      title="Fırsat kazanıldı"
      description={opportunity.name}
      submitLabel="Kazanıldı"
      fields={["amount"]}
      onClose={onClose}
      check={() => ({
        amount: amount === null ? "Anlaşılan tutarı yazın." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "sales.opportunity.win",
          { id: opportunity.id, amount },
          { done: "Fırsat kazanıldı.", onUndone: onDone }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <MoneyField
          label="Kazanılan tutar (KDV hariç)"
          isRequired
          hint="Hedef gerçekleşmesi bu tutardan sayılır."
          error={problem("amount")}
          value={amount}
          onChange={setAmount}
        />
      )}
    </ActionDialog>
  );
};

/** Kaybedildi: why, to whom, and when to ask again. */
const LoseDialog = ({
  onClose,
  onDone,
  opportunity,
}: ActProps): ReactElement => {
  const { ask } = useRun();
  const reasons = useNamed<{
    readonly id: string;
    readonly name: string;
    readonly active: boolean;
  }>("sales.lost-reason").filter(({ active }) => active);
  const competitors = useNamed("sales.competitor");
  const [reason, setReason] = useState<string | null>(null);
  const [competitor, setCompetitor] = useState("");
  const [recontactOn, setRecontactOn] = useState("");
  const [note, setNote] = useState("");
  return (
    <ActionDialog
      title="Fırsat kaybedildi"
      description={opportunity.name}
      submitLabel="Kaybedildi"
      fields={["reason", "recontactOn"]}
      testId="lose-dialog"
      onClose={onClose}
      check={() => ({
        reason: reason === null ? "Kayıp nedenini seçin." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "sales.opportunity.lose",
          {
            id: opportunity.id,
            reason,
            competitor: competitor === "" ? null : competitor,
            recontactOn: recontactOn === "" ? null : recontactOn,
            note,
          },
          { done: "Fırsat kaybedildi olarak yazıldı.", onUndone: onDone }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <>
          <ChoiceField
            label="Kayıp nedeni"
            isRequired
            error={problem("reason")}
            options={reasons.map(({ id, name }) => ({
              value: id,
              label: name,
            }))}
            value={reason}
            onChange={setReason}
          />
          <ChoiceField
            label="Rakip"
            options={[
              { value: "", label: "Bilinmiyor" },
              ...competitors.map(({ id, name }) => ({
                value: id,
                label: name,
              })),
            ]}
            value={competitor}
            onChange={setCompetitor}
          />
          <DayField
            label="Yeniden görüşme günü"
            hint="Yazarsanız o gün sorumlusuna görev düşer."
            min={addDays(todayIso(), 1)}
            error={problem("recontactOn")}
            value={recontactOn}
            onChange={setRecontactOn}
          />
          <LongTextField label="Not" value={note} onChange={setNote} />
        </>
      )}
    </ActionDialog>
  );
};

/** Ertele: it comes back by itself on its day, at the stage it was in. */
const DeferDialog = ({
  onClose,
  onDone,
  opportunity,
}: ActProps): ReactElement => {
  const { ask } = useRun();
  const [reopenOn, setReopenOn] = useState(addDays(todayIso(), 90));
  return (
    <ActionDialog
      title="Fırsatı ertele"
      description={opportunity.name}
      submitLabel="Ertele"
      fields={["reopenOn"]}
      onClose={onClose}
      check={() => ({
        reopenOn: reopenOn === "" ? "Gün seçin." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "sales.opportunity.defer",
          { id: opportunity.id, reopenOn },
          {
            done: `Ertelendi; ${dayText(reopenOn)} günü yeniden açılır.`,
            onUndone: onDone,
          }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <DayField
          label="Yeniden açılma günü"
          hint="O gün aynı aşamada yeniden açılır ve sorumlusuna görev yazılır; tahmine o güne dek girmez."
          isRequired
          min={addDays(todayIso(), 1)}
          error={problem("reopenOn")}
          value={reopenOn}
          onChange={setReopenOn}
        />
      )}
    </ActionDialog>
  );
};

export { DeferDialog, LoseDialog, OpportunityDialog, WinDialog };
