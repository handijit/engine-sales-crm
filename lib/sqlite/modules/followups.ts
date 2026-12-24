import type { DataContext } from "@handijitcom/data/sqlite";
import { createStore } from "@handijitcom/data/sqlite";
import { addDays } from "@handijitcom/date";
import type { RecordService, RecordServiceRow } from "@handijitcom/engine-kit";
import {
  operation,
  operationTable,
  tableRecord,
  tableView,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  CONTRACT_TERM,
  crmError,
  FOLLOWUP,
  nextOrderOn,
  TALKED_SQL,
} from "@handijitcom/engine-sales-crm";
import type { FollowupReason } from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { id, nothing, text } from "../input";
import { CRM_TABLE } from "../schema";
import { MORNING, writeScanned } from "../tasks";
import type { CrmWorld } from "../world";
import { ORDER_DOCUMENT } from "./quotes";

const CONTRACT = "crm.contract_term";

const dayText = (column: string): string =>
  `substr(${column}, 9, 2) || '.' || substr(${column}, 6, 2) || '.' || substr(${column}, 1, 4)`;

/** Who the customer is given to; `a` is their account. */
const RESPONSIBLE =
  "LEFT JOIN employee_staff r ON r.contact_id = a.responsible_id AND r.deleted_at IS NULL";

type Found = {
  readonly account: string;
  readonly name: string;
  readonly owner: string | null;
  readonly day: string;
};

type Due = Found & {
  readonly reason: FollowupReason;
  readonly source: string | null;
  readonly subject: string;
};

/** The contracts whose notice day has come; one that ended before it was written says nothing. */
const dueRenewals = (
  data: DataContext,
  today: string,
  contractId?: string
): readonly Due[] =>
  (
    data.db
      .prepare(
        `SELECT t.id AS source, t.title AS title, t.account_id AS account, c.name AS name,
           r.id AS owner, date(t.ends_on, '-' || t.notice_days || ' days') AS day
         FROM crm_contract_term t JOIN party_account a ON a.id = t.account_id
         JOIN party_contact c ON c.id = a.contact_id ${RESPONSIBLE}
         WHERE t.deleted_at IS NULL AND date(t.ends_on, '-' || t.notice_days || ' days') <= ?1
           AND t.ends_on >= substr(t.created_at, 1, 10)
           AND (?2 IS NULL OR t.id = ?2)`
      )
      .all(today, contractId ?? null) as unknown as (Found & {
      source: string;
      title: string;
    })[]
  ).map((row) => ({
    ...row,
    reason: "renewal",
    subject: `Yenileme görüşmesi: ${row.name}, ${row.title}`,
  }));

/** The customers whose usual time to order has come, from their order summaries. */
const dueOrders = (data: DataContext, today: string): readonly Due[] => {
  const rows = data.db
    .prepare(
      `SELECT DISTINCT t.account_id AS account, c.name AS name, r.id AS owner, t.date AS day
       FROM commercialdocument_document t JOIN party_account a ON a.id = t.account_id
         AND a.deleted_at IS NULL
       JOIN party_contact c ON c.id = a.contact_id ${RESPONSIBLE}
       WHERE t.type = '${ORDER_DOCUMENT}' AND t.finalized_at IS NOT NULL AND t.deleted_at IS NULL
       ORDER BY t.account_id, t.date`
    )
    .all() as unknown as Found[];
  const byAccount = new Map<string, Found[]>();
  for (const row of rows)
    byAccount.set(row.account, [...(byAccount.get(row.account) ?? []), row]);
  return [...byAccount.values()].flatMap((orders): Due[] => {
    const next = nextOrderOn(orders.map(({ day }) => day));
    if (next === null || next > today) return [];
    const [first] = orders as [Found];
    return [
      {
        ...first,
        day: next,
        reason: "order_rhythm",
        source: null,
        subject: `Sipariş zamanı geldi: ${first.name}`,
      },
    ];
  });
};

