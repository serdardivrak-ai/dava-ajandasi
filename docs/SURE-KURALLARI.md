# Süre kuralları — adli tatil ve tatil günleri

Bu belge `calcDeadline` için **bağlayıcı şartnamedir**. Kanun metinleri 28.11.2026'da mevzuat bilgi sisteminin
konsolide metninden okunmuş, içtihat De Jure arşivinden alınmıştır (bağlayıcı olan Resmî Gazete'dir).
Kodda her kuralın yanına buradaki kaynak yorum olarak yazılır. Burada olmayan bir kural **uydurulmaz**.

## 0. Temel ilke: en erken tarih

Bir süre hakkında makul iki okuma varsa ajanda **son gün olarak daha erken tarihi** gösterir, daha geç tarihi
savunan görüşü notta yazar. Gerekçe: erken işlem hiçbir zaman hak kaybettirmez, geç işlem kaybettirebilir.
Adli tatil uzaması uygulanan her süre kaydında uzamasız tarih de saklanır (`rawEnd`) ve kartta
"Uzamasız son gün: …" olarak gösterilir; bu tarihe de 2 gün önceden ihtiyat bildirimi kurulur.

## 1. Süre rejimleri (Süre hesaplama formundaki "Usul" seçimi bunlarla değişir)

| Kod | Ekranda | Son gün 20 Temmuz–31 Ağustos arasına düşerse | Dayanak |
|---|---|---|---|
| `HMK` | Hukuk (adli tatile tabi) | Adli tatilin bittiği günden itibaren **1 hafta** uzar → **7 Eylül** (bkz. 2.1) | HMK m.102, m.104 |
| `HMK_103` | Hukuk – adli tatilde görülen iş | Uzamaz | HMK m.103 |
| `ICRA_MAH` | İcra mahkemesi (şikâyet, itiraz, istinaf/temyiz) | Uzamaz | İİK m.18/1 + HMK m.103/1-h |
| `ICRA_DAIRE` | İcra dairesi süresi (ödeme emrine itiraz vb.) | Uzamaz (İİK'da adli tatil yok) | İİK m.19 |
| `IS_ISCI` | İş davası – işçinin açtığı | Uzamaz | HMK m.103/1-ç |
| `CMK` | Ceza (tutuklu/tutuksuz fark etmez) | Tatilin bittiği günden itibaren **3 gün** uzar → **3 Eylül** | CMK m.331/4 |
| `IYUK` | İdari yargı (idare, vergi, BİM, Danıştay) | Ara vermenin sona erdiği günü izleyen tarihten itibaren **7 gün** → **7 Eylül** | İYUK m.8/3, m.61 |
| `MADDI` | Hak düşürücü / zamanaşımı / özel kanun süresi | Uzamaz | bkz. 2.6 |
| `YOK` | Adli tatil uygulanmaz (diğer) | Uzamaz | — |

Uzamadan sonra (veya uzama yoksa ham son günde) son gün hafta sonu ya da resmî tatile denk gelirse
izleyen ilk iş gününe kayar (HMK m.93, CMK m.39/4, İYUK m.8/2, İİK m.19/3).

**Varsayılan rejim** dava türünden önerilir, kullanıcı değiştirebilir:
ceza mahkemesi → `CMK`; "İcra Hukuk" → `ICRA_MAH`; idare/vergi mahkemesi, BİM, Danıştay → `IYUK`;
"İş Mahkemesi" → seçim zorunlu (`HMK` işverenin açtığı dava, `IS_ISCI` işçinin açtığı dava; seçilmezse `IS_ISCI`, çünkü erken tarih verir);
diğer hukuk → `HMK`. "İcra Ceza" → `YOK` + not "İcra ceza mahkemesi süreleri için adli tatil uygulamasını kontrol edin".

`HMK_103` seçilirse alt sebep listesi gösterilir (HMK m.103/1 bentleri, birebir):
a) ihtiyati tedbir, ihtiyati haciz, delil tespiti gibi geçici hukuki koruma; deniz raporu, dispeççi atanması ve bunlara itiraz,
b) her çeşit nafaka; soybağı, velayet, vesayet, c) nüfus kaydının düzeltilmesi, ç) işçilerin açtığı iş davaları,
d) ticari defter kaybı ve kıymetli evrak iptali, e) iflas, konkordato, sermaye şirketi/kooperatif uzlaşma yoluyla yeniden yapılandırma,
f) adli tatilde yapılmasına karar verilen keşif, g) tahkime ilişkin mahkeme görevindeki dava ve işler, ğ) çekişmesiz yargı,
h) kanunda ivedi sayılan veya mahkemece ivedi görülmesine karar verilen dava ve işler.

