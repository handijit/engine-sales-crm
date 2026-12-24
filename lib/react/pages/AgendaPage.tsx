import { calendarDays, todayIso } from "@handijitcom/app-kit";
import type { CalendarRangeView } from "@handijitcom/app-kit";
import {
  RecordListSettings,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  CalendarBoard,
  useNavigation,
  useReadOnly,
} from "@handijitcom/app-kit/react";
import {
  ACTIVITY_KINDS,
  labelOf,
  VISIT_FREQUENCIES,
} from "@handijitcom/engine-sales-crm";
import { SegmentedControl } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { AgendaRow, VisitPlanRow } from "../answers";
import { ActivityDialog, CompleteDialog } from "../dialogs/activity";
import { RecordPick, WORKING } from "../fields";
import { dayText, useRun } from "../kit";
import { activityColumns, ActivityDrawer, isDone } from "../parts/activities";
import type { Listed } from "../parts/activities";
import { Go } from "../parts/links";
import { RecordList } from "../parts/record-list";
import type { AgendaTab, Route } from "../routes";

const VIEWS = [
  { value: "list", label: "Liste" },
  { value: "calendar", label: "Takvim" },
] as const;
type View = (typeof VIEWS)[number]["value"];

/** How long an activity stands on the calendar; only its start is kept. */
const HALF_HOUR = 30;
const later = (moment: string, minutes: number): string =>
  new Date(Date.parse(`${moment}:00Z`) + minutes * 60_000)
    .toISOString()
    .slice(0, 16);

/** More than this many at one hour are unreadable slivers in a week's narrow column. */
const SIDE_BY_SIDE = 3;
const CROWD = "crowd:";

type Slot = {
  readonly start: string;
  readonly rows: readonly AgendaRow[];
  readonly isCrowd: boolean;
};
/** The rows by the moment they start; a week draws a crowded moment as one event. */
const slotsOf = (
  rows: readonly AgendaRow[],
  view: CalendarRangeView
): readonly Slot[] => {
  const starts = new Map<string, AgendaRow[]>();
  for (const row of rows) {
    const start = row.due_at as string;
    starts.set(start, [...(starts.get(start) ?? []), row]);
  }
  return [...starts].flatMap(([start, at]): readonly Slot[] =>
    view === "week" && at.length > SIDE_BY_SIDE
      ? [{ start, rows: at, isCrowd: true }]
      : at.map((row) => ({ start, rows: [row], isCrowd: false }))
  );
};
const toneOf = (row: AgendaRow): "danger" | "info" | "success" => {
  if (row.is_late) return "danger";
  return row.status === "done" ? "success" : "info";
};

/** The agenda as a calendar: an activity dragged to another hour moves there. */
const AgendaCalendar = ({
  onChanged,
  onNew,
  onOpen,
  owner,
  round,
}: {
  readonly owner: string | null;
  readonly round: number;
  readonly onChanged: () => void;
  readonly onNew: (dueAt: string) => void;
  readonly onOpen: (id: string) => void;
}): ReactElement => {
  const { call, term } = useEngine();
  const { run } = useRun();
  const isReadOnly = useReadOnly() !== null;
  const today = todayIso();
  const [day, setDay] = useState(today);
  const [view, setView] = useState<CalendarRangeView>("week");
  const days = calendarDays(view, day, today).map(({ date }) => date);
  const load = useLoad(
    () =>
      call<readonly AgendaRow[]>("activities.agenda", {
        from: days[0],
        to: days.at(-1),
        owner,
      }),
    [view, day, owner, round]
  );
  const rows = load.data ?? [];
  const hours = rows.map((row) => (row.due_at as string).slice(11, 13));
  return (
    <CalendarBoard
      label="Ajanda"
      view={view}
      onViewChange={setView}
      date={day}
      onDateChange={setDay}
      today={today}
      showConflicts={false}
      startTime={`${["08", ...hours].sort()[0] ?? "08"}:00`}
      endTime={`${String(Math.min(24, Math.max(19, ...hours.map((hour) => Number(hour) + 1)))).padStart(2, "0")}:00`}
      events={slotsOf(rows, view).map(({ isCrowd, rows: at, start }) => {
        const [row] = at as readonly [AgendaRow];
        const end = later(start, HALF_HOUR);
        return isCrowd
          ? {
              id: `${CROWD}${start}`,
              title: `${String(at.length)} aktivite`,
              start,
              end,
              tone: at.some(({ is_late }) => is_late)
                ? ("danger" as const)
                : ("info" as const),
              isTimeInBody: true,
              isLocked: true,
            }
          : {
              id: row.id,
              title: [
                row.account_name ?? row.lead_name ?? row.subject,
                labelOf(ACTIVITY_KINDS, row.kind),
              ].join(", "),
              start,
              end,
              isTimeInBody: true,
              tone: toneOf(row),
              isLocked: row.status === "done",
            };
      })}
      {...(isReadOnly
        ? {}
        : {
            onEventChange: ({ id, start }) =>
              void run(
                "activities.activity.move",
                { id, dueAt: start },
                { done: "Zamanı değişti.", onUndone: onChanged }
              ).then(onChanged),
            onSlotSelect: ({ start }) => onNew(start),
          })}
      // Only the start is known: a half hour's end would be made up, and take the name's room.
      renderEvent={({ start, title }) => `${start.slice(11)} ${title}`}
      onEventOpen={(id) => {
        if (!id.startsWith(CROWD)) return onOpen(id);
        setDay(id.slice(CROWD.length, CROWD.length + 10));
        setView("day");
      }}
      isLoading={load.isLoading && load.data === null}
      error={load.error}
      onRetry={load.reload}
      testId={`agenda-calendar-${term("activity")}`}
    />
  );
};

