# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package follows
[Semantic Versioning](https://semver.org/).

## [1.2.0] - 2027-01-02

### Added

- "Yeni müşteri" and "Yeni personel" stand under an empty choice, so the first quote is started without leaving its form.
- "Yeni teklif" on a customer's "Teklifler" tab.
- A lead whose number is a customer's says so on its page; that customer is chosen when it is converted.

- "Kabulü geri al" and "Reddi geri al" on a quote (`quotes.quote.decide.reverse`): the order is cancelled and keeps its
  number, the quote waits for its answer again and the opportunity it won is open again. "Yeniden aç" of such an
  opportunity does the same. A later yes has an order and a summary of its own.
- `dashboard.bar`: open opportunities, this month's sales, who is called today and what is late, each as the list it
  opens says (`barLists`). "Bu ay kazanılan" and "Bugün aranacak" are tabs; the lists of opportunities say their total.
- A discount of the whole quote, an amount or a rate (`quotes.quote.write` `discount`, `quotes.quote.discount`): it stands
  under the lines on the page, the quote and the order summary, "İskonto (%10)" when it is a rate. A line's own discount
  and the quote's count together for the limit that asks for a reason; a sent quote changes by a new version.

### Changed

- A quote turned down, a lead dropped and a discount over the limit do without their reason: the record says "Neden
  yazılmadı". The limit is still said before the quote goes.
- A record's summary leaves out what was never written instead of a row of "–"; the facts are app-kit's own list.
- The lists of goals, stages and lead sources read each closing, opportunity and lead at most once, not for every row.
- "Takip" shows its row buttons whole in a small window: the end of the contract is said once, in "Neden".
- Every screen stays open in its own tab, as it was left: its search, its filters and what is typed. Under every screen
  stands a bar of figures (open deals, this month's sales, today's calls, late tasks), each opening the list it is of.
- A deleted lead's, customer's or deal's tab goes back to its list.
- A button of a notice ("Geri al", "Kaydı aç") opens its page also when the tab it came from is closed.
- Needs app-kit 8.39.2, ui 4.36.2, domain-commercial-document 2.32 and React 19.2.
- Ürün ve hizmetler opens with its first tab, Tümü.
- The lists tell the work without the record being opened: the customer and what was offered first, then the amount, the
  discount and the state, then days, telephones and who is responsible. New fields: `work`, `account_phone`, `discount`,
  `discount_rate` of a quote, `account_phone` of an opportunity, `open_amount`, `last_quote` and `person` of a customer.
- A quote's and an opportunity's row begins with the customer and opens the row's own record from there.
- A quote and the customer card leave out a box nothing is written in, and its "İskonto" column when no line has one.
- The quote and the order summary say where to pay: the IBANs written in the company's settings.
- A saved PDF is named after the customer, the paper and its number or days.
- Nobody has to be named as responsible, except for a visit plan. The only one who works here is chosen in every new
  record.
- An activity saved with its result is done; one opened again stays open until another result is written.
- "Gönder" opens the quote's paper once it has its number. "Düzelt (yeni sürüm)" stands as a button on a sent quote.
- A converted lead's opportunity comes with a name.
- A product that is in the quote already is still added on a row of its own, and it is said.
- A customer who cannot go is said so before the question.
- The leads' tabs "Geciken" and "Görüşülen" are shorter, so all of them fit.
- `react-dom` is a peer dependency: the form of a new customer or worker opens over the one that asks for it.
- A quote's line has its "Sil" at the end of the row, and a quantity below zero or a discount above 100 is refused in
  its cell. "1,500" is one thousand five hundred. VAT is written once, in the totals under a quote.
- A quote and an order summary are printed without a VAT column: the totals have a row for each rate ("KDV %20"). Papers
  sent before stay as they were. "Belge seçenekleri" no longer asks for the VAT.
- An order summary is headed by the order's own number and day, and says the quote's number beside them.
- Requires @handijitcom/electron ^2.10.0, @handijitcom/report ^1.10.0.
- Requires @handijitcom/domain-commercial-document ^2.32.1, @handijitcom/domain-party ^1.28.2,
  @handijitcom/domain-employee ^1.11.0, @handijitcom/engine-kit ^2.33.0, @handijitcom/app-kit ^8.39.0 and
  @handijitcom/ui ^4.35.1.

### Fixed

- The quotes on an opportunity's page no longer have a column that links to that same page.
- "Belgeye en az bir satır girin." of a quote sent without a line takes the user to where one is added.
- A date typed while a suggested one arrives keeps its digits (ui 4.36.2).
- An activity looked at over a list no longer waits there after its customer, lead, opportunity or quote was opened from it.

## [1.1.4] - 2026-12-27

### Changed

- "Müşteriye dönüştür" names the lead and its look-alikes as what its save waits for; it offered none before either.
- A company's file goes to schema step 5 of `@handijitcom/domain-employee`: a staff account's entry taken back on a later
  day stays on its own, so a past month's account does not change.
- Requires @handijitcom/app-kit ^8.27.0 and @handijitcom/domain-employee ^1.8.1.

## [1.1.3] - 2026-12-26

### Fixed

- Printing says it is at work until the document is there and takes no second press: "Müşteri özetini yazdır",
  "Haftayı yazdır", "Teklifi yazdır" and "Sipariş özetini yazdır". So do a quote's "Taslağı kaydet" and the editor's
  own "Gönder".

### Changed

- The contacts of a file made before 1.1.2 are read faster when it is first opened.
- "Aktivite dökümü" and "Hedef ve gerçekleşme" open faster over a long history; their rows are the same.
- Requires @handijitcom/app-kit ^8.25.2 and @handijitcom/domain-commercial-document ^2.26.1.

## [1.1.2] - 2026-12-26

### Fixed

- **An activity marked "Yapılmadı" gives its opportunity the last contact it had before**, or none; a later contact
  stays. In a file made before this version the contacts are read once from the activities done; no day changes.
- A new activity's day and hour are the company's, on a computer set to another time zone too.
- A button that writes by the press alone ("Yeniden aç", "Uygun", "Teklif hazırla", "Geri döndü", "Yapılmadı",
  "İptal et", a quote's "Gönder") says it is at work until the answer and takes no second press.

### Changed

- Requires @handijitcom/domain-opportunity ^1.1.1, @handijitcom/app-kit ^8.25.1 and @handijitcom/report ^1.8.2.

## [1.1.1] - 2026-12-26

### Fixed

- **A month that is over no longer changes when an opportunity is opened again.** Every closing is kept on its day as
  it was (`crm_closing`); one opened again is taken off on the day it is opened, in "Kazanılan ve kaybedilen fırsatlar"
  and in the goals alike. Opened again on the day it closed, it never closed.
- "Teklif dönüşümü" says whose a quote was, and of which product group, when it was sent (`crm_quote_sent`): giving the
  opportunity to another later leaves the past alone.
- Deleting a draft quote no longer takes with it an opportunity somebody worked on whose entries the journal had packed
  since. Where it cannot be told, the opportunity stays.
- The search in the top bar stays quick in a file with thousands of quotes.

### Changed

- A won or lost opportunity is not deleted: "Yeniden aç" comes first, and the message says so.
- The descriptions of "Teklif dönüşümü", "Aktivite dökümü" and "Adayların geliş yolu ve ilk temas" say what of them is
  today's.
- A file made before this version notes the opportunities closed now on the day they carry, and its sent quotes with
  the person and group they have today. The days of one closed and opened again before are not known and not made up.
- Requires @handijitcom/app-kit ^8.25.0.

## [1.1.0] - 2026-12-25

### Added

- Values entered by hand are edited in their cells in every list and on every record's tabs, checked and written as
  the form writes them: a phone, a person responsible, an amount, a day, a price, a rate, a yes or no. An open
  opportunity's stage moves in its cell, a draft quote's last day is written in the list. What the program works out,
  a sent quote, a finished activity and a closed opportunity are only read.
- A record's name opens it, and a customer's name in any list opens the customer.
- Ayarlar › Firma › "KDV oranı": the rate of every line whose product and group have none. `defineCrmProgram` takes
  the one it starts with (`vatRate`, default %20). An empty rate or one over %100 is refused.
- A merge of two customers can be taken back from the page of the one that stayed ("Birleştirmeyi geri al",
  `party.duplicates.merged`, `party.duplicates.unmerge`): every opportunity, quote, activity, task, contract and file goes
  back to the customer it came from. Refused with its reason once something new was written for the one that stayed.
  What the program's own scans opened since (visits, tasks, follow-ups) does not stop it: it is taken back and found
  again for both customers. One of them that was answered or changed does.
- `qa-screens.json`: the screens this engine's window tested, for its programs to leave out (qa's `qaScopes`).
- The test world fails an operation that writes outside one transaction (`isWatched`).

### Changed

- **"Yeni teklif" asks the customer alone.** The quote is of their open opportunity, chosen when there are several, or
  of a new one opened in the same act (`quotes.quote.start`, `quotes.quote.startOf`); a quote not yet settled is told
  and opened from there. The person responsible is asked only when the customer has none.
- An opportunity opened behind a quote is deleted with its draft, and comes back with it, unless anything else was put
  on it: another quote, an activity, a note, a file, a change by hand.
- **"Müşteriye dönüştür" is one screen** with the lead's facts filled in; the kind, the phone, the e-mail, the amount
  and the day of the decision stand in the closed "Diğer bilgiler".
- A product's VAT rate is asked no more: it stands in the form's closed "Diğer bilgiler", and an empty one is its
  group's, else the company's. The cards whose rate is the company's are emptied once; the others keep theirs. A
  quote's line keeps the rate it was written with, and the product's page says the rate and where it comes from.
- Whoever left and a source no longer used are offered in no form and no cell; a record that has one keeps its name.
- A follow-up the scan closed because its reason was over opens again when the same reason is back.
- Requires @handijitcom/app-kit ^8.21.0, data ^2.19.0, domain-attachment ^2.0.0 (Ekler takes
  files alone; a document without one is not offered), domain-case-file ^1.1.1, domain-commercial-document ^2.25.0, domain-party ^1.20.0,
  domain-product ^4.0.0, engine-kit ^2.27.0 and ui ^4.25.0.
- A quote's lines have no VAT column. The VAT stands under the lines, with one rate for those without a card; the
  printed quote and the kept rates are as they were.
- A sent quote says its VAT in one row, and by rate when its lines have several.
- The product list and the price list have no VAT column; the rate is on the card.
- Belge serileri shows "Kendiliğinden seçilir" and "Kullanımda" in columns of their own.

### Fixed

- "Nereden geldi" of a new lead lists the sources in use; the filter "Kullanımda" of the sources was answered by a fault.
- A quote's later version is written the same way in the lists and on its page ("TKL…, sürüm 2").
- The last activity of an opportunity written between 00:00 and 03:00 was shown a day early, and a contract entered
  in those hours that had ended the day before got a renewal follow-up. Both take the day of the company's clock now.
- Changing the chance, the place or the quote rule of the stages of winning, losing and putting off is refused with
  its reason; it was dropped without a word.

## [1.0.4] - 2026-12-24

### Changed

- Ctrl+N presses the open screen's own "Yeni …" button on every screen (app-kit's `newRecordKey`), on a record's tabs
  and in Ayarlar too; a screen without one says "Bu ekranda yeni kayıt yok". Behind an open window it does nothing.
