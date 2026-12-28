import { formatPct, todayIso } from "@handijitcom/app-kit";
import {
  RecordListSettings,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  KanbanBoard,
  useNavigation,
  useReadOnly,
} from "@handijitcom/app-kit/react";
import { endOfMonth, startOfMonth } from "@handijitcom/date";
import { barLists, labelOf, STAGE_STATES } from "@handijitcom/engine-sales-crm";
import {
  Button,
  formatPhone,
  SegmentedControl,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { BoardStage, OpportunityRow, StageRow } from "../answers";
import { OpportunityDialog } from "../dialogs/opportunity";
import { Badge, dayText, moneyText, rateText, useRun } from "../kit";
import type { Named } from "../kit";
import { Go } from "../parts/links";
import { RecordList } from "../parts/record-list";
import { isClosed, useStageCell } from "../parts/record-opportunities";
import type { OpportunitiesTab, OpportunitiesView, Route } from "../routes";
import { opportunityState } from "../states";

const VIEWS = [
  { value: "list", label: "Liste" },
  { value: "board", label: "Pano" },
] as const satisfies readonly { value: OpportunitiesView; label: string }[];

/** The funnel as a board: an opportunity is carried from stage to stage. */
const FunnelBoard = ({
  onList,
  owner,
}: {
  readonly owner: string | null;
  /** To the list, where every opportunity of the stage's kind is. */
  readonly onList: (tab: "deferred" | "open") => void;
}): ReactElement => {
  const { call } = useEngine();
  const { run } = useRun();
  const navigation = useNavigation<Route>();
  const isReadOnly = useReadOnly() !== null;
  const load = useLoad(
    () => call<readonly BoardStage[]>("sales.board", { owner }),
    [owner]
  );
  const stages = load.data ?? [];
  const stateOf = (id: string): BoardStage["state"] | undefined =>
    stages.find((stage) => stage.id === id)?.state;
  const cut = stages.filter(({ cards, count }) => count > cards.length);
  return (
    <div className="crm-stack">
      {cut.map(({ cards, count, id, name, state }) => (
        <div key={id} className="crm-more">
          <span>{`${name}: ${String(count)} fırsat; karar tarihi en yakın ${String(cards.length)} tanesi gösteriliyor`}</span>
          <Button
            type="button"
            variant={UIVariant.SECONDARY}
            size={UISize.SMALL}
            aria-label={`${name}: listede gör`}
            onClick={() => onList(state === "on_hold" ? "deferred" : "open")}
          >
            Listede gör
          </Button>
        </div>
      ))}
      <KanbanBoard
        label="Satış hunisi"
        columns={stages.map(({ amount, id, name }) => ({
          id,
          title: `${name}: ${moneyText(amount)}`,
          emptyText: "Bu aşamada fırsat yok",
        }))}
        cards={stages.flatMap((stage) =>
          stage.cards.map((card) => ({
            id: card.id,
            columnId: stage.id,
            title: card.name,
            subtitle: [card.account_name, card.owner_name]
              .filter(Boolean)
              .join(" · "),
            meta: [
              moneyText(card.amount),
              stage.state === "on_hold"
                ? `${dayText(card.reopen_date)} günü açılır`
                : `karar ${dayText(card.decision_date)}${card.is_overdue ? ", geçti" : ""}`,
            ].join(" · "),
            ...(card.is_overdue && stage.state === "open"
              ? { tone: "danger" as const }
              : {}),
            isLocked: stage.state !== "open",
          }))
        )}
        {...(isReadOnly
          ? {}
          : {
              canMove: (_card, column) =>
                stateOf(column) === "open"
                  ? null
                  : "Erteleme fırsatın sayfasındaki “Ertele” ile yapılır.",
              onMove: (id, stage) =>
                void run(
                  "sales.opportunity.move",
                  { id, stage },
                  { done: "Aşaması değişti." }
                ).then(load.reload),
            })}
        onOpen={(id) => navigation.navigate({ view: "opportunity", id })}
        isLoading={load.isLoading && load.data === null}
        error={load.error}
        onRetry={load.reload}
        testId="funnel"
      />
    </div>
  );
};

const Stages = (): ReactElement => (
  <RecordListSettings<StageRow>
    record="stage"
    label="Aşamalar"
    addLabel="Yeni aşama"
    emptyMessage="Henüz aşama yok."
    columns={[
      {
        key: "sort_order",
        label: "Sıra",
        isNumeric: true,
        render: (row) => (row.state === "open" ? String(row.sort_order) : "–"),
      },
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
      },
      {
        key: "state",
        label: "Tür",
        render: ({ state }) => labelOf(STAGE_STATES, state),
      },
      {
        key: "probability",
        label: "Olasılık",
        isNumeric: true,
        render: ({ probability }) => formatPct(probability as never),
      },
      {
        key: "needs_quote",
        label: "Gönderilmiş teklif ister",
        render: (row) => (row.needs_quote ? "Evet" : "Hayır"),
      },
      {
        key: "open_count",
        label: "Fırsat",
        isNumeric: true,
        render: (row) => String(row.open_count),
      },
    ]}
  />
);

