import {
  ListCount,
  loadTiles,
  useEngine,
  useLoad,
  useMoreList,
} from "@handijitcom/app-kit/program-react";
import { ListPage, useTabState } from "@handijitcom/app-kit/react";
import { DataTable } from "@handijitcom/ui";
import type { DataTableColumn } from "@handijitcom/ui";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { useState } from "react";

import { OwnerSelect } from "../fields";
import { useSettled } from "../kit";
import type { Page } from "../kit";
import { useEditableColumns } from "./editable";

type ListTab<Id extends string> = {
  readonly id: Id;
  readonly label: string;
  readonly filters: Readonly<Record<string, unknown>>;
  /** The order until a heading is pressed; what is over stands with the newest first. */
  readonly sort?: Sort;
  /** What stands under the tab of the record's `list.totals`, over every page. */
  readonly totals?: (sums: Readonly<Record<string, number>>) => string;
};
type PanelTab<Id extends string> = {
  readonly id: Id;
  readonly label: string;
  readonly panel: ReactNode;
  /** The tab's own "Yeni …"; a `RecordListSettings` brings its own. */
  readonly add?: Add;
};
type Add = { readonly label: string; readonly onClick: () => void };
type Sort = {
  readonly field: string;
  readonly direction: "asc" | "desc";
};

type RecordListProps<Row extends { readonly id: string }, Id extends string> = {
  readonly title: string;
  /** The channels' base ("leads.lead"). */
  readonly record: string;
  readonly tabs: readonly ListTab<Id>[];
  /** The tabs after them: small lists and the page's rules. */
  readonly panels?: readonly PanelTab<Id>[];
  readonly tab: Id;
  readonly onTab: (tab: Id) => void;
  /** The second argument reads the list again, for a cell the page saves its own way. */
  readonly columns: (
    tab: Id,
    onChanged: () => void
  ) => readonly DataTableColumn<Row>[];
  readonly onOpen: (row: Row) => void;
  /** A row the program no longer lets change: its cells are only read. */
  readonly isClosed?: (row: Row) => boolean;
  readonly add?: Add;
  readonly searchPlaceholder: string;
  readonly empty: (tab: Id) => {
    readonly title: string;
    readonly description: string;
  };
  /** The owner filter's field; none: the list is nobody's. */
  readonly isOwned?: boolean;
  /** Beside the owner's filter. */
  readonly actions?: ReactNode;
  readonly moreActions?: ComponentProps<typeof ListPage>["moreActions"];
  /** Drawn in place of the table (the board, the calendar), told whose work is asked for. */
  readonly instead?: ((owner: string | null) => ReactNode) | null;
  /** Read again when it changes. */
  readonly round?: number;
  readonly testId: string;
};

const DIRECTIONS = { ascending: "asc", descending: "desc" } as const;

/** A record's list: its counted tabs, whose work, the search, the sorted table. */
const RecordList = <Row extends { readonly id: string }, Id extends string>({
  actions,
  add,
  columns,
  empty,
  instead = null,
  isClosed,
  isOwned = false,
  moreActions,
  onOpen,
  onTab,
  panels = [],
  record,
  round = 0,
  searchPlaceholder,
  tab,
  tabs,
  testId,
  title,
}: RecordListProps<Row, Id>): ReactElement => {
  const { call } = useEngine();
  const [search, setSearch] = useTabState("search", "");
  const settled = useSettled(search.trim());
  const [owner, setOwner] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort | null>(null);
  const panel = panels.find(({ id }) => id === tab);
  const current = tabs.find(({ id }) => id === tab);
  const order = sort ?? current?.sort ?? null;
  const queryOf = (filters: ListTab<Id>["filters"]) => ({
    ...(settled === "" ? {} : { search: settled }),
    filters: { ...filters, ...(owner === null ? {} : { owner: [owner] }) },
    ...(order === null ? {} : { sort: order }),
  });
  const counts = useLoad(
    () =>
      loadTiles(
        Object.fromEntries(
          tabs.map(({ filters, id }) => [
            id,
            async () =>
              (
                await call<Page<Row>>(`${record}:list`, {
                  ...queryOf(filters),
                  limit: 1,
                })
              ).total,
          ])
        ) as Record<Id, () => Promise<number>>
      ),
    [settled, owner, round]
  );
  const load = useMoreList<Row>(
    current === undefined ? null : `${record}:list`,
    current === undefined ? {} : queryOf(current.filters),
    [round]
  );
  const totals = current?.totals;
  const sums = useLoad(
    () =>
      totals === undefined
        ? Promise.resolve(null)
        : call<{ readonly sums: Readonly<Record<string, number>> }>(
            `${record}:totals`,
            queryOf((current as ListTab<Id>).filters)
          ),
    [tab, settled, owner, round]
  );
  const changed = (): void => {
    sums.reload();
    load.reload();
    // A new owner or a new day may take the row to another tab.
    counts.reload();
  };
  const editable = useEditableColumns<Row>(record, {
    isClosed,
    onOpen,
    onChanged: changed,
  });
  // The rows of the tab before are of another kind: they are not drawn while the next one loads.
  const [drawn, setDrawn] = useState(tab);
  if (!load.isLoading && drawn !== tab) setDrawn(tab);
  const page = drawn === tab ? load.data : null;
  const items = [
    ...tabs.map(({ id, label }) => ({
      id,
      label,
      count: (counts.data?.[id] as number | undefined) ?? null,
    })),
    ...panels.map(({ id, label }) => ({ id, label })),
  ];
  const common = {
    title,
    tabs: {
      items,
      activeId: tab,
      onChange: (next: string) => onTab(next as Id),
    },
    testId,
  };
  if (panel !== undefined)
    return (
      <ListPage
        {...common}
        {...(panel.add === undefined ? {} : { primaryAction: panel.add })}
        panel={panel.panel}
      />
    );
  const tools = (
    <div className="crm-tools">
      {isOwned && <OwnerSelect value={owner} onChange={setOwner} />}
      {actions}
    </div>
  );
  const head = {
    ...common,
    ...(add === undefined ? {} : { primaryAction: add }),
    actions: tools,
    ...(moreActions === undefined ? {} : { moreActions }),
  };
  if (instead !== null) return <ListPage {...head} panel={instead(owner)} />;
  return (
    <ListPage
      {...head}
      search={{
        value: search,
        onChange: setSearch,
        placeholder: searchPlaceholder,
      }}
      footer={{
        count: <ListCount list={load} />,
        ...(totals === undefined || sums.data === null
          ? {}
          : { hint: totals(sums.data.sums) }),
      }}
      isLoading={page === null && load.error === null}
      error={load.error}
      onRetry={load.reload}
      isEmpty={page?.rows.length === 0}
      isFiltered={settled !== "" || owner !== null}
      onClearFilter={() => {
        setSearch("");
        setOwner(null);
      }}
      empty={{ ...empty(tab), ...(add === undefined ? {} : { action: add }) }}
    >
      <DataTable<Row>
        label={title}
        rows={page?.rows ?? []}
        getRowKey={({ id }) => id}
        onRowActivate={onOpen}
        onSort={(field, direction) =>
          setSort({ field, direction: DIRECTIONS[direction] })
        }
        columns={editable(columns(tab, changed)).map((column) =>
          column.key === order?.field
            ? {
                ...column,
                ariaSort:
                  order.direction === "asc" ? "ascending" : "descending",
              }
            : column
        )}
      />
    </ListPage>
  );
};

export type { Add, ListTab, PanelTab };
export { RecordList };
