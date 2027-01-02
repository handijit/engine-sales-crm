import { fieldError, formatPrice, formatQuantity } from "@handijitcom/app-kit";
import {
  ReasonDialog,
  sayError,
  useEngine,
  useLoad,
} from "@handijitcom/app-kit/program-react";
import {
  DiscountField,
  RecordPage,
  useLeaveGuard,
  useNavigation,
  useUnreadableCheck,
  WriteButton,
} from "@handijitcom/app-kit/react";
import type { RecordAction } from "@handijitcom/app-kit/react";
import {
  BUILT_IN_DOCUMENT_TYPES,
  COMMERCIAL_DOCUMENT_TEXTS,
} from "@handijitcom/domain-commercial-document";
import type { DocumentIssue } from "@handijitcom/domain-commercial-document";
import { CommercialDocumentEditor } from "@handijitcom/domain-commercial-document/react";
import type { CommercialDocumentEditorHandle } from "@handijitcom/domain-commercial-document/react";
import { discountTogether } from "@handijitcom/engine-sales-crm";
import {
  Alert,
  ConfirmDialog,
  DataTable,
  FormGrid,
  toast,
  TotalsList,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useRef, useState } from "react";

import type { QuoteView } from "../answers";
import { AskFirst } from "../dialogs/action";
import { MessageTo } from "../dialogs/message";
import { DecideDialog, DiffDialog } from "../dialogs/quote";
import { DayField, Entry, LongTextField, TextField } from "../fields";
import {
  Badge,
  dayText,
  Fact,
  Facts,
  moneyText,
  rateText,
  useRun,
} from "../kit";
import { useLanding } from "../landing";
import { Go } from "../parts/links";
import { ProductPicker } from "../parts/product-picker";
import { draftOf, writeDraft } from "../parts/quote-draft";
import type { QuoteDraft } from "../parts/quote-draft";
import { quoteTitle } from "../parts/quote-name";
import { writes } from "../parts/writes";
import type { Route } from "../routes";
import { quoteState } from "../states";

const QUOTE_TYPE =
  BUILT_IN_DOCUMENT_TYPES.find(({ id }) => id === "quote") ?? null;
const UNIT_NAMES: Readonly<Record<string, string>> =
  COMMERCIAL_DOCUMENT_TEXTS.print.units;

type PageProps = {
  readonly quote: QuoteView;
  readonly reload: () => void;
};

/** The versions of a quote and what changed between them, in the ⋯ menu. */
const useRevisions = (
  quote: QuoteView
): {
  readonly actions: readonly RecordAction[];
  readonly dialog: ReactElement | null;
} => {
  const navigation = useNavigation<Route>();
  const [isOpen, setOpen] = useState(false);
  const at = quote.revisions.findIndex(({ id }) => id === quote.id);
  const after = quote.revisions[at];
  const before = quote.revisions[at - 1];
  return {
    actions: [
      ...(before === undefined
        ? []
        : [
            {
              id: "diff",
              label: "Önceki sürümle farkı",
              onSelect: () => setOpen(true),
            },
          ]),
      ...quote.revisions
        .filter(({ id }) => id !== quote.id)
        .map(({ id, revision }) => ({
          id: `revision-${String(revision)}`,
          label: `Sürüm ${String(revision)} sayfasını aç`,
          onSelect: () => navigation.navigate({ view: "quote", id }),
        })),
    ],
    dialog:
      isOpen && before !== undefined && after !== undefined ? (
        <DiffDialog
          before={before}
          after={after}
          onClose={() => setOpen(false)}
        />
      ) : null,
  };
};

const useBack = () => {
  const { term } = useEngine();
  const navigation = useNavigation<Route>();
  return {
    label: term("quote.plural"),
    onClick: () => navigation.navigate({ view: "quotes" }),
  };
};

/** Whom the quote is for, under its name. */
const For = ({ quote }: { readonly quote: QuoteView }): ReactElement => (
  <>
    <Go to={{ view: "account", id: quote.customer.id }}>
      {quote.customer.name}
    </Go>
    {" · "}
    <Go to={{ view: "opportunity", id: quote.opportunity.id }}>
      {quote.opportunity.name}
    </Go>
    {quote.totals.grand === 0 ? null : ` · ${moneyText(quote.totals.grand)}`}
  </>
);

