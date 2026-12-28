import { addDays } from "@handijitcom/date";
import { formatDay, ProgramRefusalError, todayIso } from "@handijitcom/app-kit";
import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import { NewRecordPage, useNavigation } from "@handijitcom/app-kit/react";
import { ACCOUNT_KINDS, DECISION_DAYS } from "@handijitcom/engine-sales-crm";
import {
  Checkbox,
  FormGrid,
  FormGridItem,
  formatPhone,
  toast,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { AccountRow, LeadRow, Twin } from "../answers";
import {
  ChoiceField,
  Choices,
  DayField,
  MoneyField,
  RecordField,
  TextField,
  WORKING,
} from "../fields";
import { dayText } from "../kit";
import { useLanding } from "../landing";
import type { Route } from "../routes";

const NEW_ACCOUNT = "new";
/** The fields that stand in the closed section, as the engine names them in a refusal. */
const IN_MORE: readonly string[] = ["decision_date", "email", "phone"];

const twinText = (twin: Twin): string =>
  [
    twin.phone === null ? null : formatPhone(twin.phone),
    `${String(twin.open_opportunities)} açık fırsat`,
    twin.last_contact === null
      ? null
      : `son temas ${dayText(twin.last_contact)}`,
  ]
    .filter(Boolean)
    .join(" · ");

/** The one screen over the lead read: its facts are filled in, only what is missing is written. */
const Convert = ({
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
  const [refused, setRefused] = useState<readonly string[]>([]);
  // The one with the same number is most likely them.
  const [account, setAccount] = useState(
    () =>
      twins.find(({ phone }) => phone !== null && phone === lead.phone)?.id ??
      NEW_ACCOUNT
  );
  const [draft, setDraft] = useState({
    kind: (lead.company_name === null
      ? "person"
      : "company") as AccountRow["kind"],
    name: lead.name,
    phone: lead.phone === null ? "" : formatPhone(lead.phone),
    email: lead.email ?? "",
    hasOpportunity: true,
    title:
      (lead.interest ?? "").split("\n")[0]?.trim().slice(0, 200) ||
      `${formatDay(todayIso())} görüşmesi`,
    amount: null as number | null,
    decision: addDays(todayIso(), DECISION_DAYS),
    owner: lead.owner,
  });
  const change = (patch: Partial<typeof draft>): void => {
    setDraft((now) => ({ ...now, ...patch }));
    setDirty(true);
  };
  const isNew = account === NEW_ACCOUNT;
  const { hasOpportunity } = draft;
  const missing = (): string | null => {
    if (isNew && draft.name.trim() === "") return "Müşterinin adını yazın.";
    if (!hasOpportunity) return null;
    if (draft.title.trim() === "") return "Fırsatın adını yazın.";
    return draft.decision === "" ? "Karar tarihini yazın." : null;
  };
  const save = async (): Promise<void> => {
    setRefused([]);
    try {
      const saved = await call<{
        account: string;
        opportunity: string | null;
      }>("leads.lead.convert", {
        lead: lead.id,
        account: isNew ? null : account,
        newAccount: isNew
          ? {
              kind: draft.kind,
              name: draft.name,
              phone: draft.phone === "" ? null : draft.phone,
              email: draft.email === "" ? null : draft.email,
              owner: draft.owner,
            }
          : null,
        opportunity: hasOpportunity
          ? {
              name: draft.title,
              amount: draft.amount,
              decision_date: draft.decision,
              owner: draft.owner,
            }
          : null,
      });
      toast.success("Aday müşteriye dönüştürüldü.");
      land(
        saved.opportunity === null
          ? { view: "account", id: saved.account }
          : { view: "opportunity", id: saved.opportunity },
        "replace"
      );
    } catch (failure) {
      if (failure instanceof ProgramRefusalError)
        setRefused(failure.fields.map(({ field }) => field));
      throw failure;
    }
  };
  return (
    <NewRecordPage
      title="Müşteriye dönüştür"
      saveLabel="Dönüştür"
      isDirty={isDirty}
      onCancel={() => navigation.replace({ view: "lead", id: lead.id })}
      validate={missing}
      onSave={save}
      testId="lead-convert"
      hasMoreProblem={
        (hasOpportunity && draft.decision === "") ||
        refused.some((field) => IN_MORE.includes(field))
      }
      more={
        <FormGrid>
          {isNew && (
            <>
              <ChoiceField<AccountRow["kind"]>
                label="Tür"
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
          {hasOpportunity && (
            <>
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
            </>
          )}
          <FormGridItem span={12}>
            <Checkbox
              label="Fırsat da açılsın"
              checked={hasOpportunity}
              onChange={({ target }) =>
                change({ hasOpportunity: target.checked })
              }
            />
          </FormGridItem>
        </FormGrid>
      }
    >
      <FormGrid>
        {twins.length > 0 && (
          <Choices
            label="Bu aday kayıtlı bir müşteriniz mi?"
            name="account"
            value={account}
            onChange={(id) => {
              setAccount(id);
              setDirty(true);
            }}
            options={[
              ...twins.map((twin) => ({
                value: twin.id,
                label: twin.name,
                hint: twinText(twin),
              })),
              {
                value: NEW_ACCOUNT,
                label: "Yeni müşteri",
                hint: "Kayıtlı müşterilerden biri değil.",
              },
            ]}
          />
        )}
        {isNew && (
          <TextField
            label="Müşterinin adı"
            isRequired
            maxLength={200}
            value={draft.name}
            onChange={(name) => change({ name })}
          />
        )}
        {hasOpportunity && (
          <>
            <TextField
              label="Fırsat"
              hint="Satışı konuşulan iş; teklifi bunun üzerine verirsiniz."
              isRequired
              maxLength={200}
              value={draft.title}
              onChange={(title) => change({ title })}
            />
            <RecordField
              label="Sorumlu"
              isClearable
              record="staff.employee"
              filters={WORKING}
              value={draft.owner}
              onChange={(owner) => change({ owner })}
            />
          </>
        )}
      </FormGrid>
    </NewRecordPage>
  );
};

/** Müşteriye dönüştür: the lead and the customers it may already be, on one screen. */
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
    <NewRecordPage
      title="Müşteriye dönüştür"
      saveLabel="Dönüştür"
      onCancel={() => navigation.replace({ view: "lead", id })}
      onSave={() => undefined}
      isLoading={load.isLoading}
      error={load.error}
      onRetry={load.reload}
      reads={[load]}
    >
      {null}
    </NewRecordPage>
  ) : (
    <Convert {...load.data} />
  );
};

export { LeadConvertPage };
