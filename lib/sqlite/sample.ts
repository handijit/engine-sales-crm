import { addDays } from "@handijitcom/date";
import { lineOfProduct } from "@handijitcom/engine-sales-crm";
import type { SampleScript } from "@handijitcom/engine-kit/sqlite";

type Id = { readonly id: string };
type Listed = Id & Readonly<Record<string, unknown>>;

const TEAM = [
  ["Elif Aksoy", "Satış müdürü"],
  ["Murat Çetin", "Saha satış"],
  ["Selin Kara", "Teklif ve iç satış"],
] as const;

const GROUPS = ["Makine", "Yedek parça", "Servis"] as const;
/** Name, group, unit, price in lira without VAT. */
const PRODUCTS = [
  ["Vidalı kompresör 15 kW", 0, "adet", 184_000],
  ["Vidalı kompresör 30 kW", 0, "adet", 312_000],
  ["Kurutucu 3 m³/dk", 0, "adet", 78_500],
  ["Hava tankı 1000 lt", 0, "adet", 42_000],
  ["Hava filtresi", 1, "adet", 1850],
  ["Yağ filtresi", 1, "adet", 1240],
  ["Separatör", 1, "adet", 5600],
  ["Kompresör yağı 20 lt", 1, "adet", 4900],
  ["Kayış takımı", 1, "adet", 2350],
  ["Montaj ve devreye alma", 2, "saat", 1500],
  ["Yıllık bakım", 2, "yıl", 36_000],
  ["Hava kaçağı ölçümü", 2, "gün", 12_500],
] as const;

const SECTORS = [
  "Gıda",
  "Tekstil",
  "Mobilya",
  "Plastik",
  "Otomotiv yan sanayi",
] as const;
const CITIES = [
  ["Bursa", "Nilüfer"],
  ["Kocaeli", "Gebze"],
  ["İzmir", "Bornova"],
  ["Ankara", "Sincan"],
  ["Konya", "Selçuklu"],
] as const;
const FIRMS = [
  "Arısan Gıda",
  "Beyaz Tekstil",
  "Ceviz Mobilya",
  "Derin Plastik",
  "Ege Ambalaj",
  "Fidan Süt",
  "Güneş Metal",
  "Hisar Döküm",
  "Irmak Kağıt",
  "İnci Makine",
  "Kardelen Un",
  "Lale İplik",
  "Meşe Parke",
  "Nehir Boya",
  "Ova Tarım",
  "Örnek Yapı",
  "Pınar Cam",
  "Rota Lastik",
  "Sedir Kapı",
  "Şimşek Kalıp",
  "Toros Mermer",
  "Umut Kablo",
  "Üçgen Çelik",
  "Vadi Yem",
  "Yayla Et",
  "Zirve Baskı",
  "Akasya Dokuma",
  "Boğaz Tersane",
  "Çınar Ahşap",
  "Doruk Seramik",
  "Ekin Fırın",
  "Fener Balık",
  "Gökçe Triko",
  "Harman Bakliyat",
  "Işık Aydınlatma",
  "Kule Asansör",
  "Liman Soğuk Hava",
] as const;
const FIRST = [
  "Ahmet",
  "Ayşe",
  "Burak",
  "Ceren",
  "Deniz",
  "Emine",
  "Fatih",
  "Gül",
  "Hakan",
  "İrem",
  "Kerem",
  "Leyla",
] as const;
const LAST = [
  "Yıldız",
  "Şahin",
  "Kaplan",
  "Doğan",
  "Aydın",
  "Koç",
  "Polat",
] as const;
const ROLES = ["decision_maker", "influencer", "user"] as const;
const TITLES = ["Genel müdür", "Satın alma", "Bakım şefi"] as const;

/** Product, quantity, discount in percent. */
type Line = readonly [product: number, quantity: number, discount: number];
type Deal = {
  readonly firm: number;
  readonly name: string;
  readonly group: number;
  readonly owner: number;
  /** Days before today it began. */
  readonly began: number;
  readonly amount?: number;
  readonly lines?: readonly Line[];
  /** A second version, its lines at a better price. */
  readonly revised?: readonly Line[];
  /** Days before today the quote was sent. */
  readonly sent?: number;
  readonly end:
    | "accepted"
    | "bargain"
    | "deferred"
    | "draft"
    | "lost"
    | "rejected"
    | "sent"
    | "talked";
};