/** A quote being written: its lines, its terms, and sending it. */
const DraftPage = ({ quote, reload }: PageProps): ReactElement => {
  const { call, print } = useEngine();
  const { ask } = useRun();
  const land = useLanding();
  const back = useBack();
  const revisions = useRevisions(quote);
  const [draft, setDraft] = useState(() => draftOf(quote));
  const [isDirty, setDirty] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [dialog, setDialog] = useState<"reason" | "remove" | null>(null);
  const isBusy = useRef(false);
  const [isWorking, setWorking] = useState(false);
  const editor = useRef<CommercialDocumentEditorHandle>(null);
  const guard = useLeaveGuard(isDirty);
  const { limit } = quote.discount;
  /** What the discount of the whole is of the quote as it was last kept. */
  const [kept, setKept] = useState(quote.discount.whole);
  const whole =
    draft.discount === null
      ? 0
      : "rate" in draft.discount
        ? draft.discount.rate
        : kept;
  const highest = Math.max(
    0,
    ...draft.lines.map(({ discountRates }) =>
      discountTogether(discountRates?.[0] ?? 0, whole)
    )
  );
  const unreadable = useUnreadableCheck();
  const form = useRef<HTMLDivElement>(null);
  const adder = useRef<HTMLDivElement>(null);
  /** What is missing of the quote itself: a line, whose products open, or one of its days on top. */
  const goTo = ({ field }: DocumentIssue): void => {
    const place = field === "lines" ? adder : form;
    const control = place.current?.querySelector<HTMLElement>("input, button");
    control?.focus();
    if (field === "lines") control?.click();
  };
  const change = (patch: Partial<QuoteDraft>): void => {
    setDraft((now) => ({ ...now, ...patch }));
    setDirty(true);
    setFailure(null);
  };
  /** Keeps what is on the page; the version to go on from comes back with it. */
  const keep = async (): Promise<number> => {
    if (!isDirty) return draft.version;
    const saved = await writeDraft(call, quote.id, draft);
    setDraft(draftOf(saved));
    setKept(saved.discount.whole);
    setDirty(false);
    return saved.version;
  };
  const once = async (work: () => Promise<void>): Promise<void> => {
    // A discount that cannot be read stands for none: it is put right first, its field says why.
    if (isBusy.current || unreadable(form.current) !== null) return;
    isBusy.current = true;
    setWorking(true);
    setFailure(null);
    try {
      await work();
    } catch (error) {
      if (fieldError(error, "reason") === undefined) setFailure(error);
      else setDialog("reason");
    } finally {
      isBusy.current = false;
      setWorking(false);
    }
  };
  const send = async (reason: string | null): Promise<void> => {
    const version = await keep();
    const sent = await call<QuoteView>("quotes.quote.send", {
      id: quote.id,
      version,
      reason,
    });
    toast.success(
      `Teklif ${sent.number ?? ""} kesinleşti; PDF'ini kaydedip müşteriye iletin.`
    );
    guard.release();
    reload();
    await print({ output: "quote", record: quote.id });
  };
  const errorOf = (field: string): { readonly error?: string } => {
    const error = fieldError(failure, field);
    return error === undefined ? {} : { error };
  };
  const hasOwnField = ["discount", "validUntil"].some(
    (field) => fieldError(failure, field) !== undefined
  );
  return (
    <>
      <RecordPage
        title={quoteTitle(quote)}
        status={quoteState("draft")}
        meta={<For quote={quote} />}
        back={back}
        // The editor says what is missing and takes the user to it before anything is sent.
        nextStep={{
          label: "Gönder",
          isWrite: true,
          isLoading: isWorking,
          onClick: () => editor.current?.submit(),
        }}
        actions={[
          {
            id: "print",
            label: "Taslağı yazdır",
            onSelect: () =>
              once(async () => {
                await keep();
                await print({ output: "quote", record: quote.id });
              }),
          },
          ...revisions.actions,
          writes("remove", "Taslağı sil", () => setDialog("remove"), {
            isDanger: true,
          }),
        ]}
        tabs={[
          {
            id: "lines",
            label: "Teklif",
            content: (
              <div className="crm-stack" ref={form}>
                {highest > limit && (
                  <Alert tone="warning" variant="inline">
                    {`${rateText(highest)} iskonto ${rateText(limit)} sınırını aşıyor; gönderirken gerekçesi sorulur.`}
                  </Alert>
                )}
                <CommercialDocumentEditor
                  ref={editor}
                  isSubmitHidden
                  value={{
                    type: "quote",
                    date: quote.date,
                    validUntil: draft.validUntil,
                    accountId: quote.customer.id,
                    party: { name: quote.customer.name },
                    pricesIncludeVat: false,
                    documentDiscount: draft.discount,
                    lines: draft.lines,
                  }}
                  onChange={({ lines }) => change({ lines })}
                  type={QUOTE_TYPE}
                  title="Teklif bilgileri"
                  header={
                    <FormGrid>
                      <DayField
                        label="Geçerlilik"
                        span={3}
                        isRequired
                        min={quote.date}
                        {...errorOf("validUntil")}
                        value={draft.validUntil}
                        onChange={(validUntil) => change({ validUntil })}
                      />
                      <TextField
                        label="Ödeme şartı"
                        span={3}
                        value={draft.paymentTerms}
                        onChange={(paymentTerms) => change({ paymentTerms })}
                      />
                      <Entry
                        label="İskonto"
                        span={3}
                        hint="Teklifin tamamına: 250 ya da %10"
                        {...errorOf("discount")}
                      >
                        {(control) => (
                          <DiscountField
                            {...control}
                            value={draft.discount}
                            onChange={(discount) => change({ discount })}
                            testId="quote-discount"
                          />
                        )}
                      </Entry>
                      <TextField
                        label="Teslim şartı"
                        span={3}
                        value={draft.deliveryTerms}
                        onChange={(deliveryTerms) => change({ deliveryTerms })}
                      />
                      <LongTextField
                        label="Teklifte yazacak not"
                        value={draft.note}
                        onChange={(note) => change({ note })}
                      />
                    </FormGrid>
                  }
                  onHeaderIssue={goTo}
                  addForm={
                    <div ref={adder}>
                      <ProductPicker
                        lines={draft.lines}
                        onAdd={(line) =>
                          change({ lines: [...draft.lines, line] })
                        }
                      />
                    </div>
                  }
                  onSaveDraft={() =>
                    once(async () => {
                      await keep();
                      toast.success("Taslak kaydedildi.");
                    })
                  }
                  onSubmit={() => once(() => send(null))}
                  submitLabel="Gönder"
                  problem={
                    failure === null || hasOwnField ? null : sayError(failure)
                  }
                />
              </div>
            ),
          },
        ]}
        testId="quote-draft"
      />
      {revisions.dialog}
      {dialog === "reason" && (
        <ReasonDialog
          title="İskonto sınırı aşılıyor"
          description={`Bu teklifte ${rateText(highest)} iskonto var, sınır ${rateText(limit)}. Yine de gönderebilirsiniz.`}
          submitLabel="Gönder"
          isOptional
          onClose={() => setDialog(null)}
          onSubmit={(reason) => send(reason)}
        />
      )}
      {dialog === "remove" && (
        <AskFirst
          title="Taslak silinsin mi?"
          description={
            quote.opportunity.goesWithDraft
              ? "Gönderilmemiş teklif ve onunla açılan fırsat listelerden kalkar."
              : "Gönderilmemiş teklif listeden kalkar; fırsat açık kalır."
          }
          confirmLabel="Taslağı sil"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await ask(
              "quotes.quote:remove",
              { id: quote.id, version: draft.version },
              {
                done: "Taslak silindi.",
                undoneTo: { view: "quote", id: quote.id },
              }
            );
            guard.release();
            land(
              quote.opportunity.goesWithDraft
                ? { view: "quotes" }
                : { view: "opportunity", id: quote.opportunity.id },
              "replace"
            );
          }}
        />
      )}
      <ConfirmDialog
        isOpen={guard.isAsking}
        onClose={guard.stay}
        kind="destructive"
        title="Kaydedilmemiş değişiklikler var"
        description="Çıkarsanız bu teklifte yazdıklarınız kaydedilmez."
        confirmLabel="Kaydetmeden çık"
        cancelLabel="Teklifte kal"
        onConfirm={guard.proceed}
      />
    </>
  );
};

