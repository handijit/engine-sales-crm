import type {
  ReportColumn,
  ReportDefinition,
  ReportFilter,
  ReportGroup,
} from "@handijitcom/report";

import {
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  LEAD_STATUSES,
  RELATED_TYPES,
} from "./lists";
import { GOAL_PERIODS } from "./records/goals";
import { QUOTE_STATES } from "./records/quotes";
import {
  CLOSING_MOVES_SQL,
  GOAL_ACHIEVED_SQL,
  labelSql,
  LAST_CONTACT_SQL,
  QUOTE_STATE_SQL,
  TODAY_SQL,
} from "./sql";

/** Raporlar's headings by the module their reports come with, in order. */
const REPORT_GROUPS: readonly ReportGroup[] = Object.freeze([
  { id: "sales", label: "Satış" },
  { id: "activities", label: "Ekip" },
  { id: "followups", label: "Müşteri" },
  { id: "catalog", label: "Ürün ve hizmet" },
]);

const words = (
  key: string,
  label: string,
  more: Partial<ReportColumn> = {}
): ReportColumn => ({ key, label, kind: "text", ...more });
const date = (key: string, label: string): ReportColumn => ({
  key,
  label,
  kind: "date",
  sort: true,
});
/** A customer's phone as it is read, "0532 900 00 00"; one from abroad as it is kept. */
const PHONE_SQL = `CASE WHEN c.phone_e164 LIKE '+90__________'
  THEN '0' || substr(c.phone_e164, 4, 3) || ' ' || substr(c.phone_e164, 7, 3) || ' '
    || substr(c.phone_e164, 10, 2) || ' ' || substr(c.phone_e164, 12, 2)
  ELSE coalesce(NULLIF(c.phone_e164, ''), '–') END`;
const money = (key: string, label: string): ReportColumn => ({
  key,
  label,
  kind: "money",
  sort: true,
  total: "sum",
});
const count = (key: string, label: string): ReportColumn => ({
  key,
  label,
  kind: "integer",
  sort: true,
  total: "sum",
});

const OWNER = words("owner", "Sorumlu", { sort: "owner_sort" });
const ACCOUNT = words("account", "Müşteri", { sort: "account_sort" });
const GROUP = words("product_group", "Ürün grubu");
const BY_OWNER = { key: "owner", label: "Sorumluya göre", columns: ["owner"] };
const BY_GROUP = {
  key: "product_group",
  label: "Ürün grubuna göre",
  columns: ["product_group"],
};

const SEARCH_OWNER: ReportFilter = {
  key: "owner",
  label: "Sorumlu",
  type: "search",
  column: "owner_search",
};
const SEARCH_GROUP: ReportFilter = {
  key: "product_group",
  label: "Ürün grubu",
  type: "search",
  column: "group_search",
};
const period = (
  column: string,
  label: string,
  start: "all" | "month" | "year"
): ReportFilter => ({
  key: "day",
  label,
  type: "dateRange",
  column,
  default: start,
});

/** The columns a responsible person gives; `s` is their row. */
const OWNER_SQL = `coalesce(s.name, 'Sorumlusu yok') AS owner,
  coalesce(s.name_sort, '') AS owner_sort, coalesce(s.search, '') AS owner_search`;
const ACCOUNT_SQL =
  "coalesce(c.name, '–') AS account, coalesce(c.name_sort, '') AS account_sort";
/**
 * A column of an activity's customer, `v`: read for the rows a page shows alone, where a join
 * would look the customer up of every activity ever done.
 */
const accountOf = (column: "name" | "name_sort"): string =>
  `(SELECT c.${column} FROM party_account a JOIN party_contact c ON c.id = a.contact_id
          WHERE a.id = v.account_id)`;
const GROUP_SQL =
  "coalesce(u.name, 'Grupsuz') AS product_group, crm_search(coalesce(u.name, '')) AS group_search";

