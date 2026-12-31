import {
  RecordListSettings,
  useEngine,
  useLoad,
  sayError,
} from "@handijitcom/app-kit/program-react";
import { RecordPage, useNavigation } from "@handijitcom/app-kit/react";
import {
  ACCOUNT_KINDS,
  CONTACT_ROLES,
  labelOf,
} from "@handijitcom/engine-sales-crm";
import { formatPhone, toast } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { AccountRow, PersonRow } from "../answers";
import { AskFirst } from "../dialogs/action";
import { ActivityDialog } from "../dialogs/activity";
import { MergeDialog } from "../dialogs/merge";
import { OpportunityDialog } from "../dialogs/opportunity";
import { NewQuoteDialog } from "../dialogs/quote";
import { RecordDialog } from "../dialogs/record";
import { dayText, Fact, Facts, useNamed, useRun } from "../kit";
import { useLanding } from "../landing";
import { RecordActivities } from "../parts/activities";
import { Files } from "../parts/files";
import {
  RecordOpportunities,
  RecordQuotes,
} from "../parts/record-opportunities";
import { writes } from "../parts/writes";
import type { AccountPageTab, Route } from "../routes";

const CARD_FIELDS = [
  "kind",
  "name",
  "phone",
  "email",
  "owner",
  "sector",
  "tags",
] as const;
const INVOICE_FIELDS = [
  "tax_number",
  "tax_office",
  "address",
  "district",
  "city",
] as const;

