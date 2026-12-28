import {
  useCompanyVatRate,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import { formatPrice } from "@handijitcom/app-kit";
import { cardlessVat } from "@handijitcom/domain-commercial-document";
import type { LineInput } from "@handijitcom/domain-commercial-document";
import {
  lineOfProduct,
  PIECE,
  PRODUCT_TYPE,
} from "@handijitcom/engine-sales-crm";
import { Combobox, Field, toast } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import type { ProductRow } from "../answers";
import type { Page } from "../kit";

const TYPED = "typed";
const ONE = 10_000;

/** Satır ekle: a product or a service by its name or code, or what was typed as it stands. */
const ProductPicker = ({
  lines,
  onAdd,
}: {
  /** The quote's lines so far: one more without a card has the VAT chosen for them. */
  readonly lines: readonly LineInput[];
  readonly onAdd: (line: LineInput) => void;
}): ReactElement => {
  const { call } = useEngine();
  const companyRate = useCompanyVatRate();
  // The box itself waits for the typing to pause.
  const [search, setSearch] = useState("");
  const asked = search.trim();
  const found = useLoad(
    () =>
      call<Page<ProductRow>>("catalog.product:list", {
        ...(asked === "" ? {} : { search: asked }),
        limit: 20,
      }),
    [asked]
  );
  const rows = found.data?.rows ?? [];
  const pick = (id: string | null): void => {
    const product = rows.find((row) => row.id === id);
    if (product !== undefined) {
      if (lines.some(({ item }) => item?.id === product.id))
        toast.info(
          `${product.name} bu teklifte vardı; ayrı bir satır olarak eklendi.`
        );
      onAdd({
        ...lineOfProduct(product),
        item: { type: PRODUCT_TYPE, id: product.id },
        itemCode: product.code,
        quantity: ONE as never,
        unitPrice: (product.sale_price ?? 0) as never,
        vatRate: product.vat.sale.rate,
      });
    } else if (id === TYPED)
      onAdd({
        description: asked,
        quantity: ONE as never,
        unitCode: PIECE,
        // The first typed by hand starts at the company's rate, never as exempt; one whose rate is
        // not known yet takes it when it is written.
        ...(companyRate === null
          ? {}
          : cardlessVat(lines, companyRate as never)),
      });
    setSearch("");
  };
  return (
    <Field label="Satır ekle">
      {(control) => (
        <Combobox<string>
          {...control}
          label="Satır ekle"
          value={null}
          onSearch={setSearch}
          isLoading={found.isLoading}
          onChange={pick}
          options={[
            ...rows.map((row) => ({
              value: row.id,
              label: row.name,
              description: [
                row.code,
                row.sale_price === null
                  ? null
                  : `${formatPrice(row.sale_price as never)} TL / ${row.unit}`,
              ]
                .filter(Boolean)
                .join(" · "),
            })),
            {
              value: TYPED,
              label: asked === "" ? "Boş satır ekle" : `“${asked}” yaz`,
              description: "Listede olmayan ürün ya da hizmet",
            },
          ]}
          labels={{
            placeholder: "Ürün ya da hizmet seçin",
            searchPlaceholder: "Ad ya da kod",
            emptyMessage: "Bulunamadı.",
          }}
        />
      )}
    </Field>
  );
};

export { ProductPicker };
