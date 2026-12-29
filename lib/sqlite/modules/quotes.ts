import { formatMoney } from "@handijitcom/app-kit";
import type { Kurus } from "@handijitcom/decimal";
import type { ProductId, ProductVat } from "@handijitcom/domain-product";
import { createStore } from "@handijitcom/data/sqlite";
import { addDays, instantToZonedTime } from "@handijitcom/date";
import type {
  CommercialDocument,
  DocumentDiscount,
  DocumentLine,
  LineInput,
} from "@handijitcom/domain-commercial-document";
import {
  COMMERCIAL_DOCUMENT_TABLES,
  seriesRecordService,
} from "@handijitcom/domain-commercial-document/sqlite";
import type { Opportunity } from "@handijitcom/domain-opportunity";
import { refusalOf } from "@handijitcom/engine-kit";
import type { RecordService } from "@handijitcom/engine-kit";
import {
  columnReader,
  operation,
  operationTable,
  tableView,
  withColumns,
  workText,
} from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  crmError,
  DECISION_DAYS,
  discountTogether,
  NUMBER_SERIES,
  NUMBERED_DOCUMENTS,
  PIECE,
  PRODUCT_TYPE,
  QUOTE,
  ORDER_FROM_SQL,
  QUOTE_STATE_SQL,
  RELATED_TYPES,
} from "@handijitcom/engine-sales-crm";
import type { QuoteLine, QuoteState } from "@handijitcom/engine-sales-crm";
import { z } from "zod";

import { day, id, reason } from "../input";
import { CRM_TABLE, SENT_FROM_SQL, SENT_SQL } from "../schema";
import { MORNING, writeScanned } from "../tasks";
import type { CrmWorld } from "../world";

/** domain-commercial-document's types: the quote, and the order summary an accepted one becomes. */
const QUOTE_DOCUMENT = "quote";
const ORDER_DOCUMENT = "sales_order";

const WHOLE = 10_000;

/** The source of an opportunity opened behind its quote; one the user opens is "manual". */
const OPENED_WITH_QUOTE = "quote";

const stateOf = (
  quote: Pick<CommercialDocument, "finalizedAt" | "outcome" | "validUntil">,
  today: string
): QuoteState => {
  if (quote.finalizedAt === null) return "draft";
  if (quote.outcome === "superseded") return "superseded";
  if (quote.outcome === "accepted" || quote.outcome === "converted")
    return "accepted";
  if (quote.outcome === "rejected") return "rejected";
  return (quote.validUntil as string) < today ? "expired" : "sent";
};

const lineOf = (line: DocumentLine): QuoteLine => ({
  id: line.id,
  product: line.item?.id ?? null,
  description: line.description,
  quantity: line.quantity,
  unit: line.unitCode as string,
  unitPrice: line.unitPrice,
  discount: line.discountRates[0] ?? 0,
  vatRate: line.vatRate,
  amount: line.grossAmount - line.lineDiscount,
});

const lineInput = z.object({
  /** A line of the draft keeps its id; none: a new line. */
  id: id.nullish(),
  product: id.nullish(),
  description: z.string().trim().min(1, "Açıklama yazın.").max(500),
  quantity: z.number().int().positive("Miktar yazın."),
  unit: z
    .string()
    .regex(/^[A-Z0-9]{2,3}$/, "Birim bulunamadı.")
    .default(PIECE),
  /** KDV hariç. */
  unitPrice: z.number().int().min(0),
  discount: z.number().int().min(0).max(10_000).default(0),
  /** Empty: the card's, its group's or the company's rate, as it is when the line is written. */
  vatRate: z.number().int().min(0).max(10_000).nullish(),
});

/** The discount of the whole quote: an amount, or a rate the lines are counted by anew. */
const discountInput = z
  .union([
    z.strictObject({ amount: z.number().int().positive() }),
    z.strictObject({ rate: z.number().int().min(1).max(WHOLE) }),
  ])
  .nullable();

/** What the discount of the whole quote is of it, in `Pct2`. */
const wholeRate = ({
  documentDiscountInput: given,
  totals: { documentDiscount, subtotal },
}: CommercialDocument): number => {
  if (given === null) return 0;
  if ("rate" in given) return given.rate;
  const before = subtotal + documentDiscount;
  return before === 0 ? 0 : Math.round((documentDiscount * WHOLE) / before);
};

