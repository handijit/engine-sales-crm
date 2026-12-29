import { formatDay, formatMoney, formatPct } from "@handijitcom/app-kit";
import {
  sayError,
  readAll,
  useEngine,
  useLoad,
  useTakenBack,
} from "@handijitcom/app-kit/program-react";
import { useOnScreen, useShellNavigate } from "@handijitcom/app-kit/react";
import { instantToZonedTime } from "@handijitcom/date";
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
import type { Route } from "./routes";

/** A record list's page as `<record>:list` answers it. */
type Page<Row> = { readonly rows: readonly Row[]; readonly total: number };
type Named = { readonly id: string; readonly name: string };

/** What the screens reach beside the engine's operations. */
type Desk = {
  /** The files kept beside a record; null in a program without them. */
  readonly files: AttachmentApi | null;
};
const DeskContext = createContext<Desk | null>(null);
const useDesk = (): Desk => {
  const desk = useContext(DeskContext);
  if (desk === null) throw new Error("The screen stands outside the program.");
  return desk;
};

const dayText = (day: string | null | undefined): string =>
  day === null || day === undefined ? "–" : formatDay(day);
const moneyText = (kurus: number | null | undefined): string =>
  kurus === null || kurus === undefined ? "–" : formatMoney(kurus as never);
/** "%15": a rate kept in hundredths of a percent. */
const rateText = (rate: number): string => formatPct(rate as never);
/** A wall-clock moment (`YYYY-MM-DDTHH:MM`): "23.12.2026 10:00". */
const momentText = (moment: string | null | undefined): string =>
  moment === null || moment === undefined
    ? "–"
    : `${formatDay(moment.slice(0, 10))} ${moment.slice(11, 16)}`;
/** The company's wall clock now, whatever the computer's zone, as the engine keeps a moment. */
const nowLocal = (): string => {
  const { date, time } = instantToZonedTime(Date.now());
  return `${date}T${time.slice(0, 5)}`;
};

type Call = ReturnType<typeof useEngine>["call"];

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

type RunOptions = {
  /** What is said when it is done ("Aday elendi."). */
  readonly done?: string;
  /** Offers "Geri al" beside the message; what is read again after it. */
  readonly onUndone?: () => void;
  /** What is written stands for a record that went: "Geri al" opens its page again. */
  readonly undoneTo?: Route;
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
  const openFromNotice = useShellNavigate<Route>();
  const undo = async (
    step: number,
    { onUndone, undoneTo }: RunOptions
  ): Promise<void> => {
    try {
      const { label } = await call<{ label: string }>("core.undo", { step });
      toast.success(`Geri alındı: ${label}.`);
      // From another screen, or once the dialog is closed, whatever is open now is read again.
      if (undoneTo !== undefined) openFromNotice(undoneTo);
      else if (isOnScreen()) onUndone?.();
      else takenBack();
    } catch (error) {
      toast.error(sayError(error));
    }
  };
  const ask = async <T,>(
    channel: string,
    input?: unknown,
    options: RunOptions = {}
  ): Promise<T> => {
    const { done, onUndone, undoneTo } = options;
    const canUndo = onUndone !== undefined || undoneTo !== undefined;
    const before = canUndo ? await lastStep() : null;
    const answer = await call<T>(channel, input);
    // The write is done: a step that cannot be read only leaves "Geri al" out.
    const step = canUndo ? await lastStep().catch(() => null) : null;
    if (done !== undefined)
      toast.success(
        done,
        step === null || step === before
          ? {}
          : {
              action: {
                label: "Geri al",
                onClick: () => void undo(step, options),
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

/** Saves a table's cell: null when it is kept, else why not, said beside the cell. */
const saveCell = async (
  work: () => Promise<unknown>
): Promise<string | null> => {
  try {
    await work();
    return null;
  } catch (error) {
    return sayError(error);
  }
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
      readAll<Item>(
        call,
        `${record}:list`,
        filters === undefined ? {} : { filters }
      ),
    [record, key]
  );
  return useMemo(() => load.data ?? [], [load.data]);
};

export type { Call, Desk, Named, Page, RunOptions, State };
export {
  act,
  Badge,
  dayText,
  DeskContext,
  Fact,
  Facts,
  momentText,
  moneyText,
  nowLocal,
  rateText,
  saveCell,
  useDesk,
  useNamed,
  useRun,
  useSettled,
};
