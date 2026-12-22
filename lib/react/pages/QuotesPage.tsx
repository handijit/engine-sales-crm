import { useEngine } from "@handijitcom/app-kit/program-react";
import { useNavigation } from "@handijitcom/app-kit/react";
import type { ReactElement } from "react";
import { useState } from "react";

import type { QuoteRow } from "../answers";
import { NewQuoteDialog } from "../dialogs/quote";
import { RecordList } from "../parts/record-list";
import { QUOTE_COLUMNS } from "../parts/record-opportunities";
import type { QuotesTab, Route } from "../routes";
import { QuoteRules } from "./rules";

const [NUMBER, ...OTHERS] = QUOTE_COLUMNS;

/** Teklifler: what was offered and what became of it. */
const QuotesPage = ({
  tab = "draft",
}: {
  readonly tab?: QuotesTab;
}): ReactElement => {
  const { term } = useEngine();
  const navigation = useNavigation<Route>();
  const [isAdding, setAdding] = useState(false);
  const filtered = (
    id: Exclude<QuotesTab, "all" | "rules">,
    label: string
  ) => ({ id, label, filters: { state: [id] } });
  return (
    <>
      <RecordList<QuoteRow, QuotesTab>
        title={term("quote.plural")}
        record="quotes.quote"
        noun="teklif"
        testId="quotes"
        tab={tab}
        onTab={(next) => navigation.replace({ view: "quotes", tab: next })}
        tabs={[
          filtered("draft", "Taslak"),
          filtered("sent", "Gönderildi"),
          filtered("accepted", "Kabul"),
          filtered("rejected", "Ret"),
          filtered("expired", "Süresi doldu"),
          { id: "all", label: "Tümü", filters: {} },
        ]}
        panels={[{ id: "rules", label: "Kurallar", panel: <QuoteRules /> }]}
        isOwned
        add={{ label: "Yeni teklif", onClick: () => setAdding(true) }}
        searchPlaceholder="No, müşteri ya da fırsat"
        empty={() => ({
          title: "Bu sekmede teklif yok.",
          description:
            "Teklifi fırsatın sayfasındaki “Teklif hazırla” ile ya da buradan açın.",
        })}
        onOpen={({ id }) => navigation.navigate({ view: "quote", id })}
        columns={() => [
          NUMBER as (typeof QUOTE_COLUMNS)[number],
          {
            key: "account",
            label: "Müşteri",
            render: (row) => row.account_name,
          },
          ...OTHERS,
        ]}
      />
      {isAdding && <NewQuoteDialog onClose={() => setAdding(false)} />}
    </>
  );
};

export { QuotesPage };
