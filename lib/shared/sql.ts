/**
 * The SQL the reports and the lists share. The engine's data process gives every open file
 * `crm_today()`, the company's day, and `crm_search(text)`, a text folded for the search.
 */

/** The company's day, asked once for a whole query and not at every row. */
const TODAY_SQL = "(SELECT crm_today())";

const hasEvent = (document: string, kind: string): string =>
  `EXISTS (SELECT 1 FROM commercialdocument_event e WHERE e.document_id = ${document}.id
     AND e.kind = '${kind}')`;
/** The customer's last word on the quote `t`; 'considering' is one that was taken back. */
const DECISION_SQL = `(SELECT e.kind FROM commercialdocument_event e WHERE e.document_id = t.id
     AND e.kind IN ('accepted', 'rejected', 'lost', 'considering')
     ORDER BY e.created_at DESC, e.id DESC LIMIT 1)`;
/** The order of the quote `?1` that stands: `d`, reached over the link `k`. */
const ORDER_FROM_SQL = `commercialdocument_link k
  JOIN commercialdocument_document d ON d.id = k.target_id AND d.deleted_at IS NULL
    AND NOT ${hasEvent("d", "cancelled")}
  WHERE k.source_id = ?1 AND k.kind = 'conversion'`;

/** A quote's state (`QuoteState`); `t` is its document. */
const QUOTE_STATE_SQL = `CASE
  WHEN t.finalized_at IS NULL THEN 'draft'
  WHEN ${hasEvent("t", "superseded")} THEN 'superseded'
  WHEN ${DECISION_SQL} = 'accepted' THEN 'accepted'
  WHEN ${DECISION_SQL} IN ('rejected', 'lost') THEN 'rejected'
  WHEN t.valid_until < ${TODAY_SQL} THEN 'expired'
  ELSE 'sent' END`;

/**
 * What was won and lost, each on its day: a closing as it was, and one opened again taken off on the
 * day it was. A past month never changes; one opened again on the day it closed never closed.
 */
const CLOSING_MOVES_SQL = `(SELECT k.*, k.closed_on AS day, 1 AS sign FROM crm_closing k
    WHERE k.deleted_at IS NULL AND k.reopened_on IS NOT k.closed_on
  UNION ALL SELECT k.*, k.reopened_on AS day, -1 AS sign FROM crm_closing k
    WHERE k.deleted_at IS NULL AND k.reopened_on > k.closed_on)`;

/** What a target's person, or the whole team, moved in its days by one side of `CLOSING_MOVES_SQL`. */
const goalSumSql = (day: string, stands: string): string =>
  `coalesce((SELECT sum(k.amount) FROM crm_closing k
    WHERE k.deleted_at IS NULL AND k.${day} BETWEEN t.starts_on AND t.ends_on AND ${stands}
      AND k.state = 'done' AND (t.subject_type = 'data.company' OR k.owner_id = t.subject_id)
      AND (t.product_group IS NULL OR k.product_group_id = t.product_group)), 0)`;
/**
 * What a target's person, or the whole team, won in its days (`CLOSING_MOVES_SQL`); `t` is the
 * target. Each side is asked by its own day: every target reads its own days, not every closing.
 */
const GOAL_ACHIEVED_SQL = `(${goalSumSql("closed_on", "k.reopened_on IS NOT k.closed_on")}
  - ${goalSumSql("reopened_on", "k.reopened_on > k.closed_on")})`;

/** A talk with the customer that took place. */
const TALKED_SQL =
  "status = 'done' AND kind NOT IN ('task', 'note') AND deleted_at IS NULL";

/** The day something was last done with a customer; `a` is their account. */
const LAST_CONTACT_SQL = `(SELECT substr(max(v.done_at), 1, 10) FROM crm_activity v
  WHERE v.account_id = a.id AND ${TALKED_SQL})`;

/** A choice's label in SQL, from one of the engine's lists. */
const labelSql = (
  column: string,
  list: readonly { readonly value: string; readonly label: string }[]
): string =>
  `CASE ${column} ${list
    .map(({ label, value }) => `WHEN '${value}' THEN '${label}'`)
    .join(" ")} END`;

export {
  ORDER_FROM_SQL,
  CLOSING_MOVES_SQL,
  GOAL_ACHIEVED_SQL,
  labelSql,
  LAST_CONTACT_SQL,
  QUOTE_STATE_SQL,
  TALKED_SQL,
  TODAY_SQL,
};