/** The customers somebody once spoke with, sold to or quoted, and nobody has for so many days. */
const dueInactive = (
  data: DataContext,
  today: string,
  days: number
): readonly Due[] =>
  (
    data.db
      .prepare(
        `SELECT a.id AS account, c.name AS name, r.id AS owner, date(x.last, '+' || ?2 || ' days') AS day
         FROM (
           SELECT account_id AS id, max(day) AS last FROM (
             SELECT account_id, substr(done_at, 1, 10) AS day FROM crm_activity
               WHERE ${TALKED_SQL}
             UNION ALL
             SELECT account_id, date FROM commercialdocument_document
               WHERE finalized_at IS NOT NULL AND deleted_at IS NULL
           ) WHERE account_id IS NOT NULL GROUP BY account_id
         ) x
         JOIN party_account a ON a.id = x.id AND a.deleted_at IS NULL
         JOIN party_contact c ON c.id = a.contact_id AND c.deleted_at IS NULL ${RESPONSIBLE}
         WHERE date(x.last, '+' || ?2 || ' days') <= ?1`
      )
      .all(today, days) as unknown as Found[]
  ).map((row) => ({
    ...row,
    reason: "inactive",
    source: null,
    subject: `Uzun süredir görüşülmedi: ${row.name}`,
  }));

/** The journal's reason on a row the scan closed by itself, not somebody. */
const REASON_OVER = "Nedeni kalmadı";

type DueKey = Pick<Due, "account" | "day" | "reason" | "source">;

/** The day a reason fell due is in its key, so it is told once however often the scan runs. */
const keyOf = ({ account, day, reason, source }: DueKey): string =>
  [reason, account, source ?? "", day].join(":");

type Kept = DueKey & {
  readonly id: string;
  readonly version: number;
  readonly status: string;
  readonly activity: string | null;
};

const keptRows = (data: DataContext): readonly Kept[] =>
  data.db
    .prepare(
      `SELECT id, version, account_id AS account, reason, source_id AS source, due_on AS day,
         status, activity_id AS activity FROM crm_followup WHERE deleted_at IS NULL`
    )
    .all() as unknown as Kept[];

/** A row and a task for each reason not told yet, or that came back since the scan closed it; how many. */
const writeDue = (
  data: DataContext,
  today: string,
  due: readonly Due[]
): number => {
  if (due.length === 0) return 0;
  const store = createStore(data, CRM_TABLE.followup);
  const known = new Map(keptRows(data).map((row) => [keyOf(row), row]));
  const isBack = ({ id: followupId, status }: Kept): boolean =>
    status === "done" &&
    data.journal.read({ table: "crm_followup", rowId: followupId }).at(-1)
      ?.reason === REASON_OVER;
  const fresh = due.filter((row) => {
    const kept = known.get(keyOf(row));
    return kept === undefined || isBack(kept);
  });
  for (const row of fresh) {
    const activity = writeScanned(data, {
      key: `followup:${keyOf(row)}`,
      kind: "task",
      subject: row.subject,
      ownerId: row.owner,
      accountId: row.account,
      dueAt: `${today}T${MORNING}`,
    });
    const kept = known.get(keyOf(row));
    if (kept !== undefined) {
      store.update(kept.id, kept.version, {
        status: "open",
        closed_on: null,
        activity_id: activity,
      });
      continue;
    }
    store.insert({
      account_id: row.account,
      reason: row.reason,
      source_type: row.source === null ? null : CONTRACT,
      source_id: row.source,
      due_on: row.day,
      activity_id: activity,
      status: "open",
    });
  }
  return fresh.length;
};

/** Takes the task of a follow-up nobody has to make any more off the agenda. */
const cancelTask = (data: DataContext, activityId: string | null): void => {
  if (activityId === null) return;
  const store = createStore(data, CRM_TABLE.activity);
  const task = store.get(activityId);
  if (task?.["status"] === "planned")
    store.update(activityId, task["version"] as number, {
      status: "cancelled",
      // The key goes, so the same reason may be told again should it come back.
      origin_key: null,
    });
};

/**
 * The night's work: a row and a task for each customer to call; a row whose reason is over (the
 * customer ordered, was spoken with) is closed.
 */
const scanFollowups = ({
  clock,
  data,
  settings,
}: Pick<CrmWorld, "clock" | "data" | "settings">): number => {
  const today = clock.today();
  const store = createStore(data, CRM_TABLE.followup);
  const due = [
    ...dueRenewals(data, today),
    ...dueOrders(data, today),
    ...dueInactive(
      data,
      today,
      Number(settings.read("followups.inactiveDays"))
    ),
  ];
  const current = new Set(due.map(keyOf));
  for (const row of keptRows(data)) {
    if (row.status !== "open" || current.has(keyOf(row))) continue;
    store.update(
      row.id,
      row.version,
      { status: "done", closed_on: today },
      { reason: REASON_OVER }
    );
    cancelTask(data, row.activity);
  }
  return writeDue(data, today, due);
};

