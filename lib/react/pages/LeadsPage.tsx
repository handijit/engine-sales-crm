import { formatDateTime } from "@handijitcom/app-kit";
import {
  RecordListSettings,
  useEngine,
} from "@handijitcom/app-kit/program-react";
import { useNavigation } from "@handijitcom/app-kit/react";
import { formatPhone } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { LeadRow } from "../answers";
import { useKnownFields } from "../dialogs/known";
import { RecordDialog } from "../dialogs/record";
import { Badge } from "../kit";
import { useLanding } from "../landing";
import type { Named } from "../kit";
import { RecordList } from "../parts/record-list";
import type { LeadsTab, Route } from "../routes";
import { leadState } from "../states";
import { LeadRules } from "./rules";

/** What a lead is asked for; its owner may be left to the assignment rule. */
const LEAD_FIELDS = [
  "company_name",
  "person_name",
  "phone",
  "email",
  "source",
  "owner",
  "interest",
] as const;

type SourceRow = Named & {
  readonly lead_count: number;
  readonly active: boolean;
};

/** Adaylar › Geliş yolları. */
const Sources = (): ReactElement => (
  <RecordListSettings<SourceRow>
    record="lead_source"
    label="Geliş yolları"
    addLabel="Yeni geliş yolu"
    emptyMessage="Henüz geliş yolu yok."
    columns={[
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
      },
      {
        key: "lead_count",
        label: "Aday",
        isNumeric: true,
        render: (row) => String(row.lead_count),
      },
      {
        key: "active",
        label: "Kullanımda",
        render: ({ active }) => (active ? "Evet" : "Hayır"),
      },
    ]}
  />
);

/** Yeni aday: opened from Bugün and from the list. */
const NewLeadDialog = ({
  onClose,
}: {
  readonly onClose: () => void;
}): ReactElement => {
  const land = useLanding();
  const known = useKnownFields();
  return (
    <RecordDialog
      record="lead"
      renderField={known}
      title="Yeni aday"
      fields={LEAD_FIELDS}
      onClose={onClose}
      onSaved={({ id }) => {
        onClose();
        land({ view: "lead", id: String(id) });
      }}
    />
  );
};

/** Adaylar: who asked, how far it is, and whose it is. */
const LeadsPage = ({
  tab = "new",
}: {
  readonly tab?: LeadsTab;
}): ReactElement => {
  const { term } = useEngine();
  const navigation = useNavigation<Route>();
  const [isAdding, setAdding] = useState(false);
  return (
    <>
      <RecordList<LeadRow, LeadsTab>
        title={term("lead.plural")}
        record="leads.lead"
        testId="leads"
        tab={tab}
        onTab={(next) => navigation.replace({ view: "leads", tab: next })}
        tabs={[
          { id: "new", label: "Yeni", filters: { status: ["new"] } },
          { id: "late", label: "Geciken", filters: { late: true } },
          {
            id: "unowned",
            label: "Sorumlusuz",
            filters: {
              unowned: true,
              status: ["new", "contacted", "qualified"],
            },
          },
          {
            id: "contacted",
            label: "Görüşülen",
            filters: { status: ["contacted"] },
          },
          {
            id: "qualified",
            label: "Uygun",
            filters: { status: ["qualified"] },
          },
          {
            id: "disqualified",
            label: "Elenen",
            filters: { status: ["disqualified"] },
          },
          { id: "all", label: "Tümü", filters: {} },
        ]}
        panels={[
          { id: "sources", label: "Geliş yolları", panel: <Sources /> },
          { id: "rules", label: "Kurallar", panel: <LeadRules /> },
        ]}
        isOwned
        add={{ label: "Yeni aday", onClick: () => setAdding(true) }}
        searchPlaceholder="Firma, kişi, telefon ya da no"
        empty={(shown) =>
          shown === "new" || shown === "all"
            ? {
                title: "Yeni aday yok.",
                description:
                  "Arayan, yazan ya da fuarda tanışılan herkesi aday olarak yazın.",
              }
            : {
                title: "Bu durumda aday yok.",
                description: "Adayın durumu kendi sayfasında değişir.",
              }
        }
        onOpen={({ id }) => navigation.navigate({ view: "lead", id })}
        columns={() => [
          {
            key: "name",
            label: "Ad",
            isAlwaysVisible: true,
            render: ({ name }) => name,
          },
          {
            key: "interest",
            label: "Ne istiyor",
            render: (row) => row.interest ?? "–",
          },
          {
            key: "status",
            label: "Durum",
            render: (row) => <Badge {...leadState(row)} />,
          },
          {
            key: "phone",
            label: "Telefon",
            render: ({ phone }) => (phone === null ? "–" : formatPhone(phone)),
          },
          {
            key: "owner",
            label: "Sorumlu",
            render: (row) => row.owner_name ?? "Yok",
          },
          {
            key: "source",
            label: "Nereden geldi",
            render: (row) => row.source_name,
          },
          {
            key: "received_at",
            label: "Alındı",
            isSortable: true,
            render: (row) => formatDateTime(row.received_at),
          },
          {
            key: "person_name",
            label: "Kişi",
            render: (row) => row.person_name ?? "–",
          },
          { key: "email", label: "E-posta", render: (row) => row.email ?? "–" },
          {
            key: "code",
            label: "No",
            isSortable: true,
            render: ({ code }) => code,
          },
        ]}
      />
      {isAdding && <NewLeadDialog onClose={() => setAdding(false)} />}
    </>
  );
};

export { LEAD_FIELDS, LeadsPage, NewLeadDialog };
