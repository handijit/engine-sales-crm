import { formatDay, todayIso } from "@handijitcom/app-kit";
import {
  loadTiles,
  useEngine,
  useLoad,
  useSeen,
} from "@handijitcom/app-kit/program-react";
import {
  ContentCard,
  HomePage,
  StartChecklist,
  useNavigation,
} from "@handijitcom/app-kit/react";
import type { HomeTile } from "@handijitcom/app-kit/react";
import { COMPANY_CHANNELS } from "@handijitcom/engine-kit";
import { ACTIVITY_KINDS, labelOf } from "@handijitcom/engine-sales-crm";
import type { ReactElement } from "react";
import { useState } from "react";

import type { AgendaRow, Today } from "../answers";
import { rateText } from "../dialogs/quote";
import { Fact, Facts, moneyText, momentText, useNew } from "../kit";
import type { Page } from "../kit";
import { ActivityDrawer } from "../parts/activities";
import type { Route } from "../routes";
import { activityState } from "../states";
import { NewLeadDialog } from "./LeadsPage";

/** The waiting rows Bugün draws; the oldest stand first. */
const WAITING = 8;

/** Bugün: whom to call and visit today, what is late, and how the quarter goes. */
const TodayPage = (): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const checklistSeen = useSeen("checklist");
  const [isAdding, setAdding] = useState(false);
  const today = todayIso();
  const count = async (record: string): Promise<number> =>
    (await call<Page<unknown>>(`${record}:list`, { limit: 1 })).total;
  const load = useLoad(
    () =>
      loadTiles({
        today: () => call<Today>("dashboard.today"),
        agenda: () =>
          call<readonly AgendaRow[]>("activities.agenda", {
            from: today,
            to: today,
            late: true,
          }),
        staff: () => count("staff.employee"),
        products: () => count("catalog.product"),
        leads: () => count("leads.lead"),
        accounts: () => count("party.account"),
        company: () => call<{ address: string | null }>(COMPANY_CHANNELS.get),
      }),
    [today]
  );
  const { data } = load;
  const [opened, setOpened] = useState<string | null>(null);
  const add = (): void => setAdding(true);
  useNew(add);
  const waiting = (data?.agenda ?? []).filter(
    ({ status }) => status === "planned"
  );
  const counts = data?.today?.counts;
  const tile = (
    id: keyof NonNullable<typeof counts>,
    label: string,
    tone: NonNullable<HomeTile["tone"]>,
    route: Route
  ): HomeTile => ({
    id,
    label,
    tone,
    count: counts?.[id] ?? 0,
    onOpen: () => navigation.navigate(route),
  });
  const followups = counts?.followups ?? 0;
  const step = (
    id: string,
    label: string,
    hint: string,
    isDone: boolean,
    route: Route
  ) => ({
    id,
    label,
    hint,
    isDone,
    onSelect: () => navigation.navigate(route),
  });
  const checklist = [
    step(
      "company",
      "Firma bilgilerinizi girin",
      "Teklifinizin başında adınız, adresiniz ve logonuz yazar.",
      data?.company?.address != null,
      { view: "settings", section: "company" }
    ),
    step(
      "staff",
      "Satış ekibinizi ekleyin",
      "Aday, fırsat ve ziyaretlerin sorumlusu bu listeden seçilir.",
      (data?.staff ?? 0) > 0,
      { view: "staff-list" }
    ),
    step(
      "products",
      "Ürün ve hizmetlerinizi ekleyin",
      "Teklif satırları buradan seçilir; Excel listenizi de alabilirsiniz.",
      (data?.products ?? 0) > 0,
      { view: "catalog" }
    ),
    step(
      "customers",
      "İlk adayınızı ya da müşterinizi yazın",
      "Müşterileriniz bir Excel listesindeyse Ayarlar'dan alın.",
      (data?.leads ?? 0) + (data?.accounts ?? 0) > 0,
      { view: "leads" }
    ),
  ];
  const isStarting =
    data !== null &&
    checklistSeen.isSeen === false &&
    checklist.some(({ isDone }) => !isDone);
  return (
    <>
      <HomePage
        subtitle={formatDay(today)}
        primaryAction={{ label: "Yeni aday", isWrite: true, onClick: add }}
        tiles={[
          tile("today", "Bugünkü aktivite", "info", {
            view: "agenda",
            tab: "today",
          }),
          tile("late", "Gecikmiş aktivite", "danger", {
            view: "agenda",
            tab: "late",
          }),
          tile("lateLeads", "İlk teması geciken aday", "danger", {
            view: "leads",
            tab: "late",
          }),
          tile("ownerlessLeads", "Sorumlusuz aday", "warning", {
            view: "leads",
            tab: "unowned",
          }),
        ]}
        nextUp={[
          ...waiting.slice(0, WAITING).map((row) => ({
            id: row.id,
            title: row.subject,
            meta: [
              labelOf(ACTIVITY_KINDS, row.kind),
              row.account_name ?? row.lead_name,
              momentText(row.due_at),
              row.owner_name,
            ]
              .filter(Boolean)
              .join(" · "),
            status: activityState(row),
            onOpen: () => setOpened(row.id),
          })),
          ...(followups === 0
            ? []
            : [
                {
                  id: "followups",
                  title: `${String(followups)} müşteri aranmayı bekliyor`,
                  meta: "Yenileme, sipariş zamanı ya da uzun süredir görüşülmeyen",
                  status: { label: "Takip", tone: "warning" as const },
                  onOpen: () =>
                    navigation.navigate({ view: "followups", tab: "all" }),
                },
              ]),
        ]}
        nextUpTitle={
          waiting.length > WAITING
            ? `Sırada ne var? (${String(waiting.length)}, ilk ${String(WAITING)})`
            : "Sırada ne var?"
        }
        onShowAll={() => navigation.navigate({ view: "agenda", tab: "all" })}
        emptyNextUp={{
          text: "Bugün bekleyen iş yok.",
          tip: "Aramaları, toplantıları ve ziyaretleri Ajanda'ya yazınca günü gelen burada görünür.",
        }}
        aside={
          data?.today == null ? undefined : (
            <ContentCard title={data.today.forecast.name}>
              <Facts>
                <Fact label="Açık fırsatlar" isWide>
                  {moneyText(data.today.forecast.amount)}
                </Fact>
                <Fact label="Olasılığa göre beklenen" isWide>
                  {moneyText(data.today.forecast.weighted)}
                </Fact>
                <Fact label="Ekibin hedefi" isWide>
                  {data.today.goal === null
                    ? "Yazılmadı"
                    : `${moneyText(data.today.goal.achieved)} / ${moneyText(data.today.goal.amount)} (${rateText(data.today.goal.rate)})`}
                </Fact>
              </Facts>
            </ContentCard>
          )
        }
        {...(isStarting
          ? {
              checklist: (
                <StartChecklist
                  items={checklist}
                  onDismiss={() => void checklistSeen.markSeen()}
                />
              ),
            }
          : {})}
        isLoading={load.isLoading && data === null}
        error={load.error}
        onRetry={load.reload}
        testId="today"
      />
      {opened !== null && (
        <ActivityDrawer
          id={opened}
          onChanged={load.reload}
          onClose={() => setOpened(null)}
        />
      )}
      {isAdding && <NewLeadDialog onClose={() => setAdding(false)} />}
    </>
  );
};

export { TodayPage };
