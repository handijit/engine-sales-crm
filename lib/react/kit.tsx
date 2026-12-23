import { formatDay, formatMoney } from "@handijitcom/app-kit";
import {
  sayError,
  useEngine,
  useLoad,
  useTakenBack,
} from "@handijitcom/app-kit/program-react";
import { useOnScreen, useReadOnly } from "@handijitcom/app-kit/react";
import type { AttachmentApi } from "@handijitcom/domain-attachment";
import { StatusBadge, toast } from "@handijitcom/ui";
import type { StatusTone } from "@handijitcom/ui";
import type { ReactElement, ReactNode } from "react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/** A record list's page as `<record>:list` answers it. */
type Page<Row> = { readonly rows: readonly Row[]; readonly total: number };
type Named = { readonly id: string; readonly name: string };

/** The most rows a list draws (the engine's own limit); past it the search narrows. */
const LIST_LIMIT = 100;

/** Ctrl+N: the open screen says what it makes new, null when it makes nothing. */
type NewKey = {
  readonly set: (run: (() => void) | null) => void;
  readonly press: () => void;
};
const createNewKey = (): NewKey => {
  let run: (() => void) | null = null;
  return {
    set: (next) => {
      run = next;
    },
    press: () => run?.(),
  };
};

/** What the screens reach beside the engine's operations. */
type Desk = {
  /** The files kept beside a record; null in a program without them. */
  readonly files: AttachmentApi | null;
  readonly newKey: NewKey;
};
const DeskContext = createContext<Desk | null>(null);
const useDesk = (): Desk => {
  const desk = useContext(DeskContext);
  if (desk === null) throw new Error("The screen stands outside the program.");
  return desk;
};

/** Ctrl+N of a list: its own "Yeni …", while the program can write. */
const useNew = (run: (() => void) | null): void => {
  const { newKey } = useDesk();
  const isReadOnly = useReadOnly();
  useEffect(() => {
    newKey.set(isReadOnly === null ? run : null);
    return () => newKey.set(null);
  }, [isReadOnly, newKey, run]);
};

const dayText = (day: string | null | undefined): string =>
  day === null || day === undefined ? "–" : formatDay(day);
const moneyText = (kurus: number | null | undefined): string =>
  kurus === null || kurus === undefined ? "–" : formatMoney(kurus as never);
/** A wall-clock moment (`YYYY-MM-DDTHH:MM`): "23.12.2026 10:00". */
const momentText = (moment: string | null | undefined): string =>
  moment === null || moment === undefined
    ? "–"
    : `${formatDay(moment.slice(0, 10))} ${moment.slice(11, 16)}`;
/** The computer's own wall clock now, as the engine keeps an activity's moment. */
const nowLocal = (): string => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

type State = { readonly label: string; readonly tone: StatusTone };
const Badge = ({ label, tone }: State): ReactElement => (
  <StatusBadge tone={tone}>{label}</StatusBadge>
);

/** The facts of a card, side by side as far as they fit. */
const Facts = ({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement => <dl className="crm-facts">{children}</dl>;

/** A fact: its name over its value, "–" when there is none; a wide one has its own line. */
const Fact = ({
  children,
  isWide = false,
  label,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly isWide?: boolean;
}): ReactElement => (
  <div
    className={
      isWide ? "crm-facts__fact crm-facts__fact--wide" : "crm-facts__fact"
    }
  >
    <dt>{label}</dt>
    <dd>{children === null || children === "" ? "–" : children}</dd>
  </div>
);

/** "12 aday", or how many of them are drawn when the list is longer. */
const countText = (page: Page<unknown> | null, noun: string): string => {
  if (page === null) return "";
  return page.total > page.rows.length
    ? `${String(page.total)} ${noun}; ilk ${String(page.rows.length)} gösteriliyor, aramayla daraltın`
    : `${String(page.total)} ${noun}`;
};

type RunOptions = {
  /** What is said when it is done ("Aday elendi."). */
  readonly done?: string;
  /** Offers "Geri al" beside the message; what is read again after it. */
  readonly onUndone?: () => void;
};

/**
 * Runs a write from a button or a dialog: one at a time, "Geri al" beside the done message when
 * it can be taken back: that write and no other, and none is offered when nothing was written. `run` says a refusal in a message; `ask` throws it, for a form to show.
 */
const useRun = (): {
  readonly isBusy: boolean;
  readonly ask: <T>(
    channel: string,
    input?: unknown,
    options?: RunOptions
  ) => Promise<T>;
  readonly run: <T>(
    channel: string,
    input?: unknown,
    options?: RunOptions
  ) => Promise<T | undefined>;
} => {
  const { call } = useEngine();
  const isOnScreen = useOnScreen();
  const takenBack = useTakenBack();
  const [isBusy, setBusy] = useState(false);
  const running = useRef(false);
  const lastStep = async (): Promise<number | null> =>
    (await call<{ step: number } | null>("core.undo.peek"))?.step ?? null;
  const undo = async (step: number, onUndone: () => void): Promise<void> => {
    try {
      const { label } = await call<{ label: string }>("core.undo", { step });
      toast.success(`Geri alındı: ${label}.`);
      // From another screen, or once the dialog is closed, whatever is open now is read again.
      if (isOnScreen()) onUndone();
      else takenBack();
    } catch (error) {
      toast.error(sayError(error));
    }
  };
  const ask = async <T,>(
    channel: string,
    input?: unknown,
    { done, onUndone }: RunOptions = {}
  ): Promise<T> => {
    const before = onUndone === undefined ? null : await lastStep();
    const answer = await call<T>(channel, input);
    // The write is done: a step that cannot be read only leaves "Geri al" out.
    const step =
      onUndone === undefined ? null : await lastStep().catch(() => null);
    if (done !== undefined)
      toast.success(
        done,
        onUndone === undefined || step === null || step === before
          ? {}
          : {
              action: {
                label: "Geri al",
                onClick: () => void undo(step, onUndone),
              },
            }
      );
    return answer;
  };
  return {
    isBusy,
    ask,
    run: async <T,>(channel: string, input?: unknown, options?: RunOptions) => {
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      try {
        return await ask<T>(channel, input, options);
      } catch (error) {
        toast.error(sayError(error));
        return undefined;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
  };
};

/** An act of a question; what it is refused for is said in a message. */
const act = async (work: () => Promise<unknown>): Promise<void> => {
  try {
    await work();
  } catch (error) {
    toast.error(sayError(error));
  }
};

/** A value that waits until the typing stops. */
const useSettled = (value: string): string => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 200);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
};

/** The names of a small list record (sources, reasons), for a choice. */
const useNamed = <Item extends Named = Named>(
  record: string,
  filters?: Readonly<Record<string, unknown>>
): readonly Item[] => {
  const { call } = useEngine();
  const key = JSON.stringify(filters);
  const load = useLoad(
    () =>
      call<Page<Item>>(`${record}:list`, {
        ...(filters === undefined ? {} : { filters }),
        limit: LIST_LIMIT,
      }),
    [record, key]
  );
  return useMemo(() => load.data?.rows ?? [], [load.data]);
};

export type { Desk, Named, Page, RunOptions, State };
export {
  act,
  Badge,
  countText,
  createNewKey,
  dayText,
  DeskContext,
  Fact,
  Facts,
  LIST_LIMIT,
  momentText,
  moneyText,
  nowLocal,
  useDesk,
  useNamed,
  useNew,
  useRun,
  useSettled,
};
