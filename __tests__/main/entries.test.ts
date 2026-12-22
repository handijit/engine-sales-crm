import {
  defineCrmProgram,
  OUTPUT_NAMES,
  CRM_CHANNELS,
} from "@handijitcom/engine-sales-crm";
import { crmProgramOptions } from "@handijitcom/engine-sales-crm/main";
import { exposeCrmProgramBridge } from "@handijitcom/engine-sales-crm/preload";
import { contextBridge } from "electron";
import { expect, it } from "vitest";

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

it("exposes one bridge, window.desktop", () => {
  exposeCrmProgramBridge();
  expect(contextBridge.exposeInMainWorld).toHaveBeenCalledWith(
    "desktop",
    expect.anything()
  );
});
