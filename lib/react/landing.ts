import { useNavigation, useOnScreen } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

/** Opens what a finished save leads to; whoever went elsewhere while it ran is not pulled back. */
const useLanding = (): ((to: Route, how?: "navigate" | "replace") => void) => {
  const navigation = useNavigation<Route>();
  const isOnScreen = useOnScreen();
  return (to, how = "navigate") => {
    if (isOnScreen()) navigation[how](to);
  };
};

export { useLanding };
