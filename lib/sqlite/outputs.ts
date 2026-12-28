import {
  breakdownRows,
  COMMERCIAL_DOCUMENT_TEXTS,
} from "@handijitcom/domain-commercial-document";
import type { CommercialDocument } from "@handijitcom/domain-commercial-document";
import {
  ACCOUNT,
  ACCOUNT_CARD,
  ACTIVITY_KINDS,
  AGENDA_PRINT,
  CONTACT_PERSON,
  CONTACT_ROLES,
  crmError,
  DOCUMENT_RULES,
  EMPLOYEE,
  labelOf,
  ORDER_FROM_SQL,
  ORDER_SUMMARY,
  OUTPUT_NAMES,
  QUOTE_PRINT,
} from "@handijitcom/engine-sales-crm";
import type { OutputCode } from "@handijitcom/engine-sales-crm";
import type { RecordServiceRow } from "@handijitcom/engine-kit";
import { z } from "zod";

import { day, id } from "./input";
import type { CrmWorld } from "./world";

const UNIT_NAMES: Readonly<Record<string, string>> =
  COMMERCIAL_DOCUMENT_TEXTS.print.units;

const wholeName = (
  given: CommercialDocument["documentDiscountInput"]
): string =>
  given !== null && "rate" in given
    ? `İskonto (%${(given.rate / 100).toLocaleString("tr-TR")})`
    : "İskonto";

const agendaChoices = z.object({ to: day.optional(), owner: id.nullish() });

const dayText = (iso: string): string => iso.split("-").reverse().join(".");

