import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import { useNavigation, WriteButton } from "@handijitcom/app-kit/react";
import { ACTIVITY_KINDS, labelOf } from "@handijitcom/engine-sales-crm";
import {
  Alert,
  Button,
  DataTable,
  Drawer,
  RecordLink,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { DataTableColumn } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { ActivityRow, AgendaRow } from "../answers";
import { AskFirst } from "../dialogs/action";
import {
  ActivityDialog,
  CompleteDialog,
  MoveDialog,
} from "../dialogs/activity";
import { MessageTo } from "../dialogs/message";
import { Badge, dayText, Fact, Facts, momentText, useRun } from "../kit";

import type { Route } from "../routes";
import { activityState } from "../states";
import { useEditableColumns } from "./editable";
import { Go } from "./links";
import { MoreRows, useRows } from "./more-rows";

/** The kinds a customer is told about beforehand. */
const ANNOUNCED: ReadonlySet<string> = new Set(["meeting", "visit"]);

/** What was done or noted changes only once "Yapılmadı" is said. */
const isDone = ({ status }: Pick<Listed, "status">): boolean =>
  status === "done";

type Listed = AgendaRow &
  Partial<Pick<ActivityRow, "done_at" | "lead" | "outcome">>;

/** An activity's columns: the agenda's, and a record's own list of them. */
const activityColumns = ({
  isOfRecord = false,
  onComplete,
}: {
  /** On a record's page whom it is about goes without saying. */
  readonly isOfRecord?: boolean;
  readonly onComplete: (row: Listed) => void;
}): readonly DataTableColumn<Listed>[] => [
  {
    key: "due_at",
    label: "Zaman",
    isAlwaysVisible: true,
    isSortable: !isOfRecord,
    render: (row) => (
      <span className="crm-line">{momentText(row.due_at ?? row.done_at)}</span>
    ),
  },
  {
    key: "kind",
    label: "Tür",
    render: ({ kind }) => labelOf(ACTIVITY_KINDS, kind),
  },
  { key: "subject", label: "Konu", render: ({ subject }) => subject },
  isOfRecord
    ? {
        key: "outcome",
        label: "Sonuç",
        render: ({ outcome }) => outcome ?? "–",
      }
    : {
        key: "who",
        label: "Müşteri ya da aday",
        readOnly: "page",
        render: (row) =>
          row.account !== null ? (
            <Go to={{ view: "account", id: row.account }}>
              {row.account_name}
            </Go>
          ) : row.lead ? (
            <Go to={{ view: "lead", id: row.lead }}>{row.lead_name}</Go>
          ) : (
            "–"
          ),
      },
  {
    key: "owner",
    label: "Sorumlu",
    render: (row) => row.owner_name ?? "Yok",
  },
  {
    key: "status",
    label: "Durum",
    render: (row) => <Badge {...activityState(row)} />,
  },
  {
    key: "actions",
    srLabel: "İşlemler",
    align: "end",
    render: (row) =>
      row.status === "planned" || row.status === "missed" ? (
        <WriteButton
          type="button"
          variant={UIVariant.SECONDARY}
          size={UISize.XSMALL}
          className="crm-row-act"
          aria-label={`${row.subject}: sonucu yaz`}
          onClick={(event) => {
            event.stopPropagation();
            onComplete(row);
          }}
        >
          Sonucu yaz
        </WriteButton>
      ) : null,
  },
];

type DrawerDialog = "complete" | "edit" | "message" | "move" | "remove";

/** An activity at the right of its list: what it is about, what came of it, what can be done. */
const ActivityDrawer = ({
  id,
  onChanged,
  onClose,
}: {
  readonly id: string;
  readonly onChanged: () => void;
  readonly onClose: () => void;
}): ReactElement => {
  const { call, term } = useEngine();
  const { ask, run } = useRun();
  const navigation = useNavigation<Route>();
  const [dialog, setDialog] = useState<DrawerDialog | null>(null);
  const load = useLoad(
    () => call<ActivityRow>("activities.activity:get", id),
    [id]
  );
  const activity = load.data;
  const changed = (): void => {
    load.reload();
    onChanged();
  };
  const closeDialog = (): void => setDialog(null);
  const button = (
    label: string,
    onClick: () => void | Promise<void>
  ): ReactElement => (
    <WriteButton type="button" variant={UIVariant.SECONDARY} onClick={onClick}>
      {label}
    </WriteButton>
  );
  const isOpen =
    activity?.status === "planned" || activity?.status === "missed";
  const link = (
    label: string | null | undefined,
    route: Route
  ): ReactElement | null =>
    label === null || label === undefined ? null : (
      <RecordLink
        onOpen={() => {
          // The list under it stays in its tab: come back to, it does not have the drawer over it.
          onClose();
          navigation.navigate(route);
        }}
      >
        {label}
      </RecordLink>
    );
  return (
    <>
      <Drawer
        isOpen
        onClose={onClose}
        title={activity?.subject ?? term("activity")}
        testId="activity-drawer"
        footer={
          activity === null ? null : (
            <div className="crm-actions">
              {activity.status === "done" ? null : (
                <WriteButton
                  type="button"
                  variant={UIVariant.GHOST}
                  onClick={() => setDialog("remove")}
                >
                  Sil
                </WriteButton>
              )}
              {isOpen &&
                button("İptal et", () =>
                  run(
                    "activities.activity.cancel",
                    { id },
                    { done: "Aktivite iptal edildi.", onUndone: changed }
                  ).then(changed)
                )}
              {activity.status !== "done" &&
                button("Değiştir", () => setDialog("edit"))}
              {isOpen && button("Zamanını değiştir", () => setDialog("move"))}
              {!isOpen &&
                activity.kind !== "note" &&
                button(
                  activity.status === "done" ? "Yapılmadı" : "Yeniden aç",
                  () =>
                    run(
                      "activities.activity.reopen",
                      { id },
                      { done: "Aktivite yeniden açıldı.", onUndone: changed }
                    ).then(changed)
                )}
              {isOpen && (
                <WriteButton
                  type="button"
                  variant={UIVariant.PRIMARY}
                  onClick={() => setDialog("complete")}
                >
                  Sonucu yaz
                </WriteButton>
              )}
            </div>
          )
        }
      >
        {load.error !== null && <Alert tone="danger">{load.error}</Alert>}
        {activity === null ? null : (
          <div className="crm-stack">
            <Facts isOptional>
              <Fact label="Tür">{labelOf(ACTIVITY_KINDS, activity.kind)}</Fact>
              <Fact label="Durum">
                <Badge {...activityState(activity)} />
              </Fact>
              <Fact label="Tarih ve saat">
                {activity.due_at === null ? null : momentText(activity.due_at)}
              </Fact>
              <Fact label="Yapıldı">
                {activity.done_at === null
                  ? null
                  : momentText(activity.done_at)}
              </Fact>
              <Fact label={term("account")}>
                {activity.account === null
                  ? null
                  : link(activity.account_name, {
                      view: "account",
                      id: activity.account,
                    })}
              </Fact>
              <Fact label={term("contactPerson")}>{activity.contact_name}</Fact>
              {activity.lead !== null && (
                <Fact label={term("lead")}>
                  {link(activity.lead_name, {
                    view: "lead",
                    id: activity.lead,
                  })}
                </Fact>
              )}
              {activity.opportunity !== null && (
                <Fact label={term("opportunity")}>
                  {link(activity.opportunity_name, {
                    view: "opportunity",
                    id: activity.opportunity,
                  })}
                </Fact>
              )}
              {activity.quote_id !== null && (
                <Fact label={term("quote")}>
                  {link(activity.quote, {
                    view: "quote",
                    id: activity.quote_id,
                  })}
                </Fact>
              )}
              <Fact label="Sorumlu">{activity.owner_name}</Fact>
              <Fact label="Sonuç" isWide>
                {activity.outcome}
              </Fact>
            </Facts>
            {isOpen &&
              ANNOUNCED.has(activity.kind) &&
              (activity.account !== null || activity.lead !== null) && (
                <Button
                  type="button"
                  variant={UIVariant.SECONDARY}
                  onClick={() => setDialog("message")}
                >
                  WhatsApp&apos;ı aç
                </Button>
              )}
          </div>
        )}
      </Drawer>
      {activity !== null && dialog === "complete" && (
        <CompleteDialog
          activity={activity}
          onClose={closeDialog}
          onDone={changed}
        />
      )}
      {activity !== null && dialog === "edit" && (
        <ActivityDialog
          activity={activity}
          onClose={closeDialog}
          onSaved={changed}
        />
      )}
      {activity !== null && dialog === "move" && (
        <MoveDialog
          activity={activity}
          onClose={closeDialog}
          onDone={changed}
        />
      )}
      {activity !== null && dialog === "message" && (
        <MessageTo
          to={activity}
          asks={(yetkili) => [
            {
              kind: "visit",
              values: {
                yetkili,
                tarih: dayText(activity.due_at?.slice(0, 10)),
                saat: activity.due_at?.slice(11, 16),
              },
            },
          ]}
          onClose={closeDialog}
        />
      )}
      {activity !== null && dialog === "remove" && (
        <AskFirst
          title="Aktivite silinsin mi?"
          description={`${activity.subject}, ${momentText(activity.due_at)}. Ajandadan kalkar.`}
          confirmLabel="Sil"
          onClose={closeDialog}
          onConfirm={async () => {
            await ask(
              "activities.activity:remove",
              { id: activity.id, version: activity.version },
              { done: "Aktivite silindi.", onUndone: onChanged }
            );
            onClose();
            onChanged();
          }}
        />
      )}
    </>
  );
};

/** The activities of a customer, a lead or an opportunity, the newest first, and a new one. */
const RecordActivities = ({
  about,
  filters,
  onChanged,
}: {
  /** What a new activity starts with (`{ account, owner }`). */
  readonly about: Readonly<Record<string, unknown>>;
  readonly filters: Readonly<Record<string, readonly string[]>>;
  readonly onChanged: () => void;
}): ReactElement => {
  const [opened, setOpened] = useState<string | null>(null);
  const [completing, setCompleting] = useState<Listed | null>(null);
  const [isAdding, setAdding] = useState(false);
  const list = useRows<ActivityRow>("activities.activity", {
    filters,
    sort: { field: "due_at", direction: "desc" },
  });
  const changed = (): void => {
    list.reload();
    onChanged();
  };
  const editable = useEditableColumns<Listed>("activities.activity", {
    onChanged: changed,
    onOpen: ({ id }) => setOpened(id),
    isClosed: isDone,
  });
  return (
    <div className="crm-stack">
      <div className="crm-actions">
        <WriteButton
          type="button"
          variant={UIVariant.SECONDARY}
          isNew
          onClick={() => setAdding(true)}
        >
          Yeni aktivite
        </WriteButton>
      </div>
      <DataTable<Listed>
        label="Aktiviteler"
        rows={list.data?.rows ?? []}
        isLoading={list.isLoading && list.data === null}
        error={list.error}
        emptyMessage="Henüz aktivite yok."
        getRowKey={({ id }) => id}
        onRowActivate={({ id }) => setOpened(id)}
        columns={editable(
          activityColumns({ isOfRecord: true, onComplete: setCompleting })
        )}
      />
      <MoreRows list={list} />
      {isAdding && (
        <ActivityDialog
          about={about}
          onClose={() => setAdding(false)}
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
    </div>
  );
};

export type { Listed };
export { activityColumns, ActivityDrawer, isDone, RecordActivities };