/** A quote the customer has: what it says, and what they answered. */
const SentPage = ({ quote, reload }: PageProps): ReactElement => {
  const { print } = useEngine();
  const { ask, run } = useRun();
  const navigation = useNavigation<Route>();
  const land = useLanding();
  const back = useBack();
  const revisions = useRevisions(quote);
  const [dialog, setDialog] = useState<
    "accept" | "message" | "refuse" | "reverse" | null
  >(null);
  const { state } = quote;
  const isWaiting = state === "sent" || state === "expired";
  const pdf = {
    id: "print",
    label: "Teklifi yazdır",
    onSelect: () => print({ output: "quote", record: quote.id }),
  };
  const isDecided = state === "accepted" || state === "rejected";
  const takeBack = state === "accepted" ? "Kabulü geri al" : "Reddi geri al";
  const orderSummary = (): Promise<void> =>
    print({ output: "order-summary", record: quote.id });
  const revise = async (): Promise<void> => {
    const next = await run<{ id: string }>("quotes.quote.newRevision", {
      id: quote.id,
    });
    if (next !== undefined) land({ view: "quote", id: next.id });
  };
  return (
    <>
      <RecordPage
        title={quoteTitle(quote)}
        status={quoteState(state)}
        meta={<For quote={quote} />}
        back={back}
        {...(isWaiting
          ? {
              nextStep: {
                label: "Kabul edildi",
                isWrite: true,
                onClick: () => setDialog("accept"),
              },
            }
          : quote.order !== null
            ? {
                nextStep: {
                  label: "Sipariş özetini yazdır",
                  onClick: orderSummary,
                },
              }
            : {})}
        secondaryActions={[
          pdf,
          ...(isWaiting
            ? [
                {
                  id: "message",
                  label: "WhatsApp'ı aç",
                  onSelect: () => setDialog("message"),
                },
              ]
            : []),
        ]}
        actions={[
          ...(isWaiting
            ? [writes("refuse", "Reddedildi", () => setDialog("refuse"))]
            : isDecided
              ? [writes("reverse", takeBack, () => setDialog("reverse"))]
              : []),
          ...revisions.actions,
        ]}
        tabs={[
          {
            id: "lines",
            label: "Teklif",
            content: (
              <div className="crm-stack">
                {isWaiting && (
                  <Alert
                    tone={state === "expired" ? "warning" : "info"}
                    variant="inline"
                    action={
                      <WriteButton
                        type="button"
                        variant={UIVariant.SECONDARY}
                        size={UISize.SMALL}
                        onClick={revise}
                      >
                        Düzelt (yeni sürüm)
                      </WriteButton>
                    }
                  >
                    {state === "expired"
                      ? "Geçerlilik günü doldu. Müşteri yine de kabul ederse yazabilir, fiyat değiştiyse yeni sürüm çıkarabilirsiniz."
                      : "Gönderilen teklif olduğu gibi kalır; değişiklik yeni sürümünde yapılır."}
                  </Alert>
                )}
                <Facts isOptional>
                  <Fact label="Tarih">{dayText(quote.date)}</Fact>
                  <Fact label="Geçerlilik">
                    {quote.validUntil === null
                      ? null
                      : dayText(quote.validUntil)}
                  </Fact>
                  <Fact label="Ödeme şartı">{quote.paymentTerms}</Fact>
                  <Fact label="Teslim şartı">{quote.deliveryTerms}</Fact>
                  {quote.order !== null && (
                    <Fact label="Sipariş özeti">{quote.order.number}</Fact>
                  )}
                  {quote.rejectReason !== null && (
                    <Fact label="Ret nedeni" isWide>
                      {quote.rejectReason}
                    </Fact>
                  )}
                  {quote.discount.reason !== null && (
                    <Fact label="İskonto gerekçesi" isWide>
                      {`${rateText(quote.discount.highest)}: ${quote.discount.reason}`}
                    </Fact>
                  )}
                  {quote.note !== "" && (
                    <Fact label="Not" isWide>
                      {quote.note}
                    </Fact>
                  )}
                </Facts>
                <DataTable<QuoteView["lines"][number]>
                  label="Satırlar"
                  rows={quote.lines}
                  getRowKey={({ id }) => id}
                  columns={[
                    {
                      key: "description",
                      label: "Açıklama",
                      isAlwaysVisible: true,
                      render: ({ description }) => description,
                    },
                    {
                      key: "quantity",
                      readOnly: "final",
                      label: "Miktar",
                      isNumeric: true,
                      render: ({ quantity, unit }) =>
                        `${formatQuantity(quantity as never, 4)} ${UNIT_NAMES[unit] ?? unit}`,
                    },
                    {
                      key: "price",
                      readOnly: "final",
                      label: "Birim fiyat",
                      isMoney: true,
                      render: ({ unitPrice }) =>
                        `${formatPrice(unitPrice as never)} TL`,
                    },
                    {
                      key: "discount",
                      readOnly: "final",
                      label: "İskonto",
                      isNumeric: true,
                      render: ({ discount }) =>
                        discount === 0 ? "–" : rateText(discount),
                    },
                    {
                      key: "amount",
                      readOnly: "computed",
                      label: "Tutar (KDV hariç)",
                      isMoney: true,
                      render: ({ amount }) => moneyText(amount),
                    },
                  ]}
                />
                <TotalsList
                  items={[
                    ...(quote.totals.discount + quote.totals.wholeDiscount === 0
                      ? []
                      : [
                          {
                            term: "Ara toplam",
                            description: moneyText(quote.totals.lines),
                          },
                        ]),
                    ...(quote.totals.discount === 0
                      ? []
                      : [
                          {
                            term:
                              quote.totals.wholeDiscount > 0
                                ? "Satır iskontoları"
                                : "İskonto",
                            description: moneyText(quote.totals.discount),
                          },
                        ]),
                    ...(quote.totals.wholeDiscount === 0
                      ? []
                      : [
                          {
                            term:
                              quote.wholeDiscount !== null &&
                              "rate" in quote.wholeDiscount
                                ? `İskonto (${rateText(quote.wholeDiscount.rate)})`
                                : "İskonto",
                            description: moneyText(quote.totals.wholeDiscount),
                          },
                        ]),
                    {
                      term: "Toplam (KDV hariç)",
                      description: moneyText(quote.totals.subtotal),
                    },
                    ...(quote.totals.vatRates.length > 1
                      ? quote.totals.vatRates.map(({ amount, rate }) => ({
                          term: `KDV ${rateText(rate)}`,
                          description: moneyText(amount),
                        }))
                      : [
                          {
                            term: "KDV",
                            description: moneyText(quote.totals.vat),
                          },
                        ]),
                    {
                      term: "Genel toplam",
                      description: moneyText(quote.totals.grand),
                      isTotal: true,
                    },
                  ]}
                />
              </div>
            ),
          },
          {
            id: "revisions",
            label: "Sürümler",
            count: quote.revisions.length,
            content: (
              <DataTable<QuoteView["revisions"][number]>
                label="Sürümler"
                rows={quote.revisions}
                getRowKey={({ id }) => id}
                onRowActivate={({ id }) =>
                  navigation.navigate({ view: "quote", id })
                }
                columns={[
                  {
                    key: "revision",
                    readOnly: "final",
                    label: "Sürüm",
                    isAlwaysVisible: true,
                    render: ({ revision }) => String(revision),
                  },
                  {
                    key: "date",
                    label: "Tarih",
                    render: ({ date }) => dayText(date),
                  },
                  {
                    key: "grand",
                    readOnly: "computed",
                    label: "Genel toplam",
                    isMoney: true,
                    render: ({ grand }) => moneyText(grand),
                  },
                  {
                    key: "state",
                    label: "Durum",
                    render: (row) => <Badge {...quoteState(row.state)} />,
                  },
                ]}
              />
            ),
          },
        ]}
        testId="quote"
      />
      {revisions.dialog}
      {(dialog === "accept" || dialog === "refuse") && (
        <DecideDialog
          quote={{
            id: quote.id,
            number: quote.number,
            subtotal: quote.totals.subtotal,
          }}
          isAccepted={dialog === "accept"}
          onClose={() => setDialog(null)}
          onDone={reload}
        />
      )}
      {dialog === "reverse" && (
        <AskFirst
          title={`${takeBack}?`}
          description={
            quote.order === null
              ? "Teklif yeniden müşterinin yanıtını bekler."
              : `Teklif yeniden müşterinin yanıtını bekler, ${quote.order.number} numaralı sipariş iptal olur, fırsat yeniden açılır.`
          }
          confirmLabel={takeBack}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await ask(
              "quotes.quote.decide.reverse",
              { id: quote.id },
              { done: "Geri alındı; teklif yanıt bekliyor." }
            );
            setDialog(null);
            reload();
          }}
        />
      )}
      {dialog === "message" && (
        <MessageTo
          to={{ account: quote.customer.id }}
          asks={(name) => [
            {
              kind: "quote",
              values: {
                yetkili: quote.person ?? name,
                teklif: quote.number,
                geçerlilik: dayText(quote.validUntil),
              },
            },
          ]}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
};

/** A quote's page: written while it is a draft, read once the customer has it. */
const QuotePage = ({ id }: { readonly id: string }): ReactElement => {
  const { call, term } = useEngine();
  const back = useBack();
  const load = useLoad(
    () => call<QuoteView>("quotes.quote.open", { id }),
    [id]
  );
  const quote = load.data;
  if (quote === null)
    return (
      <RecordPage
        title={term("quote")}
        back={back}
        tabs={[]}
        isLoading={load.isLoading}
        error={load.error}
        onRetry={load.reload}
      />
    );
  const View = quote.state === "draft" ? DraftPage : SentPage;
  return <View quote={quote} reload={load.reload} />;
};

export { QuotePage };