const contractRecord = (world: CrmWorld): RecordService => {
  const { clock, data } = world;
  const followups = createStore(data, CRM_TABLE.followup);
  /** The open follow-ups of a contract that changed or went: the next scan reads it afresh. */
  const dropOpen = (contractId: string): void => {
    for (const row of followups.list({
      where: "source_id = ? AND status = 'open'",
      params: [contractId],
    })) {
      cancelTask(data, row["activity_id"] as string | null);
      followups.remove(row["id"] as string, row["version"] as number);
    }
  };
  const FIELDS = ["account", "title", "starts_on", "ends_on", "notice_days"];
  return tableRecord(data, {
    table: CRM_TABLE.contract_term,
    joins: `JOIN party_account a ON a.id = t.account_id
      JOIN party_contact c ON c.id = a.contact_id`,
    select:
      () => `t.account_id AS account, c.name AS account_name, t.title AS title,
      t.starts_on AS starts_on, t.ends_on AS ends_on, t.amount AS amount,
      t.notice_days AS notice_days,
      CAST(julianday(t.ends_on) - julianday('${clock.today()}') AS INTEGER) AS days_left`,
    filters: { account: "t.account_id" },
    sorts: {
      ends_on: "t.ends_on",
      // The one that ends next first; what has ended after them all, the latest of those first.
      days_left:
        "CASE WHEN days_left < 0 THEN 1000000 - days_left ELSE days_left END",
    },
    name: "t.title",
    search: "(t.search || ' ' || c.search)",
    write: ({ value }) => ({
      account_id: value("account"),
      title: value("title"),
      starts_on: value("starts_on"),
      ends_on: value("ends_on"),
      amount: value("amount"),
      notice_days: value("notice_days"),
    }),
    saved: (contractId, { previous, value }) => {
      if (
        previous !== null &&
        FIELDS.some((field) => value(field) !== previous[field])
      )
        dropOpen(contractId);
      const today = clock.today();
      writeDue(data, today, dueRenewals(data, today, contractId));
    },
    removed: ({ id: contractId }) => {
      dropOpen(contractId);
    },
  });
};

const DETAIL = `CASE t.reason
  WHEN 'renewal' THEN k.title || ' · bitiş ' || ${dayText("k.ends_on")}
  WHEN 'order_rhythm' THEN 'Yeni sipariş ' || ${dayText("t.due_on")} || ' günü bekleniyordu'
  ELSE 'Görüşme günü ' || ${dayText("t.due_on")} || ' idi' END`;

