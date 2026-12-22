import type { GroupId } from "@handijitcom/domain-product";
import {
  PRODUCT_TABLES,
  productRecord,
} from "@handijitcom/domain-product/sqlite";
import type { RecordService } from "@handijitcom/engine-kit";
import { tableView } from "@handijitcom/engine-kit/sqlite";
import type { OperationTable } from "@handijitcom/engine-kit/sqlite";
import {
  crmError,
  PRODUCT,
  PRODUCT_GROUP,
  TIME_UNITS,
} from "@handijitcom/engine-sales-crm";

import type { CrmWorld } from "../world";

const sameName = (one: string, other: string): boolean =>
  one.toLocaleLowerCase("tr") === other.toLocaleLowerCase("tr");

const groupRecord = ({
  data,
  services: { products },
}: CrmWorld): RecordService => ({
  ...tableView(data, {
    table: PRODUCT_TABLES.group,
    select: "t.name AS name",
    search: "crm_search(t.name)",
  }),
  save: ({ id, values, version }) => {
    const name = values["name"] as string;
    if (
      products.groups
        .list()
        .some((group) => group.id !== id && sameName(group.name, name))
    )
      throw crmError("CONFLICT", "Bu adda bir grup var.", "name");
    return products.groups.save({
      id: id as GroupId | null,
      ...(version === null ? {} : { version }),
      name,
      parentId: null,
    });
  },
  remove: ({ id }) => {
    if (
      data.db
        .prepare(
          `SELECT 1 FROM crm_opportunity_detail WHERE product_group_id = ?1 AND deleted_at IS NULL
           UNION ALL SELECT 1 FROM goal_target WHERE product_group = ?1 AND deleted_at IS NULL
           LIMIT 1`
        )
        .get(id) !== undefined
    )
      throw crmError("BLOCKED", "Fırsatı ya da hedefi olan grup silinmez.");
    products.groups.remove(id as GroupId);
  },
});

/** `catalog`: what a quote's lines are picked from; its prices are without VAT. */
const catalogModule = (world: CrmWorld): OperationTable => {
  const { bridge, data, services } = world;
  const { units } = services.products;
  const known = new Set(units.list().map(({ symbol }) => symbol));
  for (const { label, value } of TIME_UNITS)
    if (!known.has(value))
      units.save({
        id: null,
        symbol: value,
        name: label,
        kind: "time",
        decimals: 2,
      });
  return {
    ...bridge(PRODUCT_GROUP, groupRecord(world)),
    ...bridge(
      PRODUCT,
      productRecord(data, services.products, {
        kinds: ["stock", "service"],
        priceIncludesVat: false,
      })
    ),
  };
};

export { catalogModule };
