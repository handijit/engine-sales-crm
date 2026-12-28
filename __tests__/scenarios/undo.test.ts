// "Geri al" beside a done message keeps its word: every operation that says what it is called when
// taken back is done here on rows of its own and taken back, and what it wrote is as it was. What
// moves an opportunity or answers a quote writes a ledger row, which stays: it says no such name,
// its screen offers no "Geri al", and it is put right by the act the other way ("Yeniden aç").
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, it } from "vitest";

import { createTeam } from "../support/sales";

const ACTIVITY = "activities.activity";
const CONTRACT = "followups.contract-term";
const LEAD = "leads.lead";
const QUOTE = "quotes.quote";

const createShop = () => {
  const team = createTeam();
  const owner = team.person("Ayşe");
  const account = team.customer("Kaya", { owner });
  const opportunity = team.opportunity(account, owner);
  const lead = team.save(LEAD, {
    company_name: "Ada Makina",
    source: team.named("leads.source", "Telefon"),
  }).id;
  const activity = team.save(ACTIVITY, {
    kind: "call",
    subject: "Fiyatı konuş",
    account,
    owner,
    due_at: "2027-01-04T10:00",
  }).id;
  const contract = team.save(CONTRACT, {
    account,
    title: "Bakım",
    starts_on: "2026-01-20",
    ends_on: "2027-01-20",
  }).id;
  const followup = team.list("followups.followup")[0]?.id as string;
  const quote = team.quote(opportunity, [{ unitPrice: 100_000 }]);
  return {
    ...team,
    account,
    activity,
    contract,
    followup,
    lead,
    owner,
    quote,
  };
};
type Shop = ReturnType<typeof createShop>;
/** What is read before and after, and what is done between. */
type Case = {
  readonly before?: (shop: Shop) => void;
  readonly run: (shop: Shop) => void;
  readonly read: (shop: Shop) => unknown;
};

const disqualify = ({ call, lead }: Shop): unknown =>
  call(`${LEAD}.disqualify`, { lead, reason: "Bütçesi yok" });
const complete = ({ activity, call }: Shop): unknown =>
  call(`${ACTIVITY}.complete`, { id: activity, outcome: "Konuşuldu" });
const leave = ({ call, owner }: Shop): unknown =>
  call("staff.leave", { staff: owner, leftOn: "2026-12-22" });
const send = ({ call, quote }: Shop): unknown =>
  call(`${QUOTE}.send`, { id: quote });

/** Another activity of the same customer. */
const again = ({ account, owner, save }: Shop): string =>
  save(ACTIVITY, {
    kind: "call",
    subject: "Yeniden ara",
    account,
    owner,
    due_at: "2027-01-05T10:00",
  }).id;

const statusOf =
  (record: string, key: "activity" | "contract" | "followup" | "lead") =>
  (shop: Shop): unknown => {
    const row = shop.get(record, shop[key]);
    return { ...row, updated_at: null, version: null };
  };
const ofLead = statusOf(LEAD, "lead");
const ofActivity = statusOf(ACTIVITY, "activity");
const ofFollowup = statusOf("followups.followup", "followup");
const ofStaff = ({ get, owner }: Shop): unknown =>
  get("staff.employee", owner)["left_on"];