`IYUK` için iki ek onay kutusu: **"Tek mahkemeli yer (ara verme yok)"** — İYUK m.61/1: bölge idare mahkemesinin bulunduğu
il merkezi dışında tek idare veya tek vergi mahkemesi bulunan yerler ara vermeden yararlanamaz → uzamaz.
**"İvedi yargılama (İYUK m.20/A) / nöbetçi mahkeme işi (m.62)"** → uzamaz ve not: "Bu işlerde 8/3 uzamasının uygulanıp uygulanmadığı
kanunda açık değil; erken tarih gösterildi."

Vergi uyuşmazlıklarında 5604 sayılı Kanun'un mali tatili (1–20 Temmuz) bu adımın kapsamı dışındadır: `IYUK` seçildiğinde ve
dava vergi mahkemesindeyse sarı not: "Mali tatil (5604 s.K.) hesaba katılmadı, kontrol edin."

## 2. Kural ayrıntıları ve içtihat

### 2.1 HMK m.104 — 7 Eylül mü 8 Eylül mü? (BELİRSİZ, avukat teyidi gerekir)
Metin: "Adli tatile tabi olan dava ve işlerde, bu Kanunun tayin ettiği sürelerin bitmesi tatil zamanına rastlarsa, bu süreler
ayrıca bir karara gerek olmaksızın adli tatilin bittiği günden itibaren bir hafta uzatılmış sayılır." (HMK m.104)
- Yargıtay HGK 29.11.2017, E. 2017/20-2873, K. 2017/1449: bir haftalık süre 1 Eylül'den başlatılır, HMK m.92/2 gereği
  karşılık gelen günde biter → **8 Eylül**. 2. HD bu kararı izliyor (ör. 2. HD 2022/11190 E., 2023/2418 K.).
- Bazı BAM kararlarında **7 Eylül** kabul edilmiştir (ör. Yargıtay 10. HD 2024/4754 E., 2024/6038 K. içinde aktarılan BAM gerekçesi).
- **Uygulama:** ajanda 0. ilke gereği **7 Eylül**'ü gösterir; nota "HGK 2017/1449 K. sayılı kararına göre süre 8 Eylül'de biter;
  ajanda erken tarihi gösteriyor." yazılır.

### 2.2 HMK m.103 — adli tatilde görülen işlerde uzama yok
Uzama yalnız "adli tatile tabi olan" işlerdedir (HMK m.104). İşverenin açtığı iş davası adli tatile tabidir, işçinin açtığı değildir:
Yargıtay 9. HD 05.02.2026, E. 2025/9815, K. 2026/922; 9. HD 2020/1632 E., 2020/17214 K.

### 2.3 İcra mahkemesi işleri — uzama yok
İİK m.18/1: "İcra mahkemesine arzedilen hususlar ivedi işlerden sayılır". HMK m.103/1-h ile birlikte adli tatilde görülür;
"sürenin bitmesi adli tatile rastlarsa, süre, adli tatil içindeki bu son günün tatil saatinde biter": Yargıtay 12. HD 08.11.2024,
E. 2024/6787, K. 2024/9438. Aynı yönde 8. HD 2017/15862 E., 2020/3297 K.; 6. HD 2022/4738 E., 2023/4233 K.
İcra kaynaklı olsa da genel mahkemede görülen davalar (itirazın iptali, menfi tespit, istirdat) `HMK` rejimindedir.

### 2.4 İcra dairesi süreleri — adli tatil yok
İİK m.19: gün sürelerinde ilk gün sayılmaz; hafta süresi son haftada karşılık gelen günde biter (7499 s.K. ile eklenen cümle);
son gün resmî tatile rastlarsa tatili takip eden günde biter. İİK'da icra dairesi süreleri için adli tatil hükmü yoktur.

### 2.5 CMK m.331/4 — 3 gün, tutuklu işler dahil
Metin: "Adlî tatile rastlayan süreler işlemez. Bu süreler tatilin bittiği günden itibaren üç gün uzatılmış sayılır."
- **Tutuklu işler de kapsamdadır.** Yargıtay CGK 10.06.2021, E. 2019/16-292, K. 2021/275 (ve aynı gün E. 2018/16-566, K. 2021/274);
  CGK 27.12.2022, E. 2021/319, K. 2022/846: kuralın tutuklu işler için istisnası yoktur.
  → Ceza süresinde "adli tatilde görülen iş" seçeneği **gösterilmez**. (PR #5'teki onay kutusu CMK'da uzamayı kaldırıyor; bu yanlıştır, kaldırılacak.)
- Uygulama biçimi: son gün tatile düşerse 31 Ağustos'tan itibaren 3 gün → 3 Eylül. Örnek: tebliğ 23.07.2025, son gün 3 Eylül;
  11.09.2025'teki temyiz süre aşımı: Yargıtay 10. CD 12.03.2026, E. 2025/8337, K. 2026/3126.
- **Belirsiz nokta (avukat teyidi gerekir):** tebliğ adli tatil içinde yapılmış ve süre 3 Eylül'den sonra bitiyorsa (ör. 25 Ağustos'ta
  tebliğ edilen 15 günlük süre), 14.02.1934 tarihli 47/1 sayılı İçtihadı Birleştirme Kararına dayanan "süre tatil bitiminden başlar"
  görüşü (Yargıtay 17. CD 2019/404 E., 2019/4331 K.) daha geç bir tarih verir. Ajanda 0. ilke gereği erken tarihi (normal hesap)
  gösterir ve bu görüşü nota yazar.

