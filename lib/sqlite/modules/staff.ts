import type { ContactId } from "@handijitcom/domain-party";
import type { Staff } from "@handijitcom/domain-employee";
import {
  EMPLOYEE_TABLES,
  staffRecord,
} from "@handijitcom/domain-employee/sqlite";
import type { RecordService } from "@handijitcom/engine-kit";
import {
  operation,
  operationTable,
  tableView,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import { crmError, EMPLOYEE } from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { day, id } from "../input";
import type { CrmWorld } from "../world";

/** What a person who leaves still has open, by its name on the screen. */
const OPEN_WORK = [
  {
    key: "leads",
    sql: "SELECT count(*) AS n FROM crm_lead WHERE owner_id = ? AND deleted_at IS NULL AND status IN ('new','contacted','qualified')",
  },
  {
    key: "opportunities",
    sql: "SELECT count(*) AS n FROM casefile_file f JOIN opportunity_opportunity o ON o.file_id = f.id AND o.deleted_at IS NULL WHERE f.owner_user_id = ? AND f.deleted_at IS NULL AND f.state IN ('open','on_hold')",
  },
  {
    key: "activities",
    sql: "SELECT count(*) AS n FROM crm_activity WHERE owner_id = ? AND deleted_at IS NULL AND status = 'planned'",
  },
] as const;

/** Where a person's name must stay readable: they leave, they are not removed. */
const MENTIONS = [
  "SELECT 1 FROM crm_lead WHERE owner_id = ? AND deleted_at IS NULL LIMIT 1",
  "SELECT 1 FROM casefile_file WHERE owner_user_id = ? AND deleted_at IS NULL LIMIT 1",
  "SELECT 1 FROM crm_activity WHERE owner_id = ? AND deleted_at IS NULL LIMIT 1",
  "SELECT 1 FROM crm_visit_plan WHERE owner_id = ? AND deleted_at IS NULL LIMIT 1",
  "SELECT 1 FROM goal_target WHERE subject_id = ? AND deleted_at IS NULL LIMIT 1",
] as const;

const employeeRecord = ({
  data,
  services: { employee, party },
}: CrmWorld): RecordService => {
  const record = staffRecord(data, employee, {
    contacts: party.contacts,
    extra: {
      save: (staffId, { values }) => {
        if (!Object.hasOwn(values, "email")) return;
        const { contactId } = employee.staff.get(staffId) as Staff;
        const contact = party.contacts.get(contactId as ContactId);
        if (contact !== null)
          party.contacts.save({
            id: contact.id,
            version: contact.version,
            kind: contact.kind,
            email: (values["email"] as string | null) ?? "",
          });
      },
    },
  }) as RecordService & Required<Pick<RecordService, "restore">>;
  const view = tableView(data, {
    table: EMPLOYEE_TABLES.staff,
    joins: "JOIN party_contact p ON p.id = t.contact_id",
    select: `t.name AS name, NULLIF(t.title, '') AS title, NULLIF(p.phone_e164, '') AS phone,
      NULLIF(p.email, '') AS email, t.hired_on AS hired_on, t.left_on AS left_on,
      NULLIF(t.note, '') AS note, t.status = 'active' AS active`,
    booleans: ["active"],
    filters: { active: "(t.status = 'active')" },
  });
  return {
    ...view,
    save: record.save,
    restore: record.restore,
    ...(record.undoInsert === undefined
      ? {}
      : { undoInsert: record.undoInsert }),
    remove: (item, previous) => {
      if (
        MENTIONS.some((sql) => data.db.prepare(sql).get(item.id) !== undefined)
      )
        throw crmError(
          "BLOCKED",
          "Adayı, fırsatı, aktivitesi ya da hedefi olan personel silinmez; “İşten ayrıldı” deyin."
        );
      record.remove(item, previous);
    },
  };
};

/** `staff`: the people the work is given to. */
const staffModule = (world: CrmWorld): OperationTable => {
  const { bridge, clock, data, operations, services } = world;
  const { employee } = services;
  const need = (staffId: string): Staff => {
    const card = employee.staff.get(staffId);
    if (card === null) throw crmError("NOT_FOUND", "Personel bulunamadı.");
    return card;
  };
  return {
    ...bridge(EMPLOYEE, employeeRecord(world)),
    ...operationTable(operations, "staff", {
      "staff.openWork": operation({
        input: z.object({ staff: id }),
        run: ({ staff }) =>
          Object.fromEntries(
            OPEN_WORK.map(({ key, sql }) => [
              key,
              (data.db.prepare(sql).get(staff) as { n: number }).n,
            ])
          ),
      }),
      "staff.leave": operation({
        input: z.object({ staff: id, leftOn: day }),
        undo: "Personel ayrıldı",
        run: ({ leftOn, staff }) => {
          const card = need(staff);
          if (card.status !== "active")
            throw crmError("WRONG_STATUS", "Bu personel zaten ayrılmış.");
          if (leftOn > clock.today())
            throw crmError(
              "INVALID",
              "Çıkış günü bugünden sonra olamaz; ayrıldığı gün işleyin.",
              "leftOn"
            );
          employee.staff.save({
            id: card.id,
            version: card.version,
            status: "left",
            leftOn,
          });
          return {};
        },
      }),
      "staff.return": operation({
        input: z.object({ staff: id }),
        undo: "Personel geri döndü",
        run: ({ staff }) => {
          const card = need(staff);
          if (card.status === "active")
            throw crmError("WRONG_STATUS", "Bu personel zaten çalışıyor.");
          employee.staff.save({
            id: card.id,
            version: card.version,
            status: "active",
            leftOn: null,
          });
          return {};
        },
      }),
    }),
  };
};

export { staffModule };
