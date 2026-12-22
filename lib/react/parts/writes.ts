import type { RecordAction } from "@handijitcom/app-kit/react";

/** A record page's act that writes; one that cannot be taken back is drawn red. */
const writes = (
  id: string,
  label: string,
  onSelect: () => void,
  { isDanger = false }: { readonly isDanger?: boolean } = {}
): RecordAction => ({
  id,
  label,
  isWrite: true,
  onSelect,
  ...(isDanger ? { isDanger } : {}),
});

export { writes };