const OPPORTUNITIES = `opportunity_opportunity o
  JOIN casefile_file f ON f.id = o.file_id AND f.deleted_at IS NULL
  LEFT JOIN crm_opportunity_detail d ON d.opportunity_id = o.id AND d.deleted_at IS NULL
  LEFT JOIN product_group u ON u.id = d.product_group_id
  LEFT JOIN employee_staff s ON s.id = f.owner_user_id
  LEFT JOIN party_account a ON a.id = f.party_id
  LEFT JOIN party_contact c ON c.id = a.contact_id`;
const RESPONSIBLE = `JOIN party_contact c ON c.id = a.contact_id AND c.deleted_at IS NULL
  LEFT JOIN employee_staff s ON s.contact_id = a.responsible_id AND s.deleted_at IS NULL`;

/** The engine's reports (Raporlar): the screen, printout and Excel of each come from it. */
const REPORTS: readonly ReportDefinition[] = Object.freeze([
  {
    id: "funnel",
    group: "sales",
    title: "Satış hunisi",
    description:
      "Açık fırsatlar aşamasına göre: sayı, tutar ve ağırlıklı tahmin.",
    keywords: "tahmin aşama açık fırsat olasılık",
    source: `SELECT o.id AS id, g.name AS stage, g.sort_order AS stage_order, f.title AS name,
        ${ACCOUNT_SQL}, ${OWNER_SQL}, ${GROUP_SQL}, o.decision_date AS decision_date,
        g.probability AS probability, 1 AS opportunities,
        coalesce(o.expected_amount, 0) AS amount,
        (coalesce(o.expected_amount, 0) * g.probability + 5000) / 10000 AS weighted
      FROM ${OPPORTUNITIES}
      JOIN crm_stage g ON g.stage_key = f.stage AND g.deleted_at IS NULL
      WHERE o.deleted_at IS NULL AND f.state = 'open'`,
    rowKey: "id",
    columns: [
      words("stage", "Aşama", { sort: "stage_order" }),
      words("name", "Fırsat"),
      ACCOUNT,
      OWNER,
      GROUP,
      date("decision_date", "Karar tarihi"),
      count("opportunities", "Fırsat sayısı"),
      money("amount", "Tutar"),
      money("weighted", "Ağırlıklı tahmin"),
    ],
    filters: [
      period("decision_date", "Karar tarihi", "all"),
      SEARCH_OWNER,
      SEARCH_GROUP,
    ],
    groupings: [
      { key: "stage", label: "Aşamaya göre", columns: ["stage"] },
      BY_OWNER,
      BY_GROUP,
    ],
    defaultGrouping: "stage",
    sort: { key: "stage", direction: "asc" },
  },
  {
    id: "won-lost",
    group: "sales",
    title: "Kazanılan ve kaybedilen fırsatlar",
    description:
      "Kapanan fırsatlar, kayıp nedenleri ve rakipler; yeniden açılan, açıldığı gün eksi yazılır.",
    keywords: "kazanma kayıp neden rakip",
    source: `SELECT m.id || m.sign AS id, m.day AS closed_on,
        CASE WHEN m.sign < 0 THEN 'Yeniden açıldı' WHEN m.state = 'done' THEN 'Kazanıldı'
          ELSE 'Kaybedildi' END AS result,
        m.title AS name, ${ACCOUNT_SQL}, ${OWNER_SQL}, ${GROUP_SQL},
        coalesce(r.label, '–') AS reason, coalesce(k.name, '–') AS competitor,
        m.sign * (m.state = 'done') AS won_count, m.sign * (m.state = 'cancelled') AS lost_count,
        CASE m.state WHEN 'done' THEN m.sign * m.amount ELSE 0 END AS won,
        CASE m.state WHEN 'cancelled' THEN m.sign * m.amount ELSE 0 END AS lost
      FROM ${CLOSING_MOVES_SQL} m
      LEFT JOIN product_group u ON u.id = m.product_group_id
      LEFT JOIN employee_staff s ON s.id = m.owner_id
      LEFT JOIN party_account a ON a.id = m.account_id
      LEFT JOIN party_contact c ON c.id = a.contact_id
      LEFT JOIN opportunity_lost_reason r ON r.id = m.lost_reason_id
      LEFT JOIN crm_competitor k ON k.id = m.competitor_id`,
    rowKey: "id",
    columns: [
      date("closed_on", "Gün"),
      words("result", "Sonuç"),
      words("name", "Fırsat"),
      ACCOUNT,
      OWNER,
      GROUP,
      words("reason", "Kayıp nedeni"),
      words("competitor", "Rakip"),
      count("won_count", "Kazanılan"),
      count("lost_count", "Kaybedilen"),
      money("won", "Kazanılan tutar"),
      money("lost", "Kaybedilen tutar"),
    ],
    filters: [period("closed_on", "Tarih", "year"), SEARCH_OWNER, SEARCH_GROUP],
    groupings: [
      BY_OWNER,
      { key: "reason", label: "Kayıp nedenine göre", columns: ["reason"] },
      { key: "competitor", label: "Rakibe göre", columns: ["competitor"] },
      BY_GROUP,
    ],
    sort: { key: "closed_on", direction: "desc" },
  },
  {
    id: "quotes",
    group: "sales",
    title: "Teklif dönüşümü",
    description:
      "Gönderilen teklifler, iskonto sınırını aşanlar ve gerekçeleri. Sonuçlar bugünkü hâliyle.",
    keywords: "teklif kabul ret süresi dolan iskonto gerekçe",
    source: `SELECT x.*, x.state = 'accepted' AS accepted, x.state = 'rejected' AS rejected,
        x.state = 'expired' AS expired, 1 AS sent,
        ${labelSql("x.state", QUOTE_STATES)} AS state_name
      FROM (SELECT t.id AS id, t.number AS number, t.revision_no + 1 AS revision,
          t.date AS sent_on, k.title AS opportunity, ${ACCOUNT_SQL}, ${OWNER_SQL}, ${GROUP_SQL},
          t.subtotal AS subtotal, w.max_discount_pct AS discount,
          coalesce(w.reason, '–') AS reason, ${QUOTE_STATE_SQL} AS state
        FROM commercialdocument_document t
        JOIN crm_quote_sent k ON k.document_id = t.id AND k.deleted_at IS NULL
        LEFT JOIN product_group u ON u.id = k.product_group_id
        LEFT JOIN employee_staff s ON s.id = k.owner_id
        LEFT JOIN party_account a ON a.id = t.account_id
        LEFT JOIN party_contact c ON c.id = a.contact_id
        LEFT JOIN crm_discount_reason w ON w.document_id = t.id AND w.deleted_at IS NULL
        WHERE t.type = 'quote' AND t.origin_type = '${RELATED_TYPES.opportunity}'
          AND t.finalized_at IS NOT NULL AND t.deleted_at IS NULL) x
      WHERE x.state <> 'superseded'`,
    rowKey: "id",
    columns: [
      date("sent_on", "Gönderim"),
      words("number", "Teklif no"),
      { key: "revision", label: "Sürüm", kind: "integer" },
      ACCOUNT,
      words("opportunity", "Fırsat"),
      OWNER,
      GROUP,
      words("state_name", "Durum"),
      { key: "discount", label: "Sınırı aşan iskonto", kind: "pct" },
      words("reason", "Gerekçe"),
      count("sent", "Gönderilen"),
      count("accepted", "Kabul"),
      count("rejected", "Ret"),
      count("expired", "Süresi dolan"),
      money("subtotal", "Toplam (KDV hariç)"),
    ],
    filters: [
      period("sent_on", "Gönderim", "year"),
      SEARCH_OWNER,
      SEARCH_GROUP,
    ],
    groupings: [
      BY_OWNER,
      { key: "state", label: "Duruma göre", columns: ["state_name"] },
      BY_GROUP,
    ],
    sort: { key: "sent_on", direction: "desc" },
  },
  {
    id: "activities",
    group: "activities",
    title: "Aktivite dökümü",
    description:
      "Aramalar, toplantılar, ziyaretler: yapılan iş yapıldığı günde, yapılmayan günü geldiği yerde.",
    keywords: "arama toplantı ziyaret görev",
    source: `SELECT v.id AS id, substr(coalesce(v.done_at, v.due_at), 1, 10) AS day,
        ${labelSql("v.kind", ACTIVITY_KINDS)} AS kind, v.subject AS subject,
        coalesce(${accountOf("name")}, '–') AS account,
        coalesce(${accountOf("name_sort")}, '') AS account_sort,
        ${OWNER_SQL}, ${labelSql("v.status", ACTIVITY_STATUSES)} AS status,
        coalesce(NULLIF(v.outcome, ''), '–') AS outcome, 1 AS activities,
        v.status = 'done' AS done
      FROM crm_activity v LEFT JOIN employee_staff s ON s.id = v.owner_id
      WHERE v.deleted_at IS NULL AND v.status <> 'cancelled'`,
    rowKey: "id",
    columns: [
      date("day", "Gün"),
      words("kind", "Tür"),
      words("subject", "Konu"),
      ACCOUNT,
      OWNER,
      words("status", "Durum"),
      words("outcome", "Sonuç"),
      count("activities", "Aktivite"),
      count("done", "Yapılan"),
    ],
    filters: [period("day", "Tarih", "month"), SEARCH_OWNER],
    groupings: [
      BY_OWNER,
      { key: "kind", label: "Türe göre", columns: ["kind"] },
      {
        key: "owner_kind",
        label: "Sorumlu ve türe göre",
        columns: ["owner", "kind"],
      },
    ],
    defaultGrouping: "owner_kind",
    sort: { key: "owner", direction: "asc" },
  },
  {
    id: "goals",
    group: "activities",
    title: "Hedef ve gerçekleşme",
    description: "Her dönemin hedefi, kazanılan tutar ve oranı (KDV hariç).",
    keywords: "hedef kota gerçekleşen prim",
    // DISTINCT drops no row: it keeps SQLite from adding a goal's closings up again for each
    // of the three columns read from their sum, and still lets a filter in first.
    source: `SELECT x.*, max(0, x.amount - x.achieved) AS remaining,
        (x.achieved * 10000 + x.amount / 2) / x.amount AS rate
      FROM (SELECT DISTINCT t.id AS id, t.starts_on AS starts_on,
          ${labelSql("g.period_kind", GOAL_PERIODS)} AS period,
          coalesce(s.name, 'Ekip') AS owner, coalesce(s.name_sort, '') AS owner_sort,
          coalesce(s.search, 'ekip') AS owner_search,
          coalesce(u.name, 'Bütün ürünler') AS product_group,
          crm_search(coalesce(u.name, '')) AS group_search, t.amount AS amount,
          ${GOAL_ACHIEVED_SQL} AS achieved
        FROM goal_target t JOIN goal_goal g ON g.id = t.goal_id AND g.measure = 'won_amount'
        LEFT JOIN employee_staff s ON s.id = t.subject_id
        LEFT JOIN product_group u ON u.id = t.product_group
        WHERE t.deleted_at IS NULL) x`,
    rowKey: "id",
    columns: [
      date("starts_on", "Dönem başı"),
      words("period", "Dönem"),
      words("owner", "Kim", { sort: "owner_sort" }),
      GROUP,
      { key: "amount", label: "Hedef", kind: "money", sort: true },
      { key: "achieved", label: "Gerçekleşen", kind: "money", sort: true },
      { key: "remaining", label: "Kalan", kind: "money", sort: true },
      { key: "rate", label: "Oran", kind: "pct", sort: true },
    ],
    filters: [
      period("starts_on", "Dönem başı", "year"),
      SEARCH_OWNER,
      SEARCH_GROUP,
    ],
    sort: { key: "starts_on", direction: "desc" },
  },
  {
    id: "missed-visits",
    group: "activities",
    title: "Atlanan ziyaretler",
    description: "Günü geçtiği hâlde yapılmayan ziyaretler.",
    keywords: "ziyaret yapılmadı atlandı",
    source: `SELECT v.id AS id, substr(v.due_at, 1, 10) AS day, v.subject AS subject,
        ${ACCOUNT_SQL}, ${OWNER_SQL}, 1 AS visits
      FROM crm_activity v LEFT JOIN employee_staff s ON s.id = v.owner_id
      LEFT JOIN party_account a ON a.id = v.account_id
      LEFT JOIN party_contact c ON c.id = a.contact_id
      WHERE v.deleted_at IS NULL AND v.kind = 'visit' AND v.status = 'missed'`,
    rowKey: "id",
    columns: [
      date("day", "Gün"),
      ACCOUNT,
      words("subject", "Konu"),
      OWNER,
      count("visits", "Ziyaret"),
    ],
    filters: [period("day", "Tarih", "month"), SEARCH_OWNER],
    groupings: [
      BY_OWNER,
      { key: "account", label: "Müşteriye göre", columns: ["account"] },
    ],
    sort: { key: "day", direction: "desc" },
  },
  {
    id: "renewals",
    group: "followups",
    title: "Yaklaşan yenilemeler",
    description: "Sözleşmelerin bitiş günü, tutarı ve sorumlusu.",
    keywords: "sözleşme bitiş yenileme",
    source: `SELECT t.id AS id, t.ends_on AS ends_on, ${ACCOUNT_SQL}, t.title AS title,
        ${OWNER_SQL}, CAST(julianday(t.ends_on) - julianday(${TODAY_SQL}) AS INTEGER) AS days_left,
        coalesce(t.amount, 0) AS amount
      FROM crm_contract_term t JOIN party_account a ON a.id = t.account_id ${RESPONSIBLE}
      WHERE t.deleted_at IS NULL AND t.ends_on >= ${TODAY_SQL}`,
    rowKey: "id",
    columns: [
      date("ends_on", "Bitiş"),
      { key: "days_left", label: "Kalan gün", kind: "integer", sort: true },
      ACCOUNT,
      words("title", "Sözleşme"),
      OWNER,
      money("amount", "Tutar"),
    ],
    filters: [period("ends_on", "Bitiş", "all"), SEARCH_OWNER],
    sort: { key: "ends_on", direction: "asc" },
  },
  {
    id: "inactive",
    group: "followups",
    title: "Hareketsiz müşteriler",
    description: "Uzun süredir görüşülmeyen müşteriler, son temas günüyle.",
    keywords: "aranmayan müşteri son temas",
    source: (values) => ({
      sql: `SELECT x.*, CAST(julianday(${TODAY_SQL}) - julianday(x.last_contact) AS INTEGER) AS days
        FROM (SELECT a.id AS id, ${ACCOUNT_SQL}, ${OWNER_SQL},
            ${PHONE_SQL} AS phone, ${LAST_CONTACT_SQL} AS last_contact
          FROM party_account a ${RESPONSIBLE} WHERE a.deleted_at IS NULL) x
        WHERE x.last_contact IS NOT NULL
          AND julianday(${TODAY_SQL}) - julianday(x.last_contact) >= ?`,
      params: [Number(values["days"] ?? 90)],
    }),
    rowKey: "id",
    columns: [
      ACCOUNT,
      words("phone", "Telefon"),
      OWNER,
      date("last_contact", "Son temas"),
      { key: "days", label: "Geçen gün", kind: "integer", sort: true },
    ],
    filters: [
      {
        key: "days",
        label: "En az kaç gündür",
        type: "number",
        min: 1,
        max: 3650,
        default: 90,
      },
      SEARCH_OWNER,
    ],
    sort: { key: "days", direction: "desc" },
  },
  {
    id: "lead-sources",
    group: "followups",
    title: "Adayların geliş yolu ve ilk temas",
    description:
      "Adaylar nereden geliyor, zamanında aranıyor mu, kaçı müşteri oluyor. Sonuç, ilk temas ve sorumlu bugünkü hâliyle.",
    keywords: "aday kaynak geliş yolu web fuar ilk temas süresi dönüşüm",
    source: `SELECT l.id AS id, report_day(l.received_at) AS day, l.code AS code,
        CASE WHEN l.company_name <> '' THEN l.company_name ELSE l.person_name END AS name,
        w.name AS source, ${OWNER_SQL}, ${labelSql("l.status", LEAD_STATUSES)} AS status,
        CAST(round((julianday(l.first_contact_at) - julianday(l.received_at)) * 1440) AS INTEGER)
          AS minutes,
        1 AS leads, coalesce(l.first_contact_at <= l.first_contact_due_at, 0) AS in_time,
        coalesce(l.first_contact_at > l.first_contact_due_at, 0) AS late,
        l.status = 'converted' AS converted
      FROM crm_lead l JOIN crm_lead_source w ON w.id = l.source_id
      LEFT JOIN employee_staff s ON s.id = l.owner_id WHERE l.deleted_at IS NULL`,
    rowKey: "id",
    columns: [
      date("day", "Geldiği gün"),
      words("code", "No"),
      words("name", "Aday"),
      words("source", "Nereden geldi"),
      OWNER,
      words("status", "Durum"),
      {
        key: "minutes",
        label: "En uzun ilk temas (dk)",
        kind: "integer",
        sort: true,
        aggregate: "max",
      },
      count("leads", "Aday sayısı"),
      count("in_time", "Zamanında aranan"),
      count("late", "Geç aranan"),
      count("converted", "Müşteri olan"),
    ],
    filters: [period("day", "Geldiği gün", "year"), SEARCH_OWNER],
    groupings: [
      { key: "source", label: "Geliş yoluna göre", columns: ["source"] },
      BY_OWNER,
    ],
    defaultGrouping: "source",
    sort: { key: "leads", direction: "desc" },
  },
  {
    id: "price-list",
    group: "catalog",
    title: "Fiyat listesi",
    description: "Ürün ve hizmetlerin liste fiyatı, KDV hariç.",
    keywords: "ürün hizmet liste fiyatı",
    source: `SELECT p.id AS id, p.code AS code, p.name AS name, p.name_sort AS name_sort,
        p.search AS search, ${GROUP_SQL}, b.name AS unit,
        CASE p.kind WHEN 'service' THEN 'Hizmet' ELSE 'Ürün' END AS kind,
        (SELECT v.sale_price FROM product_variant v WHERE v.product_id = p.id
          AND v.deleted_at IS NULL ORDER BY v.sort, v.id LIMIT 1) AS price
      FROM product_product p JOIN product_unit b ON b.id = p.base_unit_id
      LEFT JOIN product_group u ON u.id = p.group_id
      WHERE p.deleted_at IS NULL AND p.status = 'active'`,
    rowKey: "id",
    columns: [
      words("code", "Kod"),
      words("name", "Ad", { sort: "name_sort" }),
      words("kind", "Tür"),
      GROUP,
      words("unit", "Birim"),
      {
        key: "price",
        label: "Fiyat (KDV hariç)",
        kind: "price",
        currency: "TRY",
        sort: true,
      },
    ],
    filters: [
      { key: "search", label: "Ürün", type: "search", column: "search" },
      SEARCH_GROUP,
    ],
    sort: { key: "name", direction: "asc" },
  },
] satisfies readonly ReportDefinition[]);

export { REPORT_GROUPS, REPORTS };
