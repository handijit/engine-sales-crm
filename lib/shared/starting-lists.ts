import type { StageState } from "./lists";

/** A stage a new file starts with. */
type StageSeed = {
  readonly key: string;
  readonly name: string;
  /** `Pct2`: 2500 is 25%. */
  readonly probability: number;
  readonly state: StageState;
  /** The opportunity needs a sent quote to get here. */
  readonly needsQuote?: boolean;
};

/** What a new file starts with; every list is the user's from then on. */
type StartingLists = {
  readonly stages: readonly StageSeed[];
  readonly lostReasons: readonly string[];
  readonly leadSources: readonly string[];
};

const STARTING_LISTS: StartingLists = Object.freeze({
  stages: [
    { key: "new", name: "Yeni", probability: 1000, state: "open" },
    { key: "talked", name: "Görüşüldü", probability: 2500, state: "open" },
    {
      key: "quoted",
      name: "Teklif verildi",
      probability: 5000,
      state: "open",
      needsQuote: true,
    },
    { key: "bargain", name: "Pazarlık", probability: 7500, state: "open" },
    { key: "deferred", name: "Ertelendi", probability: 0, state: "on_hold" },
    { key: "won", name: "Kazanıldı", probability: 10_000, state: "done" },
    { key: "lost", name: "Kaybedildi", probability: 0, state: "cancelled" },
  ],
  lostReasons: ["Fiyat", "Rakip", "İhtiyaç kalmadı", "Yanıt yok", "Zamanlama"],
  leadSources: ["Web", "Telefon", "Fuar", "Tavsiye", "Eski müşteri"],
});

export type { StageSeed, StartingLists };
export { STARTING_LISTS };
