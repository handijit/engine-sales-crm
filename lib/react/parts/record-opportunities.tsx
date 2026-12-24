import { useEngine } from "@handijitcom/app-kit/program-react";
import { useNavigation, WriteButton } from "@handijitcom/app-kit/react";
import { DataTable, dateCell, selectCell, UIVariant } from "@handijitcom/ui";
import type { DataTableCellEdit, DataTableColumn } from "@handijitcom/ui";
import type { ReactElement } from "react";

import type { OpportunityRow, QuoteRow, QuoteView, StageRow } from "../answers";
import { Badge, dayText, moneyText, saveCell, useNamed } from "../kit";
import type { Call } from "../kit";
import type { Route } from "../routes";
import { opportunityState, quoteState } from "../states";
import { useEditableColumns } from "./editable";
import { Go } from "./links";
import { MoreRows, useRows } from "./more-rows";
import { draftOf, writeDraft } from "./quote-draft";

/** A quote's columns; only a draft's last day is written in its cell, the rest on its page. */
const quoteColumns = (
  call: Call,
  onChanged: () => void
): readonly DataTableColumn<QuoteRow>[] => [
  {
    key: "number",
    label: "No",
    isAlwaysVisible: true,
    render: ({ number, revision }) =>
      number === null
        ? "Taslak"
        : revision > 1
          ? `${number} (sürüm ${String(revision)})`
          : number,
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
    key: "grand_total",
    label: "Genel toplam",
    isMoney: true,
    render: (row) => moneyText(row.grand_total),
  },
  {
    key: "state",
    label: "Durum",
    render: ({ state }) => <Badge {...quoteState(state)} />,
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
            key: "stage",
            label: "Aşama",
            render: (row) => <Badge {...opportunityState(row)} />,
            edit: stageCell(list.reload),
          },
        ])}
      />
      <MoreRows list={list} />
    </div>
  );
};

/** The quotes of a customer or an opportunity. */
const RecordQuotes = ({
  filters,
}: {
  readonly filters: Readonly<Record<string, readonly string[]>>;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  const { call } = useEngine();
  const list = useRows<QuoteRow>("quotes.quote", { filters });
  const editable = useEditableColumns<QuoteRow>("quotes.quote", {
    onChanged: list.reload,
    onOpen: ({ id }) => navigation.navigate({ view: "quote", id }),
  });
  return (
    <>
      <DataTable<QuoteRow>
        label="Teklifler"
        rows={list.data?.rows ?? []}
        isLoading={list.isLoading && list.data === null}
        error={list.error}
        emptyMessage="Henüz teklif yok; fırsatın sayfasında “Teklif hazırla” deyin."
        getRowKey={({ id }) => id}
        onRowActivate={({ id }) => navigation.navigate({ view: "quote", id })}
        columns={editable(quoteColumns(call, list.reload)).map((column) => ({
          ...column,
          isSortable: false,
        }))}
      />
      <MoreRows list={list} />
    </>
  );
};

export {
  isClosed,
  quoteColumns,
  RecordOpportunities,
  RecordQuotes,
  useStageCell,
};
