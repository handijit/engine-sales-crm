import {
  ATTACHMENTS_CHANNEL,
  CRM_CHANNELS,
  defineCrmProgram,
  MODULE_LIST,
  OUTPUT_NAMES,
} from "@handijitcom/engine-sales-crm";
import { crmProgramOptions } from "@handijitcom/engine-sales-crm/main";
import {
  CRM_PRELOAD_CHANNELS,
  exposeCrmProgramBridge,
} from "@handijitcom/engine-sales-crm/preload";
import { contextBridge } from "electron";
import { expect, it, vi } from "vitest";

const program = defineCrmProgram({
  id: "deneme",
  name: "Deneme",
  glyph: "program-frame",
});

it("gives startProgram the page's channels, the guarded writes and the outputs' names", () => {
  const options = crmProgramOptions(program);
  expect(options.channels).toEqual(CRM_CHANNELS.all);
  expect(options.writeChannels).toEqual(
    expect.arrayContaining([...CRM_CHANNELS.writes])
  );
  const { titleOf } = options.outputs(undefined as never);
  for (const [output, name] of Object.entries(OUTPUT_NAMES))
    expect(titleOf?.(output)).toBe(name);
  expect(titleOf?.("unknown")).toBeUndefined();
});

it("looks every hour at what the day asks for", () => {
  const jobs = crmProgramOptions(program).jobs({ call: vi.fn() } as never);
  expect(jobs).toMatchObject([
    { label: "Günün hazırlığı", schedule: { kind: "every", minutes: 60 } },
  ]);
});

it("serves no files in a program without attachments", () => {
  expect(crmProgramOptions(program).extension).toBeDefined();
  const bare = defineCrmProgram({
    id: "az",
    name: "Az",
    glyph: "program-frame",
    modules: MODULE_LIST.filter((module) => module !== "attachments"),
  });
  expect(crmProgramOptions(bare).extension).toBeUndefined();
});

it("exposes one bridge, window.desktop, with the attachments' channel", () => {
  exposeCrmProgramBridge();
  expect(contextBridge.exposeInMainWorld).toHaveBeenCalledWith(
    "desktop",
    expect.anything()
  );
  expect(Object.keys(CRM_PRELOAD_CHANNELS.invoke)).toEqual([
    ATTACHMENTS_CHANNEL,
  ]);
});
