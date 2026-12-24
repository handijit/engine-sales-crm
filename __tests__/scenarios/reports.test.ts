// Every report of Raporlar opens over the sample and answers columns it names.
import { REPORTS } from "@handijitcom/engine-sales-crm";
import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

type Page = {
  readonly rows: readonly { readonly values: Record<string, unknown> }[];
};

it("opens every report over the sample", () => {
  const team = createTeam();
  team.call("sample.load");
  const listed = team
    .call<readonly { readonly reports: readonly { readonly id: string }[] }[]>(
      "dashboard.report.list"
    )
    .flatMap(({ reports }) => reports.map(({ id }) => id));
  expect(listed.toSorted()).toEqual(REPORTS.map(({ id }) => id).toSorted());
  const empty = REPORTS.filter(({ columns, id }) => {
    const { rows } = team.call<Page>("dashboard.report.page", {
      id,
      request: { limit: 100 },
    });
    // A summed report answers its groups alone, with the columns it shows of them.
    const known = columns.map(({ key }) => key);
    for (const { values } of rows)
      expect(known, id).toEqual(expect.arrayContaining(Object.keys(values)));
    return rows.length === 0;
  }).map(({ id }) => id);
  // Nobody misses a visit in the sample; selling.test.ts has the row.
  expect(empty).toEqual(["missed-visits"]);
});

it("lists the prices without a VAT column", () => {
  const team = createTeam();
  const { id: group } = team.save("catalog.group", { name: "Vanalar" });
  team.save("catalog.product", {
    name: "Küresel vana",
    kind: "stock",
    group,
    unit: "adet",
    sale_price: 2_500_000,
  });
  const { rows } = team.call<Page>("dashboard.report.page", {
    id: "price-list",
    request: { limit: 100 },
  });
  expect(rows.map(({ values }) => values)).toMatchObject([
    { name: "Küresel vana", kind: "Ürün", price: 2_500_000 },
  ]);
  expect(rows[0]?.values).not.toHaveProperty("vat_rate");
});