const DEALS: readonly Deal[] = [
  // The first customer orders every month: the next one is due.
  ...([96, 65, 35] as const).map((sent): Deal => ({
    firm: 0,
    name: "Aylık sarf malzemesi",
    group: 1,
    owner: 1,
    began: sent + 4,
    sent,
    lines: [
      [4, 12, 0],
      [5, 12, 0],
      [7, 3, 5],
    ],
    end: "accepted",
  })),
  {
    firm: 1,
    name: "Kompresör odası yenileme",
    group: 0,
    owner: 0,
    began: 48,
    sent: 26,
    lines: [
      [1, 1, 5],
      [2, 1, 0],
      [9, 16, 0],
    ],
    revised: [
      [1, 1, 10],
      [2, 1, 5],
      [9, 16, 0],
    ],
    end: "accepted",
  },
  {
    firm: 2,
    name: "Yıllık bakım anlaşması",
    group: 2,
    owner: 2,
    began: 30,
    sent: 18,
    lines: [[10, 2, 0]],
    end: "accepted",
  },
  {
    firm: 3,
    name: "İkinci kompresör",
    group: 0,
    owner: 1,
    began: 24,
    sent: 12,
    lines: [
      [0, 1, 0],
      [9, 8, 0],
    ],
    revised: [
      [0, 1, 7],
      [9, 8, 0],
    ],
    end: "accepted",
  },
  {
    firm: 4,
    name: "Kurutucu değişimi",
    group: 0,
    owner: 1,
    began: 55,
    sent: 40,
    lines: [[2, 2, 0]],
    revised: [[2, 2, 8]],
    end: "rejected",
  },
  {
    firm: 5,
    name: "Süt hattı hava sistemi",
    group: 0,
    owner: 0,
    began: 42,
    sent: 33,
    lines: [
      [0, 2, 0],
      [3, 1, 0],
    ],
    end: "rejected",
  },
  {
    firm: 6,
    name: "Yedek parça paketi",
    group: 1,
    owner: 2,
    began: 28,
    sent: 21,
    lines: [
      [6, 4, 0],
      [8, 6, 0],
    ],
    end: "rejected",
  },
  {
    firm: 7,
    name: "Dökümhane kompresörü",
    group: 0,
    owner: 1,
    began: 70,
    amount: 420_000,
    end: "lost",
  },
  {
    firm: 8,
    name: "Hava kaçağı ölçümü",
    group: 2,
    owner: 2,
    began: 27,
    sent: 20,
    lines: [[11, 3, 0]],
    end: "sent",
  },
  {
    firm: 9,
    name: "Torna hattı kompresörü",
    group: 0,
    owner: 0,
    began: 20,
    sent: 8,
    lines: [
      [1, 1, 0],
      [3, 1, 0],
    ],
    revised: [
      [1, 1, 6],
      [3, 1, 6],
    ],
    end: "bargain",
  },
  {
    firm: 10,
    name: "Un değirmeni bakım paketi",
    group: 2,
    owner: 2,
    began: 16,
    sent: 6,
    lines: [
      [10, 1, 0],
      [4, 10, 0],
    ],
    revised: [
      [10, 1, 5],
      [4, 10, 5],
    ],
    end: "sent",
  },
  {
    firm: 11,
    name: "İplik hattı kurutucu",
    group: 0,
    owner: 1,
    began: 14,
    sent: 4,
    lines: [
      [2, 1, 0],
      [9, 4, 0],
    ],
    end: "sent",
  },
  {
    firm: 12,
    name: "Atölye hava tankı",
    group: 0,
    owner: 0,
    began: 9,
    sent: 3,
    lines: [[3, 2, 4]],
    end: "bargain",
  },
  {
    firm: 13,
    name: "Boya kabini hava sistemi",
    group: 0,
    owner: 1,
    began: 11,
    lines: [
      [0, 1, 0],
      [2, 1, 0],
      [9, 12, 0],
    ],
    end: "draft",
  },
  {
    firm: 14,
    name: "Sulama pompası bakımı",
    group: 2,
    owner: 2,
    began: 7,
    lines: [[10, 1, 0]],
    end: "draft",
  },
  {
    // Over the limit: sending it asks why.
    firm: 15,
    name: "Şantiye kompresörü",
    group: 0,
    owner: 0,
    began: 6,
    lines: [[0, 2, 18]],
    end: "draft",
  },
  {
    firm: 16,
    name: "Filtre değişimi",
    group: 1,
    owner: 2,
    began: 3,
    lines: [
      [4, 6, 0],
      [5, 6, 0],
    ],
    end: "draft",
  },
  {
    firm: 17,
    name: "Yeni fabrika hava hattı",
    group: 0,
    owner: 0,
    began: 60,
    amount: 860_000,
    end: "deferred",
  },
  {
    firm: 18,
    name: "Kapı hattı kompresörü",
    group: 0,
    owner: 1,
    began: 45,
    amount: 240_000,
    end: "deferred",
  },
  {
    firm: 19,
    name: "Kalıphane bakım anlaşması",
    group: 2,
    owner: 2,
    began: 10,
    amount: 72_000,
    end: "talked",
  },
];