const daysText = (from: string, to: string): string =>
  from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`;

/** The paper's name on its letterhead, and what it is about under it. */
const headed = (code: OutputCode, subtitle?: string) => ({
  title: OUTPUT_NAMES[code].toLocaleUpperCase("tr-TR"),
  ...(subtitle === undefined ? {} : { subtitle }),
});

/** The engine's printed outputs (engine document section 6.3). */
const registerOutputs = (world: CrmWorld): void => {
  const { call, clock, data, outputs, record, services } = world;

  const need = (recordId: string, kept: string): RecordServiceRow => {
    const row = record(kept).get(recordId);
    if (row === null)
      throw crmError("NOT_FOUND", "Kayıt bulunamadı; silinmiş olabilir.");
    return row;
  };
  const quoteOf = (quoteId: string): CommercialDocument => {
    const quote = services.documents.get(quoteId);
    if (quote?.type !== "quote")
      throw crmError("NOT_FOUND", "Teklif bulunamadı; silinmiş olabilir.");
    return quote;
  };
  const addressOf = (parts: readonly (string | null | undefined)[]): string =>
    parts.filter(Boolean).join(", ");

  /** What the quote and its order summary print alike. */
  const offerOf = (code: OutputCode, quote: CommercialDocument) => {
    const card = data.db
      .prepare(
        `SELECT f.title AS name, s.name AS owner, o.id AS id FROM opportunity_opportunity o
         JOIN casefile_file f ON f.id = o.file_id
         LEFT JOIN employee_staff s ON s.id = f.owner_user_id WHERE o.id = ?`
      )
      .get((quote.origin as { id: string }).id) as {
      readonly id: string;
      readonly name: string;
      readonly owner: string | null;
    };
    const { party } = quote;
    return {
      document: {
        ...headed(code),
        number: quote.number ?? "Taslak",
        revision: quote.revisionNo + 1,
        date: quote.date,
        validUntil: quote.validUntil,
        subject: card.name,
        paymentTerms: quote.paymentMethod ?? "",
        deliveryTerms: quote.deliveryTerms ?? "",
        note: quote.note ?? "",
      },
      owner: card.owner,
      customer: {
        name: party?.name,
        phone: party?.phone,
        taxNumber: party?.taxNumber,
        address: addressOf([party?.address, party?.district, party?.city]),
        person:
          services.opportunities.contacts.list(card.id)[0]?.contact.name ??
          null,
      },
      lines: quote.lines.map((line) => ({
        position: line.position,
        description: line.description,
        quantity: line.quantity,
        unit: UNIT_NAMES[line.unitCode as string] ?? (line.unitCode as string),
        unitPrice: line.unitPrice,
        discount: line.discountRates[0] ?? 0,
        discountAmount: line.lineDiscount,
        amount: line.grossAmount - line.lineDiscount,
      })),
      totals: {
        lines: quote.totals.lineTotal,
        discount: quote.totals.discountTotal - quote.totals.documentDiscount,
        // Two rows of one name would not say which is which.
        discountName:
          quote.totals.documentDiscount > 0 ? "Satır iskontoları" : "İskonto",
        whole: quote.totals.documentDiscount,
        // "İskonto (%10)" when it was given as a rate.
        wholeName: wholeName(quote.documentDiscountInput),
        beforeDiscount: quote.totals.discountTotal > 0,
        subtotal: quote.totals.subtotal,
        // The VAT is told here only, a row for each rate.
        taxes: breakdownRows(quote).filter(({ kind }) => kind === "tax"),
        grand: quote.totals.grandTotal,
      },
    };
  };
  const nameOf = (code: string, quote: CommercialDocument): string =>
    [OUTPUT_NAMES[code], quote.number ?? "taslak", quote.party?.name]
      .filter(Boolean)
      .join(" · ");

  /** Whose paper it is, as it was printed: a kept paper's file keeps its name too. */
  const customerOf = (printed: Readonly<Record<string, unknown>>): string =>
    (printed["customer"] as { readonly name: string }).name;

  outputs.register({
    code: "quote",
    layouts: { A4: QUOTE_PRINT },
    choices: DOCUMENT_RULES.quote,
    title: (quoteId) => nameOf("quote", quoteOf(quoteId)),
    fileName: (quoteId, _params, printed) => {
      const { number, revisionNo } = quoteOf(quoteId);
      return {
        of: customerOf(printed),
        document: OUTPUT_NAMES.quote,
        // The first one has the number alone; a later one is not saved over it.
        detail: [
          number ?? "taslak",
          revisionNo && `sürüm ${String(revisionNo + 1)}`,
        ]
          .filter(Boolean)
          .join(" "),
      };
    },
    // A sent quote is what the customer has: every later printout is the first one.
    frozen: (quoteId) => quoteOf(quoteId).finalizedAt !== null,
    data: (quoteId, company) => ({
      company,
      ...offerOf("quote", quoteOf(quoteId)),
    }),
  });
  /** The order the customer's yes made, once it has its number. */
  const orderOf = (
    quoteId: string
  ):
    | { readonly id: string; readonly number: string; readonly date: string }
    | undefined =>
    data.db
      .prepare(
        `SELECT d.id AS id, d.number AS number, d.date AS date FROM ${ORDER_FROM_SQL}
          AND d.finalized_at IS NOT NULL`
      )
      .get(quoteId) as { id: string; number: string; date: string } | undefined;
  const hasCancelledOrder = (quoteId: string): boolean =>
    data.db
      .prepare(
        `SELECT 1 FROM commercialdocument_link k
          JOIN commercialdocument_event e ON e.document_id = k.target_id AND e.kind = 'cancelled'
          WHERE k.source_id = ? AND k.kind = 'conversion'`
      )
      .get(quoteId) !== undefined;
  outputs.register({
    code: "order-summary",
    layouts: { A4: ORDER_SUMMARY },
    choices: DOCUMENT_RULES["order-summary"],
    title: (quoteId) => nameOf("order-summary", quoteOf(quoteId)),
    fileName: (_quoteId, _params, printed) => ({
      of: customerOf(printed),
      document: OUTPUT_NAMES["order-summary"],
      detail: (printed["order"] as { readonly number: string }).number,
    }),
    // Kept with its order. One whose yes was taken back has none; a later yes has a paper of its own,
    // and the first keeps the mark every file has it under.
    frozen: (quoteId) => {
      const order = orderOf(quoteId);
      return order === undefined
        ? false
        : hasCancelledOrder(quoteId)
          ? order.id
          : true;
    },
    data: (quoteId, company) => {
      const quote = quoteOf(quoteId);
      const order = orderOf(quoteId);
      if (order === undefined)
        throw crmError(
          "WRONG_STATUS",
          "Sipariş özeti teklif kabul edilince oluşur."
        );
      return { company, ...offerOf("order-summary", quote), order };
    },
  });
  outputs.register({
    code: "account-card",
    layouts: { A4: ACCOUNT_CARD },
    title: (accountId) =>
      `${OUTPUT_NAMES["account-card"]} · ${String(need(accountId, ACCOUNT.id)["name"])}`,
    fileName: (_accountId, _params, printed) => ({
      of: customerOf(printed),
      document: OUTPUT_NAMES["account-card"],
      detail: clock.today(),
    }),
    data: (accountId, company) => {
      const row = need(accountId, ACCOUNT.id);
      return {
        company,
        document: headed("account-card"),
        customer: {
          name: row["name"],
          owner: row["owner_name"],
          phone: row["phone"],
          email: row["email"],
          taxNumber: row["tax_number"],
          address: addressOf([
            row["address"] as string | null,
            row["district"] as string | null,
            row["city"] as string | null,
          ]),
        },
        people: record(CONTACT_PERSON.id)
          .list({
            search: "",
            filters: { account: [accountId] },
            sort: { field: "name", direction: "asc" },
            offset: 0,
            limit: 100,
          })
          .rows.map((person) => ({
            name: person["name"],
            title: person["title"],
            role:
              person["role"] === null
                ? null
                : labelOf(CONTACT_ROLES, person["role"] as string),
            phone: person["phone"],
            email: person["email"],
          })),
        opportunities: data.db
          .prepare(
            `SELECT f.title AS name, g.name AS stage, o.decision_date AS decisionDate,
               o.expected_amount AS amount FROM casefile_file f
             JOIN opportunity_opportunity o ON o.file_id = f.id AND o.deleted_at IS NULL
             JOIN crm_stage g ON g.stage_key = f.stage AND g.deleted_at IS NULL
             WHERE f.party_id = ? AND f.deleted_at IS NULL AND f.state IN ('open', 'on_hold')
             ORDER BY o.decision_date, f.title`
          )
          .all(accountId),
        activities: (
          data.db
            .prepare(
              `SELECT substr(v.done_at, 1, 10) AS day, v.kind AS kind, v.subject AS subject,
                 v.outcome AS outcome, s.name AS owner FROM crm_activity v
               LEFT JOIN employee_staff s ON s.id = v.owner_id
               WHERE v.account_id = ? AND v.status = 'done' AND v.deleted_at IS NULL
               ORDER BY v.done_at DESC, v.id DESC LIMIT 15`
            )
            .all(accountId) as { kind: string }[]
        ).map((activity) => ({
          ...activity,
          kind: labelOf(ACTIVITY_KINDS, activity.kind),
        })),
      };
    },
  });
  outputs.register({
    code: "agenda",
    layouts: { "A4-landscape": AGENDA_PRINT },
    // The record is the first day; the last day and the person are its choices.
    title: (from, params) => {
      const { to = from } = agendaChoices.parse(params);
      return `${OUTPUT_NAMES.agenda} · ${daysText(from, to)}`;
    },
    fileName: (from, params) => {
      const { owner, to = from } = agendaChoices.parse(params);
      return {
        of:
          owner === undefined || owner === null
            ? null
            : (need(owner, EMPLOYEE.id)["name"] as string),
        document: OUTPUT_NAMES.agenda,
        detail: from === to ? from : `${from} ${to}`,
      };
    },
    data: (from, company, params) => {
      const { owner, to = from } = agendaChoices.parse(params);
      const rows = call<
        readonly {
          readonly account_name: string | null;
          readonly due_at: string;
          readonly kind: string;
          readonly lead_name: string | null;
          readonly owner_name: string | null;
          readonly phone: string | null;
          readonly status: string;
          readonly subject: string;
        }[]
      >("activities.agenda", { from: day.parse(from), to, owner, late: true });
      const planned = rows
        .filter(({ status }) => status === "planned")
        .map((row) => ({
          day: row.due_at.slice(0, 10),
          time: row.due_at.slice(11),
          kind: labelOf(ACTIVITY_KINDS, row.kind),
          subject: row.subject,
          account: row.account_name ?? row.lead_name,
          phone: row.phone,
          owner: row.owner_name,
          blank: "",
        }));
      return {
        company,
        document: headed("agenda", daysText(from, to)),
        // What is late is before the days the paper is about.
        late: planned.filter((row) => row.day < from),
        days: from === to ? "GÜNÜN İŞLERİ" : "BU HAFTA",
        rows: planned.filter((row) => row.day >= from),
      };
    },
  });
};

export { registerOutputs };
