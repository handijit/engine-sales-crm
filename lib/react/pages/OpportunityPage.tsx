import { formatPct } from "@handijitcom/app-kit";
import {
  readAll,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { RecordPage, useNavigation } from "@handijitcom/app-kit/react";
import type { RecordNextStep } from "@handijitcom/app-kit/react";
import type { ReactElement } from "react";
import { useState } from "react";

import type { OpportunityRow, QuoteRow, StageRow } from "../answers";
import { ActionDialog, AskFirst } from "../dialogs/action";
import {
  DeferDialog,
  LoseDialog,
  OpportunityDialog,
  WinDialog,
} from "../dialogs/opportunity";
import { DecideDialog } from "../dialogs/quote";
import { ChoiceField } from "../fields";
import { dayText, Fact, Facts, moneyText, useNamed, useRun } from "../kit";
import { useLanding } from "../landing";
import { RecordActivities } from "../parts/activities";
import { Files } from "../parts/files";
import { Go } from "../parts/links";
import { RecordQuotes } from "../parts/record-opportunities";
import { writes } from "../parts/writes";
import type { OpportunityPageTab, Route } from "../routes";
import { opportunityState } from "../states";

type Dialog = "accept" | "defer" | "edit" | "lose" | "remove" | "stage" | "win";

/** Aşamayı değiştir: along the open stages; winning, losing and putting off have their own. */
const StageDialog = ({
  onClose,
  onDone,
  opportunity,
  stages,
}: {
  readonly opportunity: OpportunityRow;
  readonly stages: readonly StageRow[];
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement => {
  const { ask } = useRun();
  const [stage, setStage] = useState(opportunity.stage);
  return (
    <ActionDialog
      title="Aşamayı değiştir"
      description={opportunity.name}
      submitLabel="Kaydet"
      fields={["stage"]}
      onClose={onClose}
      onSubmit={async () => {
        await ask(
          "sales.opportunity.move",
          { id: opportunity.id, stage },
          { done: "Aşaması değişti." }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <ChoiceField
          label="Aşama"
          error={problem("stage")}
          options={stages.map(({ id, name }) => ({ value: id, label: name }))}
          value={stage}
          onChange={setStage}
        />
      )}
    </ActionDialog>
  );
};

/** An opportunity's page: how far it is, what is offered, and how it ended. */
const OpportunityPage = ({
  id,
  tab = "summary",
}: {
  readonly id: string;
  readonly tab?: OpportunityPageTab;
}): ReactElement => {
  const { call, term } = useEngine();
  const { ask, run } = useRun();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const stages = useNamed<StageRow>("sales.stage");
  const open = stages.filter(({ state }) => state === "open");
  const load = useLoad(async () => {
    const [opportunity, quotes] = await Promise.all([
      call<OpportunityRow | null>("sales.opportunity:get", id),
      readAll<QuoteRow>(call, "quotes.quote:list", {
        filters: {
          opportunity: [id],
          state: ["draft", "sent", "expired", "accepted"],
        },
      }),
    ]);
    return { opportunity, quotes };
  }, [id]);
  const opportunity = load.data?.opportunity ?? null;
  const back = {
    label: term("opportunity.plural"),
    onClick: () => navigation.navigate({ view: "opportunities" }),
  };
  if (opportunity === null)
    return (
      <RecordPage
        title={term("opportunity")}
        back={back}
        tabs={[]}
        isLoading={load.isLoading}
        error={
          load.error ??
          (load.isLoading ? null : "Fırsat bulunamadı; silinmiş olabilir.")
        }
        onRetry={load.reload}
      />
    );
  const { reload } = load;
  const quotes = load.data?.quotes ?? [];
  const draft = quotes.find(({ state }) => state === "draft");
  const waiting = quotes.find(
    ({ state }) => state === "sent" || state === "expired"
  );
  const { state } = opportunity;
  const isLive = state === "open" || state === "on_hold";
  const openQuote = (quote: string): void =>
    navigation.navigate({ view: "quote", id: quote });
  const prepare = async (): Promise<void> => {
    const quote = await run<{ id: string }>("quotes.quote:save", {
      opportunity: id,
    });
    if (quote !== undefined) land({ view: "quote", id: quote.id });
  };
  const reopen = (): Promise<void> =>
    run(
      "sales.opportunity.reopen",
      { id },
      { done: "Fırsat yeniden açıldı." }
    ).then(reload);
  const nextStep = (): RecordNextStep | null => {
    if (state === "on_hold")
      return { label: "Yeniden aç", isWrite: true, onClick: reopen };
    if (state !== "open") return null;
    if (draft !== undefined)
      return { label: "Teklifi aç", onClick: () => openQuote(draft.id) };
    return waiting === undefined
      ? {
          label: "Teklif hazırla",
          isWrite: true,
          onClick: prepare,
        }
      : {
          label: "Kazanıldı",
          isWrite: true,
          onClick: () => setDialog("accept"),
        };
  };
  const step = nextStep();
  const props = {
    opportunity,
    onClose: () => setDialog(null),
    onDone: reload,
  };
  return (
    <>
      <RecordPage
        title={opportunity.name}
        status={opportunityState(opportunity)}
        meta={
          <>
            <Go to={{ view: "account", id: opportunity.account }}>
              {opportunity.account_name}
            </Go>
            {[
              "",
              moneyText(opportunity.won_amount ?? opportunity.amount),
              `karar ${dayText(opportunity.decision_date)}`,
              opportunity.owner_name,
            ]
              .filter((part) => part !== null)
              .join(" · ")}
          </>
        }
        {...(state === "open"
          ? {
              stages: open.map((stage) => ({
                id: stage.id,
                label: stage.name,
              })),
              currentStageId: opportunity.stage,
            }
          : {})}
        back={back}
        {...(step === null ? {} : { nextStep: step })}
        secondaryActions={
          state === "open"
            ? [
                writes("stage", "Aşamayı değiştir", () => setDialog("stage")),
                ...(waiting === undefined || draft !== undefined
                  ? []
                  : [
                      {
                        id: "quote",
                        label: "Teklifi aç",
                        onSelect: () => openQuote(waiting.id),
                      },
                    ]),
              ]
            : []
        }
        actions={[
          ...(isLive
            ? [
                writes("edit", "Fırsatı düzenle", () => setDialog("edit")),
                ...(waiting === undefined && state === "open"
                  ? [
                      writes("win", "Teklifsiz kazanıldı", () =>
                        setDialog("win")
                      ),
                    ]
                  : []),
                writes("defer", "Ertele", () => setDialog("defer")),
                writes("lose", "Kaybedildi", () => setDialog("lose")),
              ]
            : [writes("reopen", "Yeniden aç", reopen)]),
          writes("remove", "Sil", () => setDialog("remove"), {
            isDanger: true,
          }),
        ]}
        activeTabId={tab}
        onTabChange={(next) =>
          navigation.replace({
            view: "opportunity",
            id,
            tab: next as OpportunityPageTab,
          })
        }
        tabs={[
          {
            id: "summary",
            label: "Özet",
            content: (
              <Facts isOptional>
                <Fact label={term("account")}>
                  <Go to={{ view: "account", id: opportunity.account }}>
                    {opportunity.account_name}
                  </Go>
                </Fact>
                <Fact label={term("contactPerson.plural")}>
                  {opportunity.people_names.join(", ")}
                </Fact>
                <Fact label="Sorumlu">{opportunity.owner_name}</Fact>
                <Fact label="Beklenen tutar (KDV hariç)">
                  {opportunity.amount === null
                    ? null
                    : moneyText(opportunity.amount)}
                </Fact>
                <Fact label="Olasılık">
                  {formatPct(opportunity.probability as never)}
                </Fact>
                <Fact label="Karar tarihi">
                  {opportunity.decision_date === null
                    ? null
                    : dayText(opportunity.decision_date)}
                </Fact>
                <Fact label={term("productGroup")}>
                  {opportunity.product_group_name}
                </Fact>
                <Fact label="Nereden geldi">{opportunity.source}</Fact>
                <Fact label="Son aktivite">
                  {opportunity.last_activity === null
                    ? null
                    : dayText(opportunity.last_activity)}
                </Fact>
                {state === "on_hold" && (
                  <Fact label="Yeniden açılma günü">
                    {dayText(opportunity.reopen_date)}
                  </Fact>
                )}
                {!isLive && (
                  <Fact label="Kapanış">{dayText(opportunity.closed_on)}</Fact>
                )}
                {state === "done" && (
                  <Fact label="Kazanılan tutar">
                    {moneyText(opportunity.won_amount)}
                  </Fact>
                )}
                {state === "cancelled" && (
                  <>
                    <Fact label="Kayıp nedeni">
                      {opportunity.lost_reason_name}
                    </Fact>
                    <Fact label="Rakip">{opportunity.competitor_name}</Fact>
                    <Fact label="Yeniden görüşme günü">
                      {dayText(opportunity.recontact_on)}
                    </Fact>
                    <Fact label="Kayıp notu" isWide>
                      {opportunity.lost_note}
                    </Fact>
                  </>
                )}
                <Fact label="Not" isWide>
                  {opportunity.note}
                </Fact>
              </Facts>
            ),
          },
          {
            id: "activities",
            label: term("activity.plural"),
            content: (
              <RecordActivities
                about={{
                  account: opportunity.account,
                  opportunity: id,
                  owner: opportunity.owner,
                }}
                filters={{ opportunity: [id] }}
                onChanged={reload}
              />
            ),
          },
          {
            id: "quotes",
            label: term("quote.plural"),
            content: <RecordQuotes filters={{ opportunity: [id] }} />,
          },
          {
            id: "files",
            label: "Ekler",
            content: <Files type="opportunity.opportunity" id={id} />,
          },
        ]}
        testId="opportunity"
      />
      {dialog === "edit" && (
        <OpportunityDialog
          opportunity={opportunity}
          onClose={props.onClose}
          onSaved={reload}
        />
      )}
      {dialog === "stage" && <StageDialog {...props} stages={open} />}
      {dialog === "win" && <WinDialog {...props} />}
      {dialog === "lose" && <LoseDialog {...props} />}
      {dialog === "defer" && <DeferDialog {...props} />}
      {dialog === "accept" && waiting !== undefined && (
        <DecideDialog
          quote={{
            id: waiting.id,
            number: waiting.number,
            subtotal: waiting.subtotal,
          }}
          isAccepted
          onClose={props.onClose}
          onDone={reload}
        />
      )}
      {dialog === "remove" && (
        <AskFirst
          title={`${opportunity.name} silinsin mi?`}
          description="Yanlış açılan fırsat için; olmayan satışı “Kaybedildi” ile kapatın, raporlarda kalsın."
          confirmLabel="Sil"
          onClose={props.onClose}
          onConfirm={async () => {
            await ask(
              "sales.opportunity:remove",
              { id, version: opportunity.version },
              { done: "Fırsat silindi." }
            );
            land({ view: "opportunities" }, "replace");
          }}
        />
      )}
    </>
  );
};

export { OpportunityPage };
