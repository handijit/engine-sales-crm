import { ListCount, useMoreList } from "@handijitcom/app-kit/program-react";
import type { MoreList } from "@handijitcom/app-kit/program-react";
import type { ReactElement } from "react";

/** A record's own rows of another kind, a page of them at a time: a card has no search of its own. */
const useRows = <Row,>(
  record: string,
  query: Readonly<Record<string, unknown>>
): MoreList<Row> => useMoreList<Row>(`${record}:list`, query);

/** Under a card's list that has more rows than it draws: how many there are, and the next of them. */
const MoreRows = ({
  list,
  noun,
}: {
  readonly list: MoreList<unknown>;
  readonly noun: string;
}): ReactElement | null =>
  list.more === undefined ? null : <ListCount list={list} noun={noun} />;

export { MoreRows, useRows };
