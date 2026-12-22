import { useEngine, useTakenBack } from "@handijitcom/app-kit/program-react";
import type { ImportOutcome } from "@handijitcom/app-kit/program-react";
import {
  createRecordClient,
  ImportWizard,
  recordTerms,
  RecordTextsProvider,
} from "@handijitcom/app-kit/records";
import type { ImportSheet } from "@handijitcom/app-kit/records";
import {
  ACCOUNT,
  VCARD_HEADERS,
  vcardRows,
} from "@handijitcom/engine-sales-crm";
import type { ReactElement } from "react";
import { useState } from "react";

/** The largest address book read: thousands of cards, without their pictures filling the screen. */
const MOST_BYTES = 20 * 1024 * 1024;

/** Asks for a `.vcf` file; null when none is chosen. */
const askFile = (): Promise<File | null> =>
  new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".vcf,text/vcard";
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });

const pickCards = async (): Promise<ImportSheet | null> => {
  const file = await askFile();
  if (file === null) return null;
  if (file.size > MOST_BYTES)
    throw new Error("Dosya çok büyük; rehberi parçalara bölüp alın.");
  const rows = vcardRows(await file.text());
  if (rows.length === 0)
    throw new Error("Bu dosyada kişi yok. Rehberden aktarılmış .vcf seçin.");
  return { fileName: file.name, headers: VCARD_HEADERS, rows };
};

/** İçe ve dışa aktarma › Rehberden aktar: a phone's or a mail program's cards as customers. */
const CardsImportPage = (): ReactElement => {
  const { client, recordOf, terms } = useEngine();
  const takenBack = useTakenBack();
  const [round, setRound] = useState(0);
  const definition = recordOf(ACCOUNT.id) as NonNullable<
    ReturnType<typeof recordOf>
  >;
  const end = (outcome: ImportOutcome): void => {
    if (outcome === "undone") takenBack();
    else setRound((count) => count + 1);
  };
  return (
    <RecordTextsProvider
      texts={{
        importing: {
          title: () => "Rehberden aktar",
          fileDescription:
            "Telefonunuzun ya da e-posta programınızın rehberini .vcf dosyası olarak dışa aktarın, burada seçin. Firması yazan kayıt firma, yazmayan kişi olarak gelir.",
        },
      }}
    >
      <ImportWizard
        key={round}
        definition={definition}
        terms={recordTerms(definition, terms)}
        client={createRecordClient(definition, client.answer)}
        pickImport={pickCards}
        onDone={end}
        onCancel={() => end("cancelled")}
      />
    </RecordTextsProvider>
  );
};

export { CardsImportPage };
