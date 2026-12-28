import type { HelpArticle } from "@handijitcom/app-kit/react";

import type { Route } from "./routes";

/** The help panel's articles (TASARIM section 11): one per main task, the open screen's first. */
const HELP: readonly HelpArticle<Route>[] = [
  {
    id: "leads",
    title: "Gelen adayı kaydetmek",
    summary: "Kim aradı, nereden geldi, kim ilgilenecek.",
    body: (
      <ol>
        <li>
          Bugün&apos;de ya da Adaylar&apos;da &quot;Yeni aday&quot; deyin.
        </li>
        <li>Firmayı ya da kişiyi, telefonunu ve nereden geldiğini yazın.</li>
        <li>
          Sorumluyu boş bırakırsanız Adaylar &gt; Kurallar&apos;daki atama
          kuralı sıradaki kişiye verir.
        </li>
        <li>
          Aday süresinde aranmazsa &quot;Geciken&quot; sekmesine düşer ve
          sorumlusuna görev yazılır.
        </li>
      </ol>
    ),
    keywords: ["aday", "atama", "kaynak", "ilk temas"],
    screens: ["leads", "lead", "today"],
    route: { view: "leads" },
  },
  {
    id: "convert",
    title: "Adayı müşteri ve fırsat yapmak",
    summary: "Tek ekranda, geçmişiyle birlikte.",
    body: (
      <p>
        Adayın sayfasında &quot;Müşteriye dönüştür&quot; deyin. Aynı telefon ya
        da e-postayla kayıtlı bir müşteri varsa program gösterir; onu seçebilir
        ya da yeni müşteri açabilirsiniz. Adayın bilgileri dolu gelir; fırsatın
        adını yazıp &quot;Dönüştür&quot;e basmanız yeter. İlgilenmeyen adayı
        nedeniyle eleyebilirsiniz.
      </p>
    ),
    keywords: ["dönüştür", "müşteri", "fırsat", "ele"],
    screens: ["lead", "lead-convert"],
    route: { view: "leads", tab: "all" },
  },
  {
    id: "opportunities",
    title: "Fırsatı yürütmek",
    summary: "Aşama, karar tarihi, kazanıldı ve kaybedildi.",
    body: (
      <ul>
        <li>
          Fırsatlar listeyle ya da pano olarak görünür; panoda fırsatı
          sürükleyerek aşamasını değiştirirsiniz.
        </li>
        <li>
          Karar tarihi geçen fırsat kırmızı görünür. Müşteri beklemek isterse
          Diğer işlemler&apos;den erteleyin.
        </li>
        <li>
          Kazanılan tutar hedefe sayılır; kaybedilende neden ve rakip sorulur.
        </li>
      </ul>
    ),
    keywords: ["huni", "pano", "aşama", "ertele", "kaybedildi", "kazanıldı"],
    screens: ["opportunities", "opportunity"],
    route: { view: "opportunities" },
  },
  {
    id: "quotes",
    title: "Teklif hazırlamak ve göndermek",
    summary: "Satırlar, iskonto sınırı, PDF ve sürümler.",
    body: (
      <ol>
        <li>
          Teklifler&apos;de &quot;Yeni teklif&quot;e basıp müşteriyi seçin ya da
          fırsatın sayfasında &quot;Teklif hazırla&quot; deyin.
        </li>
        <li>
          Satırları ürün listesinden seçin ya da yazın. Fiyatlar KDV hariçtir;
          KDV altta ayrıca toplanır.
        </li>
        <li>
          &quot;Gönder&quot; teklifi kesinleştirir: numarasını verir, kilitler
          ve yazdırma penceresini açar. İskonto sınırı aşılıyorsa gerekçe
          sorulur.
        </li>
        <li>
          O pencereden PDF olarak kaydedip kendiniz iletin.
          &quot;WhatsApp&apos;ı aç&quot; hazır metni yazar, gönderme düğmesine
          siz basarsınız.
        </li>
        <li>
          Gönderilen teklif değişmez; değişiklik için &quot;Düzelt (yeni
          sürüm)&quot; deyin.
        </li>
      </ol>
    ),
    keywords: ["teklif", "iskonto", "sürüm", "pdf", "kdv", "whatsapp"],
    screens: ["quotes", "quote"],
    route: { view: "quotes" },
  },
  {
    id: "agenda",
    title: "Ajanda ve ziyaret planı",
    summary: "Arama, toplantı, ziyaret ve görevler.",
    body: (
      <p>
        Yapılan işin satırında &quot;Sonucu yaz&quot; deyin; aynı pencerede
        sonraki aramayı da yazabilirsiniz. Ziyaret planları sekmesinde bir
        müşteriye hangi sıklıkla gidileceğini yazarsanız ziyaretler ajandaya
        kendiliğinden gelir. Yapılmayan ziyaret &quot;Atlandı&quot; olur.
      </p>
    ),
    keywords: ["ziyaret", "arama", "toplantı", "görev", "takvim"],
    screens: ["agenda"],
    route: { view: "agenda" },
  },
  {
    id: "followups",
    title: "Takip listesi",
    summary: "Yenileme, sipariş zamanı ve hareketsiz müşteri.",
    body: (
      <p>
        Program her gün sözleşmesi biten, düzenli sipariş günü gelen ve uzun
        süredir görüşülmeyen müşterileri bulup sorumlusuna görev yazar.
        Aradıysanız &quot;Arandı&quot; deyip sonucu yazın; gerekmiyorsa
        &quot;Vazgeç&quot; deyin. Sözleşme yenilenince Sözleşmeler sekmesinden
        &quot;Yenile&quot; deyin.
      </p>
    ),
    keywords: ["yenileme", "sözleşme", "sipariş", "hareketsiz"],
    screens: ["followups"],
    route: { view: "followups" },
  },
  {
    id: "goals",
    title: "Hedef ve gerçekleşme",
    summary: "Kişinin ve ekibin kazandığı tutar.",
    body: (
      <p>
        Personel &gt; Hedefler&apos;de ay, çeyrek ya da yıl için tutar yazın.
        Gerçekleşme, kazanılan fırsatların KDV hariç tutarıdır. Ekibin çeyrek
        hedefi Bugün&apos;de de görünür.
      </p>
    ),
    keywords: ["hedef", "çeyrek", "gerçekleşen"],
    screens: ["staff-list", "staff", "reports"],
    route: { view: "staff-list", tab: "goals" },
  },
  {
    id: "import",
    title: "Müşterileri Excel'den ya da rehberden almak",
    summary: "Yazılmadan önce denetlenir, geri alınabilir.",
    body: (
      <p>
        Ayarlar &gt; İçe ve dışa aktarma&apos;dan Excel ya da CSV listenizi
        seçin; telefon rehberiniz için .vcf dosyası da olur. Aynı telefon,
        e-posta ya da vergi numarasıyla kayıtlı olanlar gösterilir ve siz
        istemedikçe ikinci kez yazılmaz.
      </p>
    ),
    keywords: ["excel", "csv", "vcf", "rehber", "içe aktarma"],
    screens: ["settings", "import", "import-cards", "accounts", "catalog"],
    route: { view: "settings", section: "transfer" },
  },
  {
    id: "merge",
    title: "İki kez yazılmış müşteriyi birleştirmek",
    summary: "Bütün geçmiş tek müşteride toplanır.",
    body: (
      <p>
        Müşterinin sayfasında Diğer işlemler&apos;den &quot;Aynı müşteriyi
        birleştir&quot; deyip yinelenen kaydı seçin. Fırsatlar, teklifler,
        aktiviteler ve ekler kalan müşteriye geçer. Yanlış müşteriyi seçtiyseniz
        aynı yerden &quot;Birleştirmeyi geri al&quot; deyin; kalan müşteriye
        yeni bir işlem yazıldıysa geri alınmaz.
      </p>
    ),
    keywords: ["mükerrer", "birleştir", "aynı müşteri", "geri al"],
    screens: ["account"],
    route: { view: "accounts" },
  },
  {
    id: "backup",
    title: "Yedek almak ve geri yüklemek",
    summary: "Ayarlar > Yedekleme: otomatik yedek, şimdi yedek al, geri yükle.",
    body: (
      <p>
        Program her gün bir kez ve kapanırken yedek alır. Ayarlar &gt;
        Yedekleme&apos;den hemen yedek alabilir, bir USB belleği ikinci klasör
        seçebilir ve eski bir yedeği geri yükleyebilirsiniz.
      </p>
    ),
    keywords: ["yedek", "geri yükle", "usb"],
    screens: ["settings"],
    route: { view: "settings", section: "backup" },
  },
];

export { HELP };
