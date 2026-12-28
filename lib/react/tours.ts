import { tourTargets } from "@handijitcom/app-kit/react";
import type { GuidedTour } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

const { action, button, listRow, menu, tab } = tourTargets;

/** The general tour first (the first start offers it), then one for each main task. */
const TOURS: readonly GuidedTour<Route>[] = [
  {
    id: "general",
    title: "Programı tanıyın",
    summary: "Bölümler ve günlük işin sırası.",
    steps: [
      {
        id: "today",
        target: menu("Bugün"),
        title: "Bugün",
        content:
          "Bugün kimi arayacağınız, ne geciktiği ve çeyreğin nasıl gittiği burada. Bir kutuya tıklayınca listesi açılır.",
        route: { view: "today" },
      },
      {
        id: "agenda",
        target: menu("Ajanda"),
        title: "Ajanda",
        content:
          "Aramalar, toplantılar, ziyaretler ve görevler. Yapınca sonucunu yazarsınız.",
        route: { view: "agenda" },
      },
      {
        id: "leads",
        target: menu("Adaylar"),
        title: "Adaylar",
        content:
          "Arayan, yazan ya da fuarda tanışılan herkes önce adaydır. İlgilenen aday müşteri ve fırsat olur.",
        route: { view: "leads" },
      },
      {
        id: "accounts",
        target: menu("Müşteriler"),
        title: "Müşteriler",
        content:
          "Müşterinin yetkilileri, görüşmeleri, fırsatları ve teklifleri kendi sayfasındadır.",
        route: { view: "accounts" },
      },
      {
        id: "opportunities",
        target: menu("Fırsatlar"),
        title: "Fırsatlar",
        content:
          "Satış hunisi: her fırsat hangi aşamada, tutarı ne ve kararı ne zaman bekleniyor.",
        route: { view: "opportunities" },
      },
      {
        id: "quotes",
        target: menu("Teklifler"),
        title: "Teklifler",
        content:
          "Teklif burada yazılır, PDF olarak kaydedilir ve her sürümü saklanır.",
        route: { view: "quotes" },
      },
      {
        id: "followups",
        target: menu("Takip"),
        title: "Takip",
        content:
          "Sözleşmesi biten, sipariş zamanı gelen ve uzun süredir görüşülmeyen müşteriler kendiliğinden gelir.",
        route: { view: "followups" },
      },
      {
        id: "catalog",
        target: menu("Ürün ve hizmetler"),
        title: "Ürün ve hizmetler",
        content:
          "Sattıklarınız ve fiyatları. Teklif satırını bu listeden seçersiniz.",
        route: { view: "catalog" },
      },
      {
        id: "staff",
        target: menu("Personel"),
        title: "Personel",
        content:
          "Aday, fırsat ve aktivitelerin sorumluları bu listeden seçilir. Satış hedefleri Hedefler sekmesindedir.",
        route: { view: "staff-list" },
      },
      {
        id: "reports",
        target: menu("Raporlar"),
        title: "Raporlar",
        content: "Raporları istediğiniz tarihlerle görür, yazdırırsınız.",
        route: { view: "reports" },
      },
      {
        id: "settings",
        target: menu("Ayarlar"),
        title: "Ayarlar",
        content:
          "Firma bilgileriniz, belge serileri, yedekleme ve Excel’den içe aktarma buradadır.",
        route: { view: "settings" },
      },
      {
        id: "help",
        target: menu("Yardım"),
        title: "Yardım",
        content:
          "Konular ve bu turlar Yardım’dadır. F1 tuşu da açar; önce bulunduğunuz ekranın konusunu gösterir.",
        route: { view: "today" },
      },
    ],
  },
  {
    id: "new-lead",
    title: "Gelen adayı yazın",
    summary: "Sorumlusunu atama kuralı verir.",
    steps: [
      {
        id: "add",
        target: action("Yeni aday"),
        title: "Adayı yazın",
        content:
          "Adını, telefonunu ve nereden geldiğini yazın. Sorumlusunu boş bırakırsanız sıradaki kişiye verilir.",
        route: { view: "leads" },
      },
      {
        id: "rules",
        target: tab("Kurallar"),
        title: "Kim ilgilenecek?",
        content:
          "Nereden gelen adayın kime verileceği ve kaç saat içinde aranacağı buradadır.",
        route: { view: "leads", tab: "rules" },
      },
    ],
  },
  {
    id: "convert-lead",
    title: "Adayı müşteriye dönüştürün",
    summary: "Arayın, sonucu yazın, fırsatını açın.",
    steps: [
      {
        id: "open",
        target: listRow,
        title: "Adayı açın",
        content:
          "Adayın sayfasında önce “Görüşmeyi yaz” ile görüşmenin sonucunu, sonra “Müşteriye dönüştür” ile müşterisini ve fırsatını tek ekranda açarsınız.",
        route: { view: "leads", tab: "all" },
      },
      {
        id: "result",
        target: menu("Fırsatlar"),
        title: "Fırsatı burada",
        content:
          "Dönüşen adayın geçmişi müşterisine taşınır, fırsatı huninin ilk aşamasında açılır.",
        route: { view: "opportunities" },
      },
    ],
  },
  {
    id: "write-quote",
    title: "Teklif hazırlayın",
    summary: "Satırları seçin, gönderin, PDF'ini kaydedin.",
    steps: [
      {
        id: "add",
        target: action("Yeni teklif"),
        title: "Yeni teklif",
        content:
          "Müşteriyi seçin; açık fırsatına bağlanır, yoksa fırsatı kendiliğinden açılır. Fırsatın kendi sayfasındaki “Teklif hazırla” da aynı işi yapar.",
        route: { view: "quotes" },
      },
      {
        id: "open",
        target: tab("Taslak"),
        title: "Satırları yazın",
        content:
          "Satırı ürün listesinden seçin ya da yazın. “Gönder” teklife numara verir ve yazdırma penceresini açar; oradan PDF olarak kaydedip müşteriye iletirsiniz.",
        route: { view: "quotes", tab: "draft" },
      },
    ],
  },
  {
    id: "revise-quote",
    title: "Teklifin yeni sürümünü çıkarın",
    summary: "Eski sürüm değişmeden kalır.",
    steps: [
      {
        id: "open",
        target: tab("Gönderildi"),
        title: "Gönderilen teklifi açın",
        content:
          "Teklifin sayfasında “Düzelt (yeni sürüm)” deyin. Yeni sürümde “Önceki sürümle farkı” neyin değiştiğini gösterir.",
        route: { view: "quotes", tab: "sent" },
      },
    ],
  },
  {
    id: "discount",
    title: "İskonto sınırını belirleyin",
    summary: "Sınırı aşan teklif gerekçe ister.",
    steps: [
      {
        id: "limit",
        target: tab("Kurallar"),
        title: "İskonto sınırı",
        content:
          "Bir satırın iskontosu bu sınırı aşarsa program gönderirken gerekçesini sorar; gerekçe teklifte kalır.",
        route: { view: "quotes", tab: "rules" },
      },
    ],
  },
  {
    id: "visit",
    title: "Ziyareti tamamlayın",
    summary: "Sonucu ve sonraki aramayı birlikte yazın.",
    steps: [
      {
        id: "today",
        target: tab("Bugün"),
        title: "Bugünkü işler",
        content:
          "Satırdaki “Sonucu yaz” ile ne konuşulduğunu ve gerekiyorsa sonraki aramayı tek pencerede yazarsınız.",
        route: { view: "agenda", tab: "today" },
      },
      {
        id: "plans",
        target: tab("Ziyaret planları"),
        title: "Düzenli ziyaretler",
        content:
          "Müşteriye hangi sıklıkla gidileceğini bir kez yazın; ziyaretler ajandaya kendiliğinden gelir.",
        route: { view: "agenda", tab: "plans" },
      },
    ],
  },
  {
    id: "lose",
    title: "Kaybedilen fırsatı kapatın",
    summary: "Nedenini ve rakibi yazın.",
    steps: [
      {
        id: "open",
        target: listRow,
        title: "Fırsatı açın",
        content:
          "Diğer işlemler'den “Kaybedildi” deyip nedenini ve kazanan rakibi seçin. İsterseniz yeniden arama günü de yazarsınız.",
        route: { view: "opportunities", tab: "all" },
      },
      {
        id: "reasons",
        target: tab("Kayıp nedenleri"),
        title: "Nedenler sizin",
        content: "Listeyi buradan değiştirirsiniz; rapor bu nedenlere bakar.",
        route: { view: "opportunities", tab: "reasons" },
      },
    ],
  },
  {
    id: "goal",
    title: "Hedefinizi yazın ve izleyin",
    summary: "Kişinin ya da ekibin ay, çeyrek ve yıl hedefi.",
    steps: [
      {
        id: "add",
        target: button("Yeni hedef"),
        title: "Hedef yazın",
        content:
          "Dönemi, kişiyi ve tutarı seçin; kişi boşsa hedef bütün ekibindir.",
        route: { view: "staff-list", tab: "goals" },
      },
      {
        id: "watch",
        target: menu("Bugün"),
        title: "Gerçekleşmesi",
        content:
          "Ekibin çeyrek hedefi Bugün'de, hepsi Personel › Hedefler'de ve Raporlar'dadır.",
        route: { view: "today" },
      },
    ],
  },
];

export { TOURS };