### 2.6 HMK dışı süreler — uzama yok
HMK m.104 yalnız "bu Kanunun tayin ettiği" usul sürelerine uygulanır; maddi hukuktaki hak düşürücü süreler, zamanaşımı ve özel
kanunlarla belirlenen dava açma süreleri uzamaz: Yargıtay 11. HD 18.09.2024, E. 2023/4816, K. 2024/6546 (YİDK kararına karşı 2 aylık süre);
23. HD 2016/607 E., 2018/4866 K. Rejim `MADDI`.

### 2.7 İYUK m.8/3 — 7 Eylül
Metin: "Bu Kanunda yazılı sürelerin bitmesi çalışmaya ara verme zamanına rastlarsa bu süreler, ara vermenin sona erdiği günü
izleyen tarihten itibaren yedi gün uzamış sayılır." Danıştay 7. D 2018/4297 E., 2021/4450 K.: son gün 07.09.2017.
Danıştay 5. D 2022/3265 E., 2022/884 K.: 2019'da 7 Eylül cumartesi olduğundan 09.09.2019. Dava açma süreleri de uzar:
Danıştay İBK 24.06.1966, E. 1965/22, K. 1966/3. Hesap: 1 Eylül + 6 gün = 7 Eylül, sonra tatil kaydırması.

### 2.8 Sıralama kuralı
Önce ham son gün hesaplanır. Ham son gün 20 Temmuz–31 Ağustos içindeyse rejim kuralı uygulanır, ardından tatil kaydırması yapılır.
Ham son gün tatilden hemen önce hafta sonuna düşüp kaydırma sonucu 20 Temmuz veya sonrasına geçerse **uzama uygulanmaz**
(0. ilke: erken tarih) ve not yazılır: "Son gün kaydırma ile adli tatile girdi; uzama uygulanmadı, kontrol edin."

### 2.9 Arife (yarım gün)
2429 s.K. m.2/B: Ramazan Bayramı ve Kurban Bayramı "Arefe günü saat 13.00'ten itibaren" başlar; m.1: Cumhuriyet Bayramı 28 Ekim 13.00'te başlar.
HMK m.92: süre son günün "tatil saatinde" biter; HMK m.445/4: "Elektronik ortamda yapılan işlemlerde süre gün sonunda biter."
Ceza için elektronik kanun yolu başvurusu saat 24.00'e kadar yapılabilir (Yargıtay 1. CD 2021/8849 E., 2021/9278 K.).
- **Uygulama:** son gün arife ise tarih **arife günü** kalır (kaydırılmaz). Not: "Arife: fiziki işlem saat 13.00'e kadar;
  UYAP'tan gün sonuna kadar." Arifenin tatil sayılıp sürenin bayram sonrasına kaydığını kabul eden görüşe dayanılmaz (0. ilke).

## 3. Kabul testleri (tests/kabul-testi.mjs'e eklenecek; tarihler bağımsız hesaplayıcıyla karşılaştırıldı)

| Rejim | Başlangıç (tebliğ) | Süre | Beklenen son gün |
|---|---|---|---|
| HMK | 2026-07-15 | 2 hafta | 2026-09-07 (+ not: HGK'ya göre 8 Eylül), rawEnd 2026-07-29 |
| HMK_103 | 2026-07-20 | 2 hafta | 2026-08-03 |
| ICRA_MAH | 2026-07-20 | 10 gün | 2026-07-30 |
| IS_ISCI | 2026-07-15 | 2 hafta | 2026-07-29 |
| CMK | 2026-07-25 | 15 gün | 2026-09-03 |
| CMK (tutuklu) | 2026-07-25 | 15 gün | 2026-09-03 (tutukluluk sonucu değiştirmez) |
| IYUK | 2026-08-01 | 30 gün | 2026-09-07 |
| IYUK + tek mahkemeli yer | 2026-08-01 | 30 gün | 2026-08-31 |
| IYUK | 2019-05-21 (Danıştay 5. D örneği; tablo dışı yıl, kırmızı uyarı da beklenir) | 60 gün | 2019-09-09 |
| MADDI | 2026-06-30 | 2 ay | 2026-08-31 |
| ICRA_DAIRE | 2026-07-24 | 7 gün | 2026-07-31 |
| Sıralama (2.8) | 2026-07-04 | 2 hafta (HMK) | 2026-07-20, uzama yok, not var |
| Arife | 2027-02-22 | 2 hafta (HMK) | 2027-03-08, arife notu |

Her uzamalı kayıtta `rawEnd` dolu ve kartta "Uzamasız son gün" görünür; bildirim listesinde rawEnd için de kayıt vardır.