const LostReasons = (): ReactElement => (
  <RecordListSettings<
    Named & { readonly lost_count: number; readonly active: boolean }
  >
    record="lost_reason"
    label="Kayıp nedenleri"
    addLabel="Yeni kayıp nedeni"
    emptyMessage="Henüz kayıp nedeni yok."
    columns={[
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
      },
      {
        key: "lost_count",
        label: "Kaybedilen",
        isNumeric: true,
        render: (row) => String(row.lost_count),
      },
      {
        key: "active",
        label: "Kullanımda",
        render: ({ active }) => (active ? "Evet" : "Hayır"),
      },
    ]}
  />
);

const Competitors = (): ReactElement => (
  <RecordListSettings<
    Named & { readonly lost_count: number; readonly note: string | null }
  >
    record="competitor"
    label="Rakipler"
    addLabel="Yeni rakip"
    emptyMessage="Henüz rakip yok."
    columns={[
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
      },
      {
        key: "lost_count",
        label: "Kaybedilen fırsat",
        isNumeric: true,
        render: (row) => String(row.lost_count),
      },
      { key: "note", label: "Not", render: ({ note }) => note ?? "–" },
    ]}
  />
);

const underList =
  (words: string, field: string) =>
  (sums: Readonly<Record<string, number>>): string =>
    `${words} ${moneyText(sums[field] as number)}`;
const expected = underList("Beklenen toplam", "amount");
const won = underList("Kazanılan toplam", "won_amount");

