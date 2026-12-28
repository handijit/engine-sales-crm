import {
  RecordListSettings,
  useEngine,
} from "@handijitcom/app-kit/program-react";
import { useNavigation } from "@handijitcom/app-kit/react";
import {
  CONTACT_ROLES,
  labelOf,
  TAG_TONES,
} from "@handijitcom/engine-sales-crm";
import { formatPhone } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { AccountRow, PersonRow } from "../answers";
import { useKnownFields } from "../dialogs/known";
import { RecordDialog } from "../dialogs/record";
import { dayText, moneyText, useNamed } from "../kit";
import { Go } from "../parts/links";
import { useLanding } from "../landing";
import type { Named } from "../kit";
import { RecordList } from "../parts/record-list";
import type { AccountsTab, Route } from "../routes";

/** What a new customer is asked for; the rest of the card waits on its page. */
const NEW_FIELDS = [
  "kind",
  "name",
  "phone",
  "email",
  "owner",
  "sector",
  "tags",
] as const;

const Tags = (): ReactElement => (
  <RecordListSettings<Named & { readonly tone: string }>
    record="tag"
    label="Etiketler"
    addLabel="Yeni etiket"
    emptyMessage="Henüz etiket yok."
    columns={[
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
      },
      {
        key: "tone",
        label: "Renk",
        render: ({ tone }) => labelOf(TAG_TONES, tone),
      },
    ]}
  />
);

/** Müşteriler › Yetkililer: everybody's people in one list, for who is remembered by name. */
const People = (): ReactElement => (
  <RecordListSettings<PersonRow>
    record="contact_person"
    label="Yetkililer"
    addLabel="Yeni yetkili"
    emptyMessage="Henüz yetkili yok."
    columns={[
      {
        key: "name",
        label: "Ad soyad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
      },
      {
        key: "account",
        label: "Müşteri",
        readOnly: "page",
        render: (row) => (
          <Go to={{ view: "account", id: row.account }}>{row.account_name}</Go>
        ),
      },
      { key: "title", label: "Görev", render: ({ title }) => title ?? "–" },
      {
        key: "role",
        label: "Rolü",
        render: ({ role }) =>
          role === null ? "–" : labelOf(CONTACT_ROLES, role),
      },
      {
        key: "phone",
        label: "Telefon",
        render: ({ phone }) => (phone === null ? "–" : formatPhone(phone)),
      },
      { key: "email", label: "E-posta", render: (row) => row.email ?? "–" },
      {
        key: "ends_on",
        label: "Ayrılış",
        render: (row) => dayText(row.ends_on),
      },
    ]}
  />
);

/** Müşteriler: who buys, whose they are and when they were last spoken to. */
const AccountsPage = ({
  tab = "all",
}: {
  readonly tab?: AccountsTab;
}): ReactElement => {
  const { lower, term } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [isAdding, setAdding] = useState(false);
  // Somebody who is a customer already is opened, not written a second time.
  const known = useKnownFields((id) => {
    setAdding(false);
    land({ view: "account", id });
  });
  const tags = new Map(useNamed("party.tag").map(({ id, name }) => [id, name]));
  const add = {
    label: `Yeni ${lower("account")}`,
    onClick: () => setAdding(true),
  };
  return (
    <>
      <RecordList<AccountRow, AccountsTab>
        title={term("account.plural")}
        record="party.account"
        testId="accounts"
        tab={tab}
        onTab={(next) => navigation.replace({ view: "accounts", tab: next })}
        tabs={[{ id: "all", label: "Tümü", filters: {} }]}
        panels={[
          {
            id: "people",
            label: term("contactPerson.plural"),
            panel: <People />,
          },
          { id: "tags", label: term("tag.plural"), panel: <Tags /> },
        ]}
        isOwned
        add={add}
        searchPlaceholder="Ad, telefon, vergi no ya da sektör"
        empty={() => ({
          title: `Henüz ${lower("account")} yok.`,
          description:
            "Tek tek ekleyin, adaylardan dönüştürün ya da Ayarlar › İçe ve dışa aktarma'dan Excel listenizi alın.",
        })}
        onOpen={({ id }) => navigation.navigate({ view: "account", id })}
        columns={() => [
          {
            key: "name",
            label: "Ad",
            isAlwaysVisible: true,
            isSortable: true,
            render: ({ name }) => name,
          },
          {
            key: "last_quote",
            label: "Son teklif",
            readOnly: "computed",
            render: (row) => row.last_quote ?? "–",
          },
          {
            key: "open_amount",
            label: "Açık fırsat tutarı",
            isMoney: true,
            readOnly: "computed",
            render: (row) => moneyText(row.open_amount),
          },
          {
            key: "open_opportunities",
            label: "Açık fırsat",
            isNumeric: true,
            render: (row) => String(row.open_opportunities),
          },
          {
            key: "last_contact",
            label: "Son temas",
            render: (row) => dayText(row.last_contact),
          },
          {
            key: "phone",
            label: "Telefon",
            render: ({ phone }) => (phone === null ? "–" : formatPhone(phone)),
          },
          {
            key: "person",
            label: "Yetkili",
            readOnly: "page",
            render: (row) => row.person ?? "–",
          },
          {
            key: "owner",
            label: "Sorumlu",
            render: (row) => row.owner_name ?? "Yok",
          },
          { key: "city", label: "İl", render: (row) => row.city ?? "–" },
          {
            key: "sector",
            label: "Sektör",
            render: (row) => row.sector ?? "–",
          },
          {
            key: "tags",
            label: "Etiketler",
            render: (row) =>
              row.tags
                .map((id) => tags.get(id))
                .filter(Boolean)
                .join(", ") || "–",
          },
        ]}
      />
      {isAdding && (
        <RecordDialog
          record="account"
          title={add.label}
          renderField={known}
          fields={NEW_FIELDS}
          onClose={() => setAdding(false)}
          onSaved={({ id }) => {
            setAdding(false);
            land({ view: "account", id: String(id) });
          }}
        />
      )}
    </>
  );
};

export { AccountsPage };
