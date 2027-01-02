import { useEngine } from "@handijitcom/app-kit/program-react";
import {
  discountCell,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { Kurus, Pct2 } from "@handijitcom/decimal";
import { DataTable, dateCell, selectCell, UIVariant } from "@handijitcom/ui";
import type { DataTableCellEdit, DataTableColumn } from "@handijitcom/ui";
import type { ReactElement } from "react";

import type { OpportunityRow, QuoteRow, QuoteView, StageRow } from "../answers";
import {
  Badge,
  dayText,
  moneyText,
  rateText,
  saveCell,
  useNamed,
} from "../kit";
import type { Call } from "../kit";
import type { Route } from "../routes";
import { opportunityState, quoteState } from "../states";
import { useEditableColumns } from "./editable";
import { Go } from "./links";
import { MoreRows, useRows } from "./more-rows";
import { draftOf, writeDraft } from "./quote-draft";
import { quoteNo } from "./quote-name";

/** "–", "250,00 TL", or with its rate when it was given as one: "%10 · 250,00 TL". */
const discountCellText = ({
  discount,
  discount_rate: rate,
}: Pick<QuoteRow, "discount" | "discount_rate">): string =>
  discount === null
    ? "–"
    : `${rate === null ? "" : `${rateText(rate)} · `}${moneyText(discount)}`;

/** A quote's columns; only a draft's last day and discount are written in their cells, the rest on its page. */
const quoteColumns = (
  call: Call,
  onChanged: () => void
): readonly DataTableColumn<QuoteRow>[] => [
  {
    key: "work",
    label: "Teklif edilen",
    isAlwaysVisible: true,
    render: (row) => row.work ?? "–",
  },
  {
    key: "grand_total",
    label: "Genel toplam",
    isMoney: true,
    render: (row) => moneyText(row.grand_total),
  },
  {
    key: "discount",
    label: "İskonto",
    isMoney: true,
    render: (row) => discountCellText(row),
    edit: discountCell<QuoteRow>({
      canEdit: ({ state }) => state === "draft",
      value: ({ discount, discount_rate: rate }) =>
        rate !== null
          ? { rate: rate as Pct2 }
          : discount === null
            ? null
            : { amount: discount as Kurus },
      onSave: ({ id }, discount) =>
        saveCell(async () => {
          await call("quotes.quote.discount", { id, discount });
          onChanged();
        }),
    }),
  },
  {
    key: "state",
    label: "Durum",
    render: ({ state }) => <Badge {...quoteState(state)} />,
  },
  {
    key: "number",
    label: "No",
    isAlwaysVisible: true,
    render: quoteNo,
  },
  {
    key: "opportunity",
    label: "Fırsat",
    readOnly: "page",
    render: (row) => (
      <Go to={{ view: "opportunity", id: row.opportunity }}>
        {row.opportunity_name}
      </Go>
    ),
  },
  {
    key: "date",
    label: "Tarih",
    isSortable: true,
    render: ({ date }) => dayText(date),
  },
  {
    key: "valid_until",
    label: "Geçerlilik",
    isSortable: true,
    render: (row) => dayText(row.valid_until),
    edit: dateCell<QuoteRow>({
      canEdit: ({ state }) => state === "draft",
      value: (row) => row.valid_until,
      onSave: (row, validUntil) =>
        validUntil === null
          ? "Geçerlilik gününü yazın."
          : saveCell(async () => {
              const quote = await call<QuoteView>("quotes.quote.open", {
                id: row.id,
              });
              // Of the version the list showed: a later one is not written over.
              await writeDraft(call, row.id, {
                ...draftOf(quote),
                version: row.version,
                validUntil,
              });
              onChanged();
            }),
    }),
  },
  {
    key: "owner",
    label: "Sorumlu",
    readOnly: "page",
    render: (row) => row.owner_name ?? "Yok",
  },
];

/** A won or a lost opportunity changes only once it is opened again. */
const isClosed = ({ state }: OpportunityRow): boolean =>
  state !== "open" && state !== "on_hold";

/** An open opportunity's stage, moved in its cell as on the board; the ends have their buttons. */
const useStageCell = (): ((
  onChanged: () => void
) => DataTableCellEdit<OpportunityRow>) => {
  const { call } = useEngine();
  const stages = useNamed<StageRow>("sales.stage");
  return (onChanged) =>
    selectCell<OpportunityRow, string>({
      canEdit: ({ state }) => state === "open",
      options: stages
        .filter(({ state }) => state === "open")
        .map(({ id, name }) => ({ value: id, label: name })),
      value: ({ stage }) => stage,
      onSave: (row, stage) =>
        saveCell(async () => {
          await call("sales.opportunity.move", {
            id: row.id,
            stage,
            version: row.version,
          });
          onChanged();
        }),
    });
};

/** A customer's opportunities. */
const RecordOpportunities = ({
  account,
  onNew,
}: {
  readonly account: string;
  readonly onNew: () => void;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const list = useRows<OpportunityRow>("sales.opportunity", {
    filters: { account: [account] },
    sort: { field: "decision_date", direction: "desc" },
  });
  const stageCell = useStageCell();
  const editable = useEditableColumns<OpportunityRow>("sales.opportunity", {
    isClosed,
    onChanged: list.reload,
    onOpen: ({ id }) => navigation.navigate({ view: "opportunity", id }),
  });
  return (
    <div className="crm-stack">
      <div className="crm-actions">
        <WriteButton
          type="button"
          variant={UIVariant.SECONDARY}
          isNew
          onClick={onNew}
        >
          Yeni fırsat
        </WriteButton>
      </div>
      <DataTable<OpportunityRow>
        label="Fırsatlar"
        rows={list.data?.rows ?? []}
        isLoading={list.isLoading && list.data === null}
        error={list.error}
        emptyMessage="Henüz fırsat yok."
        getRowKey={({ id }) => id}
        onRowActivate={({ id }) =>
          navigation.navigate({ view: "opportunity", id })
        }
        columns={editable([
          {
            key: "name",
            label: "Fırsat",
            isAlwaysVisible: true,
            render: ({ name }) => name,
          },
          {
            key: "amount",
            label: "Tutar",
            isMoney: true,
            render: (row) => moneyText(row.won_amount ?? row.amount),
          },
          {
            key: "stage",
            label: "Aşama",
            render: (row) => <Badge {...opportunityState(row)} />,
            edit: stageCell(list.reload),
          },
          {
            key: "decision_date",
            label: "Karar tarihi",
            render: (row) => dayText(row.decision_date),
          },
          {
            key: "owner",
            label: "Sorumlu",
            render: (row) => row.owner_name ?? "Yok",
          },
          {
            key: "last_activity",
            label: "Son aktivite",
            render: (row) => dayText(row.last_activity),
          },
          {
            key: "probability",
            label: "Olasılık",
            isNumeric: true,
            readOnly: "computed",
            render: (row) => rateText(row.probability),
          },
          {
            key: "product_group",
            label: "Ürün grubu",
            render: (row) => row.product_group_name ?? "–",
          },
        ])}
      />
      <MoreRows list={list} />
    </div>
  );
};

/** The quotes of a customer or an opportunity; an opportunity's own do not name it again. */
const RecordQuotes = ({
  filters,
  onNew,
}: {
  /** Opens a new one; without it the page has its own button. */
  readonly onNew?: () => void;
  readonly filters: Readonly<Record<string, readonly string[]>>;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const { call } = useEngine();
  const list = useRows<QuoteRow>("quotes.quote", { filters });
  const editable = useEditableColumns<QuoteRow>("quotes.quote", {
    onChanged: list.reload,
    onOpen: ({ id }) => navigation.navigate({ view: "quote", id }),
  });
  const columns = quoteColumns(call, list.reload).filter(
    ({ key }) => key !== "opportunity" || !("opportunity" in filters)
  );
  return (
    <div className="crm-stack">
      {onNew !== undefined && (
        <div className="crm-actions">
          <WriteButton
            type="button"
            variant={UIVariant.SECONDARY}
            isNew
            onClick={onNew}
          >
            Yeni teklif
          </WriteButton>
        </div>
      )}
      <DataTable<QuoteRow>
        label="Teklifler"
        rows={list.data?.rows ?? []}
        isLoading={list.isLoading && list.data === null}
        error={list.error}
        emptyMessage={
          onNew === undefined
            ? "Henüz teklif yok; “Teklif hazırla” deyin."
            : "Henüz teklif yok."
        }
        getRowKey={({ id }) => id}
        onRowActivate={({ id }) => navigation.navigate({ view: "quote", id })}
        columns={editable(columns).map((column) => ({
          ...column,
          isSortable: false,
        }))}
      />
      <MoreRows list={list} />
    </div>
  );
};

export {
  isClosed,
  quoteColumns,
  RecordOpportunities,
  RecordQuotes,
  useStageCell,
};
