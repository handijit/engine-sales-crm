import type { ProgramBridge } from "@handijitcom/app-kit";
import {
  BackupSettings,
  ExportSettings,
  ImportSettings,
  LICENSE_SECTION,
  LicenseSettingsSection,
  RecordListSettings,
  SampleSettings,
  useCompanySettings,
  useDocumentChoiceSettings,
  useMessageTextSettings,
} from "@handijitcom/app-kit/program-react";
import {
  SettingsGroup,
  SettingsPage,
  SettingsRow,
  useNavigation,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { SettingsSectionId } from "@handijitcom/app-kit/react";
import {
  ALL_RECORDS,
  isImported,
  labelOf,
  MESSAGE_TEXTS,
  NUMBERED_DOCUMENTS,
} from "@handijitcom/engine-sales-crm";
import { UIVariant } from "@handijitcom/ui";
import type { FC, ReactElement } from "react";

import type { Named } from "../kit";

import type { Route } from "../routes";

type SettingsScreenProps = {
  readonly bridge: ProgramBridge;
  readonly section?: SettingsSectionId;
};

const HAS_IMPORT = ALL_RECORDS.some(isImported);

const SAMPLE_WORDS = {
  answer:
    "Yalnız örnek kayıtlar silinir. Sizin girdikleriniz kalır; bir kaydınız örnek bir müşteriye, personele ya da ürüne bağlıysa o da kalır.",
};

/** Belge serileri: the letters a quote's and an order summary's number starts with. */
const SeriesList = (): ReactElement => (
  <RecordListSettings<
    Named & {
      readonly prefix: string;
      readonly document_type: string;
      readonly is_default: boolean;
      readonly is_active: boolean;
    }
  >
    record="series"
    label="Belge serileri"
    addLabel="Yeni belge serisi"
    emptyMessage="Henüz belge serisi yok."
    columns={[
      {
        key: "prefix",
        label: "Seri",
        isAlwaysVisible: true,
        render: ({ prefix }) => prefix,
      },
      { key: "name", label: "Ad", render: ({ name }) => name },
      {
        key: "document_type",
        label: "Belge türü",
        render: (row) => labelOf(NUMBERED_DOCUMENTS, row.document_type),
      },
      {
        key: "is_default",
        label: "Kendiliğinden seçilir",
        render: (row) => (row.is_default ? "Evet" : "Hayır"),
      },
      {
        key: "is_active",
        label: "Kullanımda",
        render: (row) => (row.is_active ? "Evet" : "Hayır"),
      },
    ]}
  />
);

/**
 * Ayarlar: the program itself, a closed list of sections (TASARIM section 2). A record of the engine
 * has its menu item; a small list is a tab of the page it is chosen on, and a rule stands in that
 * page's last tab, Kurallar: `<ListPage panel={<RulesPanel sections={…} />} …>`.
 */
const SettingsScreen: FC<SettingsScreenProps> = ({
  bridge,
  section = "company",
}) => {
  const navigation = useNavigation<Route>();
  const company = useCompanySettings();
  const documents = useDocumentChoiceSettings();
  const messages = useMessageTextSettings({ texts: MESSAGE_TEXTS });
  return (
    <SettingsPage
      sections={[
        { id: "company", ...company },
        { id: "documents", ...documents },
        { id: "messages", ...messages },
        { id: "series", content: <SeriesList /> },
        {
          id: "transfer",
          content: (
            <>
              {HAS_IMPORT && (
                <ImportSettings
                  onStart={() => navigation.navigate({ view: "import" })}
                />
              )}
              <SettingsGroup>
                <SettingsRow
                  label="Rehberden aktar"
                  hint="Telefonunuzun ya da e-posta programınızın kişilerini .vcf dosyasından müşteri olarak alın."
                >
                  <WriteButton
                    type="button"
                    variant={UIVariant.SECONDARY}
                    onClick={() =>
                      navigation.navigate({ view: "import-cards" })
                    }
                  >
                    Rehber dosyası seç
                  </WriteButton>
                </SettingsRow>
              </SettingsGroup>
              <ExportSettings />
            </>
          ),
        },
        { id: "sample", content: <SampleSettings texts={SAMPLE_WORDS} /> },
        {
          id: "backup",
          content: <BackupSettings bridge={bridge} />,
        },
        {
          id: LICENSE_SECTION,
          content: <LicenseSettingsSection />,
        },
      ]}
      current={section}
      onSelect={(next) =>
        navigation.replace({ view: "settings", section: next })
      }
    />
  );
};

export { SettingsScreen };
