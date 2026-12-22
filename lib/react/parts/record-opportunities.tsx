import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import { useNavigation, WriteButton } from "@handijitcom/app-kit/react";
import { DataTable, UIVariant } from "@handijitcom/ui";
import type { DataTableColumn } from "@handijitcom/ui";
import type { ReactElement } from "react";

import type { OpportunityRow, QuoteRow } from "../answers";
import { Badge, dayText, LIST_LIMIT, moneyText } from "../kit";
import type { Page } from "../kit";
import type { Route } from "../routes";
import { opportunityState, quoteState } from "../states";

const QUOTE_COLUMNS: readonly DataTableColumn<QuoteRow>[] = [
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
    render: (row) => row.opportunity_name,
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
  },
  {
    key: "total",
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

/** A customer's opportunities. */
const RecordOpportunities = ({
  account,
  onNew,
}: {
  readonly account: string;
  readonly onNew: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const load = useLoad(
    () =>
      call<Page<OpportunityRow>>("sales.opportunity:list", {
        filters: { account: [account] },
        sort: { field: "decision_date", direction: "desc" },
        limit: LIST_LIMIT,
      }),
    [account]
  );
  return (
    <div className="crm-stack">
      <div className="crm-actions">
        <WriteButton
          type="button"
          variant={UIVariant.SECONDARY}
          onClick={onNew}
        >
          Yeni fırsat
        </WriteButton>
      </div>
      <DataTable<OpportunityRow>
        label="Fırsatlar"
        rows={load.data?.rows ?? []}
        isLoading={load.data === null && load.error === null}
        error={load.error}
        emptyMessage="Henüz fırsat yok."
        getRowKey={({ id }) => id}
        onRowActivate={({ id }) =>
          navigation.navigate({ view: "opportunity", id })
        }
        columns={[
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
            key: "decision",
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
          },
        ]}
      />
    </div>
  );
};

/** The quotes of a customer or an opportunity. */
const RecordQuotes = ({
  filters,
}: {
  readonly filters: Readonly<Record<string, readonly string[]>>;
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const load = useLoad(
    () =>
      call<Page<QuoteRow>>("quotes.quote:list", {
        filters,
        limit: LIST_LIMIT,
      }),
    [JSON.stringify(filters)]
  );
  return (
    <DataTable<QuoteRow>
      label="Teklifler"
      rows={load.data?.rows ?? []}
      isLoading={load.data === null && load.error === null}
      error={load.error}
      emptyMessage="Henüz teklif yok; fırsatın sayfasında “Teklif hazırla” deyin."
      getRowKey={({ id }) => id}
      onRowActivate={({ id }) => navigation.navigate({ view: "quote", id })}
      columns={QUOTE_COLUMNS.map((column) => ({
        ...column,
        isSortable: false,
      }))}
    />
  );
};

export { QUOTE_COLUMNS, RecordOpportunities, RecordQuotes };
