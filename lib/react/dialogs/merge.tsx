import { useEngine, useLoad } from "@handijitcom/app-kit/program-react";
import type { ReactElement } from "react";
import { useState } from "react";

import type { AccountRow, Twin } from "../answers";
import { RecordField } from "../fields";
import { useRun } from "../kit";
import { ActionDialog } from "./action";

/** Aynı müşteriyi birleştir: another card of the same customer goes into this one. */
const MergeDialog = ({
  account,
  onClose,
  onDone,
}: {
  readonly account: AccountRow;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement => {
  const { call } = useEngine();
  const { ask } = useRun();
  const [chosen, setChosen] = useState<string | null>(null);
  const twins = useLoad(
    () =>
      call<readonly Twin[]>("party.duplicates.find", {
        name: account.name,
        phone: account.phone,
        email: account.email,
        taxNumber: account.tax_number,
        exclude: account.id,
      }),
    [account.id]
  );
  const other = chosen ?? twins.data?.[0]?.id ?? null;
  return (
    <ActionDialog
      title="Aynı müşteriyi birleştir"
      description={`Seçtiğiniz müşterinin yetkilileri, aktiviteleri, fırsatları ve teklifleri burada açık olan ${account.name} müşterisine geçer, seçtiğiniz listeden kalkar. Yanlış müşteriyi seçtiyseniz, ${account.name} için yeni bir işlem yazılana kadar “Birleştirmeyi geri al” ile dönersiniz.`}
      submitLabel="Birleştir"
      fields={["merge"]}
      onClose={onClose}
      check={() => ({
        merge:
          other === null || other === account.id
            ? "Yinelenen müşteriyi seçin."
            : undefined,
      })}
      onSubmit={async () => {
        const { version } = await call<AccountRow>("party.account:get", other);
        await ask(
          "party.duplicates.merge",
          { keep: account.id, merge: other, version },
          { done: "Müşteriler birleştirildi." }
        );
        onDone();
        onClose();
      }}
    >
      {(problem) => (
        <RecordField
          label="Yinelenen müşteri"
          isRequired
          {...((twins.data?.length ?? 0) > 0
            ? {
                hint: "Benzer bulunan müşteri seçili geldi; doğru değilse değiştirin.",
              }
            : {})}
          error={problem("merge")}
          record="party.account"
          value={other}
          onChange={setChosen}
        />
      )}
    </ActionDialog>
  );
};

export { MergeDialog };
