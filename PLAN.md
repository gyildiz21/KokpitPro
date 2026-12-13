# KokpitPro — Uygulama Planı

> Kaynak: `docs/arastirma/kokpit/05-senaryolar-ve-oneri.md` (MethodLogos_Pro).
> Bu dosya kokpitin kendi faz defteridir — kokpit, kendisini de kendi
> metodolojisiyle geliştirir.
>
> **Bağlayıcı tasarım sözleşmesi:** `DESIGN.md` (D1: TR/EN çift dil baştan ·
> D2: UX barı "referanstan iyi" · D3: React Flow + Mermaid · D4: AGENTS.md
> bağışı). UI kodu yazan her dilim bu sözleşmeye tabidir.

## Dilim 0 · Motoru ayağa kaldırma — B YOLU KARARLI (storage'sız lite)

> **Kapsam ayrımı (2026-08-25):** Bu dilim **referans doğrulama** kapısıdır —
> harici AI sağlayıcılı GitDiagram lite koşumunun uçtan uca görülmesi. Ana ürün
> kapısı DEĞİLDİR: Dilim 2.0 saf diyagram motoru AI çağrısı olmadan çalışır ve
> bu dilimin beklemesiyle engellenmez. Harici API/model çağrısı için ayrıca
> Patron GO'su gerekir. **GO 2026-08-26 tarihinde yalnız halka açık
> `gyildiz21/hayem-sistemi` reposu için verildi ve kabul koşumunda tüketildi.**

> **Patron kararı 2026-08-24:** R2/Upstash hesap açılmayacak; referans motor
> `lite` dalında storage'sız çalışır. Uretilen diyagram önbelleklenmez, her
> ziyarette yeniden üretilir — Dilim 2 UI'sı için yeterli.

- [x] **`lite` dalı hazır** (`gitdiagram`, taban `1e1e8e9`, yerel doğrulama
      commiti `d2bdfc9`):
      R2 okumaları "yapılandırılmamış = artefakt yok" sayar; Turbopack kökü
      sabitlendi; persistence zaten fail-safe'ti (uyarı bandı normaldir)
- [x] `cd gitdiagram && git checkout lite` — dal/HEAD doğrulandı:
      `lite · d2bdfc9`; üçüncü kişiye ait `upstream` remote'una push yapılmadı.
      Değişiklikler KokpitPro içinde `vendor-patches/gitdiagram-lite.patch`
      ve uygulama/doğrulama tarifiyle yeniden üretilebilir hâle getirildi.
- [x] `.env.example` → `.env`; zorunlu tek alan: **`OPENAI_API_KEY`**
      *(alternatif: `AI_PROVIDER=openrouter` + `OPENROUTER_API_KEY`;
      önerilir: `GITHUB_PAT` — GitHub API limitini yükseltir)* — anahtar değeri
      kayda alınmadan `AI_PROVIDER=openai` ve anahtar varlığı doğrulandı;
      `GITHUB_PAT` kullanılmadı.
- [x] Kurulum: npm bağımlılık ağacı mevcut ve gerçek koşumda kullanıldı
- [x] **Yalnız bu dizinden** çalıştır: `bun run --bun next dev --turbo`
      *(veya Node ile `npx next dev --turbo`)*
- **Lite modda NORMAL görünenler:** `/api/healthz` 503 · üretim sonrası
  "could not be cached" uyarı bandı · artefakt önbelleği yok
- [x] **Kabul (2026-08-26):** `gyildiz21/hayem-sistemi` (`main`,
      `6116a88`) ana sayfadan üretildi; OpenAI `gpt-5.6-terra` akışı 3 aşamayı
      tamamladı, interaktif Mermaid haritası render edildi ve `Firebase Client`
      düğümü gerçek `src/services/firebase.js` GitHub blob sayfasını açtı.
      İlk başarılı makbuz: `9d5f9443-65bf-4aec-a7ff-4fe8fd087586`, 31.762 sn,
      8.839 token. R2 bulunmadığı için kalıcılık uyarısı beklenen lite davranışıdır.
- [x] **Lite açılış onarımları:** ESM `next.config.js` kök çözümü, R2'siz boş
      cache okuması ve Upstash'siz tek süreç üretim kabulü regresyon testleriyle
      bağlandı. Üretimde Upstash yapılandırılmışsa iptal kaydı yine fail-closed'dur.
- **Kapılar:** `tsc --noEmit` ✅; hedefli 36/36 ✅; Docker/Redis entegrasyonu
  hariç tam paket 421/421 ✅. Docker Desktop çalışmadığı için 8 Redis testi bu
  makinede koşulamadı; bu lite kabulünü engellemez, dağıtık iptal/quota kanıtı
  değildir.
- **Durum:** ✅ **KAPANDI — storage'sız lite referans kabulü başarılı.**

## Dilim 0.1 · Parser kabul koşumu

- [x] Fixture klasör adı `__fixtures__/` olarak eşitlendi (ENOENT giderildi)
- [x] **CLI gerçek-veri koşusu YEŞİL:** MethodLogos ROADMAP → 8 checkbox grubu /
      62 madde (5.7+P0..P5); phases dizini → 27 dosya tarandı, sinyaller üretildi.
      Bu sayı ürünün kanonik Faz 1–9 sayısı değildir; kanonik faz adaptörü
      Dilim 2 kapsamında ayrıca bağlanacaktır.
- [x] **Windows kabul koşumu YEŞİL (2026-08-24):** `npm test` → 3 dosya,
      18/18 test; `npm run typecheck` → hata yok

### v0.1 parlatma listesi (kabul sonrası)

1. [x] **phaseFiles hassasiyeti:** "Güvenlik Düzeltmeleri", "Terim düzeltmesi",
   "plan değildir", "Plan — dilimler" gibi başlıklar yanlış-pozitif üretiyor →
   olumsuzlama koruması (`değildir` öncesi token yasak) + yapısal başlık
   istisnası ("Runtime açma kapısı") + Düzeltme için ✅/🔧 emoji veya tarih şartı
2. [x] Çok satıra yayılan bold başlıklar (`**...**\n devam**`) başlığı kırpıyor →
   blok-bazlı bold çözümleme
3. [x] `madde-N` kimlikleri faza göre sıfırlanır; tüketici kimliği
   `(phaseHeading, id)` bileşimidir ve bu birleşimin tekilliği nöbetçidir.

## Dilim 0.2 · Dış denetim yanıtı (2026-08-24)

> Bağımsız kol (Windows terminali) KokpitPro'yu değerlendirdi: **1.5/5 PoC**.
> Bulgular ve durumları:

| # | Bulgu | Durum |
|---|---|---|
| 1 | Parser testleri fixture yolu bulamıyor (`fixtures` vs `__fixtures__`) | ✅ Zaten onarılmıştı (`c0b1136`, denetim eski HEAD'e bakmış) |
| 2 | **Faz-gruplama hatası:** PLAN.md tarzı `## Dilim N` dosyalarında Dilim 1–4 maddeleri Dilim 0'a yığılıyor | ✅ **Onarıldı:** her başlık artık grup sınırı; boş gruplar filtreleniyor; nöbetçi test eklendi |
| 3 | **17 TS hatası:** i18n literal tip daralması + roadmap.ts undefined riskleri | ✅ **Onarıldı:** `as const` kaldırıldı (Dict string genişliğinde), regex yakalama erişimlerine `??` fallback |
| 4 | CLI kendi PLAN.md'sini yanlış grupluyor | ✅ Madde 2 ile aynı kök neden |
| 5 | GitDiagram tam yolculuk çöküyor: `Missing R2_PUBLIC_BUCKET`, healthz 503 (config/provider/storage×2/redis) | ✅ **B yolu kabul edildi:** R2'siz okuma boş cache sayılıyor; üretim ve render çalışıyor, kalıcılık uyarısı beklenen lite sınırı |
| 6 | Turbopack yanlış workspace-root çökmesi | ✅ ESM-uyumlu mutlak Turbopack kökü ve nöbetçi testle onarıldı; koşum yalnız `gitdiagram` dizininden yapıldı |
| 7 | Redis entegrasyon testi timeout | 🟡 Docker Desktop çalışmadığı için 8 test koşulamadı; Redis dışı paket 421/421, lite kabulü başarılı; dağıtık iptal/quota ayrıca altyapılı ortamda doğrulanmalı |

**Kapı:** Bu onarımlardan sonra kapıları **Windows kolu** koşar
(`npm run test && npm run typecheck`); yeşil teyidi gelmeden Dilim 1
KAPANMIŞ sayılmaz (koşum disiplini).

## Dilim 1 · Faz-Belge Ayrıştırıcı v0

- [x] `kokpit/parser/roadmap.ts` — checkbox satırlarını oku:
      `- [x] **#1 ...**` → `{id, title, status, completedAt, line}` ·
      `[~]` partial durumu dahil
- [x] `kokpit/parser/phaseFiles.ts` — `.agents/phases/*.md` başlık sinyalleri:
      UYGULANDI/KAPANDI/DOCS_LOCK/WAITING_HUMAN/GO… öncelik sıralı
- [x] Çıktı sözleşmesi: `kokpit/parser/schema.ts` (Zod: PhaseItem, RoadmapScan,
      FileSignal…) — Dilim 2–3 bu sözleşmeyi tüketir
- [x] Nöbetçi testler: `__tests__/roadmap.test.ts` (gerçek MethodLogos kesiti,
      3 durum + tarih + satır izlenebilirliği) · `phaseFiles.test.ts`
      (S1I kesiti, öncelik sırası + durumsuz başlık atlanır)
- [x] **CLI kabul aracı:** `kokpit/cli.ts` —
      `npx tsx kokpit/cli.ts --roadmap <yol> [--phases <dizin>] [--pretty]`;
      JSON anahtarları İngilizce sabit (makine sözleşmesi, bkz. DESIGN.md D1)
- ✅ **Windows kabul koşumu tamamlandı (2026-08-24):** `npm test` → 18/18;
  `npm run typecheck` → hata yok. **Bağımsız denetçi teyidi (aynı gün):**
  codex sonrası toplam **26/26 test + typecheck exit 0 bizzat koşuldu** ·
  tam kayıt: `docs/analiz/hazirlik-auditi-2026-08-24.md` §1.4.
- ✅ **Düzeltme sonrası yeniden kabul (2026-08-25, Node 20.20.2):**
  `npm run check:preview` + `npm run typecheck` + `npm test` → **37/37**;
  statik sır yolları canlı kontrolde 404, yabancı Host 403. Kişisel yerel yol
  içeren ekran görüntüleri yayımlanmadı. GitHub Actions iş akışı hazırdır;
  ilk uzak iş kod adımlarına başlamadan hesap faturalama/harcama limiti nedeniyle
  engellendi (`run 32842069439`) ve yeşil kanıt sayılmadı.
- **Kabul:** MethodLogos_Pro ROADMAP'ine CLI ile bakıldığında P0–P5 ve S1I
  D0–D4 durumları doğru çıkar.

## Dilim 2.0 · Saf diyagram motoru nakli (AI'sız) — [hazirlik-auditi §3]

> **Yol kararı (2026-08-25):** `lib/diagram/*` yerine repo yapısına uygun
> `kokpit/diagram/*` kullanılır — tsconfig/vitest yalnız `kokpit/**` tarar,
> yapı sarsıntısı olmadan aynı kapsamda typecheck+test edilir.

- [x] `kokpit/diagram/graph-schema.ts` ← gitdiagram `features/diagram/graph.ts`
      (zod^4 strictObject → zod^3 `.strict()` uyumu nöbetçili; schemaVersion +
      metadata sözleşmesi eklendi; saf `validateDiagramGraph` duplicate/
      unknown-edge/missing-path kategorileriyle) · kanıt: 11 nöbetçi test
- [x] `kokpit/diagram/mermaid-sanitize.ts` ← `mermaid-validator.ts` fikrinin
      saf-string uyarlaması (safeMermaidId/escapeMermaidLabel/
      validateMermaidSource/buildFileLink) · kanıt: 32 enjeksiyon/determinizm
      nöbetçisi
- [x] `kokpit/diagram/compile.ts` ← `server/generate/graph.ts` validate+compile
      fikrinin saf uyarlaması (deterministik sıralama; güvenli ve dengeli
      `subgraph`; `classDef` kasıtlı dışarıda — sanitizer yönerge redline'ı) ·
      kanıt: derleme ve enjeksiyon nöbetçileri
- [x] Adaptör: gerçek import taraması (`IndexReceipt.groups` +
      `kokpit/importgraph`) → `DiagramGraph` + düğüm-başına makbuz
      (`receipt-adapter.ts`: projectId/dal/commit/revision/yol/faz/kanıt-türü;
      plan-path-match · measured-import hiyerarşisi; test/fixture dosyaları
      mimari düğüm değildir, doğrudan test importları maddeye bağlanır;
      checkbox tek başına kod kanıtı değil nöbetçili) · kanıt: 9 adaptör testi
- **2026-08-25 canlı kabul:** geçici portta KokpitPro kendi reposu AI çağrısı
  OLMADAN ölçüldü — 53 dosya tarandı, 34 düğüm / 48 kenar grafı, done·open·
  unmeasured 3 durum, 117 satır deterministik Mermaid (GitHub click linkli),
  makbuz `local-859d21494b4a · codex/dilim-2-real-map · 8821a1e`; sır yolları
  404, yabancı Host 403.
- **Kabul:** KokpitPro kendi reposunu AI çağrısı OLMADAN Mermaid haritası olarak
  çizer; ≥3 durum aynı ekranda görünür (Dilim 2 kabulüyle birleşir).
- Geçici köprü: UI'ya "GitDiagram'da aç" link-butonu [(a)=XS]; iframe istenirse
  lite dalına 1 satır CSP yaması.

## Dilim 2 · Harita + Durum Boyaması

> **D1 uygulaması bu dilimde başlar:** `kokpit/i18n/labels.ts` kuruldu
> (tr/en parite nöbetçili); bileşen metinleri yalnız sözlükten gelir.

- [x] **Import-grafı (`kokpit/importgraph/scan.ts`):** `dependency-cruiser` ile
      TS/JS kenarları; yalnız repo kökü içindeki gerçek üretim dosyaları mimari
      düğüm olur, Node çekirdek modülleri/test/fixture yüzeyi ayrılır;
      `/api/projects/:id/diagram` ölçümlü uç noktası canlıdır.
- [x] **Faz-kod-test eşlemesi (`kokpit/diagram/receipt-adapter.ts`):** tam yol
      alt-dizesi birinci kanıt; `itemMappings` ile madde→düğüm/yol/test,
      `unmatchedPlanItems` ile dürüst eşleşmeyen kayıt; seçilen fazın eşleşmesi
      yoksa bütün haritayı anlamsız biçimde karartmaz.
- [x] **Renk ve etkileşim (`kokpit/ui/map-flow.tsx`):** kodlandı(yeşil) /
      sürüyor(amber) / planda(gri) / GO bekliyor(mavi halka; yalnız görsel dil,
      faz kapısı DEĞİLDİR) yalnız `--st-*` belirteçleriyle; React Flow + Dagre
      bileşen paketleme, gerçek zoom/sığdır, ok tuşu seçimi ve metin etiketi canlıdır.
- [x] **GO-kapı yanlış-işaretleme nöbetçi düzeltmesi (2026-08-27):** yukarıdaki
      lejant anımı, madde gövdesi dışındaki bağımsız bildirim hariç artık kapı
      üretmez (`kokpit/parser/roadmap.ts` insideItemBody durum makinesi);
      HTML file:// fallback'i aynı kuralın aynasıdır; Dilim 0'ın harici-GO
      bildirimi etkilenmez. Kanıt: roadmap.test.ts ±2, ui-preview ±2 nöbetçi.
- **2026-08-25 canlı kabul:** gerçek KokpitPro haritasında done·open·unmeasured
  ≥3 durum aynı ekranda; düğümden GitHub blob kaynağına tıklama; proje
  değişiminde seçili düğüm/denetçi/diyagram sıfırlaması kodda. 1440/1024/768
  taşma turu ve TR/EN parite koşumu bu dilimi kapatmadan önce yapılacak.
- **2026-08-26 kapanış kabulü:** çalışma ağacı içerik-duyarlı makbuzla
  doğrulanır; bayat kayıt harita yerine yeniden indeks eylemi verir; GitHub
  kaynağı yalnız değişmez commit için açılır. 1440/1024/768, TR/EN, yatay taşma,
  düğüm çakışması, ok tuşları, dar panel odak tuzağı/odak iadesi Playwright ile
  geçti. `npm run typecheck` ve 12 dosyada **136/136** Vitest yeşildir;
  `vitest@4.1.11` yükseltmesinden sonra tam `npm audit` sonucu 0 açıktır.
- **Kabul:** kendi reposunun haritasında en az 3 durum aynı anda görünür.

## Dilim 2.1 · Proje Merkezi + Repo Bağlantı Yaşam Döngüsü

> **UI sözleşmesi:** `UI-SPEC.md` v0.8 §12. Ana HTML artık aynı-köken Node
> servisine bağlıdır; proje kayıtları ve son başarılı indeks makbuzları
> `.kokpit/data/projects.json` içinde kalıcıdır.

- [x] **Proje Merkezi:** kayıtlı projeler; kaynak, dal,
      plan dosyası, bağlantı ve son indeks alanları; seçili proje bağlam paneli.
- [x] **Dört adımlı bağlantı:** Kaynak → Doğrula → İndeksle →
      Hazır; Yerel ve GitHub seçenekleri; geri/iptal/hata/başarı durumları.
- [x] **Proje seçici + bağlam izolasyonu:** KokpitPro, MethodLogos ve PageBlitz
      kalıcı indeksleri aynı çalışma alanında karıştırılmaz; değişimde
      faz/düğüm/denetçi sıfırlanır.
- [x] **Dinamik zaman çizgisi + tam-yükseklik kabuk:** etkin projenin tüm
      izlenebilir plan maddeleri üretilir; sabit 4 örnek satır ve alt boş bant yok.
- [x] **Karşılaştırma:** en az iki proje ayrı satırda; bilinmeyen
      değerler `—/ölçülemiyor`; tek birleşik sağlık yüzdesi yok.
- [x] **`ProjectRecord` kayıt defteri:** projectId, yerel kök/GitHub kimliği,
      dal, plan kaynakları, bağlantı durumu ve son indeks makbuzunu kalıcı tut.
- [x] **Yerel repo yardımcısı:** yazılan kökü `realpath` ile sınırlar;
      `.git`/dal/commit/plan doğrular; kök dışı plan yolu ve 2 MiB üstü planı reddeder.
- [x] **Yerel sunucu güvenlik sınırı:** `.env`, `.git`, `.kokpit`,
      `node_modules` ve `gitdiagram` statik servisten dışlanır; Host başlığı
      yalnız yapılandırılan yerel adres/porttur; saf nöbetçi + canlı HTTP kabulü vardır.
- [x] **GitHub App / GitHub Contents (`kokpit/projects/github.ts`):** seçili repolar + `Contents: read` token
      üretimi sunucuda kodlandı; hermetik RSA/JWT → installation token → özel
      repo indeksleme olumlu yolu ve token önbelleği nöbetçiyle doğrulandı;
      anonim halka açık repo kabulü gerçek API ile doğrulandı. **2026-08-27
      negatif-yol sözleşmesi:** anonim özel repo
      `GithubVerificationError` ile ALGILANABİLİR 404 döner
      (`not-found-or-private`; auth/rate-limit/network ayrımı); hata metni
      sır-taşımaz, anonim modda Authorization başlığı gönderilmez; PAT/parola
      formu yok.
- [x] **Gerçek özel-repo GitHub App kabulü (2026-08-30):** App yalnız
      `gyildiz21/KokpitPro` reposuna, `Contents: read` ve GitHub'ın zorunlu
      `Metadata: read` yetkileriyle kuruldu; webhook, OAuth ve Device Flow kapalı.
      Private key repo dışında tutuldu; App/installation kimlikleri ve anahtar
      Git ağacına yazılmadı. Node 20.20.2 kimlikli gerçek-API kabulü yeşil.
- [x] **Proje-bazlı gerçek indeks:** IR
      `projectId/repoRoot/branch/commit/revisionKind/revision` alanları; temiz
      commit ile kirli çalışma ağacı ayrılır; başarısız yeni koşumda son
      başarılı IR bayat etiketiyle korunur.
- [x] **Gerçek karşılaştırma adaptörü:** proje özetleri aynı ölçüm sözleşmesinden
      gelmiyorsa ölçülemez; proje satırı etkin bağlama drill-through yapar.
- [x] **Hermetik E2E kabul:** yerel ekle, halka açık GitHub doğrula, özel GitHub yetki
      hatası, proje değişimi, yeniden yükleme kalıcılığı ve veri
      sızıntısı nöbetçisi. 1440/1024/768 taşma, TR/EN, düğüm çakışması ve
      klavye/odak senaryoları 2026-08-26'da Playwright ile kapandı.
      **2026-08-27 negatif-yol turu:** `e2e/dilim-connect-github.spec.ts`
      S1 anonim-özel-repo dürüst 404 + kayıt defteri hazır-gibi kaydetmez,
      S2 halka açık akış regreasyonsuz (hermetik maskeler); S3 gerçek-API
      negatif turu `KOKPIT_REAL_GITHUB_PROBE=1` ile ayrı koşar —
      `gyildiz21/KokpitPro` anonim gerçek 404 doğrulandı (birim + E2E).
- [x] **Kimlikli E2E kabul (2026-08-30):**
      `KOKPIT_REAL_GITHUB_APP_PROBE=1` ve repo dışı yönlendirilmiş
      `KOKPIT_DATA_DIR` ile S4, gerçek kurulum tokenı üzerinden özel depoyu
      UI'da Doğrula → İndeksle → Hazır akışından geçirdi; kayıt
      `authMode: github-app`, `private: true`, `PLAN.md` ve gerçek commit
      makbuzuyla doğrulandı. Test sonrası yönlendirilmiş kayıt temizlendi.
- [x] **2026-08-24 canlı kanıt:** 3 kalıcı yerel repo; KokpitPro `7/31`,
      MethodLogos `8/62` ham checkbox grubu, PageBlitz kanıt-defteri adaptörü
      `51/1057` ham belge grubu (kanonik ürün fazı sayılmaz); halka
      açık GitHub doğrula+kalıcı kaydet+yeniden yükle+temizle akışı; `26/26`
      test, typecheck, HTML sözdizimi ve aynı-köken API health yeşil.
- **Kabul:** kullanıcı en az bir yerel ve bir GitHub projesini kaydeder; proje
  değişiminde tüm analiz yüzeyleri aynı projectId'ye geçer; KokpitPro ve
  MethodLogos verisi aynı plan/harita/zaman/kanıt yüzeyinde birleşmez; bağlantı
  ve indeks kanıtı yoksa UI bunu hazır ürün olarak sunmaz.

## Dilim 2.2 · Kanıtlı Semantik Mimari Katmanı

> **Sınır:** Bu dilim GitDiagram benzeri okunabilir mimari kümeleri ekler ama
> ölçülmeyen davranış uydurmaz. Kaynak gerçekliği `dependency-cruiser` import
> kenarlarıdır; yol-tabanlı rol etiketleri açıkça deterministik sınıflandırmadır.

- [x] **Mimari grup sınıflandırıcısı (`kokpit/diagram/architecture.ts`):**
      Arayüz, Backend ve API, Analiz motoru, Servisler ve entegrasyonlar, Veri
      ve depolama, Otomasyon ve iş akışları, Derleme ve dağıtım, Paylaşılan
      çekirdek; dizin eşleşmesi dosya adından önceliklidir.
- [x] **Ölçülmüş ilişki dili:** ok kaynaktan import ettiği hedefe gider; gruplar
      arası statik kenar `içe aktarır`, dinamik kenar `dinamik yükler`, type-only
      kenar `tür bağımlılığı` olarak TR/EN görünür; dinamik/type-only kesiklidir.
- [x] **React Flow mimari konteynerleri:** düğümler grup sınırları içinde Dagre
      ile yerleşir; gruplar arası ok ucu ve ilişki etiketi görünür; durum/kanıt
      boyaması aynen korunur.
- [x] **Mermaid paritesi:** aynı grup ve kenarlar güvenli, dengeli `subgraph`
      bloklarıyla deterministik ihraca girer; ham etiket enjeksiyonu reddedilir.
- [ ] **Opsiyonel AI semantik zenginleştirme (v2/ayrı oturum):** repo-bazlı
      açık GO olmadan çalışmaz; `AI yorumu` etiketi taşır; ölçülmüş kenarları,
      faz durumunu veya kanıt hiyerarşisini değiştiremez.
- **2026-08-27 canlı kabul (Node 20.20.2):** KokpitPro çalışma ağacında 6
  deterministik grup, 29/29 render düğümü, 42/126 render/ölçümlü kenar, 22
  etiketli ilişki ve 6 Mermaid `subgraph`; 1440/1024/768 TR/EN, ok ucu,
  kesikli ilişki, grup görünürlüğü, klavye ve taşma Playwright akışı geçti.
  `npm run typecheck` eşdeğeri ve 15 dosyada **159/159** Vitest Node 20'de
  yeşildir; `npm audit --omit=dev` sonucu 0 açıktır.
- **Kabul (v1 çekirdeği):** güncel indeksli gerçek repoda en az iki mimari grup,
  gruplar arası yönlü import ilişkisi ve TR/EN etiketleri aynı haritada; Mermaid
  ihracı aynı grupları taşır; graf içinde ölçülmemiş kenar bulunmaz.

## Dilim 2.3 · Etkileşimli Mimari Denetimi

> **UI sözleşmesi:** `UI-SPEC.md` v1.1 §5.0.2. Bu dilim GitDiagram'ın okunur
> haritasını KokpitPro'nun kanıt denetçisi ve proje/makbuz bağlamıyla birleştirir;
> ölçülmeyen çalışma-zamanı davranışı, sahiplik veya ticari etki uydurmaz.

- [x] **Grup denetçisi:** mimari grup kapsayıcısı klavye/işaretçiyle seçilir;
      sorumluluk açıklaması, içerdiği düğümler, gelen/giden ölçülmüş ilişkiler
      ve kanıtlı faz dağılımı sağ denetçide açılır.
- [x] **Kenar denetçisi:** ölçülmüş kenar seçilince kaynak/hedef yolu, statik ·
      dinamik · type-only türü, import kanıtı ve ölçülebilen ilgili testler
      açılır; çözülemeyen veya ölçülmeyen etki açıkça bilinmeyen kalır.
- [x] **Görünüm durumu sürekliliği:** kaynak dosyayı açıp aynı proje/makbuza
      dönünce zoom/pan, seçili grup/kenar/düğüm, faz filtresi ve arama korunur;
      proje ya da makbuz değişiminde güvenli biçimde sıfırlanır.
- [x] **Tek güncellik gerçeği:** Proje Merkezi, üst bağlam, Harita, Delta ve
      denetçi aynı sunucu-taraflı makbuz doğrulama sonucunu tüketir; eşzamanlı
      `güncel`/`bayat` çelişkisi mümkün değildir ve tek yeniden-indeks eylemi vardır.
- [x] **Gerçek-sunucu E2E kabulü:** 1440/1024/768, TR/EN, klavye/Escape,
      grup+kenar seçimi, geri dönüşte görünüm korunması ve yüzeyler-arası
      güncellik paritesi Playwright ile doğrulanır.
- **2026-08-27 kabul kanıtı (Node 20.20.2):** 16 dosyada **166/166** Vitest,
  TypeScript 0 hata ve Playwright **9/9** geçti. Gerçek sunucu turu harita
  aramasını, grup/kenar denetçisini, seçim+zoom geri yüklemeyi, gerçek
  plan→kod→test delta kartını ve kısa/uzun Windows yoluyla eklenen geçici Git
  reposunda `ready → stale → yeniden indeks → baseline'lı measured` akışını
  kapsar.
- **Kabul:** gerçek indeksli bir repoda kullanıcı bir gruptan ve bir ölçülmüş
  kenardan kanıta iner; kaynağı açıp döndüğünde bağlamını kaybetmez; bütün
  yüzeylerde tek ve tutarlı güncellik durumu görür.

## Dilim 3 · Delta Ön-Görünümü

- [x] **Delta motoru (`kokpit/delta`):** sürümlü `.strict()` sözleşme +
      deterministik `computeDelta` — measured / declared-only / unmeasurable
      hiyerarşisi; bildirilen grafta-karşılıksız yol → kesikli öneri düğümü
      (`edges-not-measurable-yet`, kenar uydurma YASAK); baseline verilmedikçe
      added/removed kenar hesaplanmaz (`comparison-baseline-unavailable`);
      bayat makbuz → `stale-receipt`; madde bulunamazsa `item-not-found`.
      Kanıt: 12 nöbetçi test (determinizm durationMs hariç JSON-eşitliği).
- [x] **Delta API:** `GET /api/projects/:id/delta?phase=&item=` — diyagramla aynı
      canlı-makbuz disiplini (`verifyLocalRevision`); bayatlık HTTP hatası değil,
      200 içinde dürüst sözleşme; proje-bağlamı doğrulanır; GitHub kaynağı
      `no-local-checkout`. Canlı kanıt: KokpitPro Dilim 1/madde-1 →
      affected node `kokpit/parser/roadmap.ts` + test `__tests__/roadmap.test.ts`,
      reasons:[comparison-baseline-unavailable]; MethodLogos Pro (bayat) →
      stale-receipt; working-tree makbuzda Mermaid'te click-link üretilmez.
- [x] **UI (Harita vurgusu + Denetçi/Panol kartı):** etkilenen düğümler
      `is-delta-hit` ile vurgulu; önerilen düğümler kesikli + ÖNERİ rozeti;
      bölümler ayrı (kod/test/öneri/kenar-değişimi/ölçülemeyen-gerekçe);
      proje değişiminde delta+vurgu sıfır; HTTP hatasında önceki dürüst boşluk
      korunur. TR/EN parite sözlükte; renk yalnız `--st-*`.
- [x] **Karşılaştırmalı tarih-delta:** `DeltaHistoryStore` son iki gerçek graf
      anlık görüntüsünü proje bazında `.kokpit/data/delta-history.json` altında
      atomik saklar; ikinci indeks sonrası eklenen/kaldırılan ölçülmüş kenarlar
      baseline ile hesaplanır. İlk ölçümde taban yoksa dürüst
      `comparison-baseline-unavailable` sınırı korunur; proje silme aynı
      yaşam döngüsünde o projeye ait geçmişi de kaldırır.
- [x] **2026-08-26 E2E kabulü:** Playwright hermetik mock'larla S1 measured
      vurgu+test listesi · S2 önerilen kesikli+uydurma-kenar-yok · S4 bayat→CTA
      · S5 proje-sıfırlama · S6 TR/EN parite · S7 klavye+Escape odak iadesi
      · S8 1440/1024/768 taşmasız — **7 passed**.
- [x] **2026-08-27 gerçek-sunucu kabulü:** maskesiz KokpitPro indeksinde plan
      maddesi → gerçek kod/test delta kartı; geçici gerçek Git reposunda ilk
      indeks → canlı kirlenme ile tek `stale` gerçeği → yeniden indeks → tarih
      baseline'lı measured delta akışı doğrulandı.
- [x] **2026-08-27 dikiş nöbetçileri (kapanış turu):** sunucu desenindeki gerçek
      halka (record→record→baselineFor→computeDelta) iki farklı makbuzla
      sıralı `{added:[node_c→node_a], removed:[node_a→node_c]}` ölçer;
      değişmeyen kenar kümesi listeleri BOŞ bırakır; son-iki pencere üçüncü
      ölçümde dürüst kayar (`kokpit/delta/__tests__/tarih-delta-seam.test.ts`,
      3 test) · tarayıcıda 'Eklenen kenarlar / Kaldırılan kenarlar' başlıkları
      ayrı görünür ve panel aynı içeriği aynalar (e2e **S3b**, süre 8→8'li
      süit) — toplam vitest **167/167**, playwright dilim-3 **8 passed**.
- **Kabul:** bir plan adımı seçildiğinde ön-görünüm kartı ve harita vurgusu
  birlikte çalışır — ✅ gerçek repoda bizzat doğrulandı (yukarıdaki canlı
  DELTA[measured] çıktısı).

## Dilim 4 · Kanıta Dayalı Remap Önerileri

> **Sözleşme (2026-08-29):** UI-SPEC §1/§4/§5.3 + DESIGN D7. Öneri,
> ölçülmüş kanıttan türetilen **insan-inceleme adayıdır**; repository
> gerçeği, ihlal veya otomatik değişiklik olarak sunulamaz. Otomatik
> taşıma, commit ve dosya yazma YOKTUR; `Uygula` eylemi ürün yüzeyinde
> bulunmaz. Remap beşinci ana görünüm değildir; Harita bağlamında ayrı
> öneri paneli/denetçi modudur.
>
> **Ölçüm tabanı (Sıfırdıncı Kapı — 2026-08-29, KokpitPro @ `7d1501a`
> gerçek kaynak ağacı):** 71 taranan dosya · 33 uygun üretim dosyası ·
> 186 ölçülmüş kenar · 3 unresolved import. Üretim satır dağılımı
> p50=137, p75=236, p90=355, p95=421, max=426; üretim fan-in p50=1,
> p90=4, p95=6, max=11; düğüm başına farklı importer mimari grubu
> p50=1, p75=2, max=3; gerçek `unmatchedPlanItems`=52. Test/fixture/
> generated/node_modules/dist/build/output/coverage/.kokpit/.codex-tmp
> /gitdiagram ölçüm dışıdır. **Dondurulan eşikler:** büyük dosya ≥400
> satır (≈p95; ölçülen kuyruk server.ts=426, check/index.ts=421) veya
> ≥16384 bayt (p95=17902); ortak import ≥4 üretim importer (p90=4) VE
> ≥2 farklı importer grubu (ölçülen max=3); cross-layer-placement-review
> ≥2 farklı yabancı importer grubu (ölçülen kohort: 4 dosya). Eşikler
> yalnız `kokpit/remap/thresholds.ts` içinde gerekçesiyle yaşar; UI
> magic number taşımaz.

- [x] **Dilim 4.0 — RemapReport v1 sözleşmesi ve ölçüm tabanı:** strict
      Zod modeli (`version`, `projectId`, `sourceRevision`, `generatedAt`,
      `measurement` measured/partial/unmeasurable, `reasons[]`,
      `coverage` (`eligibleFiles/scannedFiles/excludedFiles/unresolvedImports/
      renderedNodeCount/truncated`), `suggestions[]`, `truncated`); her öneride kararlı `id`,
      `kind` (large-file · shared-import · cross-layer-placement-review),
      `targetPath`, yalnız gerçek eşleşmede `nodeId`, `reasonCode`,
      ölçülmüş metrics/kanıt, `relatedPaths`/`relatedGroups`,
      `sourceRevision`, `proposed` durumu; eşiklerin dondurulması —
      `kokpit/remap/thresholds.ts` + `schema.ts`
- [x] **Dilim 4.1 — Deterministik öneri motoru:** üç kural; uygun üretim
      dosyası dışlaması; unresolved kenar öneri kanıtı olamaz; kararlı
      kimlik ve deterministik sıra; liste sınırı + `truncated`;
      determinizm/dışlama/olumlu-olumsuz nöbetçileri —
      `kokpit/remap/{analyze,measure}.ts` + 28 motor nöbetçisi
- [x] **Dilim 4.2 — Remap API ve freshness sınırı:** `GET
      /api/projects/:id/remap`; `scanImportGraph` +
      `architectureGroupIdForPath` yeniden kullanımı; canlı revision
      doğrulaması; bayat makbuz → `unmeasurable/stale-receipt`; GitHub
      kaydı → `unmeasurable/no-local-checkout`; hata boş başarıyla
      gizlenmez; ölçüm sonu revision yeniden doğrulanır ve koşum-içi değişiklik
      → `unmeasurable/revision-changed-during-scan`; kök-dışı/symlink
      sınırları Windows junction nöbetçisiyle korunur —
      `kokpit/remap/service.ts`
- [x] **Dilim 4.3 — Öneri paneli, kaynak kanıtı ve harita vurgusu:**
      Harita bağlamında panel/denetçi modu; görünür ÖNERİ/PROPOSED
      etiketi; kart türü/neden/metrik/hedef/revision/ilgili yollar;
      `Kaynağı aç` yalnız değişmez commit'te; render dışı ölçülmüş hedef
      için dürüst açıklama; bayat/no-local-checkout'ta kart yerine
      gerekçe + güvenli eylem; koşum-içi revision değişiminde eski kart yerine
      yeniden indeks eylemi; proje/revision değişiminde sıfırlama;
      TR/EN, klavye/Esc, odak, `prefers-reduced-motion`, `--st-*` —
      harita bağlamı `#remapPanel`; beşinci görünüm AÇILMADI
- [x] **Dilim 4.4 — Gerçek-repo ve E2E kabulü:** maskesiz KokpitPro
      `/api/projects/:id/remap` koşusu; ölçüm revision ↔ HEAD/working-tree
      makbuz karşılaştırması; en az bir gerçek ölçülmüş önerinin kanıt
      zinciri doğrulaması; hermetik Playwright senaryoları; 1440/1024/768
      taşma; TR/EN; klavye/Escape; `Uygula/Taşı` yokluğu nöbetçisi
- [x] **2026-08-30 nihai kapanış kanıtı:** güncel `origin/main` entegrasyon
      dalına `43c524e` ile alındı; bağımsız denetimde bulunan dört açık kapı
      `d848965` ile kapatıldı: ölçüm sonu revision nöbetçisi, ayrıcalıksız
      Windows junction sınır testi, bozuk yüzde-kodlu remap rotasında güvenli
      404 ve dürüst `coverage.excludedFiles` sözleşmesi. **Temiz commit
      maskesiz koşumu:** Windows Node **20.20.2**, `measurement: measured`,
      `sourceRevision = HEAD = d848965…`, neden 0; 38 uygun üretim dosyası /
      80 taranan / 42 dışlanan / 34 render düğümü, `truncated: false`;
      **15 gerçek öneri** (2 large-file: server.ts 453 satır ·
      check/index.ts 420 satır; 7 shared-import; 6
      cross-layer-placement-review), dışlanan-yol ihlali 0. TypeScript 0 hata;
      Vitest **255 passed / 1 opt-in skipped**; Playwright **34 passed /
      2 opt-in gerçek-API skipped** (Dilim 4 paketi **12/12**);
      `npm run check:preview`, `npm audit --omit=dev` (0 açık) ve
      `git diff --check` yeşil. Ürün yüzeyinde `Uygula/Taşı` eylemi yok;
      öneriler yalnız okunur + kopyalanabilir. **Dilim 4 teknik ve ürün
      kabulü kapanmıştır.** Push, `main` merge ve deploy bu kabulün parçası
      değildir; ayrı Patron onayı gerektirir.

## Dilim 5 · Uyum Telemetrisi (UI-SPEC §10) — [hazirlik-auditi: SAHİPSİZ bulgusuna sahip çıktık]

- [x] **IR v0.2 şema genişlemesi:** `kokpit/check/schema.ts` v1 donduruldu —
      `violations[]` (kural ciddiyeti ≠ bağlam ciddiyeti; friction×severity
      sıralama; kapalı kayıt gerekçe+kim+zaman şartlı), `sync[]` (near-miss
      zorunlu: date-gap · content-hash-mismatch · version-field-missing ·
      phase-file-missing · slice-commit-missing), `conflicts[]` (candidate ·
      open-conflict · superseded-chain), `health{}` dört bağımsız bant,
      `sourceRevision` ve dosya-kapsam sayaçları. Zod 3 `.strict()`; **tek
      genel sağlık yüzdesi şema düzeyinde imkânsız**; `measurement`
      measured/partial/unmeasured ayrımı sessiz kesilmeyi engeller.
- [x] **Denetçi modüller:** `kokpit/check/rules.ts` (başlangıç seti: koşumsuz-
      commit, hardcode-metin, hex-in-component, sahte-kapı, bayat-kutu,
      ks-band-delinmesi
      — hepsi deterministik, id koşumlar arası kararlı), `kokpit/check/sync.ts`
      (faz dosyası × kutu × handoff üçlüsü + near-miss gerekçesi),
      `kokpit/check/conflicts.ts` (tarih+yön+konu kesişimli, insan incelemeli
      karar adayı +
      bozuk superseded zinciri), `kokpit/check/index.ts` (buildCompliance;
      github kökünde dürüst unmeasured), `kokpit/check/closures.ts` (atomik,
      revizyon-bağlı audit deposu + kapatma birleştirmesi). Dosya sınırı,
      dış-kök bağlantısı, kimlik çakışması ve revizyon kapanışı nöbetçileri var.
- [x] **Uyum sekmesi mock → gerçek IR verisi:** statik örnek satırlar
      silindi; yüzey yalnız `GET /api/projects/:id/compliance` (cache no-store)
      raporundan çizer. Triage kuyrukları Tümü/İhlal/Defter/Karar/Gerekçeyle-
      kapalı; Regres/Yükselen v1 iz-sürülmüyor (dürüst devre dışı + gerekçe
      toast). Kapatma `POST …/compliance/close`: gerekçesiz 400, bilinmeyen
      404, tekrar 409; gerekçe+kim+zaman `.kokpit/data/compliance-audit.json`
      atomik audit'e yazılır, aktif sağlık bantları yalnız açık kaydı sayar.
- **2026-08-28 yeniden denetim:** eski **49 ihlal / 8 açık çelişki** kapanış
  iddiası geri çekildi: tarama 400 dosyada sessiz kesiliyor, tüm faz dosyaları
  her dilime kanıt sayılıyor ve ilgisiz karar bölümleri çelişki üretiyordu.
  Güncel motor uygun kod kapsamını açıkça raporlar; kural kayıtları gerçek
  satırlara bağlıdır. KokpitPro kanıt koşumu **280/280 uygun kod dosyası**,
  **99 açık kayıt** (hex-in-component 39 · koşumsuz-commit 55 · sahte-kapı 4 ·
  hardcode-metin 1), **11 senkron near-miss** ve **0 insan incelemeli karar
  adayı** üretir. `partial` görünüm kapsam sayacını gösterir;
  `unmeasured` boş listeyi temiz gibi sunmaz. Drill-through, gerekçeli
  kapanış, TR/EN, klavye/Esc ve duyarlı yerleşim hermetik Playwright
  senaryolarıyla korunur.
- [ ] **Kabul:** ≥1 gerçek ihlal ölçülmüştür; ancak aynı doğrulanmış korpusta
      ≥1 gerçek çelişki adayı kriteri bugün karşılanmıyor. Aday uydurulmayacak;
      doğrulanmış bir karar/otorite çifti oluşana kadar Dilim 5 tam kabulü açıktır.
- [x] **2026-08-28 düzeltme kapıları:** bağımsız ajan `APPROVE_FIXES` kararıyla
      yukarıdaki bulguları yeniden değerlendirdi; Node **20.20.2** altında
      typecheck, Vitest **213 passed / 1 opt-in skipped**, tüm Playwright paketi
      **22 passed / 1 opt-in gerçek-API skipped**, önizleme senkronu ve
      `npm audit --omit=dev` (**0 açık**) doğrulandı. Bunlar dış GitHub App
      kurulumu veya gerçek çelişki korpusu kabulünün yerine geçmez.

## Dilim 5.2 · Gerçek Korpus Karar Bütünlüğü ve Açıklanabilir Kokpit

> **Adlandırma (bağlayıcı):** Bu başlık ayrı bir ürün dilimidir. Kod
> yorumlarındaki **"D5.2"** kısaltması DESIGN D5 altındaki **sürümlü şema**
> kararını işaretler; bu ürün dilimiyle karıştırılmaz (UI-SPEC §0.1,
> DESIGN D5 notu).
>
> **Sözleşme:** UI-SPEC §10.9 + DESIGN D8. Dilim 5'in açık gerçek-korpus
> kabul kutusu uydurma adayla KAPATILMAZ; jenerik eşleşme taşması başarı
> sayılmaz. Gerçek aday yoksa teknik sonuç dürüstçe 0 kalır ve kabul
> `REAL_CORPUS_ACCEPTANCE_OPEN` olarak açık bırakılır.

- [x] **5.2.0 — Sözleşme dondurma:** `ExplanationEnvelope v1` (Zod `.strict()`):
      `schemaVersion/projectId/sourceRevision/subjectKind/subjectId/origin/
      summary/whatItMeans/whyItMatters/recommendedActions/verificationSteps/
      evidenceRefs/limitations/generatedAt`; `provider/model/confidence`
      yalnız `origin:'ai'` iken. Ölçüm sözleşmeleri (ComplianceReport v1,
      DiagramGraph v1, Delta) açıklama için sessizce DEĞİŞTİRİLMEZ.
      — kanıt: `cfa58a2` (UI-SPEC §10.9 + DESIGN D8 + bu bölüm);
      `kokpit/explain/schema.ts` strict refine nöbetçileri (origin/alan
      uyuşmazlığı reddi); Adlandırma notu: DESIGN D5·"D5.2" ≠ Dilim 5.2.
- [x] **5.2.1 — Karar bütünlüğü motoru sertliği (`kokpit/check/conflicts.ts`):**
      genel/tek-başına ayırt edici olmayan tokenlar (tarih, yıl, "açık",
      "adı", "backend"…) konu kesişimi sayılmaz; cümle/madde düzeyinde
      gerçek kısıt→genişletme yönü ölçülür; ilgisiz karar akışları
      eşleştirilemez; aday iki kaynak yolu + konum + tarih + yön + ayırt
      edici ortak konu taşır; gerçek aday yoksa dürüst 0; 64 sınırının
      dolması jenerik taşma olarak raporlanır; gerçek tarama salt okunur.
      — kanıt: entegrasyon dalları `6813be3`+`d672b97`; sentetik nöbetçiler
      `conflicts-integrity.test.ts` (11) + `corpus-report.test.ts`;
      MethodLogos salt-okunur makbuzu (2026-09-01, temiz kaynak commit'i
      `2b071c19d36e649b424feac46f0750b4a49eb9fe`): 73 plan cümlesi · 23
      defter bölümü · 21 KARAR · 1953 çift → ham/korunan 0 aday, kırpma yok;
      red dağılımı generic-token-only 617 · weak-topic-overlap 1018 ·
      unrelated-flow 252 · no-restrictive-direction 49 ·
      no-expansive-direction 17. Kalıcı köken/hash kanıtı:
      `docs/analiz/dilim-5-2-methodlogos-corpus-receipt.json`, reportId
      `157d113a0df83a86bbbe6b057fc3e0c8e72df69dc73cea1d2077e7b45a3fb847`.
- [x] **5.2.2 — Deterministik açıklama kataloğu (TR/EN):** hex-in-component,
      koşumsuz-commit, hardcode-metin, sahte-kapı, bayat-kutu,
      ks-band-delinmesi, sync near-miss kodları, no-mapping, stale-receipt,
      no-local-checkout, paths-not-measured, edges-not-measurable-yet,
      comparison-baseline-unavailable, item-not-found ve partial/unmeasured
      kapsam nedenleri — her biri sade anlam + kullanıcı etkisi + ilk güvenli
      eylem + doğrulama adımı.
      — kanıt: `7d2acca`+`83a67c9`; katalog 6 kural + 5 near-miss + 7 delta +
      9 kapsam + 4 çelişki durumu; bilinmeyen kod jenerik dürüst zarf;
      projection nöbetçileri girdi değişmezliğini sabitler.
- [x] **5.2.3 — Opsiyonel AI açıklama altyapısı:** repo-bazlı opt-in/GO
      olmadan çağrı yok; "AI YORUMU" etiketi + provider/model/generatedAt/
      sourceRevision/limitations görünür; revizyon bayatlığı AI yorumunu
      reddeder; sağlayıcı hatasında deterministik açıklamaya dönüş; AI
      ölçülen hiçbir gerçeği değiştiremez; öneri yalnız ÖNERİ/PROPOSED.
      Hermetik fixture + atlanan gerçek-provider koşumu yeterlidir; gerçek
      API anahtarı ve ücretli çağrı YOKTUR.
      — kanıt: `9237045`; hermetik fixture provider determinizmi, bayat
      revizyon reddi, fail-closed yapılandırma ve hata-geri-dönüşü
      `ai-guard` nöbetçileriyle; sunucu bağlantısı `f9c27e3` (explain
      endpoint, sağlayıcı yalnız `KOKPIT_AI_EXPLAIN=fixture` opt-in'iyle).
- [x] **5.2.4 — Uyum kuyruğu kullanıcı-öncelikli mimari:** sade bulgu adı →
      etkilenen kayıt sayısı → neden önemli → önerilen eylem → ciddiyet;
      "Teknik kanıt" açılır bölümü; kural+kapsam gruplaması (ölçülen sayı
      korunur) ve tekil satıra iniş; near-miss/roadmapBox/handoff kodları
      ilk katmanda kullanıcı diline çevrilir.
      — kanıt: `a5d47e8`+`c9fb97e`+`1d35c4a`+`a9d605d`;
      `e2e/dilim-5-2-explainable-ui.spec.ts` 11/11 (grup sayı nöbetçisi,
      disclosure, açıklama kartı, AI katmanı, TR/EN, 1440/1024/768, klavye).
- [x] **5.2.5 — Delta ve zaman davranışı:** ölçülemeyen deltada neden +
      eksik veri + güvenli eylem (boş beyaz alan yok); `stale-receipt` →
      Yeniden indeksle; `no-local-checkout` → yerel çalışma kopyası bağlama
      (yeniden indeksleme olarak yanlış sunulmaz); görünüm değişiminde
      ilgisiz denetçi sıfırlanır; zaman görünümünde "Dilim 5" ve "Dilim 5.2"
      ayrı fazlar; "kabul açık" ≠ "motor yapılmadı"; parser kimlik
      nöbetçisi.
      — kanıt: `76ddfc5`+`8cc0d49`+`bcb5e7f`; delta motorunda dürüstlük
      düzeltmesi (ne eşlemesi ne bildirilen yolu olan madde artık
      `unmeasurable/no-mapping`); `e2e/dilim-5-2-delta-timeline.spec.ts`
      6/6 (S3–S5 maskesiz gerçek-sunucu: plan başlıkları, plan-slice
      açıklaması + çift yönlü denetçi sıfırlama, measured kart ve 5.2
      no-mapping sınırı).
- [ ] **5.2.6 — Gerçek korpus ölçümü ve kabul:** MethodLogos korpusunda
      salt-okunur sertleştirilmiş koşum; kapsam sayaçları + kırpma nedenleri
      + ham/filtrelenmiş aday + red nedeni dağılımı raporlanır; gerçek aday
      insan doğrulamasına sunulur. **Kapanış kuralı:** teknik sertlik +
      hermetik testler → `TECHNICALLY_HARDENED`; doğrulanmış gerçek
      karar/otorite çifti → `REAL_CORPUS_ACCEPTED`; gerçek aday yoksa
      `REAL_CORPUS_ACCEPTANCE_OPEN` (teknik başarısızlık DEĞİLDİR).
      — **Durum (2026-09-01):** `TECHNICALLY_HARDENED` +
      `REAL_CORPUS_ACCEPTANCE_OPEN`. Kaynak commit'i, kaynak/motor hashleri,
      ölçüm zamanı ve sabit reportId taşıyan kalıcı makbuzda 1953 çift
      üzerinde 0 ham/korunan aday ve 0 kırpma ölçüldü; aday uydurulmadı.
      Bağımsız denetçi ilk turda plan-defteri kapanışının
      kendi nöbetçisini kırmasını engelleyici bulgu olarak raporladı;
      5.2.6 kutusu bu nedenle ve gerçek-korpus kabulü insan doğrulamasına
      bağlı olduğu için AÇIK bırakıldı — kutu yalnız bir insanın
      doğrulanmış karar/otorite çiftini onaylamasıyla kapanır. İnsan
      gözcüsü için not: defterdeki D1 "Yıl aralığı politikası" kartı
      (bayat-bilgi düzeltmesi) yarı-otomatik sezgiselin kasıtlı olarak
      yakalayamadığı anlam-düzeyi bir düzeltmedir; makine kanıtı DEĞİLDİR
      ve tek başına kabul sayılmaz.
      — **2026-09-01 eksik-kapatma kanıtı:** Faz denetçisi gerçek
      `ExplanationEnvelope plan-slice` zarfını ve açık kabul sınırını gösterir;
      görünüm-denetçi sahipliği iki yönde sıfırlanır; korpus CLI kalıcı
      revision/hash makbuzu üretir; UI-SPEC v1.2 otoritesi DESIGN/PLAN/
      önizlemeyle uzlaştırıldı. Node 20 typecheck, 33 dosyada 405 Vitest
      (1 opt-in skipped), Playwright 51 passed (2 opt-in gerçek GitHub turu
      skipped), önizleme senkronu, `git diff --check` ve üretim bağımlılığı
      auditi (0 açık) yeşildir.

- **Kabul:** Teknik açıklama ve karar-bütünlüğü kapsamı
  `TECHNICALLY_HARDENED` durumundadır; doğrulanmış gerçek karar/otorite çifti
  bulunmadığı sürece 5.2.6 `REAL_CORPUS_ACCEPTANCE_OPEN` kalır ve yalnız insan
  doğrulamasıyla `REAL_CORPUS_ACCEPTED` olabilir.

## Dilim 6 · Özel İnceleme Yayını

> **Sözleşme (Patron onayı 2026-09-01):** İlk bulut yayını kamuya açık SaaS
> değildir. Arayüz + API aynı Node servisinde, Basic erişim kapısı arkasında ve
> GitHub-only çalışır. Yerel checkout yolları buluta gönderilmez; kaynak ağacı
> statik olarak yayımlanmaz. Otorite: DESIGN D5.5–D5.9 + UI-SPEC §12.9–§12.10.

- [x] **6.0 — Üretim çalıştırma zinciri:** Node 20 engine sözleşmesi;
      esbuild `dist/server.js`; ayrı `start:prod`; Docker çok-aşamalı image;
      Railway Docker/health/restart tanımı; `dependency-cruiser` gerçek runtime
      bağımlılığına taşındı.
- [x] **6.1 — Bulut güvenlik ve veri sınırı:** zorunlu HTTPS public origin,
      trusted-host allowlist, same-origin mutasyon koruması, en az 24 karakter
      Basic erişim parolası, kimliksiz health; health yanıtında yerel dosya yolu
      yok; cloud modunda yerel repo uçları 403, yerel kayıtlar süzülür ve yalnız
      ürün HTML'i + derlenmiş UI asset'leri statik servis edilir.
- [x] **6.2 — Görünür cloud davranışı ve nöbetçiler:** UI health modunu okur;
      cloud bağlantı diyaloğunda yalnız GitHub seçeneği ve yerel yolların neden
      kullanılamadığı görünür. Runtime config/registry nöbetçileri + gerçek
      `dist/server.js` smoke koşumu; anonim 401, kimlikli 200, kaynak 404,
      yerel-route 403 ve yabancı-origin 403 doğrulanır.
- [x] **6.3 — Railway staging canlı kabulü:** feature push → temiz release
      worktree'sinde no-ff main merge → origin/main push → Railway `/data`
      volume + secrets + generated domain → canlı health/auth/GitHub-only UI
      kabulü. Bu kutu ancak gerçek Railway URL'si ve canlı HTTP kanıtıyla kapanır.
      **2026-09-02 canlı kanıtı:**
      `https://kokpitpro-production.up.railway.app` üzerinde kimliksiz ürün
      yüzeyi `401 + Basic challenge`, kimlikli yüzey ve `/api/health` `200`,
      kaynak yolları `404`, yerel-repo ve yabancı-origin mutasyonları `403`
      verdi. `gyildiz21/KokpitPro` özel reposu GitHub App ile
      `Doğrula → İndeksle → Hazır` turunu tamamladı; `github-app` kimlik modu,
      `main` dalı ve commit makbuzu yeniden deploy sonrasında `/data` üzerinden
      korundu. Railway volume ilk-bağlantı sahipliği `99425e5`, dürüst bulut
      ilk-açılış durumu `3d1d3b6` ile nöbetçi test eşliğinde düzeltildi.
      Windows checkout'unda container giriş betiğinin CRLF'e dönme riski
      `.gitattributes` ve bayt-seviyesi nöbetçiyle `ae1dc90` commitinde
      kapatıldı. Final image'ın yeniden dağıtımı `9389065e` kimliğiyle
      `SUCCESS`; etkin Railway servis manifestinde healthcheck yolu
      `/api/health` olarak doğrulandı ve final `main` makbuzu yeniden deploy
      sonrasında korundu.
      `railway.json` 2026-12-01 kaldırma takviminden önce kod-tabanlı
      yapılandırmaya geçirilecek; Railway CLI 5 ikilisi bu Windows makinesinde
      Uygulama Denetimi tarafından engellendiği için doğrulanamayan geçiş bu
      kapanışa dahil edilmedi.

- **Kabul:** staging URL'sinde kimliksiz ürün yüzeyi kapalı; yetkili kullanıcı
  GitHub reposunu `Doğrula → İndeksle → Hazır` akışından geçirebilir; kalıcı
  kayıt yeniden deploy sonrası korunur. Kamuya açık çok-kullanıcılı üretim bu
  dilimin kapsamı değildir.

## Aşama 1A · Yönetim özeti ve harita önbelleği

- [x] 2026-12-12 · Portföy açılışı ve seçili belgelerin yenilenmesi harita taramasından ayrıldı.
  Durum tablosundaki açık kabul satırı, tarihli kayıtlardaki açık iş sırası ve kaynak erişimi
  için regresyon testleri eklendi. Tarama sırasında revizyon değişirse sonuç önbelleğe girmez;
  eşzamanlı soğuk taramalar tek uçuşta (singleflight) birleştirilir.
  Kanıtlar `kokpit/brief/__tests__/brief.test.ts`, `kokpit/importgraph/__tests__/cache.test.ts`
  ve `e2e/stage-1a-portfolio.spec.ts`. Yerel belge bilgisi test veya yayın kabulü sayılmaz.

## Aşama 1B · Çalışma alanı görev özeti ve anlaşılır dosya kartları

- [x] 2026-12-13 · Görev özeti varsayılan giriş. İş sırası, dosya önerileri, kanıt ve sahiplik belgesi üç sütunda. Devir talebi yalnız kopyalanabilir taslak. Harita ayrı süreçte, istek üzerine hesaplanır. 500 ve üzeri JS/TS dosyalı saf JS/TS depolarda Git kapsamı ve TypeScript sözdizimi kullanılır.

- [x] 2026-12-12 · Çalışma alanına `Görev özeti` sekmesi, deterministik sade dil dosya
  açıklayıcısı (`/api/projects/:id/workspace`, `/api/projects/:id/explain`), salt-okunur
  `.agents/dosya-sahipligi.md` okuyucusu ve anında ekran geçişli yükleme durumu eklendi.
  Üretim derlemesi (`scripts/build.mjs`) ve tek tık Windows başlatıcıları (`KokpitPro.cmd`,
  `KokpitPro-Durdur.cmd`, `scripts/windows/`) hazırlandı.
  Kanıtlar `kokpit/workspace/__tests__/workspace.test.ts`, `kokpit/ui-preview.test.ts` ve
  `kokpit/server.test.ts`. Canlı ajan koordinasyonu ve görev kilidi Aşama 2 kapsamındadır.
- [x] 2026-12-13 · Windows ve Linux giriş yolları, başlatıcının süreç kimliği,
  sahiplik tablosunun dosya sütunu ve güncelliğini kaybetmiş kaynak kartları için
  regresyon kontrolleri eklendi. Örnek sahiplik satırları görev olarak gösterilmez.

## Sabit kurallar (bu projede de geçerli)

1. Sahte kapı yok: capability yoksa yüzey çizilmez.
2. Her davranış değişikliği nöbetçi testle gelir.
3. Defter güncel tutulur: her dilimin kapanışı tarih+kanıtla buraya yazılır.
