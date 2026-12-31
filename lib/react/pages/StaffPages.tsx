import { todayIso } from "@handijitcom/app-kit";
import {
  readAll,
  RecordListSettings,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { RecordPage, useNavigation } from "@handijitcom/app-kit/react";
import { Alert, formatPhone } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { GoalRow, StaffRow } from "../answers";
import { ActionDialog, AskFirst } from "../dialogs/action";
import { RecordDialog } from "../dialogs/record";
import { DayField } from "../fields";
import {
  Badge,
  dayText,
  Fact,
  Facts,
  moneyText,
  useRun,
  rateText,
} from "../kit";
import type { State } from "../kit";
import { useLanding } from "../landing";
import { RecordList } from "../parts/record-list";
import { writes } from "../parts/writes";
import type { Route, StaffTab } from "../routes";

const stateOf = ({ active }: StaffRow): State =>
  active
    ? { label: "Çalışıyor", tone: "success" }
    : { label: "Ayrıldı", tone: "neutral" };

/** Personel › Hedefler: what is to be won in a month, a quarter or a year, and what was. */
const Goals = (): ReactElement => (
  <RecordListSettings<GoalRow>
    record="goal"
    label="Hedefler"
    addLabel="Yeni hedef"
    emptyMessage="Henüz hedef yok. Bir kişinin ya da bütün ekibin hedefini yazın."
    initial={{ period: "quarter", starts_on: todayIso() }}
    columns={[
      {
        key: "period_name",
        label: "Dönem",
        isAlwaysVisible: true,
        render: (row) => row.period_name,
      },
      { key: "staff", label: "Kim", render: ({ who }) => who },
      {
        key: "product_group",
        label: "Ürün grubu",
        render: (row) => row.product_group_name ?? "Bütün ürünler",
      },
      {
        key: "amount",
        label: "Hedef",
        isMoney: true,
        render: ({ amount }) => moneyText(amount),
      },
      {
        key: "achieved",
        label: "Gerçekleşen",
        isMoney: true,
        render: ({ achieved }) => moneyText(achieved),
      },
      {
        key: "rate",
        label: "Oran",
        isNumeric: true,
        render: ({ rate }) => rateText(rate),
      },
    ]}
  />
);

/** Personel: the people the work is given to, and their goals. */
const StaffListPage = ({
  tab = "active",
}: {
  readonly tab?: StaffTab;
}): ReactElement => {
  const { lower, term } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [isAdding, setAdding] = useState(false);
  const add = {
    label: `Yeni ${lower("staff")}`,
    onClick: () => setAdding(true),
  };
  return (
    <>
      <RecordList<StaffRow, StaffTab>
        title={term("staff.plural")}
        record="staff.employee"
        testId="staff-list"
        tab={tab}
        onTab={(next) => navigation.replace({ view: "staff-list", tab: next })}
        tabs={[
          { id: "active", label: "Çalışanlar", filters: { active: true } },
          { id: "left", label: "Ayrılanlar", filters: { active: false } },
          { id: "all", label: "Tümü", filters: {} },
        ]}
        panels={[{ id: "goals", label: "Hedefler", panel: <Goals /> }]}
        add={add}
        searchPlaceholder="Ad ya da telefon"
        empty={(shown) =>
          shown === "left"
            ? {
                title: "Ayrılan yok.",
                description: "Ayrılan personelin geçmişi burada kalır.",
              }
            : {
                title: "Henüz personel yok.",
                description:
                  "Aday, fırsat ve aktivitelerin sorumlusu bu listeden seçilir.",
              }
        }
        onOpen={({ id }) => navigation.navigate({ view: "staff", id })}
        columns={() => [
          {
            key: "name",
            label: "Ad soyad",
            isAlwaysVisible: true,
            isSortable: true,
            render: ({ name }) => name,
          },
          {
            key: "title",
            label: "Görev",
            render: ({ title }) => title ?? "–",
          },
          {
            key: "phone",
            label: "Telefon",
            render: ({ phone }) => (phone === null ? "–" : formatPhone(phone)),
          },
          {
            key: "status",
            label: "Durum",
            render: (row) => <Badge {...stateOf(row)} />,
          },
        ]}
      />
      {isAdding && (
        <RecordDialog
          record="employee"
          title={add.label}
          onClose={() => setAdding(false)}
          onSaved={({ id }) => {
            setAdding(false);
            land({ view: "staff", id: String(id) });
          }}
        />
      )}
    </>
  );
};

type OpenWork = {
  readonly leads: number;
  readonly opportunities: number;
  readonly activities: number;
};

/** "3 aday, 2 fırsat": what is still in a person's hands. */
const workText = ({ activities, leads, opportunities }: OpenWork): string =>
  [
    [leads, "aday"],
    [opportunities, "fırsat"],
    [activities, "aktivite"],
  ]
    .filter(([count]) => count !== 0)
    .map(([count, noun]) => `${String(count)} ${String(noun)}`)
    .join(", ");

/** İşten ayrıldı: the day, and what of theirs waits for another. */
const LeaveDialog = ({
  onClose,
  onDone,
  person,
  work,
}: {
  readonly person: StaffRow;
  readonly work: OpenWork;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement => {
  const { ask } = useRun();
  const [leftOn, setLeftOn] = useState(todayIso());
  const waiting = workText(work);
  return (
    <ActionDialog
      title="İşten ayrıldı"
      description={person.name}
      submitLabel="Ayrıldı"
      fields={["leftOn"]}
      onClose={onClose}
      check={() => ({
        leftOn: leftOn === "" ? "Çıkış gününü yazın." : undefined,
      })}
      onSubmit={async () => {
        await ask(
          "staff.leave",
          { staff: person.id, leftOn },
          { done: "Personel ayrıldı.", onUndone: onDone }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <>
          <DayField
            label="Çıkış günü"
            isRequired
            max={todayIso()}
            error={problem("leftOn")}
            value={leftOn}
            onChange={setLeftOn}
          />
          {waiting !== "" && (
            <Alert tone="warning" variant="inline" className="crm-wide">
              {`Üzerinde ${waiting} açık. Bunlar onun adıyla kalır; sorumlusunu kendi sayfalarında değiştirin.`}
            </Alert>
          )}
        </>
      )}
    </ActionDialog>
  );
};

/** A person's card: how to reach them, what is in their hands and their goals. */
const StaffPage = ({ id }: { readonly id: string }): ReactElement => {
  const { call, term } = useEngine();
  const { ask, run } = useRun();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [dialog, setDialog] = useState<"edit" | "leave" | "remove" | null>(
    null
  );
  const load = useLoad(async () => {
    const [person, work, goals] = await Promise.all([
      call<StaffRow>("staff.employee:get", id),
      call<OpenWork>("staff.openWork", { staff: id }),
      readAll<GoalRow>(call, "goals.goal:list", { filters: { staff: [id] } }),
    ]);
    return { person, work, goals };
  }, [id]);
  const { data } = load;
  const person = data?.person;
  const close = (): void => setDialog(null);
  const comeBack = async (): Promise<void> => {
    await run(
      "staff.return",
      { staff: id },
      { done: "Personel yeniden çalışıyor.", onUndone: load.reload }
    );
    load.reload();
  };
  return (
    <>
      <RecordPage
        title={person?.name ?? term("staff")}
        {...(person === undefined
          ? {}
          : {
              status: stateOf(person),
              meta: person.title,
              nextStep: person.active
                ? {
                    label: "Bilgileri düzenle",
                    isWrite: true,
                    onClick: () => setDialog("edit"),
                  }
                : {
                    label: "Geri döndü",
                    isWrite: true,
                    onClick: comeBack,
                  },
              actions: [
                person.active
                  ? writes("leave", "İşten ayrıldı", () => setDialog("leave"))
                  : writes("edit", "Bilgileri düzenle", () =>
                      setDialog("edit")
                    ),
                writes("remove", "Sil", () => setDialog("remove"), {
                  isDanger: true,
                }),
              ],
            })}
        back={{
          label: term("staff.plural"),
          onClick: () => navigation.navigate({ view: "staff-list" }),
        }}
        isLoading={load.isLoading && data === null}
        error={load.error}
        onRetry={load.reload}
        testId="staff"
        tabs={[
          {
            id: "summary",
            label: "Özet",
            content:
              data === null ? null : (
                <Facts isOptional>
                  <Fact label="Telefon">
                    {data.person.phone === null
                      ? null
                      : formatPhone(data.person.phone)}
                  </Fact>
                  <Fact label="E-posta">{data.person.email}</Fact>
                  <Fact label="İşe giriş">
                    {data.person.hired_on === null
                      ? null
                      : dayText(data.person.hired_on)}
                  </Fact>
                  {!data.person.active && (
                    <Fact label="Çıkış">{dayText(data.person.left_on)}</Fact>
                  )}
                  <Fact label="Üzerindeki iş">
                    {workText(data.work) || "Yok"}
                  </Fact>
                  {data.goals.map((goal) => (
                    <Fact
                      key={goal.id}
                      label={[
                        `Hedef, ${goal.period_name}`,
                        goal.product_group_name,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    >
                      {`${moneyText(goal.achieved)} / ${moneyText(goal.amount)} (${rateText(goal.rate)})`}
                    </Fact>
                  ))}
                  {data.person.note !== null && (
                    <Fact label="Not" isWide>
                      {data.person.note}
                    </Fact>
                  )}
                </Facts>
              ),
          },
        ]}
      />
      {dialog === "edit" && person !== undefined && (
        <RecordDialog
          record="employee"
          title="Bilgileri düzenle"
          row={person}
          onClose={close}
          onSaved={() => {
            close();
            load.reload();
          }}
        />
      )}
      {dialog === "leave" && data !== null && (
        <LeaveDialog
          person={data.person}
          work={data.work}
          onClose={close}
          onDone={load.reload}
        />
      )}
      {dialog === "remove" && person !== undefined && (
        <AskFirst
          title="Personel silinsin mi?"
          description="Yalnız hiçbir kaydı olmayan personel silinir; ayrılan için “İşten ayrıldı” deyin."
          confirmLabel="Personeli sil"
          onClose={close}
          onConfirm={async () => {
            await ask(
              "staff.employee:remove",
              { id, version: person.version },
              { done: "Personel silindi." }
            );
            land({ view: "staff-list" }, "replace");
          }}
        />
      )}
    </>
  );
};

export { StaffListPage, StaffPage };
