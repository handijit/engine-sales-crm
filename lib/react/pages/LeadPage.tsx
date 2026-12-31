import { formatDateTime } from "@handijitcom/app-kit";
import {
  ReasonDialog,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { RecordPage, useNavigation } from "@handijitcom/app-kit/react";
import type { ActivityKind } from "@handijitcom/engine-sales-crm";
import { Alert, formatPhone } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { LeadRow, Twin } from "../answers";
import { ActionDialog, AskFirst } from "../dialogs/action";
import { RecordDialog } from "../dialogs/record";
import { ChoiceField, LongTextField } from "../fields";
import { Fact, Facts, useRun } from "../kit";
import { useLanding } from "../landing";
import { RecordActivities } from "../parts/activities";
import { Go } from "../parts/links";
import { writes } from "../parts/writes";
import type { Route } from "../routes";
import { leadState } from "../states";
import { LEAD_FIELDS } from "./LeadsPage";

const STAGES = [
  { id: "new", label: "Yeni" },
  { id: "contacted", label: "Temas kuruldu" },
  { id: "qualified", label: "Uygun" },
  { id: "converted", label: "Dönüştürüldü" },
] as const;

type ContactKind = Extract<
  ActivityKind,
  "call" | "email" | "meeting" | "visit"
>;
const CONTACT_KINDS = [
  { value: "call", label: "Arama" },
  { value: "meeting", label: "Toplantı" },
  { value: "visit", label: "Ziyaret" },
  { value: "email", label: "E-posta" },
] as const satisfies readonly { value: ContactKind; label: string }[];

/** Görüşmeyi yaz: the lead was spoken to; the first one stops the first contact's clock. */
const ContactDialog = ({
  lead,
  onClose,
  onDone,
}: {
  readonly lead: LeadRow;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement => {
  const { ask } = useRun();
  const [kind, setKind] = useState<ContactKind>("call");
  const [outcome, setOutcome] = useState("");
  return (
    <ActionDialog
      title="Görüşmeyi yaz"
      description={lead.name}
      submitLabel="Kaydet"
      fields={["outcome"]}
      onClose={onClose}
      check={() => ({
        outcome: outcome.trim() === "" ? "Sonucunu yazın." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "leads.lead.logContact",
          { lead: lead.id, kind, outcome },
          { done: "Görüşme yazıldı.", onUndone: onDone }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <>
          <LongTextField
            label="Sonuç"
            isRequired
            error={problem("outcome")}
            value={outcome}
            onChange={setOutcome}
          />
          <ChoiceField<ContactKind>
            label="Nasıl görüşüldü"
            options={CONTACT_KINDS}
            value={kind}
            onChange={setKind}
          />
        </>
      )}
    </ActionDialog>
  );
};

type Dialog = "contact" | "disqualify" | "edit" | "remove";

/** A lead's page: who asked, what was spoken, and the way to a customer. */
const LeadPage = ({ id }: { readonly id: string }): ReactElement => {
  const { call, term } = useEngine();
  const { ask, run } = useRun();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const load = useLoad(() => call<LeadRow | null>("leads.lead:get", id), [id]);
  const lead = load.data;
  const { data: twins } = useLoad(
    async () =>
      lead === null || lead.phone === null || lead.status === "converted"
        ? []
        : await call<readonly Twin[]>("party.duplicates.find", {
            phone: lead.phone,
          }),
    [lead?.id, lead?.phone, lead?.status]
  );
  const known = twins?.[0];
  const back = {
    label: term("lead.plural"),
    onClick: () => navigation.navigate({ view: "leads" }),
  };
  if (lead === null)
    return (
      <RecordPage
        title={term("lead")}
        back={back}
        tabs={[]}
        isLoading={load.isLoading}
        error={
          load.error ??
          (load.isLoading ? null : "Aday bulunamadı; silinmiş olabilir.")
        }
        onRetry={load.reload}
      />
    );
  const { reload } = load;
  const { status } = lead;
  const isOpen = status !== "converted" && status !== "disqualified";
  const contact = {
    label: "Görüşmeyi yaz",
    isWrite: true,
    onClick: () => setDialog("contact"),
  };
  const convert = {
    label: "Müşteriye dönüştür",
    isWrite: true,
    onClick: () => navigation.navigate({ view: "lead-convert", id }),
  };
  const step = (channel: "qualify" | "reopen", done: string): Promise<void> =>
    run(`leads.lead.${channel}`, { lead: id }, { done, onUndone: reload }).then(
      reload
    );
  const nextStep =
    status === "converted"
      ? {
          label: "Müşteriyi aç",
          onClick: () =>
            navigation.navigate({
              view: "account",
              id: lead.account_id as string,
            }),
        }
      : status === "disqualified"
        ? {
            label: "Yeniden aç",
            isWrite: true,
            onClick: () => step("reopen", "Aday yeniden açıldı."),
          }
        : status === "new"
          ? contact
          : convert;
  return (
    <>
      <RecordPage
        title={lead.name}
        reference={lead.code}
        status={leadState(lead)}
        meta={[
          lead.company_name === null ? null : lead.person_name,
          lead.phone === null ? null : formatPhone(lead.phone),
          lead.email,
          lead.source_name,
        ]
          .filter(Boolean)
          .join(" · ")}
        {...(status === "disqualified"
          ? {}
          : { stages: STAGES, currentStageId: status })}
        back={back}
        nextStep={nextStep}
        secondaryActions={
          !isOpen
            ? []
            : [
                status === "new"
                  ? writes("convert", convert.label, convert.onClick)
                  : writes("contact", contact.label, contact.onClick),
              ]
        }
        actions={[
          ...(status === "new" || status === "contacted"
            ? [
                writes("qualify", "Uygun", () =>
                  step("qualify", "Aday uygun bulundu.")
                ),
              ]
            : []),
          ...(isOpen
            ? [writes("disqualify", "Ele", () => setDialog("disqualify"))]
            : []),
          ...(status === "converted"
            ? []
            : [
                writes("edit", "Bilgileri düzenle", () => setDialog("edit")),
                writes("remove", "Sil", () => setDialog("remove"), {
                  isDanger: true,
                }),
              ]),
        ]}
        tabs={[
          {
            id: "summary",
            label: "Özet",
            content: (
              <div className="crm-stack">
                {known !== undefined && (
                  <Alert tone="warning" variant="inline">
                    Bu telefon kayıtlı bir müşterinizde var:{" "}
                    <Go to={{ view: "account", id: known.id }}>{known.name}</Go>
                    . Aynı kişiyse “Müşteriye dönüştür” derken onu seçin.
                  </Alert>
                )}
                <Facts isOptional>
                  <Fact label="Firma">{lead.company_name}</Fact>
                  <Fact label="Kişi">{lead.person_name}</Fact>
                  <Fact label="Telefon">
                    {lead.phone === null ? null : formatPhone(lead.phone)}
                  </Fact>
                  <Fact label="E-posta">{lead.email}</Fact>
                  <Fact label="Nereden geldi">{lead.source_name}</Fact>
                  <Fact label="Sorumlu">{lead.owner_name}</Fact>
                  <Fact label="Alındı">{formatDateTime(lead.received_at)}</Fact>
                  <Fact
                    label={
                      lead.first_contact_at === null
                        ? "İlk temas için son zaman"
                        : "İlk temas"
                    }
                  >
                    {formatDateTime(
                      lead.first_contact_at ?? lead.first_contact_due_at ?? ""
                    )}
                  </Fact>
                  {lead.disqualify_reason !== null && (
                    <Fact label="Elenme nedeni" isWide>
                      {lead.disqualify_reason}
                    </Fact>
                  )}
                  <Fact label="İlgilendiği konu" isWide>
                    {lead.interest}
                  </Fact>
                </Facts>
              </div>
            ),
          },
          {
            id: "activities",
            label: term("activity.plural"),
            content: (
              <RecordActivities
                key={lead.version}
                about={{ lead: id, owner: lead.owner }}
                filters={{ lead: [id] }}
                onChanged={reload}
              />
            ),
          },
        ]}
        testId="lead"
      />
      {dialog === "contact" && (
        <ContactDialog
          lead={lead}
          onClose={() => setDialog(null)}
          onDone={reload}
        />
      )}
      {dialog === "edit" && (
        <RecordDialog
          record="lead"
          row={lead}
          title="Adayı düzenle"
          fields={LEAD_FIELDS}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
      {dialog === "disqualify" && (
        <ReasonDialog
          title="Aday elensin mi?"
          description="Aday silinmez; Elenen sekmesinde durur."
          submitLabel="Ele"
          isOptional
          onClose={() => setDialog(null)}
          onSubmit={async (reason) => {
            await ask(
              "leads.lead.disqualify",
              { lead: id, reason },
              { done: "Aday elendi.", onUndone: reload }
            );
            setDialog(null);
            reload();
          }}
        />
      )}
      {dialog === "remove" && (
        <AskFirst
          title={`${lead.name} silinsin mi?`}
          description="Yanlış yazılan aday için; ilgilenmeyen adayı “Ele” ile kapatın, raporlarda kalsın."
          confirmLabel="Sil"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await ask(
              "leads.lead:remove",
              { id, version: lead.version },
              { done: "Aday silindi." }
            );
            land({ view: "leads" }, "replace");
          }}
        />
      )}
    </>
  );
};

export { LeadPage };