/** What each quote of a page offers, in the order it is written. */
const WORK_SQL = `SELECT x.document_id AS id,
    json_group_array(x.description ORDER BY x.position) AS work FROM commercialdocument_line x
  WHERE x.document_id IN (SELECT value FROM json_each(?1)) AND x.deleted_at IS NULL
  GROUP BY x.document_id`;

/** The quotes sent whose last day is over while their opportunity still waits: one task each. */
const remindExpired = ({
  clock,
  data,
}: Pick<CrmWorld, "clock" | "data">): number => {
  const today = clock.today();
  const rows = data.db
    .prepare(
      `SELECT t.id AS id, t.number AS number, t.account_id AS account, f.title AS name,
         f.owner_user_id AS owner
       FROM commercialdocument_document t
       JOIN opportunity_opportunity o ON o.id = t.origin_id AND o.deleted_at IS NULL
       JOIN casefile_file f ON f.id = o.file_id AND f.state = 'open'
       WHERE t.type = '${QUOTE_DOCUMENT}' AND t.origin_type = '${RELATED_TYPES.opportunity}'
         AND t.deleted_at IS NULL AND ${QUOTE_STATE_SQL} = 'expired'`
    )
    .all() as unknown as {
    readonly id: string;
    readonly number: string;
    readonly account: string;
    readonly name: string;
    readonly owner: string | null;
  }[];
  return rows.filter(
    (row) =>
      writeScanned(data, {
        key: `quote-expired:${row.id}`,
        kind: "task",
        subject: `Süresi dolan teklif: ${row.number}, ${row.name}`,
        ownerId: row.owner,
        accountId: row.account,
        related: { type: RELATED_TYPES.quote, id: row.id },
        dueAt: `${today}T${MORNING}`,
      }) !== null
  ).length;
};

/** What an accepted quote brings: its order, numbered, and the order summary kept as it was then. */
const issueOrder = (
  { data, outputs, services }: Pick<CrmWorld, "data" | "outputs" | "services">,
  quoteId: string,
  date: string
): void => {
  const { documents } = services;
  const begun = data.db
    .prepare(`SELECT d.id AS id, d.version AS version FROM ${ORDER_FROM_SQL}`)
    .get(quoteId) as { id: string; version: number } | undefined;
  const order = begun ?? documents.convert([quoteId], ORDER_DOCUMENT, { date });
  documents.finalize(order.id, order.version);
  outputs.render({ output: "order-summary", record: quoteId });
};

/**
 * Finishes the quotes 1.0.2 and before left accepted with no order: accepting was not written whole
 * then, and one cut halfway could neither be accepted again nor print its order summary.
 */
const finishAccepted = (world: CrmWorld): void => {
  const { call, data } = world;
  const rows = data.db
    .prepare(
      `SELECT t.id AS id, t.subtotal AS subtotal, o.id AS opportunity, f.state AS state,
         (SELECT max(e.created_at) FROM commercialdocument_event e
          WHERE e.document_id = t.id AND e.kind = 'accepted') AS accepted_at
       FROM commercialdocument_document t
       JOIN opportunity_opportunity o ON o.id = t.origin_id AND o.deleted_at IS NULL
       JOIN casefile_file f ON f.id = o.file_id
       WHERE t.type = '${QUOTE_DOCUMENT}' AND t.origin_type = '${RELATED_TYPES.opportunity}'
         AND t.deleted_at IS NULL AND ${QUOTE_STATE_SQL} = 'accepted'
         AND NOT EXISTS (SELECT 1 FROM commercialdocument_link k
           JOIN commercialdocument_document d ON d.id = k.target_id
           WHERE k.source_id = t.id AND k.kind = 'conversion' AND d.finalized_at IS NOT NULL)`
    )
    .all() as unknown as {
    readonly id: string;
    readonly subtotal: number;
    readonly opportunity: string;
    readonly state: string;
    readonly accepted_at: string;
  }[];
  for (const row of rows)
    try {
      data.transaction(() => {
        const { date } = instantToZonedTime(Date.parse(row.accepted_at));
        issueOrder(world, row.id, date);
        // One closed by hand since stays as its owner closed it.
        if (row.state === "open")
          call("sales.opportunity.win", {
            id: row.opportunity,
            amount: row.subtotal,
            order: row.id,
          });
      });
    } catch (error) {
      // Refused (a number series closed since): the day starts, and the next start tries again.
      refusalOf(error);
    }
};

