import type { JsonValue } from "@handijitcom/data";
import { checkProfile } from "@handijitcom/engine-kit";
import type { TermWords, TextRef } from "@handijitcom/engine-kit";

import { DEFAULT_VAT_RATE } from "./messages";
import { MODULE_LIST, MODULE_NEEDS } from "./modules";
import { STARTING_LISTS } from "./starting-lists";
import type { StartingLists } from "./starting-lists";
import { ENGINE_TERMS } from "./terms";

/** The sidebar's items the engine has, Bugün first and Raporlar last. */
const MENU_ITEMS = Object.freeze([
  "today",
  "agenda",
  "leads",
  "accounts",
  "opportunities",
  "quotes",
  "followups",
  "catalog",
  "staff",
  "reports",
] as const);

type MenuItemId = (typeof MENU_ITEMS)[number];

/** What a program's sector file says (engine document section 8). */
type CrmProgramSpec = {
  /** The program's id at Han Dijit; it names its licence, backups and update feed. */
  readonly id: string;
  /** The name people see, ASCII. */
  readonly name: string;
  /** The logo's pictogram (`@handijitcom/program-identity`). */
  readonly glyph: string;
  /** The sidebar, in order; default every item of the engine. */
  readonly menu?: readonly MenuItemId[];
  /** The program's modules; default every module of the engine. */
  readonly modules?: readonly string[];
  /** The sector's words over the engine's. */
  readonly terms?: TermWords;
  /** The sector's starting values over `SETTING_DEFAULTS`. */
  readonly settings?: Readonly<Record<string, JsonValue>>;
  /** The VAT rate Ayarlar › Firma starts with, in hundredths of a percent; default 20 %. */
  readonly vatRate?: number;
  /** The sector's funnel, lost reasons and lead sources; default the engine's. */
  readonly lists?: Partial<StartingLists>;
};

/** A program on the engine: the one object its three processes read. */
type CrmProgramDefinition = Readonly<
  Required<Omit<CrmProgramSpec, "lists">>
> & {
  readonly lists: StartingLists;
  readonly isModuleOn: (module: string) => boolean;
  /** A word of the program; the key itself when it has none. */
  readonly term: (key: string) => string;
  /** The same for the screens: undefined when the program has none. */
  readonly lookup: (key: string) => string | undefined;
  /** A text of a definition as the user reads it: a term said in the program's words. */
  readonly text: (ref: TextRef) => string;
};

/** Builds a program from its sector's definition; a mistake in it is a `TypeError` at start. */
const defineCrmProgram = ({
  id,
  name,
  glyph,
  menu = MENU_ITEMS,
  modules = MODULE_LIST,
  terms = {},
  settings = {},
  vatRate = DEFAULT_VAT_RATE,
  lists = {},
}: CrmProgramSpec): CrmProgramDefinition => {
  checkProfile(
    { menu, modules },
    {
      owner: "defineCrmProgram",
      knownItems: MENU_ITEMS,
      knownModules: MODULE_LIST,
      moduleNeeds: MODULE_NEEDS,
    }
  );
  const term = ENGINE_TERMS.of(terms);
  return Object.freeze({
    id,
    name,
    glyph,
    menu,
    modules,
    settings,
    vatRate,
    lists: { ...STARTING_LISTS, ...lists },
    terms: ENGINE_TERMS.all(terms),
    isModuleOn: (module: string) => modules.includes(module),
    term,
    lookup: ENGINE_TERMS.lookup(terms),
    text: (ref: TextRef) => (typeof ref === "string" ? ref : term(ref.term)),
  });
};

export type { MenuItemId, CrmProgramDefinition, CrmProgramSpec };
export { defineCrmProgram, MENU_ITEMS };