- Requires @handijitcom/app-kit ^8.19.0.

## [1.0.3] - 2026-12-24

### Added

- Ayarlar › Belge seçenekleri: the logo, the phone, the signature boxes, the VAT
  column and a note. A quote or an order summary already issued never changes.

### Fixed

- A document issued before this version is kept when it is printed or saved as a PDF (`outputs.keep`), not when it
  is only looked at.
- Sending or deciding a quote, winning, losing, deferring, moving or reopening an opportunity and converting a
  lead are written whole or not at all; one cut halfway could leave a quote sent with no kept paper.
- A quote 1.0.2 and before left accepted with no order, cut off halfway, gets its order, its order summary and its
  won opportunity when the program is opened; a draft left with its discount reason alone can be sent again.
- Opening the program no longer writes the funnel anew each time.
- A quote is kept as it was sent and an order summary as it was accepted, not as they were first printed.
- The general tour also tells Müşteriler, Ürün ve hizmetler, Personel, Ayarlar and Yardım; a test holds its
  steps to the sidebar.

### Changed

- Requires @handijitcom/app-kit ^8.18.1, @handijitcom/ui ^4.23.1, @handijitcom/electron ^2.7.0, @handijitcom/engine-kit ^2.24.0, @handijitcom/doc-template ^1.7.0, @handijitcom/document-theme ^1.8.1, @handijitcom/domain-party ^1.15.0, @handijitcom/print ^1.6.0, @handijitcom/domain-commercial-document ^2.24.0.