/** The leads that became customers: name, person, the opportunity. */
const CONVERTED = [
  ["Nova Kimya", "Tolga Er", "Tesis hava sistemi", 350_000, 22],
  ["Palmiye Reçel", "Seda Uçar", "Dolum hattı kompresörü", 190_000, 13],
  ["Yelken Halı", "Onur Tan", "Bakım anlaşması", 54_000, 8],
] as const;

type LeadEnd = "contacted" | "disqualified" | "new" | "qualified";
/** Firm, person, source's place, days ago, how it stands. */
const LEADS: readonly (readonly [string, string, number, number, LeadEnd])[] = [
  ["Defne Kozmetik", "Pelin Ay", 0, 0, "new"],
  ["Kristal Buz", "Cem Oral", 1, 2, "new"],
  ["Anka Oyuncak", "", 2, 1, "new"],
  ["Safir Kaplama", "Nil Tuna", 0, 5, "contacted"],
  ["Duru Kolonya", "Ege Sarı", 3, 6, "contacted"],
  ["Tuna Bisiklet", "Aslı Gür", 2, 9, "contacted"],
  ["Bambu Tabak", "Mert Sezer", 0, 11, "contacted"],
  ["Volkan Soba", "Derya İnan", 4, 12, "qualified"],
  ["Atlas Çadır", "Koray Usta", 3, 15, "qualified"],
  ["Mercan Akvaryum", "Ufuk Bal", 0, 25, "disqualified"],
  ["Poyraz Yelken", "Esra Dal", 1, 32, "disqualified"],
  ["", "Sinan Güler", 1, 38, "disqualified"],
];

const TALKS = [
  ["call", "İhtiyaç görüşmesi", "Kapasite artışı düşünüyor, bilgi istedi"],
  ["visit", "Tesis ziyareti", "Kompresör odası görüldü, ölçü alındı"],
  ["email", "Bilgi gönderimi", "Ürün bilgisi iletildi"],
  ["meeting", "Fiyat görüşmesi", "Ödeme koşulu konuşuldu"],
  ["call", "Memnuniyet araması", "Memnun, yeni ihtiyacı yok"],
] as const;
const HISTORY = 78;
/** The customer nobody has spoken with for longer than the rule allows. */
const SILENT = 36;

const two = (value: number): string => String(value).padStart(2, "0");
/** Numbers nobody has. */
const phone = (group: number, index: number): string =>
  `0555 000 ${two(group)} ${two(index)}`;
const personName = (index: number): string =>
  `${FIRST[index % FIRST.length] as string} ${LAST[(index * 3 + 1) % LAST.length] as string}`;

