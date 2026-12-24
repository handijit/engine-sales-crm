import { RulesPanel } from "@handijitcom/app-kit/react";
import {
  RecordListSettings,
  useNumberSettings,
  useSettingsForm,
} from "@handijitcom/app-kit/program-react";
import type { SettingsSectionState } from "@handijitcom/app-kit/program-react";
import {
  DateField,
  Field,
  FormGrid,
  FormGridItem,
  Input,
  Select,
} from "@handijitcom/ui";
import type { ReactElement } from "react";

import type { Named } from "../kit";

// The last tab of a page, Kurallar: what the program does by itself on that page.

const CONTACT = {
  hours: "leads.firstContactHours",
  start: "leads.workStart",
  end: "leads.workEnd",
  last: "leads.lastWeekday",
} as const;
type ContactForm = {
  readonly hours: string;
  readonly start: string;
  readonly end: string;
  readonly last: string;
};
const LAST_DAYS = [
  { value: "5", label: "Cuma" },
  { value: "6", label: "Cumartesi" },
  { value: "7", label: "Pazar" },
] as const;

/** When a new lead must have been spoken to: working hours of the working days. */
const useContactRule = (): SettingsSectionState => {
  const settings = useSettingsForm<ContactForm>({
    keys: Object.values(CONTACT),
    read: (values) => ({
      hours: String(values[CONTACT.hours]),
      start: String(values[CONTACT.start]),
      end: String(values[CONTACT.end]),
      last: String(values[CONTACT.last]),
    }),
    write: (form) => ({
      [CONTACT.hours]: Number(form.hours),
      [CONTACT.start]: form.start,
      [CONTACT.end]: form.end,
      [CONTACT.last]: Number(form.last),
    }),
    check: (form) => ({
      ...(/^\d{1,3}$/.test(form.hours) && Number(form.hours) > 0
        ? {}
        : { [CONTACT.hours]: "1 ile 200 arasında bir sayı yazın." }),
      ...(form.start < form.end
        ? {}
        : { [CONTACT.end]: "Bitiş başlangıçtan sonra olmalı." }),
    }),
  });
  const { errors, form } = settings;
  const change = (patch: Partial<ContactForm>): void => {
    if (form !== null) settings.setForm({ ...form, ...patch });
  };
  const time = (field: "end" | "start", label: string): ReactElement => (
    <FormGridItem span={6}>
      <Field label={label} error={errors[CONTACT[field]]}>
        {(control) => (
          <DateField
            {...control}
            type="time"
            value={form?.[field] ?? ""}
            onChange={({ target }) => change({ [field]: target.value })}
          />
        )}
      </Field>
    </FormGridItem>
  );
  return {
    isDirty: settings.isDirty,
    isSaving: settings.isSaving,
    onSave: settings.save,
    content: (
      <FormGrid>
        <FormGridItem span={6}>
          <Field
            label="İlk temas süresi (çalışma saati)"
            hint="Yeni aday bu süre içinde aranmazsa gecikmiş sayılır ve sorumlusuna görev yazılır."
            error={errors[CONTACT.hours]}
          >
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                maxLength={3}
                value={form?.hours ?? ""}
                onChange={({ target }) => change({ hours: target.value })}
              />
            )}
          </Field>
        </FormGridItem>
        <FormGridItem span={6}>
          <Field
            label="Haftanın son çalışma günü"
            hint="Hafta pazartesi başlar; resmî tatiller sayılmaz."
          >
            {(control) => (
              <Select
                {...control}
                label="Haftanın son çalışma günü"
                options={[...LAST_DAYS]}
                value={form?.last ?? "5"}
                onChange={(last) => change({ last })}
              />
            )}
          </Field>
        </FormGridItem>
        {time("start", "Çalışma başlangıcı")}
        {time("end", "Çalışma bitişi")}
      </FormGrid>
    ),
  };
};

type RuleRow = Named & {
  readonly sort_order: number;
  readonly source_name: string | null;
  readonly people: readonly string[];
  readonly active: boolean;
};

/** Adaylar › Kurallar: whose turn a new lead is, and how soon it is called. */
const LeadRules = (): ReactElement => (
  <div className="crm-stack">
    <RecordListSettings<RuleRow>
      record="assignment_rule"
      label="Atama kuralları"
      addLabel="Yeni atama kuralı"
      emptyMessage="Henüz atama kuralı yok; yeni adayın sorumlusunu siz seçersiniz."
      columns={[
        {
          key: "sort_order",
          label: "Sıra",
          isNumeric: true,
          render: (row) => String(row.sort_order),
        },
        {
          key: "name",
          label: "Ad",
          isAlwaysVisible: true,
          render: ({ name }) => name,
        },
        {
          key: "source",
          label: "Nereden geldi",
          render: (row) => row.source_name ?? "Hepsi",
        },
        {
          key: "people",
          label: "Kişi",
          isNumeric: true,
          render: ({ people }) => String(people.length),
        },
        {
          key: "active",
          label: "Kullanımda",
          render: ({ active }) => (active ? "Evet" : "Hayır"),
        },
      ]}
    />
    <RulesPanel
      sections={[{ id: "contact", label: "İlk temas", ...useContactRule() }]}
    />
  </div>
);

/** Teklifler › Kurallar. */
const QuoteRules = (): ReactElement => (
  <RulesPanel
    sections={[
      {
        id: "quotes",
        label: "Teklif kuralları",
        ...useNumberSettings([
          {
            key: "quotes.discountLimit",
            label: "İskonto sınırı",
            hint: "Bir satırın iskontosu bunu aşarsa teklif gerekçe yazılmadan gönderilmez.",
            kind: "percent",
            min: 0,
            max: 10_000,
            refusal: "0 ile 100 arasında bir oran yazın.",
          },
          {
            key: "quotes.validDays",
            label: "Geçerlilik (gün)",
            hint: "Yeni teklifin son günü bugünden bu kadar sonrası olur; teklifte değiştirirsiniz.",
            min: 1,
            max: 365,
            refusal: "1 ile 365 arasında bir gün sayısı yazın.",
          },
        ]),
      },
    ]}
  />
);

/** Takip › Kurallar. */
const FollowupRules = (): ReactElement => (
  <RulesPanel
    sections={[
      {
        id: "followups",
        label: "Takip kuralları",
        ...useNumberSettings([
          {
            key: "followups.inactiveDays",
            label: "Hareketsiz müşteri (gün)",
            hint: "Bu kadar gün görüşülmeyen müşteri Takip'e yazılır.",
            min: 7,
            max: 3650,
            refusal: "7 ile 3650 arasında bir gün sayısı yazın.",
          },
        ]),
      },
    ]}
  />
);

export { FollowupRules, LeadRules, QuoteRules };
