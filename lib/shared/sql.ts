/**
 * The SQL the reports and the lists share. The engine's data process gives every open file
 * `crm_today()`, the company's day, and `crm_search(text)`, a text folded for the search.
 */

/** The company's day, asked once for a whole query and not at every row. */
const TODAY_SQL = "(SELECT crm_today())";

const quoteEvent = (kinds: string): string =>
  `EXISTS (SELECT 1 FROM commercialdocument_event e WHERE e.document_id = t.id
     AND e.kind IN (${kinds}))`;

/** A quote's state (`QuoteState`); `t` is its document. */
const QUOTE_STATE_SQL = `CASE
  WHEN t.finalized_at IS NULL THEN 'draft'
  WHEN ${quoteEvent("'superseded'")} THEN 'superseded'
  WHEN ${quoteEvent("'accepted'")} THEN 'accepted'
  WHEN ${quoteEvent("'rejected','lost'")} THEN 'rejected'
  WHEN t.valid_until < ${TODAY_SQL} THEN 'expired'
  ELSE 'sent' END`;

/** What a target's person, or the whole team, won in its days; `t` is the target. */
const GOAL_ACHIEVED_SQL = `(SELECT coalesce(sum(o.won_amount), 0) FROM opportunity_opportunity o
  JOIN casefile_file f ON f.id = o.file_id AND f.deleted_at IS NULL
  LEFT JOIN crm_opportunity_detail d ON d.opportunity_id = o.id AND d.deleted_at IS NULL
  WHERE o.deleted_at IS NULL AND f.state = 'done'
    AND f.actual_date BETWEEN t.starts_on AND t.ends_on
    AND (t.subject_type = 'data.company' OR f.owner_user_id = t.subject_id)
    AND (t.product_group IS NULL OR d.product_group_id = t.product_group))`;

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
  GOAL_ACHIEVED_SQL,
  labelSql,
  LAST_CONTACT_SQL,
  QUOTE_STATE_SQL,
  TALKED_SQL,
  TODAY_SQL,
};
