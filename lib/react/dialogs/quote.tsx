import { formatPct, formatPrice, formatQuantity } from "@handijitcom/app-kit";
import {
  ReasonDialog,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { useNavigation } from "@handijitcom/app-kit/react";
import type { RevisionComparison } from "@handijitcom/domain-commercial-document";
import {
  Alert,
  ConfirmDialog,
  DataTable,
  Modal,
  TotalsList,
} from "@handijitcom/ui";
import type { ReactElement } from "react";

import type { QuoteView } from "../answers";
import { act, moneyText, useRun } from "../kit";
import type { Route } from "../routes";
import { RecordDialog } from "./record";

/** Yeni teklif: for an open opportunity; the lines are written on the quote's own page. */
const NewQuoteDialog = ({
  onClose,
}: {
  readonly onClose: () => void;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  return (
    <RecordDialog
      record="quote"
      title="Yeni teklif"
      description="Teklif bir fırsat için verilir; satırlarını sonraki ekranda yazarsınız."
      submitLabel="Teklifi aç"
      fields={["opportunity"]}
      onClose={onClose}
      onSaved={({ id }) => {
        onClose();
        navigation.navigate({ view: "quote", id: String(id) });
      }}
    />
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
              label: `Sürüm ${String(before.revision)}`,
              isNumeric: true,
              render: (line) => side(line.before),
            },
            {
              key: "after",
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