/** Fırsatlar: what may be sold, as a list or as the funnel's board. */
const OpportunitiesPage = ({
  tab = "open",
  as: view = "list",
}: {
  readonly tab?: OpportunitiesTab;
  readonly as?: OpportunitiesView;
}): ReactElement => {
  const { term } = useEngine();
  const navigation = useNavigation<Route>();
  const [isAdding, setAdding] = useState(false);
  const today = todayIso();
  const lists = barLists(today);
  const isEnded = tab === "won" || tab === "won-month" || tab === "lost";
  const stageCell = useStageCell();
  return (
    <>
      <RecordList<OpportunityRow, OpportunitiesTab>
        title={term("opportunity.plural")}
        record="sales.opportunity"
        testId="opportunities"
        tab={tab}
        onTab={(next) =>
          navigation.replace({ view: "opportunities", tab: next })
        }
        tabs={[
          {
            id: "open",
            label: "Açık",
            filters: lists.open.filters,
            totals: expected,
          },
          {
            id: "month",
            label: "Bu ay karar",
            filters: {
              state: ["open"],
              decision: { from: startOfMonth(today), to: endOfMonth(today) },
            },
          },
          {
            id: "deferred",
            label: "Ertelenen",
            filters: { state: ["on_hold"] },
          },
          {
            id: "won-month",
            label: "Bu ay kazanılan",
            filters: lists.sales.filters,
            sort: { field: "decision_date", direction: "desc" },
            totals: won,
          },
          {
            id: "won",
            label: "Kazanılan",
            filters: { state: ["done"] },
            sort: { field: "decision_date", direction: "desc" },
            totals: won,
          },
          {
            id: "lost",
            label: "Kaybedilen",
            filters: { state: ["cancelled"] },
            sort: { field: "decision_date", direction: "desc" },
          },
          {
            id: "all",
            label: "Tümü",
            filters: {},
            sort: { field: "decision_date", direction: "desc" },
          },
        ]}
        panels={[
          { id: "stages", label: term("stage.plural"), panel: <Stages /> },
          {
            id: "reasons",
            label: term("lostReason.plural"),
            panel: <LostReasons />,
          },
          {
            id: "competitors",
            label: term("competitor.plural"),
            panel: <Competitors />,
          },
        ]}
        isOwned
        actions={
          <SegmentedControl<OpportunitiesView>
            label="Görünüm"
            options={[...VIEWS]}
            value={view}
            onChange={(as) =>
              navigation.replace({ view: "opportunities", tab, as })
            }
          />
        }
        instead={
          view === "list"
            ? null
            : (owner) => (
                <FunnelBoard
                  owner={owner}
                  onList={(next) =>
                    navigation.replace({ view: "opportunities", tab: next })
                  }
                />
              )
        }
        add={{ label: "Yeni fırsat", onClick: () => setAdding(true) }}
        searchPlaceholder="Fırsat ya da müşteri"
        empty={(shown) =>
          shown === "open" || shown === "all"
            ? {
                title: "Fırsat yok.",
                description:
                  "Satışını konuştuğunuz her işi fırsat olarak açın; teklifi onun üzerinden verirsiniz.",
              }
            : {
                title: "Bu sekmede fırsat yok.",
                description: "Fırsatın durumu kendi sayfasında değişir.",
              }
        }
        onOpen={({ id }) => navigation.navigate({ view: "opportunity", id })}
        isClosed={isClosed}
        columns={(_tab, onChanged) => [
          {
            key: "account",
            label: "Müşteri",
            isAlwaysVisible: true,
            readOnly: "page",
            // The row begins with whose it is, and opens as any row does; the customer is a link on its page.
            render: (row) => (
              <Go to={{ view: "opportunity", id: row.id }}>
                {row.account_name}
              </Go>
            ),
          },
          {
            key: "name",
            label: "Fırsat",
            isAlwaysVisible: true,
            isSortable: true,
            render: ({ name }) => name,
          },
          {
            key: "amount",
            label: isEnded ? "Tutar" : "Beklenen tutar",
            isMoney: true,
            isSortable: true,
            render: (row) => moneyText(row.won_amount ?? row.amount),
          },
          {
            key: "stage",
            label: "Aşama",
            render: (row) => <Badge {...opportunityState(row)} />,
            edit: stageCell(onChanged),
          },
          {
            key: "decision_date",
            label: "Karar tarihi",
            isSortable: true,
            render: (row) => dayText(row.decision_date),
          },
          {
            key: "owner",
            label: "Sorumlu",
            render: (row) => row.owner_name ?? "Yok",
          },
          {
            key: "account_phone",
            label: "Telefon",
            readOnly: "page",
            render: (row) =>
              row.account_phone === null ? "–" : formatPhone(row.account_phone),
          },
          tab === "lost"
            ? {
                key: "lost_reason",
                label: "Neden",
                render: (row) => row.lost_reason_name ?? "–",
              }
            : {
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
          {
            key: "source",
            label: "Nereden geldi",
            render: (row) => row.source ?? "–",
          },
        ]}
      />
      {isAdding && <OpportunityDialog onClose={() => setAdding(false)} />}
    </>
  );
};

export { OpportunitiesPage };
