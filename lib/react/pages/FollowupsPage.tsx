import {
  RecordListSettings,
  useEngine,
} from "@handijitcom/app-kit/program-react";
import { useNavigation, WriteButton } from "@handijitcom/app-kit/react";
import { addDays } from "@handijitcom/date";
import type { FollowupReason } from "@handijitcom/engine-sales-crm";
import { formatPhone, UISize, UIVariant } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { ContractRow, FollowupRow } from "../answers";
import { ActionDialog, AskFirst } from "../dialogs/action";
import { MessageTo } from "../dialogs/message";
import { DayField, LongTextField, MoneyField } from "../fields";
import { Badge, dayText, moneyText, useRun } from "../kit";
import { Go } from "../parts/links";
import { RecordList } from "../parts/record-list";
import type { FollowupsTab, Route } from "../routes";
import { followupState } from "../states";
import { FollowupRules } from "./rules";

type DoneProps = {
  readonly onClose: () => void;
  readonly onDone: () => void;
};

/** Arandı: what the customer said; the call is written to their activities. */
const CalledDialog = ({
  followup,
  onClose,
  onDone,
}: DoneProps & { readonly followup: FollowupRow }): ReactElement => {
  const { ask } = useRun();
  const [outcome, setOutcome] = useState("");
  return (
    <ActionDialog
      title="Müşteri arandı"
      description={`${followup.account_name}: ${followup.detail}`}
      submitLabel="Kaydet"
      fields={["outcome"]}
      onClose={onClose}
      check={() => ({
        outcome: outcome.trim() === "" ? "Sonucunu yazın." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "followups.followup.done",
          { id: followup.id, outcome: outcome.trim() },
          { done: "Arama yazıldı, takip kapandı.", onUndone: onDone }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <LongTextField
          label="Sonuç"
          isRequired
          error={problem("outcome")}
          value={outcome}
          onChange={setOutcome}
        />
      )}
    </ActionDialog>
  );
};

/** Sözleşmeyi yenile: another period, from the day after the old one's end. */
const RenewDialog = ({
  contract,
  onClose,
  onDone,
}: DoneProps & { readonly contract: ContractRow }): ReactElement => {
  const { ask } = useRun();
  const [endsOn, setEndsOn] = useState("");
  const [amount, setAmount] = useState(contract.amount);
  return (
    <ActionDialog
      title="Sözleşmeyi yenile"
      description={`${contract.account_name}, ${contract.title}. Yeni dönem ${dayText(addDays(contract.ends_on, 1))} günü başlar.`}
      submitLabel="Yenile"
      fields={["endsOn", "amount"]}
      onClose={onClose}
      check={() => ({
        endsOn: endsOn === "" ? "Yeni bitiş gününü yazın." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "followups.contract-term.renew",
          { id: contract.id, endsOn, amount },
          { done: "Sözleşme yenilendi.", onUndone: onDone }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <>
          <DayField
            label="Yeni bitiş"
            span={6}
            isRequired
            min={addDays(contract.ends_on, 1)}
            error={problem("endsOn")}
            value={endsOn}
            onChange={setEndsOn}
          />
          <MoneyField
            label="Tutar"
            span={6}
            error={problem("amount")}
            value={amount}
            onChange={setAmount}
          />
        </>
      )}
    </ActionDialog>
  );
};

/** Takip › Sözleşmeler: when each customer's contract ends. */
const Contracts = (): ReactElement => {
  // The list reads itself again when a contract is renewed outside its own dialog.
  const [round, setRound] = useState(0);
  const [renewing, setRenewing] = useState<ContractRow | null>(null);
  return (
    <>
      <RecordListSettings<ContractRow>
        key={round}
        record="contract_term"
        label="Sözleşmeler"
        addLabel="Yeni sözleşme"
        emptyMessage="Henüz sözleşme yok. Bitiş gününü yazın, program zamanında hatırlatsın."
        columns={[
          {
            key: "account",
            label: "Müşteri",
            isAlwaysVisible: true,
            readOnly: "page",
            render: (row) => (
              <Go to={{ view: "account", id: row.account }}>
                {row.account_name}
              </Go>
            ),
          },
          { key: "title", label: "Sözleşme", render: ({ title }) => title },
          {
            key: "amount",
            label: "Tutar",
            isMoney: true,
            render: ({ amount }) => moneyText(amount),
          },
          {
            key: "ends_on",
            label: "Bitiş",
            render: (row) => dayText(row.ends_on),
          },
          {
            key: "days_left",
            label: "Kalan gün",
            isNumeric: true,
            render: (row) =>
              row.days_left < 0 ? "Bitti" : String(row.days_left),
          },
          {
            key: "starts_on",
            label: "Başlangıç",
            render: (row) => dayText(row.starts_on),
          },
          {
            key: "actions",
            srLabel: "İşlemler",
            align: "end",
            render: (row) => (
              <WriteButton
                type="button"
                variant={UIVariant.SECONDARY}
                size={UISize.XSMALL}
                className="crm-row-act"
                aria-label={`${row.title}: yenile`}
                onClick={(event) => {
                  event.stopPropagation();
                  setRenewing(row);
                }}
              >
                Yenile
              </WriteButton>
            ),
          },
        ]}
      />
      {renewing !== null && (
        <RenewDialog
          contract={renewing}
          onClose={() => setRenewing(null)}
          onDone={() => setRound((count) => count + 1)}
        />
      )}
    </>
  );
};

type Dialog = {
  readonly kind: "called" | "dismiss" | "message";
  readonly row: FollowupRow;
};

const EMPTY: Readonly<Record<FollowupReason | "all", string>> = {
  renewal:
    "Sözleşmeler sekmesinde bitiş günü yaklaşan sözleşme burada görünür.",
  order_rhythm:
    "Düzenli sipariş veren müşterinin sipariş günü gelince burada görünür.",
  inactive:
    "Uzun süredir görüşülmeyen müşteri burada görünür; gün sayısı Kurallar sekmesindedir.",
  all: "Aranacak müşteri çıkınca burada görünür.",
};

/** Takip: whom to call for a renewal, a new order, or because nobody has for long. */
const FollowupsPage = ({
  tab = "renewal",
}: {
  readonly tab?: FollowupsTab;
}): ReactElement => {
  const { term } = useEngine();
  const { ask } = useRun();
  const navigation = useNavigation<Route>();
  const [round, setRound] = useState(0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const changed = (): void => setRound((count) => count + 1);
  const close = (): void => setDialog(null);
  const open = (reason: FollowupReason, label: string) => ({
    id: reason,
    label,
    filters: { reason: [reason], status: ["open"] },
  });
  return (
    <>
      <RecordList<FollowupRow, FollowupsTab>
        title={term("followup.plural")}
        record="followups.followup"
        testId="followups"
        tab={tab}
        onTab={(next) => navigation.replace({ view: "followups", tab: next })}
        tabs={[
          open("renewal", "Yenileme"),
          open("order_rhythm", "Sipariş ritmi"),
          open("inactive", "Hareketsiz"),
          {
            id: "all",
            label: "Tümü",
            filters: {},
            sort: { field: "due_on", direction: "desc" },
          },
        ]}
        panels={[
          {
            id: "contracts",
            label: term("contractTerm.plural"),
            panel: <Contracts />,
          },
          { id: "rules", label: "Kurallar", panel: <FollowupRules /> },
        ]}
        isOwned
        round={round}
        searchPlaceholder="Müşteri ya da sözleşme"
        empty={(shown) => ({
          title: "Aranacak müşteri yok.",
          description: EMPTY[shown as FollowupReason | "all"],
        })}
        onOpen={({ account }) =>
          navigation.navigate({ view: "account", id: account })
        }
        columns={() => [
          {
            key: "account",
            label: "Müşteri",
            isAlwaysVisible: true,
            readOnly: "page",
            render: (row) => (
              <Go to={{ view: "account", id: row.account }}>
                {row.account_name}
              </Go>
            ),
          },
          {
            key: "reason",
            label: "Neden",
            render: ({ detail }) => detail,
          },
          {
            key: "status",
            label: "Durum",
            render: (row) => <Badge {...followupState(row)} />,
          },
          {
            key: "due_on",
            label: "Tarih",
            isSortable: true,
            render: (row) => dayText(row.due_on),
          },
          // Before what may be scrolled to: a row's buttons are never cut by the edge.
          {
            key: "actions",
            srLabel: "İşlemler",
            align: "end",
            render: (row) => {
              if (row.status !== "open") return null;
              const act = (
                kind: Dialog["kind"],
                label: string,
                text = label
              ) => (
                <WriteButton
                  type="button"
                  variant={
                    kind === "called" ? UIVariant.SECONDARY : UIVariant.GHOST
                  }
                  size={UISize.XSMALL}
                  className="crm-row-act"
                  aria-label={`${row.account_name}: ${label}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setDialog({ kind, row });
                  }}
                >
                  {text}
                </WriteButton>
              );
              return (
                <div className="crm-row-acts">
                  {act("called", "Arandı")}
                  {row.reason === "renewal" &&
                    act("message", "WhatsApp'ı aç", "WhatsApp")}
                  {act("dismiss", "Vazgeç")}
                </div>
              );
            },
          },
          {
            key: "phone",
            label: "Telefon",
            render: (row) =>
              row.phone === null ? "–" : formatPhone(row.phone),
          },
          {
            key: "owner",
            label: "Sorumlu",
            render: (row) => row.owner_name ?? "Yok",
          },
        ]}
      />
      {dialog?.kind === "called" && (
        <CalledDialog followup={dialog.row} onClose={close} onDone={changed} />
      )}
      {dialog?.kind === "dismiss" && (
        <AskFirst
          title="Takipten vazgeçilsin mi?"
          description={`${dialog.row.account_name} bu neden için artık hatırlatılmaz.`}
          confirmLabel="Takipten vazgeç"
          onClose={close}
          onConfirm={async () => {
            await ask(
              "followups.followup.dismiss",
              { id: dialog.row.id },
              { done: "Takipten vazgeçildi.", onUndone: changed }
            );
            changed();
            close();
          }}
        />
      )}
      {dialog?.kind === "message" && (
        <MessageTo
          to={{ account: dialog.row.account }}
          asks={() => [
            {
              kind: "renewal",
              values: {
                sözleşme: dialog.row.contract ?? "",
                tarih: dayText(dialog.row.contract_ends_on),
              },
            },
          ]}
          onClose={close}
        />
      )}
    </>
  );
};

export { FollowupsPage };