/**
 * The sample of the engine document's section 10: a compressor dealer's three sellers, 40
 * customers with 60 people, 15 leads, 25 opportunities with 18 quotes and what was talked about
 * for four months; its dates are counted back from the day it is loaded.
 */
const crmSample: SampleScript = (call, { on: onDay, today }) => {
  /** Today's is written at the moment of loading: nothing done is dated later than now. */
  const on: typeof onDay = (day, work, time) => {
    if (day === today) work();
    else onDay(day, work, time);
  };
  const ago = (days: number): string => addDays(today, -days);
  const save = (channel: string, values: object): string =>
    call<{ row: Id }>(`${channel}:save`, values).row.id;
  const list = (channel: string): readonly Listed[] =>
    call<{ rows: readonly Listed[] }>(`${channel}:list`, { limit: 100 }).rows;

  const team = TEAM.map(([name, title], index) =>
    save("staff.employee", {
      name,
      title,
      phone: phone(10, index),
      hired_on: ago(900 - index * 200),
    })
  );
  const seller = (index: number): string => team[index % 3] as string;
  const groups = GROUPS.map((name) => save("catalog.group", { name }));
  const products = PRODUCTS.map(([name, group, unit, price]) => ({
    name,
    unit,
    price: price * 10_000,
    id: save("catalog.product", {
      name,
      kind: group === 2 ? "service" : "stock",
      group: groups[group],
      unit,
      sale_price: price * 10_000,
      vat_rate: 2000,
    }),
  }));
  const sources = list("leads.source");
  const source = (index: number): string =>
    (sources[index % sources.length] as Listed).id;
  save("leads.rule", {
    name: "Sırayla dağıt",
    source: source(0),
    people: team,
  });
  const reasons = list("sales.lost-reason");
  const reason = (index: number): string =>
    (reasons[index % reasons.length] as Listed).id;
  const rivals = ["Hava Teknik", "Basınç Market"].map((name) =>
    save("sales.competitor", { name })
  );
  const stages = list("sales.stage").filter(({ state }) => state === "open");
  const quoted = Math.max(
    0,
    stages.findIndex((stage) => stage["needs_quote"] === true)
  );

  const tag = save("party.tag", { name: "Bakım anlaşmalı", tone: "info" });
  const customers = FIRMS.map((name, index) => {
    const [city, district] = CITIES[index % CITIES.length] as readonly [
      string,
      string,
    ];
    return save("party.account", {
      kind: "company",
      name,
      phone: phone(20, index),
      email: `bilgi${String(index + 1)}@example.com`,
      city,
      district,
      sector: SECTORS[index % SECTORS.length],
      owner: seller(index),
      tags: index % 9 === 2 ? [tag] : [],
    });
  });
  // Everybody has one person, the first twenty two.
  const people = Array.from({ length: 57 }, (_, index) =>
    save("party.contact-person", {
      account: customers[index % customers.length],
      name: personName(index),
      title: TITLES[index % 3],
      role: ROLES[index % 3],
      phone: phone(30, index),
    })
  );

  /** Takes a lead in and speaks with it the next day unless it is new. */
  const lead = (
    [firm, person, from, days]: readonly [string, string, number, number],
    index: number,
    isTalked: boolean,
    owner: string | null
  ): string => {
    let id = "";
    on(ago(days), () => {
      id = save("leads.lead", {
        company_name: firm,
        person_name: person,
        phone: phone(40, index),
        source: source(from),
        interest: "Kompresör ve bakım",
        ...(owner === null ? {} : { owner }),
      });
      if (isTalked)
        call("leads.lead.logContact", {
          lead: id,
          kind: "call",
          outcome: "Arandı, ihtiyacı dinlendi",
        });
    });
    return id;
  };
  LEADS.forEach(([firm, person, from, days, end], index) => {
    // The one from the fair has nobody yet.
    const owner = from === 0 || index === 2 ? null : seller(index);
    const id = lead([firm, person, from, days], index, end !== "new", owner);
    if (end === "qualified") call("leads.lead.qualify", { lead: id });
    if (end === "disqualified")
      on(ago(days - 1), () => {
        call("leads.lead.disqualify", {
          lead: id,
          reason: index % 2 === 0 ? "Bütçesi yok" : "Yalnız fiyat sordu",
        });
      });
  });
  CONVERTED.forEach(([firm, person, name, amount, days], index) => {
    const id = lead([firm, person, 0, days], 50 + index, true, null);
    on(ago(days - 2), () => {
      call("leads.lead.convert", {
        lead: id,
        newAccount: { kind: "company", name: firm, owner: seller(index) },
        opportunity: {
          name,
          owner: seller(index),
          stage: stages[0]?.id,
          amount: amount * 100,
          product_group: groups[index],
          decision_date: addDays(today, 12 + index * 14),
        },
      });
    });
  });

  const linesOf = (lines: readonly Line[]) =>
    lines.map(([index, quantity, discount]) => {
      const product = products[index] as (typeof products)[number];
      const { description, unitCode } = lineOfProduct(product);
      return {
        product: product.id,
        description,
        quantity: quantity * 10_000,
        unit: unitCode,
        unitPrice: product.price,
        discount: discount * 100,
        vatRate: 2000,
      };
    });
  const write = (quote: string, lines: readonly Line[]): void => {
    const { validUntil, version } = call<{
      version: number;
      validUntil: string;
    }>("quotes.quote.open", { id: quote });
    call("quotes.quote.write", {
      id: quote,
      version,
      validUntil,
      paymentTerms: "Siparişte yüzde 30, teslimde kalan",
      deliveryTerms: "Sipariş onayından sonra 3 hafta",
      lines: linesOf(lines),
    });
  };

  DEALS.forEach((deal, index) => {
    const { began, end, lines = [], revised, sent } = deal;
    let opportunity = "";
    const worth = lines.reduce(
      (sum, [product, quantity, discount]) =>
        sum +
        (products[product] as { price: number }).price *
          quantity *
          (1 - discount / 100),
      0
    );
    on(ago(began), () => {
      opportunity = save("sales.opportunity", {
        name: deal.name,
        account: customers[deal.firm],
        people: [people[deal.firm]],
        owner: seller(deal.owner),
        stage: stages[0]?.id,
        product_group: groups[deal.group],
        amount: (deal.amount ?? 0) * 100 || Math.round(worth / 100),
        // One has let its day pass.
        decision_date: addDays(today, index === 10 ? -2 : 5 + index * 3),
      });
    });
    const move = (place: number): void => {
      const stage = stages[Math.min(place, stages.length - 1)];
      call("sales.opportunity.move", { id: opportunity, stage: stage?.id });
    };
    // The first talk on it: what its "Son aktivite" shows.
    const spoken = (days: number): void => {
      const moment = `${ago(days)}T10:30`;
      on(
        ago(days),
        () => {
          const id = save("activities.activity", {
            kind: "call",
            subject: "İhtiyaç görüşmesi",
            account: customers[deal.firm],
            contact: people[deal.firm],
            opportunity,
            owner: seller(deal.owner),
            due_at: moment,
          });
          call("activities.activity.complete", {
            id,
            outcome: "İhtiyacı dinlendi, teklif istiyor.",
          });
        },
        "17:00"
      );
    };
    if (index % 5 !== 4) spoken(Math.max(1, began - 1));
    if (end === "talked") return void on(ago(began - 2), () => move(1));
    if (end === "deferred")
      return void on(ago(began - 10), () => {
        call("sales.opportunity.defer", {
          id: opportunity,
          reopenOn: addDays(today, 40 + index),
        });
      });
    if (end === "lost")
      return void on(ago(began - 20), () => {
        call("sales.opportunity.lose", {
          id: opportunity,
          reason: reason(1),
          competitor: rivals[0],
          recontactOn: addDays(today, 60),
        });
      });
    let quote = "";
    const prepare = (): void => {
      quote = save("quotes.quote", { opportunity });
      write(quote, lines);
    };
    if (sent === undefined) return void on(ago(1), prepare);
    on(ago(sent + (revised === undefined ? 0 : 3)), () => {
      prepare();
      call("quotes.quote.send", { id: quote });
      move(quoted);
    });
    if (revised !== undefined)
      on(ago(sent), () => {
        quote = call<Id>("quotes.quote.newRevision", { id: quote }).id;
        write(quote, revised);
        call("quotes.quote.send", { id: quote });
      });
    on(ago(Math.max(0, sent - 3)), () => {
      if (end === "bargain") move(quoted + 1);
      if (end === "accepted")
        call("quotes.quote.decide", { id: quote, accepted: true });
      if (end === "rejected") {
        call("quotes.quote.decide", {
          id: quote,
          accepted: false,
          reason: "Fiyat yüksek bulundu",
        });
        call("sales.opportunity.lose", {
          id: opportunity,
          reason: reason(index),
          competitor: rivals[index % 2],
        });
      }
    });
  });

  // What was talked about, the oldest first.
  const talk = (customer: number, days: number, index: number): void => {
    const [kind, subject, outcome] = TALKS[
      index % TALKS.length
    ] as (typeof TALKS)[number];
    const time = `${two(9 + (index % 8))}:30`;
    on(
      ago(days),
      () => {
        const id = save("activities.activity", {
          kind,
          subject,
          account: customers[customer],
          contact: people[customer],
          owner: seller(customer),
          due_at: `${ago(days)}T${time}`,
        });
        call("activities.activity.complete", { id, outcome });
      },
      "18:00"
    );
  };
  talk(SILENT, 100, 0);
  for (let index = 1; index < HISTORY; index += 1)
    talk(index % SILENT, 86 - Math.floor((index * 85) / HISTORY), index);
  /** Kind, subject, customer, days ahead, time. */
  const ahead: readonly (readonly [string, string, number, number, string])[] =
    [
      ["call", "Teklif sonucu sorulacak", 11, -1, "15:00"],
      ["task", "Numune fiyatı alınacak", 13, -2, "10:00"],
      ["visit", "Keşif ziyareti", 9, 0, "10:00"],
      ["call", "Teklif sonucu sorulacak", 10, 0, "14:00"],
      ["meeting", "Sözleşme görüşmesi", 12, 0, "16:30"],
      ["task", "Şantiye teklifi bitirilecek", 15, 0, "17:30"],
      ["call", "Bakım hatırlatması", 2, 1, "11:00"],
      ["visit", "Ölçü alınacak", 13, 2, "09:30"],
      ["meeting", "Yıllık plan toplantısı", 1, 4, "13:00"],
      ["call", "İhtiyaç görüşmesi", 19, 5, "10:30"],
      ["visit", "Tesis ziyareti", 14, 6, "14:00"],
      ["email", "Bilgi gönderimi", 16, 7, "09:00"],
    ];
  for (const [kind, subject, customer, days, time] of ahead)
    save("activities.activity", {
      kind,
      subject,
      account: customers[customer],
      owner: seller(customer),
      due_at: `${addDays(today, days)}T${time}`,
    });
  (["weekly", "biweekly", "monthly"] as const).forEach((frequency, index) => {
    save("activities.visit-plan", {
      account: customers[index],
      owner: seller(index),
      frequency,
      starts_on: addDays(today, 1 + index * 2),
    });
  });

  // One ends within its notice, one next year.
  [
    [2, 325, 40],
    [20, 30, 335],
  ].forEach(([customer, before, after], index) => {
    save("followups.contract-term", {
      account: customers[customer as number],
      title: index === 0 ? "Yıllık bakım sözleşmesi" : "Yedek parça sözleşmesi",
      starts_on: ago(before as number),
      ends_on: addDays(today, after as number),
      amount: 7_200_000,
      notice_days: 60,
    });
  });
  save("goals.goal", {
    period: "quarter",
    starts_on: today,
    amount: 150_000_000,
  });
  team.forEach((staff, index) => {
    save("goals.goal", {
      period: "quarter",
      starts_on: today,
      staff,
      amount: [60_000_000, 50_000_000, 40_000_000][index],
    });
  });
};

export { crmSample };