/** Yetkililer of one customer. */
const People = ({ account }: { readonly account: string }): ReactElement => (
  <RecordListSettings<PersonRow>
    record="contact_person"
    label="Yetkililer"
    addLabel="Yeni yetkili"
    emptyMessage="Henüz yetkili yok."
    filters={{ account: [account] }}
    fields={["name", "title", "role", "phone", "email", "starts_on", "ends_on"]}
    initial={{ account }}
    columns={[
      {
        key: "name",
        label: "Ad soyad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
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
      { key: "email", label: "E-posta", render: ({ email }) => email ?? "–" },
      {
        key: "ends_on",
        label: "Ayrılış",
        render: (row) => dayText(row.ends_on),
      },
    ]}
  />
);

type Dialog =
  | "activity"
  | "card"
  | "invoice"
  | "merge"
  | "opportunity"
  | "quote"
  | "remove"
  | "unmerge";

/** A customer's page: the card, the people, what was done and what may be sold. */
const AccountPage = ({
  id,
  tab = "summary",
}: {
  readonly id: string;
  readonly tab?: AccountPageTab;
}): ReactElement => {
  const { call, print, term } = useEngine();
  const { ask } = useRun();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const tags = new Map(
    useNamed("party.tag").map((each) => [each.id, each.name])
  );
  const load = useLoad(
    () => call<AccountRow | null>("party.account:get", id),
    [id]
  );
  const lastMerged = useLoad(
    () =>
      call<{ id: string; name: string } | null>("party.duplicates.merged", {
        account: id,
      }),
    [id]
  );
  const merged = lastMerged.data;
  const account = load.data;
  const back = {
    label: term("account.plural"),
    onClick: () => navigation.navigate({ view: "accounts" }),
  };
  if (account === null)
    return (
      <RecordPage
        title={term("account")}
        back={back}
        tabs={[]}
        isLoading={load.isLoading}
        error={
          load.error ??
          (load.isLoading ? null : "Müşteri bulunamadı; silinmiş olabilir.")
        }
        onRetry={load.reload}
      />
    );
  const reload = (): void => {
    load.reload();
    lastMerged.reload();
  };
  const close = (): void => setDialog(null);
  /** One that cannot go is said so before it is asked about. */
  const askRemoval = async (): Promise<void> => {
    try {
      const { reason } = await call<{ reason: string | null }>(
        "party.account.kept",
        { account: id }
      );
      if (reason === null) setDialog("remove");
      else toast.info(reason);
    } catch (error) {
      toast.error(sayError(error));
    }
  };
  const edit = (title: string, fields: readonly string[]): ReactElement => (
    <RecordDialog
      record="account"
      row={account}
      title={title}
      fields={fields}
      onClose={close}
      onSaved={() => {
        close();
        reload();
      }}
    />
  );
  return (
    <>
      <RecordPage
        title={account.name}
        meta={[
          account.phone === null ? null : formatPhone(account.phone),
          account.email,
          account.owner_name === null
            ? null
            : `sorumlusu ${account.owner_name}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        back={back}
        nextStep={{
          label: "Yeni fırsat",
          isWrite: true,
          onClick: () => setDialog("opportunity"),
        }}
        secondaryActions={[
          writes("activity", "Yeni aktivite", () => setDialog("activity")),
        ]}
        actions={[
          {
            id: "print",
            label: "Müşteri özetini yazdır",
            onSelect: () => print({ output: "account-card", record: id }),
          },
          writes("card", "Bilgileri düzenle", () => setDialog("card")),
          writes("invoice", "Vergi ve adresi düzenle", () =>
            setDialog("invoice")
          ),
          writes("merge", "Aynı müşteriyi birleştir", () => setDialog("merge")),
          ...(merged === null
            ? []
            : [
                writes("unmerge", "Birleştirmeyi geri al", () =>
                  setDialog("unmerge")
                ),
              ]),
          writes("remove", "Sil", askRemoval, {
            isDanger: true,
          }),
        ]}
        activeTabId={tab}
        onTabChange={(next) =>
          navigation.replace({
            view: "account",
            id,
            tab: next as AccountPageTab,
          })
        }
        tabs={[
          {
            id: "summary",
            label: "Özet",
            content: (
              <Facts isOptional>
                <Fact label="Tür">{labelOf(ACCOUNT_KINDS, account.kind)}</Fact>
                <Fact label="Telefon">
                  {account.phone === null ? null : formatPhone(account.phone)}
                </Fact>
                <Fact label="E-posta">{account.email}</Fact>
                <Fact label="Sorumlu">{account.owner_name}</Fact>
                <Fact label="Sektör">{account.sector}</Fact>
                <Fact label="Nereden geldi">{account.source}</Fact>
                <Fact label="Son temas">
                  {account.last_contact === null
                    ? null
                    : dayText(account.last_contact)}
                </Fact>
                <Fact label="Açık fırsat">
                  {String(account.open_opportunities)}
                </Fact>
                <Fact label="Etiketler">
                  {account.tags
                    .map((each) => tags.get(each))
                    .filter(Boolean)
                    .join(", ")}
                </Fact>
                <Fact label="Vergi ya da T.C. kimlik no">
                  {account.tax_number}
                </Fact>
                <Fact label="Vergi dairesi">{account.tax_office}</Fact>
                <Fact label="Adres" isWide>
                  {[account.address, account.district, account.city]
                    .filter(Boolean)
                    .join(", ")}
                </Fact>
              </Facts>
            ),
          },
          {
            id: "people",
            label: term("contactPerson.plural"),
            frame: "cards",
            content: <People account={id} />,
          },
          {
            id: "activities",
            label: term("activity.plural"),
            content: (
              <RecordActivities
                key={account.version}
                about={{ account: id, owner: account.owner }}
                filters={{ account: [id] }}
                onChanged={reload}
              />
            ),
          },
          {
            id: "opportunities",
            label: term("opportunity.plural"),
            content: (
              <RecordOpportunities
                account={id}
                onNew={() => setDialog("opportunity")}
              />
            ),
          },
          {
            id: "quotes",
            label: term("quote.plural"),
            content: (
              <RecordQuotes
                filters={{ account: [id] }}
                onNew={() => setDialog("quote")}
              />
            ),
          },
          {
            id: "files",
            label: "Ekler",
            content: <Files type="party.account" id={id} />,
          },
        ]}
        testId="account"
      />
      {dialog === "card" && edit("Bilgileri düzenle", CARD_FIELDS)}
      {dialog === "invoice" && edit("Vergi ve adres", INVOICE_FIELDS)}
      {dialog === "opportunity" && (
        <OpportunityDialog
          about={{ account: id, owner: account.owner }}
          onClose={close}
        />
      )}
      {dialog === "quote" && <NewQuoteDialog customer={id} onClose={close} />}
      {dialog === "activity" && (
        <ActivityDialog
          about={{ account: id, owner: account.owner }}
          onClose={close}
          onSaved={() => {
            reload();
            navigation.replace({ view: "account", id, tab: "activities" });
          }}
        />
      )}
      {dialog === "unmerge" && merged !== null && (
        <AskFirst
          title="Birleştirme geri alınsın mı?"
          description={`${merged.name} yeniden açılır; kendi yetkilileri, aktiviteleri, fırsatları ve teklifleri ona döner.`}
          confirmLabel="Birleştirmeyi geri al"
          isDestructive={false}
          onClose={close}
          onConfirm={async () => {
            await ask(
              "party.duplicates.unmerge",
              { merge: merged.id },
              {
                done: `Birleştirme geri alındı, ${merged.name} yeniden açıldı.`,
              }
            );
            close();
            reload();
          }}
        />
      )}
      {dialog === "merge" && (
        <MergeDialog account={account} onClose={close} onDone={reload} />
      )}
      {dialog === "remove" && (
        <AskFirst
          title={`${account.name} silinsin mi?`}
          description="Kartı ve kişileri listelerden kalkar."
          confirmLabel="Sil"
          onClose={close}
          onConfirm={async () => {
            await ask(
              "party.account:remove",
              { id, version: account.version },
              { done: "Müşteri silindi." }
            );
            land({ view: "accounts" }, "replace");
          }}
        />
      )}
    </>
  );
};

export { AccountPage };
