import {
  MessageDialog,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import type { MessageAsk } from "@handijitcom/app-kit/program-react";
import { MESSAGE_TEXTS } from "@handijitcom/engine-sales-crm";
import { toast } from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useEffect } from "react";

type Card = { readonly name: string; readonly phone: string | null };

/** Whom a message is written to: a person of the customer, else the customer; or a lead. */
type Addressee = {
  readonly account: string | null;
  readonly contact?: string | null;
  readonly lead?: string | null;
};

/** "WhatsApp'ı aç" for a record: the program fills the text, the user sends it (ORTAK §13). */
const MessageTo = ({
  asks,
  onClose,
  to: { account, contact = null, lead = null },
}: {
  readonly to: Addressee;
  readonly asks: (person: string) => readonly MessageAsk[];
  readonly onClose: () => void;
}): ReactElement | null => {
  const { call } = useEngine();
  const load = useLoad(async () => {
    if (lead !== null) return await call<Card>("leads.lead:get", lead);
    const customer = await call<Card>("party.account:get", account);
    if (contact === null) return customer;
    const person = await call<Card>("party.contact-person:get", contact);
    return { name: person.name, phone: person.phone ?? customer.phone };
  }, [account, contact, lead]);
  useEffect(() => {
    if (load.error === null) return;
    toast.error(load.error);
    onClose();
  }, [load.error, onClose]);
  return load.data === null ? null : (
    <MessageDialog
      recipient={load.data}
      texts={MESSAGE_TEXTS}
      asks={asks(load.data.name)}
      onClose={onClose}
    />
  );
};

export type { Addressee };
export { MessageTo };
