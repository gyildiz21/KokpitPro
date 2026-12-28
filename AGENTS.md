# AGENTS.md — AI-ajan oturumları için giriş dosyası

Bu depoda çalışan her AI-ajan bu dosyayı okuyarak başlar.

## Otorite sırası

Çelişki hâlinde üstteki kazanır:

1. `UI-SPEC.md`
2. `DESIGN.md`
3. `PLAN.md`

## Kritik kurallar

- **Sahte-kapı yasağı:** Testleri geçmek için sahte/stub implementasyon yazmak yasak.
- **Hex-in-component yasağı:** Bileşen içine hex renk kodu yazılmaz; yalnızca `--st-*` tasarım belirteçleri kullanılır.
- **Kişisel bilgi:** Ad/e-posta gibi kişisel veriler kod ağacına girmez.
- **Nöbetçi test:** Her davranış değişikliği eşlik eden regresyon testiyle gelir; ölçütü ve koşu düzeni aşağıdaki "Test disiplini" kararıdır.
- **Ölçmeden düzeltme yok:** Önce ölç/profille, sonra optimize et.
- **Defter-kod senkronu:** Kapanan her dilimin `PLAN.md` satırı aynı oturumda güncellenir.

## Test disiplini: PATRON KARARI (29 Aralık 2026, kesin emir)

Patron'un sözü: "hiçbir gereksiz test ekleme. Ayrıca testleri tek tek gönderme
toplu olarak ilerlet. Bu kesin emirdir." Bütün depolarda Claude, Codex,
Antigravity ve onların alt ajanları için bağlayıcıdır. Yalnız Patron değiştirir.

- **Gereksiz test eklenmez.** Yeni test yalnız düzeltilen gerçek bir kusuru ya da
  yanlış işlem, veri kaybı, yetki ve ücret riskini koruyorsa yazılır. Var olan
  testi güncellemek yetiyorsa yenisi açılmaz. Aynı davranış iki kez sınanmaz;
  çok girdili karar tek tablolu testte toplanır.
- **Testler toplu koşulur.** Önce işin bütün kodu biter; sonra ilgili testler, tip
  denetimi ve lint tek turda koşulur. Kırmızılar birlikte toplanır, birlikte
  düzeltilir. Adım ya da madde başına ayrı tur açılmaz.
- **Pahalı koşular son kodda birer kez yapılır:** tam test turu, mutasyon, tarayıcı
  kabulü. Yalnız kod değiştiyse ya da koşu geçersizse yinelenir.
- **Kalite kapısı kalkmaz.** Merge ve yayın öncesi zorunlu kapılar, CI, inceleme ve
  güvenlik denetimleri aynen sürer. Koşulmayan test koşulmuş gibi yazılmaz;
  kırmızı test silinerek ya da gevşetilerek geçilmez.
- **Çelişkide bu karar geçerlidir.** Test sayısı şart koşan ("her servise en az
  1 pozitif + 1 negatif" gibi) ya da adım başına ayrı koşu isteyen eski kuralların
  yerine geçer. Alt ajana verilen her görev tanımına bu kural yazılır.

## Araştırma dayanağı

Mevcut ürün başlangıcının ardından kanıt doğruluğu, AI mimarisi, belge
işleme, model maliyeti, benchmark, güvenlik, yönetişim veya teknoloji aktarımı
kararı gerekiyorsa `KOKPIT_RESEARCH_ROOT` ile sağlanan yetkili araştırma
çalışma alanında önce dizini aç. Yerelde `RESEARCH_INDEX.md`, onaylı paylaşım
kopyasında `00_COORDINATION/RESEARCH_INDEX.md` kullan. Yalnız ilgili görev,
ara kayıt veya rapor bölümünü oku. Rutin hata ve küçük değişiklikte bu adımı
atla. Kök erişilemiyorsa devirde kaydet ve kanıt gerektiren kararı açık tut.

Ajan geliştirme verimliliği, güvenlik ve yönetişim, güvence standartları,
benchmark ve modele bağlı maliyet başlıklarını görevle eşleştir. Araştırma
danışma kaynağıdır. `UI-SPEC.md`, `DESIGN.md`, `PLAN.md`, güvenlik kuralları,
test kapıları ve onaylanmış kararlar bağlayıcıdır. Önemli bulguyu yalnız onaylı
özel devir kanalıyla ilet. Özel araştırma bilgilerini açık depoya taşıma.

## Komutlar

```bash
npm run dev        # geliştirme sunucusu (tsx watch)
npm run typecheck  # tsc --noEmit
npm run test       # vitest run
```

Commit öncesi kapı: `npm run typecheck && npm run test` yeşil olmalı.

## Node sürümü

Node **20** gerekir (`.nvmrc`). Dikkat: WSL kabuğunda Node yoktur — koşumları (`dev`/`test`/`typecheck`) **Windows terminalinden** çalıştır.
