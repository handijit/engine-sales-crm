import { useLanding as useLandingRoute } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

/** Opens what a finished save leads to; whoever went elsewhere while it ran is not pulled back. */
const useLanding = (): ReturnType<typeof useLandingRoute<Route>> =>
  useLandingRoute<Route>();

export { useLanding };