/** Ajanda › Ziyaret planları: how often a customer is visited, and by whom. */
const VisitPlans = (): ReactElement => (
  <RecordListSettings<VisitPlanRow>
    record="visit_plan"
    label="Ziyaret planları"
    addLabel="Yeni ziyaret planı"
    emptyMessage="Henüz ziyaret planı yok."
    fields={["account", "owner", "frequency", "starts_on", "active"]}
    initial={{ frequency: "monthly", starts_on: todayIso(), active: true }}
    renderField={{
      owner: ({ control, label, onChange, value }) => (
        <RecordPick
          control={control}
          label={label}
          record="staff.employee"
          filters={WORKING}
          value={(value as string | null) ?? null}
          onChange={onChange}
        />
      ),
    }}
    columns={[
      {
        key: "account",
        label: "Müşteri",
        isAlwaysVisible: true,
        readOnly: "page",
        render: (row) => (
          <Go to={{ view: "account", id: row.account }}>{row.account_name}</Go>
        ),
      },
      { key: "owner", label: "Sorumlu", render: (row) => row.owner_name },
      {
        key: "frequency",
        label: "Sıklık",
        render: ({ frequency }) => labelOf(VISIT_FREQUENCIES, frequency),
      },
      {
        key: "next_due_on",
        label: "Sonraki ziyaret",
        render: (row) => (row.active ? dayText(row.next_due_on) : "–"),
      },
      {
        key: "active",
        label: "Uygulanıyor",
        render: ({ active }) => (active ? "Evet" : "Hayır"),
      },
    ]}
  />
);

/** Ajanda: today's work, the week's, what is late; as a list or a calendar. */
const AgendaPage = ({
  tab = "today",
}: {
  readonly tab?: AgendaTab;
}): ReactElement => {
  const { print, term } = useEngine();
  const navigation = useNavigation<Route>();
  const [view, setView] = useState<View>("list");
  const [round, setRound] = useState(0);
  const [opened, setOpened] = useState<string | null>(null);
  const [completing, setCompleting] = useState<Listed | null>(null);
  const [adding, setAdding] = useState<{ readonly due_at?: string } | null>(
    null
  );
  const changed = (): void => setRound((count) => count + 1);
  const today = todayIso();
  const week = calendarDays("week", today, today).map(({ date }) => date);
  const planned = ["planned", "done", "missed"];
  return (
    <>
      <RecordList<Listed, AgendaTab>
        title="Ajanda"
        record="activities.activity"
        testId="agenda"
        tab={tab}
        onTab={(next) => {
          setView("list");
          navigation.replace({ view: "agenda", tab: next });
        }}
        tabs={[
          {
            id: "today",
            label: "Bugün",
            filters: { due: { from: today, to: today }, status: planned },
          },
          {
            id: "week",
            label: "Bu hafta",
            filters: {
              due: { from: week[0], to: week.at(-1) },
              status: planned,
            },
          },
          { id: "late", label: "Gecikmiş", filters: { late: true } },
          {
            id: "all",
            label: "Tümü",
            filters: {},
            sort: { field: "due_at", direction: "desc" },
          },
        ]}
        panels={[
          {
            id: "plans",
            label: term("visitPlan.plural"),
            panel: <VisitPlans />,
          },
        ]}
        isOwned
        actions={
          <SegmentedControl<View>
            label="Görünüm"
            options={[...VIEWS]}
            value={view}
            onChange={setView}
          />
        }
        moreActions={[
          {
            id: "print",
            label: "Haftayı yazdır",
            onSelect: () =>
              void print({
                output: "agenda",
                record: today,
                params: { to: week.at(-1) },
              }),
          },
        ]}
        instead={
          view === "list"
            ? null
            : (owner) => (
                <AgendaCalendar
                  owner={owner}
                  round={round}
                  onChanged={changed}
                  onOpen={setOpened}
                  onNew={(dueAt) => setAdding({ due_at: dueAt })}
                />
              )
        }
        round={round}
        add={{ label: "Yeni aktivite", onClick: () => setAdding({}) }}
        searchPlaceholder="Konu, müşteri ya da aday"
        empty={(shown) =>
          shown === "late"
            ? {
                title: "Geciken iş yok.",
                description: "Zamanı geçen aktiviteler burada durur.",
              }
            : {
                title: "Aktivite yok.",
                description:
                  "Arama, toplantı ve ziyaretlerinizi yazın; zamanı gelince Bugün'de görünür.",
              }
        }
        columns={() => activityColumns({ onComplete: setCompleting })}
        onOpen={({ id }) => setOpened(id)}
        isClosed={isDone}
      />
      {adding !== null && (
        <ActivityDialog
          about={adding}
          onClose={() => setAdding(null)}
          onSaved={changed}
        />
      )}
      {completing !== null && (
        <CompleteDialog
          activity={completing}
          onClose={() => setCompleting(null)}
          onDone={changed}
        />
      )}
      {opened !== null && (
        <ActivityDrawer
          id={opened}
          onChanged={changed}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  );
};

export { AgendaPage };