/** `followups`: whom to call for a renewal, a new order or because nobody has for long. */
const followupsModule = (world: CrmWorld): OperationTable => {
  const { bridge, call, clock, data, hooks, local, operations } = world;
  const store = createStore(data, CRM_TABLE.followup);
  const activities = createStore(data, CRM_TABLE.activity);
  const late = (): string =>
    `(t.status = 'open' AND t.due_on < '${clock.today()}')`;
  const view = tableView(data, {
    table: CRM_TABLE.followup,
    joins: `JOIN party_account a ON a.id = t.account_id
      JOIN party_contact c ON c.id = a.contact_id ${RESPONSIBLE}
      LEFT JOIN crm_contract_term k ON k.id = t.source_id`,
    select:
      () => `t.account_id AS account, c.name AS account_name, t.reason AS reason,
      ${DETAIL} AS detail, t.due_on AS due_on, r.id AS owner, r.name AS owner_name,
      NULLIF(c.phone_e164, '') AS phone, t.status AS status, ${late()} AS is_late,
      k.title AS contract, k.ends_on AS contract_ends_on, t.activity_id AS activity`,
    booleans: ["is_late"],
    filters: {
      reason: "t.reason",
      status: "t.status",
      owner: "r.id",
      account: "t.account_id",
    },
    sorts: { due_on: "t.due_on" },
    name: "c.name_sort",
    search: "(c.search || ' ' || coalesce(k.search, ''))",
  });
  const openRow = (followupId: string): RecordServiceRow => {
    const row = view.get(followupId);
    if (row === null)
      throw crmError("NOT_FOUND", "Takip bulunamadı; silinmiş olabilir.");
    if (row["status"] !== "open")
      throw crmError("WRONG_STATUS", "Bu takip zaten kapandı.");
    return row;
  };
  const close = (
    row: Pick<RecordServiceRow, "id" | "version">,
    status: "dismissed" | "done"
  ): void => {
    store.update(row.id, row.version, { status, closed_on: clock.today() });
  };

  hooks.activityDone.push((activityId) => {
    const done = activities.require(activityId);
    const isContact = done["kind"] !== "task" && done["kind"] !== "note";
    for (const row of store.list({
      where: `status = 'open' AND (activity_id = ?1
        OR (account_id = ?2 AND reason = 'inactive' AND ?3 = 1))`,
      params: [activityId, done["account_id"] as string, isContact ? 1 : 0],
    })) {
      close(row as unknown as RecordServiceRow, "done");
      if (row["activity_id"] !== activityId)
        cancelTask(data, row["activity_id"] as string | null);
    }
  });
  hooks.activityReopened.push((activityId) => {
    for (const row of store.list({
      where: "status = 'done' AND activity_id = ?",
      params: [activityId],
    }))
      store.update(row["id"] as string, row["version"] as number, {
        status: "open",
        closed_on: null,
      });
  });

  const record: RecordService = {
    ...view,
    save: () => {
      throw crmError(
        "WRONG_STATUS",
        "Takip satırlarını program yazar; “Arandı” ya da “Vazgeç” deyin."
      );
    },
    remove: () => {
      throw crmError("WRONG_STATUS", "Takip silinmez; “Vazgeç” deyin.");
    },
  };

  return {
    ...bridge(CONTRACT_TERM, contractRecord(world)),
    ...bridge(FOLLOWUP, record),
    ...operationTable(operations, "followups", {
      "followups.scan": operation({
        input: nothing,
        write: true,
        run: () => ({
          written: world.services.party.contacts.derived(() =>
            scanFollowups(world)
          ),
        }),
      }),
      "followups.followup.done": operation({
        input: z.object({ id, outcome: text.min(1, "Sonucunu yazın.") }),
        undo: "Takip yapıldı",
        run: ({ id: followupId, outcome }) => {
          const row = openRow(followupId);
          const written = activities.insert({
            kind: "call",
            subject: `Takip araması: ${String(row["detail"])}`.slice(0, 200),
            account_id: row["account"],
            owner_id: row["owner"],
            due_at: local(),
            done_at: local(),
            status: "done",
            outcome,
          })["id"] as string;
          close(row, "done");
          cancelTask(data, row["activity"] as string | null);
          for (const told of hooks.activityDone) told(written);
          return { activity: written };
        },
      }),
      "followups.followup.dismiss": operation({
        input: z.object({ id }),
        undo: "Takipten vazgeçildi",
        run: ({ id: followupId }) => {
          const row = openRow(followupId);
          close(row, "dismissed");
          cancelTask(data, row["activity"] as string | null);
          return {};
        },
      }),
      /** The contract goes on for another period: its new end, and the reminder is done. */
      "followups.contract-term.renew": operation({
        input: z.object({
          id,
          endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih yazın."),
          amount: z.number().int().min(0).nullish(),
        }),
        undo: "Sözleşme yenilendi",
        run: ({ amount, endsOn, id: contractId }) => {
          const contract = call("followups.contract-term:get", contractId);
          const from = addDays(contract["ends_on"] as string, 1);
          if (endsOn < from)
            throw crmError(
              "INVALID",
              "Yeni bitiş günü eskisinden sonra olmalı.",
              "endsOn"
            );
          for (const row of store.list({
            where: "source_id = ? AND status = 'open'",
            params: [contractId],
          })) {
            close(row as unknown as RecordServiceRow, "done");
            cancelTask(data, row["activity_id"] as string | null);
          }
          return call("followups.contract-term:save", {
            id: contractId,
            version: contract["version"],
            starts_on: from,
            ends_on: endsOn,
            ...(amount === undefined ? {} : { amount }),
          });
        },
      }),
    }),
  };
};

export { followupsModule, scanFollowups };