/**
 * `quotes`: the quote is domain-commercial-document's, made for an opportunity. A draft changes as
 * a whole; a sent one only by a new version; an accepted one becomes the order summary and wins its
 * opportunity.
 */
const quotesModule = (world: CrmWorld): OperationTable => {
  const {
    bridge,
    call,
    clock,
    companyRate,
    data,
    operations,
    outputs,
    services,
    settings,
  } = world;
  const { documents } = services;
  /** The rate of a line written without one: its card's, else the group's, else the company's. */
  const rateOf = (card: ProductId | null): number =>
    card === null
      ? companyRate()
      : (services.products.vat.of(card, "sale") as ProductVat).rate;
  const { opportunities } = services.opportunities;
  const reasons = createStore(data, CRM_TABLE.discount_reason);
  const sendings = createStore(data, CRM_TABLE.quote_sent);
  for (const [type, prefix, name] of [
    [QUOTE_DOCUMENT, "TKL", "Teklif"],
    [ORDER_DOCUMENT, "SIP", "Sipariş özeti"],
  ] as const)
    if (documents.series.list({ documentType: type }).length === 0)
      documents.series.create({
        prefix,
        name,
        documentType: type,
        isDefault: true,
      });

  const need = (quoteId: string): CommercialDocument => {
    const quote = documents.get(quoteId);
    if (quote?.type !== QUOTE_DOCUMENT)
      throw crmError("NOT_FOUND", "Teklif bulunamadı; silinmiş olabilir.");
    return quote;
  };
  const draftOf = (quoteId: string): CommercialDocument => {
    const quote = need(quoteId);
    if (quote.finalizedAt !== null)
      throw crmError(
        "WRONG_STATUS",
        "Gönderilen teklif değişmez; “Düzelt (yeni sürüm)” deyin."
      );
    return quote;
  };
  /** An amount off is never more than the lines come to; the write is taken back when it is. */
  const withinTotal = (quote: CommercialDocument): CommercialDocument => {
    const { documentDiscountInput: given, totals } = quote;
    const whole = totals.subtotal + totals.documentDiscount;
    if (given !== null && "amount" in given && given.amount > whole)
      throw crmError(
        "INVALID",
        `İskonto teklifin tutarını (${formatMoney(whole as Kurus)}) aşamaz.`,
        "discount"
      );
    return quote;
  };
  /** A sent quote still waiting for its answer; one whose days are over may still get it. */
  const waitingOf = (quoteId: string): CommercialDocument => {
    const quote = need(quoteId);
    const state = stateOf(quote, clock.today());
    if (state !== "sent" && state !== "expired")
      throw crmError(
        "WRONG_STATUS",
        state === "draft"
          ? "Önce teklifi gönderin."
          : "Bu teklif zaten sonuçlandı."
      );
    return quote;
  };
  const orderOf = (
    quoteId: string
  ): { readonly id: string; readonly number: string } | undefined =>
    data.db
      .prepare(
        `SELECT d.id AS id, d.number AS number FROM ${ORDER_FROM_SQL} LIMIT 1`
      )
      .get(quoteId) as { id: string; number: string } | undefined;
  const opportunityOf = (quote: CommercialDocument): Opportunity =>
    opportunities.get((quote.origin as { id: string }).id) as Opportunity;
  const openOpportunity = (card: Opportunity): Opportunity => {
    if (card.state !== "open")
      throw crmError(
        "WRONG_STATUS",
        "Yalnız açık fırsata teklif verilir; önce “Yeniden aç” deyin.",
        "opportunity"
      );
    return card;
  };
  /** An opportunity has one quote that is written or waits for its answer. */
  const requireNoOther = (opportunityId: string, quoteId: string): void => {
    const other = data.db
      .prepare(
        `SELECT t.number AS number FROM commercialdocument_document t
         WHERE t.type = '${QUOTE_DOCUMENT}' AND t.origin_type = '${RELATED_TYPES.opportunity}'
           AND t.origin_id = ?1 AND t.deleted_at IS NULL AND t.id <> ?2
           AND t.id <> coalesce((SELECT d.revision_of FROM commercialdocument_document d
             WHERE d.id = ?2), '')
           AND ${QUOTE_STATE_SQL} IN ('draft','sent','expired') LIMIT 1`
      )
      .get(opportunityId, quoteId) as { number: string | null } | undefined;
    if (other !== undefined)
      throw crmError(
        "CONFLICT",
        other.number === null
          ? "Bu fırsatın hazırlanan bir teklifi var; onu açın."
          : `Bu fırsatın ${other.number} numaralı teklifi yanıt bekliyor; onun yeni sürümünü çıkarın.`,
        "opportunity"
      );
  };

  /**
   * Whether an opportunity was written to by hand since its first quote was made. Read through the
   * journal, which answers its packed entries too; a file that no longer says when that was says yes.
   */
  const isWorkedOn = (opportunityId: string): boolean => {
    const entries = (table: string, sql: string) =>
      (data.db.prepare(sql).all(opportunityId) as { id: string }[]).flatMap(
        ({ id: rowId }) =>
          data.journal.read({ table, rowId, limit: Number.MAX_SAFE_INTEGER })
      );
    const begun = entries(
      "commercialdocument_document",
      `SELECT id FROM commercialdocument_document
       WHERE origin_type = '${RELATED_TYPES.opportunity}' AND origin_id = ?`
    )
      .filter(({ op }) => op === "insert")
      .map(({ seq }) => seq);
    if (begun.length === 0) return true;
    const first = Math.min(...begun);
    return [
      ...entries(
        "opportunity_opportunity",
        "SELECT id FROM opportunity_opportunity WHERE id = ?"
      ),
      ...entries(
        "casefile_file",
        "SELECT file_id AS id FROM opportunity_opportunity WHERE id = ?"
      ),
      ...entries(
        "crm_opportunity_detail",
        "SELECT id FROM crm_opportunity_detail WHERE opportunity_id = ?"
      ),
    ].some(({ op, seq }) => op === "update" && seq > first);
  };

  /**
   * Whether a draft's opportunity goes with it: it was opened behind the quote, and nothing else
   * was put on it since. A change by hand is any write to it after its first quote's row; its own
   * going and coming back with the quote is none.
   */
  const goesWithDraft = (quote: CommercialDocument): boolean =>
    data.db
      .prepare(
        `SELECT 1 FROM opportunity_opportunity o
         WHERE o.id = ?1 AND o.deleted_at IS NULL AND o.source = '${OPENED_WITH_QUOTE}'
           AND NOT EXISTS (SELECT 1 FROM commercialdocument_document d
             WHERE d.origin_type = '${RELATED_TYPES.opportunity}' AND d.origin_id = o.id
               AND d.id <> ?2 AND d.deleted_at IS NULL)
           AND NOT EXISTS (SELECT 1 FROM crm_activity v WHERE v.deleted_at IS NULL
             AND ((v.related_type = '${RELATED_TYPES.opportunity}' AND v.related_id = o.id)
               OR (v.related_type = '${RELATED_TYPES.quote}' AND v.related_id = ?2)))
           AND NOT EXISTS (SELECT 1 FROM attachment_document x WHERE x.deleted_at IS NULL
             AND x.entity_type = '${RELATED_TYPES.opportunity}' AND x.entity_id = o.id)
           AND NOT EXISTS (SELECT 1 FROM attachment_document x WHERE x.deleted_at IS NULL
             AND x.entity_type = '${RELATED_TYPES.quote}' AND x.entity_id = ?2)
           AND NOT EXISTS (SELECT 1 FROM opportunity_contact_role r
             WHERE r.opportunity_id = o.id AND r.deleted_at IS NULL)`
      )
      .get((quote.origin as { id: string }).id, quote.id) !== undefined &&
    !isWorkedOn((quote.origin as { id: string }).id);

  /** Whose a customer's new job is: their own person, or the only one who works here. */
  const ownerOf = (account: string): string | null => {
    const working = data.db
      .prepare(
        "SELECT id FROM employee_staff WHERE status = 'active' AND deleted_at IS NULL"
      )
      .all()
      .map((row) => (row as { id: string }).id);
    const own = call<{ owner: string | null } | null>(
      "party.account:get",
      account
    )?.owner;
    if (own !== null && own !== undefined && working.includes(own)) return own;
    return working.length === 1 ? (working[0] as string) : null;
  };

  const today = clock.today;
  const quotes = tableView(data, {
    table: COMMERCIAL_DOCUMENT_TABLES.document,
    joins: `LEFT JOIN opportunity_opportunity o ON o.id = t.origin_id
      LEFT JOIN casefile_file f ON f.id = o.file_id
      LEFT JOIN party_account a ON a.id = t.account_id
      LEFT JOIN party_contact c ON c.id = a.contact_id
      LEFT JOIN employee_staff s ON s.id = f.owner_user_id`,
    select:
      () => `t.number AS number, t.revision_no + 1 AS revision, t.origin_id AS opportunity,
      f.title AS opportunity_name, t.account_id AS account, c.name AS account_name,
      NULLIF(c.phone_e164, '') AS account_phone, NULLIF(t.document_discount, 0) AS discount,
      t.discount_rate AS discount_rate, f.owner_user_id AS owner, s.name AS owner_name, t.date AS date,
      t.valid_until AS valid_until, t.subtotal AS subtotal, t.grand_total AS grand_total,
      ${QUOTE_STATE_SQL} AS state`,
    where: `t.type = '${QUOTE_DOCUMENT}' AND t.origin_type = '${RELATED_TYPES.opportunity}'`,
    filters: {
      state: (value) => {
        const wanted = [value].flat().map(String);
        return {
          sql: `${QUOTE_STATE_SQL} IN (${wanted.map(() => "?").join(", ")})`,
          params: wanted,
        };
      },
      owner: "f.owner_user_id",
      account: "t.account_id",
      opportunity: "t.origin_id",
    },
    sorts: { date: "t.date", valid_until: "t.valid_until" },
    name: "t.created_at DESC",
    search:
      "(coalesce(t.search, '') || ' ' || coalesce(c.search, '') || ' ' || coalesce(f.search, ''))",
  });
  const view = withColumns(quotes, {
    columns: ["work"],
    read: columnReader(data, WORK_SQL, ({ work }) => ({
      work: workText(work as string) || null,
    })),
  });

  const record: RecordService = {
    ...view,
    save: ({ values }, previous) => {
      if (previous !== null)
        throw crmError("WRONG_STATUS", "Teklif kendi sayfasından değişir.");
      const card = openOpportunity(
        opportunities.get(values["opportunity"] as string) as Opportunity
      );
      requireNoOther(card.id, "");
      const date = today();
      return documents.createDraft({
        type: QUOTE_DOCUMENT,
        date,
        validUntil: addDays(date, Number(settings.read("quotes.validDays"))),
        accountId: (card.party as { id: string }).id,
        pricesIncludeVat: false,
        origin: { type: RELATED_TYPES.opportunity, id: card.id },
        lines: [],
      }).id;
    },
    remove: ({ id: quoteId, version }) => {
      const quote = draftOf(quoteId);
      const isAlone = goesWithDraft(quote);
      documents.removeDraft(quoteId, version);
      if (!isAlone) return;
      const card = opportunityOf(quote);
      opportunities.remove(card.id, card.version);
    },
    restore: ({ id: quoteId, version }) => {
      const gone = data.db
        .prepare(
          `SELECT o.id AS id, o.version AS version FROM opportunity_opportunity o
           JOIN commercialdocument_document d ON d.origin_id = o.id
             AND d.origin_type = '${RELATED_TYPES.opportunity}'
           WHERE d.id = ? AND o.deleted_at IS NOT NULL`
        )
        .get(quoteId) as { id: string; version: number } | undefined;
      if (gone !== undefined) opportunities.restore(gone.id, gone.version);
      const quote = documents.restoreDraft(quoteId, version);
      requireNoOther((quote.origin as { id: string }).id, quoteId);
      return view.get(quoteId) as never;
    },
  };

  /** The versions of a quote, the first first. */
  const chainOf = (quote: CommercialDocument): CommercialDocument[] => {
    let first = quote;
    while (first.revisionOf !== null) first = need(first.revisionOf);
    const chain = [first];
    const next = data.db.prepare(
      `SELECT id FROM commercialdocument_document WHERE revision_of = ? AND deleted_at IS NULL`
    );
    for (;;) {
      const found = next.get((chain.at(-1) as CommercialDocument).id) as
        { id: string } | undefined;
      if (found === undefined) return chain;
      chain.push(need(found.id));
    }
  };
  const highest = (quote: CommercialDocument): number =>
    quote.lines.length === 0
      ? 0
      : Math.max(
          ...quote.lines.map((line) =>
            discountTogether(line.discountRates[0] ?? 0, wholeRate(quote))
          )
        );

  const pageOf = (quote: CommercialDocument) => {
    const chain = chainOf(quote);
    const card = opportunityOf(quote);
    const customer = data.db
      .prepare(
        `SELECT a.id AS id, c.name AS name, NULLIF(c.phone_e164, '') AS phone
         FROM party_account a JOIN party_contact c ON c.id = a.contact_id WHERE a.id = ?`
      )
      .get(quote.accountId) as {
      readonly id: string;
      readonly name: string;
      readonly phone: string | null;
    };
    const [why] = reasons.list({
      where: "document_id = ?",
      params: [quote.id],
    });
    const order = orderOf(quote.id);
    return {
      id: quote.id,
      version: quote.version,
      number: quote.number,
      revision: quote.revisionNo + 1,
      date: quote.date,
      validUntil: quote.validUntil as string,
      paymentTerms: quote.paymentMethod ?? "",
      deliveryTerms: quote.deliveryTerms ?? "",
      note: quote.note ?? "",
      state: stateOf(quote, today()),
      rejectReason: quote.decisionReason,
      opportunity: {
        id: card.id,
        name: card.title,
        state: card.state,
        goesWithDraft: quote.finalizedAt === null && goesWithDraft(quote),
      },
      customer,
      person:
        services.opportunities.contacts.list(card.id)[0]?.contact.name ?? null,
      lines: quote.lines.map(lineOf),
      wholeDiscount: quote.documentDiscountInput,
      totals: {
        lines: quote.totals.lineTotal,
        discount: quote.totals.discountTotal - quote.totals.documentDiscount,
        wholeDiscount: quote.totals.documentDiscount,
        subtotal: quote.totals.subtotal,
        vat: quote.totals.vatTotal,
        vatRates: quote.taxes
          .filter(({ type }) => type === "kdv")
          .map(({ amount, rate }) => ({ rate: rate as number, amount })),
        grand: quote.totals.grandTotal,
      },
      discount: {
        limit: Number(settings.read("quotes.discountLimit")),
        /** What the discount of the whole quote is of it, in `Pct2`. */
        whole: wholeRate(quote),
        highest: highest(quote),
        reason: (why?.["reason"] as string | undefined) ?? null,
      },
      order: order === undefined ? null : { ...order },
      revisions: chain.map((each) => ({
        id: each.id,
        revision: each.revisionNo + 1,
        date: each.date,
        grand: each.totals.grandTotal,
        state: stateOf(each, today()),
      })),
    };
  };

  return {
    ...bridge(
      NUMBER_SERIES,
      seriesRecordService(documents, {
        types: NUMBERED_DOCUMENTS.map(({ value }) => value),
      })
    ),
    ...bridge(QUOTE, record),
    ...operationTable(operations, "quotes", {
      /** What a customer's new quote may be for: the open opportunities, each with its live quote. */
      "quotes.quote.startOf": operation({
        input: z.object({ account: id }),
        run: ({ account }) => ({
          owner: ownerOf(account),
          opportunities: data.db
            .prepare(
              `SELECT o.id AS id, f.title AS name, o.expected_amount AS amount,
                 (SELECT t.id FROM commercialdocument_document t
                  WHERE t.type = '${QUOTE_DOCUMENT}' AND t.deleted_at IS NULL
                    AND t.origin_type = '${RELATED_TYPES.opportunity}' AND t.origin_id = o.id
                    AND ${QUOTE_STATE_SQL} IN ('draft','sent','expired')
                  ORDER BY t.created_at DESC, t.id DESC LIMIT 1) AS quote
               FROM opportunity_opportunity o JOIN casefile_file f ON f.id = o.file_id
               WHERE f.party_type = 'party.account' AND f.party_id = ? AND f.state = 'open'
                 AND o.deleted_at IS NULL AND f.deleted_at IS NULL
               ORDER BY o.created_at DESC, o.id DESC`
            )
            .all(account),
        }),
      }),
      /** Yeni teklif: a draft for the customer's opportunity, or for one opened with it. */
      "quotes.quote.start": operation({
        input: z.object({
          account: id,
          /** None: the quote is of a new job, whose opportunity is opened behind it. */
          opportunity: id.nullable().default(null),
          /** Whose job a new one is; default the customer's own person. */
          owner: id.nullable().default(null),
        }),
        write: true,
        run: ({ account, opportunity, owner }) => {
          if (opportunity !== null) {
            const party = opportunities.get(opportunity)?.party;
            if ((party as { id: string } | undefined)?.id !== account)
              throw crmError(
                "INVALID",
                "Bu fırsat başka bir müşterinin.",
                "opportunity"
              );
            return call("quotes.quote:save", { opportunity });
          }
          const date = today();
          const job = call<{ id: string; version: number }>(
            "sales.opportunity:save",
            {
              name: `${date.split("-").reverse().join(".")} teklifi`,
              account,
              owner: owner ?? ownerOf(account),
              decision_date: addDays(date, DECISION_DAYS),
            }
          );
          opportunities.save({
            id: job.id,
            version: job.version,
            source: OPENED_WITH_QUOTE,
          });
          return call("quotes.quote:save", { opportunity: job.id });
        },
      }),
      "quotes.quote.open": operation({
        input: z.object({ id }),
        run: ({ id: quoteId }) => pageOf(need(quoteId)),
      }),
      "quotes.quote.write": operation({
        input: z.object({
          id,
          version: z.number().int(),
          validUntil: day,
          paymentTerms: z.string().trim().max(300).default(""),
          deliveryTerms: z.string().trim().max(300).default(""),
          note: z.string().trim().max(2000).default(""),
          lines: z.array(lineInput).max(500),
          /** Not said: it stays as it is. */
          discount: discountInput.optional(),
        }),
        undo: "Teklif değişti",
        run: ({ id: quoteId, version, discount, lines, ...head }) => {
          const quote = draftOf(quoteId);
          if (head.validUntil < quote.date)
            throw crmError(
              "INVALID",
              "Geçerlilik günü teklif gününden önce olamaz.",
              "validUntil"
            );
          const own = new Set(quote.lines.map((line) => line.id));
          const saved = documents.updateDraft(quoteId, version, {
            validUntil: head.validUntil,
            paymentMethod: head.paymentTerms || null,
            deliveryTerms: head.deliveryTerms || null,
            note: head.note || null,
            ...(discount === undefined
              ? {}
              : { documentDiscount: discount as DocumentDiscount | null }),
            lines: lines.map((line): LineInput => {
              const card = line.product
                ? services.products.products.get(line.product as never)
                : null;
              return {
                ...(line.id && own.has(line.id) ? { id: line.id } : {}),
                item:
                  card === null ? null : { type: PRODUCT_TYPE, id: card.id },
                itemCode: card?.code ?? null,
                description: line.description,
                quantity: line.quantity as never,
                unitCode: line.unit,
                unitPrice: line.unitPrice as never,
                discountRates:
                  line.discount === 0 ? [] : [line.discount as never],
                vatRate: (line.vatRate ?? rateOf(card?.id ?? null)) as never,
              };
            }),
          });
          return pageOf(withinTotal(saved));
        },
      }),
      /** "İskonto uygula" of a list: the discount of the whole draft alone. */
      "quotes.quote.discount": operation({
        input: z.object({ id, discount: discountInput }),
        undo: "Teklifin iskontosu",
        run: ({ discount, id: quoteId }) => {
          withinTotal(
            documents.updateDraft(quoteId, draftOf(quoteId).version, {
              documentDiscount: discount as DocumentDiscount | null,
            })
          );
          return view.get(quoteId);
        },
      }),
      "quotes.quote.newRevision": operation({
        input: z.object({ id }),
        undo: "Teklifin yeni sürümü çıkarıldı",
        run: ({ id: quoteId }) => {
          const quote = waitingOf(quoteId);
          openOpportunity(opportunityOf(quote));
          const [started] = chainOf(quote).filter(
            (each) => each.finalizedAt === null
          );
          // The version somebody began is the one to go on with.
          if (started !== undefined) return { id: started.id };
          const draft = documents.revise(quoteId);
          const date = today();
          return {
            id: documents.updateDraft(draft.id, draft.version, {
              date,
              validUntil: addDays(
                date,
                Number(settings.read("quotes.validDays"))
              ),
            }).id,
          };
        },
      }),
      "quotes.quote.diff": operation({
        input: z.object({ before: id, after: id }),
        run: ({ after, before }) => {
          need(before);
          need(after);
          return documents.compareRevisions(before, after);
        },
      }),
      "quotes.quote.send": operation({
        input: z.object({
          id,
          version: z.number().int().nullish(),
          reason: reason.nullish(),
        }),
        write: true,
        run: ({ id: quoteId, reason: why, version }) => {
          const quote = draftOf(quoteId);
          const card = openOpportunity(opportunityOf(quote));
          requireNoOther(card.id, quoteId);
          if (quote.lines.length === 0)
            throw crmError("INVALID", "Teklife en az bir satır ekleyin.");
          if ((quote.validUntil as string) < today())
            throw crmError(
              "INVALID",
              "Geçerlilik günü geçmiş; yeni bir gün yazın.",
              "validUntil"
            );
          const limit = Number(settings.read("quotes.discountLimit"));
          const most = highest(quote);
          if (most > limit) {
            if (!why)
              throw crmError(
                "INVALID",
                "İskonto sınırı aşılıyor; gerekçesini yazın.",
                "reason",
                { reason: "discountReason", limit, highest: most }
              );
            const given = {
              max_discount_pct: most,
              limit_pct: limit,
              reason: why,
            };
            // A sending cut halfway in 1.0.2 and before left its reason behind.
            const [kept] = reasons.list({
              where: "document_id = ?",
              params: [quoteId],
            });
            if (kept === undefined)
              reasons.insert({ document_id: quoteId, ...given });
            else
              reasons.update(
                kept["id"] as string,
                kept["version"] as number,
                given
              );
          }
          documents.finalize(quoteId, version ?? quote.version);
          const sent = documents.recordSent(quoteId, {
            channel: "manual",
            date: today(),
          });
          sendings.insert(
            data.db
              .prepare(`SELECT ${SENT_SQL} FROM ${SENT_FROM_SQL} AND t.id = ?`)
              .get(quoteId) as Record<string, unknown>
          );
          // Kept as it is sent: what the company changes later never reaches it.
          outputs.render({ output: "quote", record: quoteId });
          return pageOf(sent);
        },
      }),
      "quotes.quote.decide": operation({
        input: z
          .object({
            id,
            accepted: z.boolean(),
            reason: z.string().trim().max(300).default(""),
          })
          .refine(({ accepted, reason: why }) => accepted || why.length >= 3, {
            message: "Ret nedenini yazın.",
            path: ["reason"],
          }),
        write: true,
        run: ({ accepted, id: quoteId, reason: why }) => {
          const quote = waitingOf(quoteId);
          // A version begun after this one says nothing once the customer has answered.
          for (const each of chainOf(quote))
            if (each.finalizedAt === null)
              documents.removeDraft(each.id, each.version);
          if (!accepted) {
            documents.setOutcome(quoteId, "rejected", why);
            return pageOf(need(quoteId));
          }
          const card = opportunityOf(quote);
          documents.setOutcome(quoteId, "accepted");
          issueOrder(world, quoteId, today());
          call("sales.opportunity.win", {
            id: card.id,
            amount: quote.totals.subtotal,
            order: quoteId,
          });
          return pageOf(need(quoteId));
        },
      }),
      /**
       * Takes the customer's answer back: the order is cancelled and keeps its number, the quote
       * waits again, and the opportunity it won is open again. A month that is over stays as it
       * was: what was won is taken off today.
       */
      "quotes.quote.decide.reverse": operation({
        input: z.object({ id }),
        write: true,
        run: ({ id: quoteId }) => {
          const quote = need(quoteId);
          const state = stateOf(quote, today());
          if (state !== "accepted" && state !== "rejected")
            throw crmError(
              "WRONG_STATUS",
              "Bu teklife henüz yanıt yazılmadı; geri alınacak bir şey yok."
            );
          const card = opportunityOf(quote);
          requireNoOther(card.id, quoteId);
          if (state === "accepted") {
            const order = orderOf(quoteId);
            if (order !== undefined)
              documents.cancel(order.id, {
                reason: "Teklifin kabulü geri alındı",
                date: today(),
              });
          }
          documents.setOutcome(quoteId, "considering");
          if (state === "accepted" && card.state === "done")
            call("sales.opportunity.reopen", { id: card.id });
          return pageOf(need(quoteId));
        },
      }),
    }),
  };
};

export {
  finishAccepted,
  ORDER_DOCUMENT,
  QUOTE_DOCUMENT,
  quotesModule,
  remindExpired,
};
