import { exposeProgramBridge } from "@handijitcom/app-kit/preload";

/**
 * The engine's main-side channels a page reaches. The names are written here, so the program
 * bundles only app-kit's small preload (a test holds them equal to the engine's).
 */
const CRM_PRELOAD_CHANNELS = Object.freeze({
  invoke: Object.freeze({ "attachments:call": true } as const),
});

/** The preload of a program on the engine: `window.desktop` with the program's channels. */
const exposeCrmProgramBridge = (): void => {
  exposeProgramBridge(CRM_PRELOAD_CHANNELS);
};

export { CRM_PRELOAD_CHANNELS, exposeCrmProgramBridge };
