import { formatPct, formatPrice, formatQuantity } from "@handijitcom/app-kit";
import {
  ReasonDialog,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import type { RevisionComparison } from "@handijitcom/domain-commercial-document";
import {
  Alert,
  Button,
  ConfirmDialog,
  DataTable,
  FormGridItem,
  Modal,
  TotalsList,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { QuoteView } from "../answers";
import { Choices, RecordField, WORKING } from "../fields";
import { act, moneyText, useRun } from "../kit";
import { useLanding } from "../landing";
import { ActionDialog } from "./action";

/** What a customer's new quote may be for (`quotes.quote.startOf`). */
type QuoteStart = {
  readonly owner: string | null;
  readonly opportunities: readonly {
    readonly id: string;
    readonly name: string;
    readonly amount: number | null;
    /** The quote it has already, being written or waiting for its answer. */
    readonly quote: string | null;
  }[];
};
const NEW_JOB = "new";

/**
 * Yeni teklif: the customer alone is asked. The quote is of their open opportunity, chosen when
 * there are several, or of a new one opened behind it; its lines are written on its own page.
 */
const NewQuoteDialog = ({
  customer = null,
  onClose,
}: {
  /** The customer whose page it was opened on. */
  readonly customer?: string | null;
  readonly onClose: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const { ask } = useRun();
  const land = useLanding();
  const [account, setAccount] = useState(customer);
  const [chosen, setChosen] = useState<string | null>(null);
  const [owner, setOwner] = useState<string | null>(null);
  const start = useLoad(
    async () =>
      account === null
        ? null
        : {
            ...(await call<QuoteStart>("quotes.quote.startOf", { account })),
            account,
          },
    [account]
  );
  // While another customer's are read, the ones before must not be offered.
  const data = start.data?.account === account ? start.data : null;
  const open = data?.opportunities ?? [];
  const free = open.filter(({ quote }) => quote === null);
  const busy = open.filter(({ quote }) => quote !== null);
  const job = chosen ?? (free.length > 1 ? null : (free[0]?.id ?? NEW_JOB));
  const isNew = job === NEW_JOB;
  const asksOwner = data !== null && isNew && data.owner === null;
  return (
    <ActionDialog
      title="Yeni teklif"
      description="Satırlarını sonraki ekranda yazarsınız."
      submitLabel="Teklifi aç"
      fields={["account", "opportunity", "owner"]}
      onClose={onClose}
      check={() => ({
        account:
          account === null
            ? "Müşteriyi seçin."
            : data === null
              ? (start.error ?? "Müşterinin fırsatları okunuyor.")
              : undefined,
        opportunity:
          data !== null && job === null
            ? "Teklifin hangi iş için olduğunu seçin."
            : undefined,
      })}
      onSubmit={async () => {
        const { id } = await ask<{ id: string }>("quotes.quote.start", {
          account,
          opportunity: isNew ? null : job,
          owner: asksOwner ? owner : null,
        });
        onClose();
        land({ view: "quote", id });
      }}
    >
      {(problem) => (
        <>
          <RecordField
            label="Müşteri"
            isRequired
            record="party.account"
            value={account}
            error={problem("account")}
            onChange={(id) => {
              setAccount(id);
              setChosen(null);
              setOwner(null);
            }}
          />
          {account !== null && free.length > 0 && (
            <Choices
              label="Hangi iş için"
              name="opportunity"
              error={problem("opportunity")}
              value={job}
              onChange={setChosen}
              options={[
                ...free.map(({ amount, id, name }) => ({
                  value: id,
                  label: name,
                  hint: amount === null ? "Açık fırsat" : moneyText(amount),
                })),
                {
                  value: NEW_JOB,
                  label: "Yeni iş",
                  hint: "Fırsatı kendiliğinden açılır.",
                },
              ]}
            />
          )}
          {busy.map(({ id, name, quote }) => (
            <FormGridItem key={id} span={12}>
              <Alert
                tone="info"
                variant="inline"
                action={
                  <Button
                    type="button"
                    variant={UIVariant.SECONDARY}
                    size={UISize.XSMALL}
                    onClick={() => {
                      onClose();
                      land({ view: "quote", id: quote as string });
                    }}
                  >
                    Eski teklife git
                  </Button>
                }
              >
                {`“${name}” fırsatının sonuçlanmamış bir teklifi var.`}
              </Alert>
            </FormGridItem>
          ))}
          {asksOwner && (
            <RecordField
              label="Sorumlu"
              isClearable
              record="staff.employee"
              filters={WORKING}
              value={owner}
              error={problem("owner")}
              onChange={setOwner}
            />
          )}
        </>
      )}
    </ActionDialog>
  );
};

/** "3.270,00 TL az", or "aynı": a difference is said, not signed. */
const differenceText = (kurus: number): string =>
  kurus === 0
    ? "Aynı"
    : `${moneyText(Math.abs(kurus))} ${kurus < 0 ? "az" : "fazla"}`;

/** The customer's answer: an accepted quote wins its opportunity, a refused one says why. */
const DecideDialog = ({
  isAccepted,
  onClose,
  onDone,
  quote,
}: {
  readonly quote: {
    readonly id: string;
    readonly number: string | null;
    readonly subtotal: number;
  };
  readonly isAccepted: boolean;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement => {
  const { ask } = useRun();
  const decide = async (reason: string): Promise<void> => {
    await ask(
      "quotes.quote.decide",
      { id: quote.id, accepted: isAccepted, reason },
      {
        done: isAccepted
          ? "Teklif kabul edildi; fırsat kazanıldı."
          : "Teklif reddedildi olarak yazıldı.",
      }
    );
    onDone();
    onClose();
  };
  return isAccepted ? (
    <ConfirmDialog
      isOpen
      title={`${quote.number ?? "Teklif"} kabul edildi mi?`}
      description={`Fırsat ${moneyText(quote.subtotal)} (KDV hariç) ile kazanıldı sayılır ve sipariş özeti hazırlanır.`}
      confirmLabel="Kabul edildi"
      onClose={onClose}
      onConfirm={() => act(() => decide(""))}
    />
  ) : (
    <ReasonDialog
      title="Teklif reddedildi mi?"
      description="Fırsat açık kalır; yeni teklif verebilir ya da kaybedildi diyebilirsiniz."
      submitLabel="Reddedildi"
      onClose={onClose}
      onSubmit={decide}
    />
  );
};

const CHANGES = {
  added: "Eklendi",
  removed: "Çıkarıldı",
  changed: "Değişti",
} as const;

/** Sürüm farkı: what changed from the version before, line by line. */
const DiffDialog = ({
  after,
  before,
  onClose,
}: {
  readonly before: QuoteView["revisions"][number];
  readonly after: QuoteView["revisions"][number];
  readonly onClose: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const load = useLoad(
    () =>
      call<RevisionComparison>("quotes.quote.diff", {
        before: before.id,
        after: after.id,
      }),
    [before.id, after.id]
  );
  const side = (line: RevisionComparison["lines"][number]["before"]): string =>
    line === null
      ? "–"
      : `${formatQuantity(line.quantity, 4)} × ${formatPrice(line.unitPrice)} = ${moneyText(line.lineTotal)}`;
  return (
    <Modal
      isOpen
      size="lg"
      title={`Sürüm ${String(before.revision)} ile ${String(after.revision)} arasındaki fark`}
      onClose={onClose}
      testId="quote-diff"
    >
      {load.error !== null && <Alert tone="danger">{load.error}</Alert>}
      <div className="crm-stack">
        <DataTable<RevisionComparison["lines"][number]>
          label="Değişen satırlar"
          rows={load.data?.lines ?? []}
          isLoading={load.data === null && load.error === null}
          emptyMessage="Satırlar aynı."
          getRowKey={({ key }) => key}
          columns={[
            {
              key: "description",
              label: "Satır",
              isAlwaysVisible: true,
              render: ({ description }) => description,
            },
            {
              key: "change",
              label: "Ne oldu",
              render: ({ change }) => CHANGES[change],
            },
            {
              key: "before",
              readOnly: "final",
              label: `Sürüm ${String(before.revision)}`,
              isNumeric: true,
              render: (line) => side(line.before),
            },
            {
              key: "after",
              readOnly: "final",
              label: `Sürüm ${String(after.revision)}`,
              isNumeric: true,
              render: (line) => side(line.after),
            },
          ]}
        />
        {load.data !== null && (
          <TotalsList
            items={[
              {
                term: `Sürüm ${String(before.revision)} genel toplamı`,
                description: moneyText(load.data.grandTotalBefore),
              },
              {
                term: `Sürüm ${String(after.revision)} genel toplamı`,
                description: moneyText(load.data.grandTotalAfter),
              },
              {
                term: "Fark",
                description: differenceText(load.data.grandTotalDifference),
                isTotal: true,
              },
            ]}
          />
        )}
      </div>
    </Modal>
  );
};

/** "%15": a rate kept in hundredths of a percent. */
const rateText = (rate: number): string => formatPct(rate as never);

export { DecideDialog, DiffDialog, NewQuoteDialog, rateText };
