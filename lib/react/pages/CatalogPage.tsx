import {
  RecordListSettings,
  useEngine,
  useLoad,
  useVatRateHint,
} from "@handijitcom/app-kit/program-react";
import { formatPrice } from "@handijitcom/app-kit";
import { RecordPage, useNavigation } from "@handijitcom/app-kit/react";
import { vatText } from "@handijitcom/domain-product";
import { labelOf, PRODUCT, PRODUCT_KINDS } from "@handijitcom/engine-sales-crm";
import type { ReactElement } from "react";
import { useState } from "react";

import type { ProductRow } from "../answers";
import { AskFirst } from "../dialogs/action";
import { RecordDialog } from "../dialogs/record";
import { Fact, Facts, useNamed, useRun } from "../kit";
import { useLanding } from "../landing";
import type { Named } from "../kit";
import { RecordList } from "../parts/record-list";
import { writes } from "../parts/writes";
import type { CatalogTab, Route } from "../routes";

const unitText = (unit: string): string =>
  labelOf(PRODUCT.fields.unit.options, unit);
const priceText = ({ sale_price }: Pick<ProductRow, "sale_price">): string =>
  sale_price === null ? "–" : `${formatPrice(sale_price as never)} TL`;
const useGroups = (): ReadonlyMap<string | null, string> =>
  new Map(useNamed("catalog.group").map(({ id, name }) => [id, name]));

/** Asked only when it is not the company's. */
const SELDOM_ASKED = ["vat_rate"] as const;

const Groups = (): ReactElement => (
  <RecordListSettings<Named>
    record="product_group"
    label="Ürün grupları"
    addLabel="Yeni ürün grubu"
    emptyMessage="Henüz ürün grubu yok."
    columns={[
      {
        key: "name",
        label: "Ad",
        isAlwaysVisible: true,
        render: ({ name }) => name,
      },
    ]}
  />
);

/** Ürün ve hizmetler: what a quote's lines are picked from, at the list's price without VAT. */
const CatalogPage = ({
  tab = "all",
}: {
  readonly tab?: CatalogTab;
}): ReactElement => {
  const { term } = useEngine();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const [isAdding, setAdding] = useState(false);
  const groups = useGroups();
  const vatHint = useVatRateHint();
  const label = tab === "service" ? "Yeni hizmet" : "Yeni ürün";
  return (
    <>
      <RecordList<ProductRow, CatalogTab>
        title={term("product.plural")}
        record="catalog.product"
        testId="catalog"
        tab={tab}
        onTab={(next) => navigation.replace({ view: "catalog", tab: next })}
        tabs={[
          { id: "stock", label: "Ürünler", filters: { kind: ["stock"] } },
          { id: "service", label: "Hizmetler", filters: { kind: ["service"] } },
          { id: "all", label: "Tümü", filters: {} },
        ]}
        panels={[{ id: "groups", label: "Ürün grupları", panel: <Groups /> }]}
        add={{ label, onClick: () => setAdding(true) }}
        searchPlaceholder="Ad ya da kod"
        empty={() => ({
          title: "Bu listede kayıt yok.",
          description:
            "Tek tek ekleyin ya da Ayarlar › İçe ve dışa aktarma'dan fiyat listenizi alın. Teklife listede olmayan satır da yazabilirsiniz.",
        })}
        onOpen={({ id }) => navigation.navigate({ view: "product", id })}
        columns={() => [
          {
            key: "code",
            label: "Kod",
            isSortable: true,
            render: ({ code }) => code,
          },
          {
            key: "name",
            label: "Ad",
            isAlwaysVisible: true,
            isSortable: true,
            render: ({ name }) => name,
          },
          {
            key: "group",
            label: "Grup",
            render: ({ group }) => groups.get(group) ?? "–",
          },
          { key: "unit", label: "Birim", render: ({ unit }) => unitText(unit) },
          {
            key: "sale_price",
            label: "Liste fiyatı (KDV hariç)",
            isMoney: true,
            render: priceText,
          },
        ]}
      />
      {isAdding && (
        <RecordDialog
          record="product"
          title={label}
          more={SELDOM_ASKED}
          hints={vatHint === undefined ? {} : { vat_rate: vatHint }}
          initial={tab === "service" ? { kind: "service", unit: "saat" } : {}}
          onClose={() => setAdding(false)}
          onSaved={({ id }) => {
            setAdding(false);
            land({ view: "product", id: String(id) });
          }}
        />
      )}
    </>
  );
};

/** A product's or a service's card. */
const ProductPage = ({ id }: { readonly id: string }): ReactElement => {
  const { call, term } = useEngine();
  const { ask } = useRun();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const groups = useGroups();
  const [dialog, setDialog] = useState<"edit" | "remove" | null>(null);
  const load = useLoad(() => call<ProductRow>("catalog.product:get", id), [id]);
  const product = load.data;
  const vatHint = useVatRateHint(product?.vat.sale);
  const close = (): void => setDialog(null);
  return (
    <>
      <RecordPage
        title={product?.name ?? term("product")}
        {...(product === null
          ? {}
          : {
              meta: `${labelOf(PRODUCT_KINDS, product.kind)} · ${product.code}`,
              nextStep: {
                label: "Düzenle",
                isWrite: true,
                onClick: () => setDialog("edit"),
              },
              actions: [
                writes("remove", "Sil", () => setDialog("remove"), {
                  isDanger: true,
                }),
              ],
            })}
        back={{
          label: term("product.plural"),
          onClick: () => navigation.navigate({ view: "catalog" }),
        }}
        isLoading={load.isLoading && product === null}
        error={load.error}
        onRetry={load.reload}
        testId="product"
        tabs={[
          {
            id: "summary",
            label: "Özet",
            content:
              product === null ? null : (
                <Facts>
                  <Fact label="Liste fiyatı (KDV hariç)">
                    {priceText(product)}
                  </Fact>
                  <Fact label="KDV">{vatText(product.vat.sale)}</Fact>
                  <Fact label="Birim">{unitText(product.unit)}</Fact>
                  <Fact label="Grup">{groups.get(product.group) ?? null}</Fact>
                </Facts>
              ),
          },
        ]}
      />
      {dialog === "edit" && product !== null && (
        <RecordDialog
          record="product"
          title="Bilgileri düzenle"
          row={product}
          more={SELDOM_ASKED}
          hints={vatHint === undefined ? {} : { vat_rate: vatHint }}
          onClose={close}
          onSaved={() => {
            close();
            load.reload();
          }}
        />
      )}
      {dialog === "remove" && product !== null && (
        <AskFirst
          title="Ürün ya da hizmet silinsin mi?"
          description="Yazılmış teklifler değişmez; yeni tekliflerde seçilemez."
          confirmLabel="Sil"
          onClose={close}
          onConfirm={async () => {
            await ask(
              "catalog.product:remove",
              { id, version: product.version },
              { done: "Listeden silindi." }
            );
            land({ view: "catalog" }, "replace");
          }}
        />
      )}
    </>
  );
};

export { CatalogPage, ProductPage };