## [1.0.2] - 2026-12-23

### Fixed

- Every row of a long list can be brought onto the screen: the lists, and the activities, opportunities
  and quotes on a card, show 100 rows and "Daha fazla göster" brings the next ones. Contacts, visit
  plans, contracts and goals do the same and are searched once they are longer than that.
- An opportunity finds its draft and waiting quotes however many it has; only 20 were looked at.
- The board says when a stage has more opportunities than it draws, how many, and "Listede gör" opens
  the list.
- The agenda leaves nothing out, however much is late.
- Contracts stand with the one that ends next first and the ended ones last, the latest of those first.
- What is over (won and lost opportunities, all activities, all follow-ups) stands with the newest first.

### Changed

- Requires @handijitcom/app-kit ^8.15.2, @handijitcom/ui ^4.22.7, @handijitcom/engine-kit ^2.23.0, @handijitcom/electron ^2.6.1, @handijitcom/data ^2.18.0,
  @handijitcom/domain-commercial-document ^2.22.0 and @handijitcom/report ^1.8.0.

## [1.0.1] - 2026-12-23

### Fixed

- "Geri al" on a message takes back the act the message is about. When something else was written after
  it, the later act was taken back instead; now neither is, and the message says why.
- An act that wrote nothing offers no "Geri al".

