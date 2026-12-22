import { useNavigation } from "@handijitcom/app-kit/react";
import { RecordLink } from "@handijitcom/ui";
import type { ReactElement } from "react";

import type { Route } from "../routes";

/** Another record's name, opening its page; "–" when there is none. */
const Go = ({
  children,
  to,
}: {
  readonly children: string | null;
  readonly to: Route;
}): ReactElement => {
  const navigation = useNavigation<Route>();
  return children === null ? (
    <>–</>
  ) : (
    <RecordLink onOpen={() => navigation.navigate(to)}>{children}</RecordLink>
  );
};

export { Go };