const CASES: Readonly<Record<string, Case>> = {
  "leads.lead.logContact": {
    run: ({ call, lead }) =>
      call(`${LEAD}.logContact`, { lead, kind: "call", outcome: "Arandı" }),
    read: ofLead,
  },
  "leads.lead.qualify": {
    run: ({ call, lead }) => call(`${LEAD}.qualify`, { lead }),
    read: ofLead,
  },
  "leads.lead.disqualify": { run: disqualify, read: ofLead },
  "leads.lead.reopen": {
    before: disqualify,
    run: ({ call, lead }) => call(`${LEAD}.reopen`, { lead }),
    read: ofLead,
  },
  "activities.activity.complete": { run: complete, read: ofActivity },
  "activities.activity.reopen": {
    before: complete,
    run: ({ activity, call }) => call(`${ACTIVITY}.reopen`, { id: activity }),
    read: ofActivity,
  },
  "activities.activity.cancel": {
    run: ({ activity, call }) => call(`${ACTIVITY}.cancel`, { id: activity }),
    read: ofActivity,
  },
  "activities.activity.move": {
    run: ({ activity, call }) =>
      call(`${ACTIVITY}.move`, { id: activity, dueAt: "2027-01-06T10:00" }),
    read: ofActivity,
  },
  "followups.followup.done": {
    run: ({ call, followup }) =>
      call("followups.followup.done", { id: followup, outcome: "Arandı" }),
    read: ofFollowup,
  },
  "followups.followup.dismiss": {
    run: ({ call, followup }) =>
      call("followups.followup.dismiss", { id: followup }),
    read: ofFollowup,
  },
  "followups.contract-term.renew": {
    run: ({ call, contract }) =>
      call(`${CONTRACT}.renew`, { id: contract, endsOn: "2028-01-20" }),
    read: statusOf(CONTRACT, "contract"),
  },
  "quotes.quote.write": {
    run: ({ quote, write }) => write(quote, [{ unitPrice: 200_000 }]),
    read: ({ get, quote }) => get(QUOTE, quote)["subtotal"],
  },
  "quotes.quote.discount": {
    run: ({ call, quote }) =>
      call(`${QUOTE}.discount`, { id: quote, discount: { rate: 1000 } }),
    read: ({ get, quote }) => get(QUOTE, quote)["subtotal"],
  },
  "quotes.quote.newRevision": {
    before: send,
    run: ({ call, quote }) => call(`${QUOTE}.newRevision`, { id: quote }),
    read: ({ list }) => list(QUOTE).length,
  },
  "staff.leave": { run: leave, read: ofStaff },
  "staff.return": {
    before: leave,
    run: ({ call, owner }) => call("staff.return", { staff: owner }),
    read: ofStaff,
  },
};

it.each(Object.entries(CASES))(
  "%s is taken back",
  (_, { before, read, run }) => {
    const shop = createShop();
    before?.(shop);
    const was = read(shop);
    run(shop);
    expect(read(shop)).not.toEqual(was);
    shop.undo();
    expect(read(shop)).toEqual(was);
  }
);

it("takes back its own act and no later one", () => {
  const shop = createShop();
  const { call, change, customer, get, refusal } = shop;
  complete(shop);
  const { step } = call<{ step: number }>("core.undo.peek");
  // Written after it, with no "Geri al" of its own: both stay.
  const later = customer("Öz Kaya Döküm", { owner: shop.owner });
  const done = ofActivity(shop);
  expect(refusal("core.undo", { step })).toBe("WRONG_STATUS");
  expect(refusal("core.undo")).toBe("INVALID");
  expect(ofActivity(shop)).toEqual(done);
  expect(get("party.account", later)).toMatchObject({ name: "Öz Kaya Döküm" });
  change("party.account", later, { name: "Kaya Döküm" });

  // A quote sent is no step: what was done before it goes back and the quote stays sent.
  const second = { ...shop, activity: again(shop) };
  const open = ofActivity(second);
  complete(second);
  send(shop);
  const sent = get(QUOTE, shop.quote);
  shop.undo();
  expect(ofActivity(second)).toEqual(open);
  expect(get(QUOTE, shop.quote)).toEqual(sent);
});

const LIB = resolve(import.meta.dirname, "../../lib");
/** The sources under a folder of the engine. */
const sourcesIn = (folder: string): readonly string[] =>
  readdirSync(resolve(LIB, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => readFileSync(resolve(LIB, folder, file), "utf8"));

it("is tried above for every operation that can be, and offered for no other", () => {
  const named = sourcesIn("sqlite/modules").flatMap((source) =>
    source
      .split(/\n {6}(?=")/)
      .filter((part) => /\n {8}undo: "/.test(part))
      .map((part) => part.slice(1, part.indexOf('"', 1)))
  );
  expect(named.sort()).toEqual(Object.keys(CASES).sort());

  const offered = sourcesIn("react").flatMap((source) =>
    source
      .split(/\b(?:ask|run)\(\s*(?=["`])/)
      .slice(1)
      .filter((part) => part.split(/\)(?:;|\.|\s*\n)/)[0]?.includes("onUndone"))
      .map((part) => part.slice(1, part.indexOf(part.charAt(0), 1)))
  );
  expect(offered.length).toBeGreaterThan(8);
  // A removal is brought back by its own record's undo; `${…}` is one of a few named beside it.
  expect(
    offered.filter(
      (channel) =>
        !(channel in CASES) && !/:remove$|\$\{channel\}$/.test(channel)
    )
  ).toEqual([]);
});