### Changed

- `core.undo` needs the `step` that `core.undo.peek` answers with the label.
- Requires @handijitcom/app-kit ^8.13.2, @handijitcom/ui ^4.22.5, @handijitcom/domain-employee ^1.7.0,
  @handijitcom/domain-party ^1.14.3 and @handijitcom/document-theme ^1.6.2.

## [1.0.0] - 2026-12-23

### Added

- Customers and their people, with a merge of two cards that moves every row naming the one that
  goes; leads with sources, first-contact times and their turning into a customer, a person and an
  opportunity in one step.
- Opportunities on a list and a board, with stages, probabilities, lost reasons, competitors,
  products and a forecast; quotes with lines, revisions and their comparison, validity, printouts
  and what the customer said.
- The agenda: calls, meetings, visits and tasks, and visit plans that write their own next visit;
  follow-ups with quiet customers, contract terms and their renewal.
- Products and services with their groups and prices; staff, their targets and what each has reached.
- The home page, the search, reports and their printouts, files on every card, lists from Excel,
  CSV and a phone's address book, everything that is taken back leaving the open screen at once.
- The sample business, the guided tours, the read-only program and the backup.
- Requires @handijitcom/engine-kit ^2.22.0, @handijitcom/app-kit ^8.12.2, @handijitcom/data ^2.17.0
  and @handijitcom/electron ^2.6.0.
