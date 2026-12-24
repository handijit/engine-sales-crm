import { todayIso } from "@handijitcom/app-kit";
import { AttachmentPanel } from "@handijitcom/domain-attachment/react";
import type { ReactElement } from "react";

import { useDesk } from "../kit";

const CATEGORIES = ["Teklif", "Sözleşme", "Yazışma", "Diğer"].map((value) => ({
  value,
  label: value,
}));

/** Ekler: the files kept beside a customer or an opportunity. */
const Files = ({
  id,
  type,
}: {
  readonly type: "opportunity.opportunity" | "party.account";
  readonly id: string;
}): ReactElement | null => {
  const { files } = useDesk();
  return files === null ? null : (
    <AttachmentPanel
      api={files}
      entity={{ type, id }}
      categories={CATEGORIES}
      title="Ekler"
      today={todayIso()}
      hasOpenButton
      isAddPrimary={false}
      canAddWithoutFile={false}
    />
  );
};

export { Files };
