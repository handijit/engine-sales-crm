import { addDays } from "@handijitcom/date";
import { todayIso } from "@handijitcom/app-kit";
import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import { useNavigation, Wizard } from "@handijitcom/app-kit/react";
import { ACCOUNT_KINDS } from "@handijitcom/engine-sales-crm";
import {
  Checkbox,
  FormGrid,
  FormGridItem,
  formatPhone,
  RadioCard,
  toast,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { AccountRow, LeadRow, Twin } from "../answers";
import {
  ChoiceField,
  DayField,
  MoneyField,
  RecordField,
  TextField,
  WORKING,
} from "../fields";
import { dayText, Fact, Facts, moneyText } from "../kit";
import { useLanding } from "../landing";
import type { Route } from "../routes";

/** How long an opportunity is given when nobody has said a day. */
const DECISION_DAYS = 30;

type Draft = {
  /** The saved customer the lead is; null: a new one is written. */
  readonly account: { readonly id: string; readonly name: string } | null;
  readonly kind: AccountRow["kind"];
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly hasOpportunity: boolean;
  readonly title: string;
  readonly amount: number | null;
  readonly decision: string;
  readonly owner: { readonly id: string; readonly name: string } | null;
};

/** The three steps over the lead read: customer, opportunity, summary. */
const ConvertSteps = ({
  lead,
  twins,
}: {
  readonly lead: LeadRow;
  readonly twins: readonly Twin[];
}): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [isDirty, setDirty] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    account: null,
    kind: lead.company_name === null ? "person" : "company",
    name: lead.name,
    phone: lead.phone === null ? "" : formatPhone(lead.phone),
    email: lead.email ?? "",
    hasOpportunity: true,
    title: (lead.interest ?? "").split("\n")[0]?.slice(0, 200) ?? "",
    amount: null,
    decision: addDays(todayIso(), DECISION_DAYS),
    owner:
      lead.owner === null
        ? null
        : { id: lead.owner, name: lead.owner_name ?? "" },
  });
  const change = (patch: Partial<Draft>): void => {
    setDraft((now) => ({ ...now, ...patch }));
    setDirty(true);
  };
  const toLead = (): void => navigation.replace({ view: "lead", id: lead.id });
  const finish = async (): Promise<void> => {
    const { account, opportunity } = await call<{
      account: string;
      opportunity: string | null;
    }>("leads.lead.convert", {
      lead: lead.id,
      account: draft.account?.id ?? null,
      newAccount:
        draft.account !== null
          ? null
          : {
              kind: draft.kind,
              name: draft.name,
              phone: draft.phone === "" ? null : draft.phone,
              email: draft.email === "" ? null : draft.email,
              owner: draft.owner?.id ?? null,
            },
      opportunity: draft.hasOpportunity
        ? {
            name: draft.title,
            amount: draft.amount,
            decision_date: draft.decision,
            owner: draft.owner?.id ?? null,
          }
        : null,
    });
    toast.success("Aday müşteriye dönüştürüldü.");
    land(
      opportunity === null
        ? { view: "account", id: account }
        : { view: "opportunity", id: opportunity },
      "replace"
    );
  };
  return (
    <Wizard
      title="Müşteriye dönüştür"
      finishLabel="Dönüştür"
      isDirty={isDirty}
      onCancel={toLead}
      onFinish={finish}
      testId="lead-convert"
      steps={[
        {
          id: "account",
          label: "Müşteri",
          description:
            twins.length === 0
              ? "Adayın bilgileri müşteriye geçer."
              : "Bu aday kayıtlı bir müşteriniz olabilir; öyleyse onu seçin.",
          validate: () =>
            draft.account !== null || draft.name.trim() !== ""
              ? null
              : "Müşterinin adını yazın.",
          render: () => (
            <FormGrid>
              {twins.length > 0 && (
                <FormGridItem span={12}>
                  <div
                    className="crm-choices"
                    role="radiogroup"
                    aria-label="Müşteri"
                  >
                    {twins.map((twin) => (
                      <RadioCard
                        key={twin.id}
                        name="account"
                        value={twin.id}
                        isSelected={draft.account?.id === twin.id}
                        onChange={() =>
                          change({ account: { id: twin.id, name: twin.name } })
                        }
                      >
                        <strong>{twin.name}</strong>
                        <span className="crm-hint">
                          {[
                            twin.phone === null
                              ? null
                              : formatPhone(twin.phone),
                            `${String(twin.open_opportunities)} açık fırsat`,
                            twin.last_contact === null
                              ? null
                              : `son temas ${dayText(twin.last_contact)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </RadioCard>
                    ))}
                    <RadioCard
                      name="account"
                      value="new"
                      isSelected={draft.account === null}
                      onChange={() => change({ account: null })}
                    >
                      <strong>Yeni müşteri</strong>
                      <span className="crm-hint">
                        Kayıtlı müşterilerden biri değil.
                      </span>
                    </RadioCard>
                  </div>
                </FormGridItem>
              )}
              {draft.account === null && (
                <>
                  <TextField
                    label="Müşterinin adı"
                    span={6}
                    isRequired
                    maxLength={200}
                    value={draft.name}
                    onChange={(name) => change({ name })}
                  />
                  <ChoiceField<AccountRow["kind"]>
                    label="Tür"
                    span={6}
                    options={ACCOUNT_KINDS}
                    value={draft.kind}
                    onChange={(kind) => change({ kind })}
                  />
                  <TextField
                    label="Telefon"
                    span={6}
                    value={draft.phone}
                    onChange={(phone) => change({ phone })}
                  />
                  <TextField
                    label="E-posta"
                    span={6}
                    value={draft.email}
                    onChange={(email) => change({ email })}
                  />
                </>
              )}
            </FormGrid>
          ),
        },
        {
          id: "opportunity",
          label: "Fırsat",
          description: "Satışı konuşulan iş; teklifi bunun üzerine verirsiniz.",
          validate: () => {
            if (!draft.hasOpportunity) return null;
            if (draft.title.trim() === "") return "Fırsatın adını yazın.";
            if (draft.decision === "") return "Karar tarihini yazın.";
            return draft.owner === null ? "Sorumluyu seçin." : null;
          },
          render: () => (
            <FormGrid>
              <FormGridItem span={12}>
                <Checkbox
                  label="Fırsat da açılsın"
                  checked={draft.hasOpportunity}
                  onChange={({ target }) =>
                    change({ hasOpportunity: target.checked })
                  }
                />
              </FormGridItem>
              {draft.hasOpportunity && (
                <>
                  <TextField
                    label="Fırsat"
                    isRequired
                    maxLength={200}
                    value={draft.title}
                    onChange={(title) => change({ title })}
                  />
                  <MoneyField
                    label="Beklenen tutar (KDV hariç)"
                    span={6}
                    value={draft.amount}
                    onChange={(amount) => change({ amount })}
                  />
                  <DayField
                    label="Karar tarihi"
                    span={6}
                    isRequired
                    value={draft.decision}
                    onChange={(decision) => change({ decision })}
                  />
                  <RecordField
                    label="Sorumlu"
                    isRequired
                    record="staff.employee"
                    filters={WORKING}
                    value={draft.owner?.id ?? null}
                    onChange={(id, row) =>
                      change({
                        owner:
                          id === null ? null : { id, name: row?.name ?? "" },
                      })
                    }
                  />
                </>
              )}
            </FormGrid>
          ),
        },
        {
          id: "summary",
          label: "Özet",
          render: () => (
            <Facts>
              <Fact label="Müşteri">
                {draft.account === null
                  ? `${draft.name} (yeni)`
                  : draft.account.name}
              </Fact>
              {lead.person_name !== null &&
                draft.account === null &&
                draft.kind === "company" && (
                  <Fact label="Yetkili">{lead.person_name}</Fact>
                )}
              <Fact label="Fırsat">
                {draft.hasOpportunity ? draft.title : "Açılmayacak"}
              </Fact>
              {draft.hasOpportunity && (
                <>
                  <Fact label="Beklenen tutar">{moneyText(draft.amount)}</Fact>
                  <Fact label="Karar tarihi">{dayText(draft.decision)}</Fact>
                  <Fact label="Sorumlu">{draft.owner?.name ?? null}</Fact>
                </>
              )}
              <Fact label="Görüşmeler" isWide>
                Adayla yapılan görüşmeler müşterinin sayfasına geçer.
              </Fact>
            </Facts>
          ),
        },
      ]}
    />
  );
};

/** Müşteriye dönüştür: the lead and the customers it may already be, then the steps. */
const LeadConvertPage = ({ id }: { readonly id: string }): ReactElement => {
  const { call } = useEngine();
  const navigation = useNavigation<Route>();
  const load = useLoad(async () => {
    const lead = await call<LeadRow>("leads.lead:get", id);
    return {
      lead,
      twins: await call<readonly Twin[]>("party.duplicates.find", {
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
      }),
    };
  }, [id]);
  return load.data === null ? (
    <Wizard
      title="Müşteriye dönüştür"
      steps={[]}
      onCancel={() => navigation.replace({ view: "lead", id })}
      onFinish={() => undefined}
      isLoading={load.isLoading}
      error={load.error}
      onRetry={load.reload}
    />
  ) : (
    <ConvertSteps {...load.data} />
  );
};

export { LeadConvertPage };
