# DMLogger – tr

## 1.7.2

- Noel stili: Noel Baba artık düzenleme kutusunun kenarında kesilmiyor. Kutu ne kadar geniş olursa olsun baştan sona akıcı şekilde uçuyor ve kenara varmadan yavaşça kayboluyor.
- Noel stili: silinen mesajlar için yeni etiket. Kar kenarın üstünde duruyor ve yazıyı kapatmıyor, köşede bir Noel Baba şapkası asılı ve sallanma daha yumuşak.

## 1.7.1

- Discord Phoenix: Sunbird 0.8.7'ye ve Sunbird eklentilerini yeni bir klasörde (Discord-PhoenixData\sunbird) tutan yeni Discord sürümlerine hazır. Yükleyici bu klasörü bulur, DMLogger'ı oraya kurar, günlüğünü ve ayarlarını taşır; Discord'un kenara ayırdığı klasörlerden de.
- Kaldırma işlemi DMLogger'ı kenara ayrılan klasörlerden de siler, böylece Sunbird onu geri getirmez.

## 1.7.0

- Yeni stil: 🎄 Yılbaşı. Düzenleme kutularına yağan kar, ışıklar, şeker bastonu kenar ve kar yığınları; silinen mesajın etiketine kar başlığı ve Noel Baba geldi. Animasyonlar «Çılgın» iken ışıklar koşar, etiket sallanır ve kızak kutunun içinden uçar. Eklenti ayarlarında Tema altından seçilir; animasyonlar kapalıyken her şey durur.
- Discord Phoenix bu stilin renklerini aldı.
- Sistemde hareketi azaltma açıksa artık hiçbir stil hareket etmez.

## 1.6.3

- Vencord: DMLogger panelindeki düzenleme metni yeniden okunuyor – yeni Discord bu pencerede metin rengi vermiyor, metin siyah çıkıyordu. Panel ve düzenleme kutusu artık Discord'un metin rengini (yeni adıyla da) ve açık bir yedek rengi kullanıyor.

## 1.6.2

- Discord Phoenix: düzenleme kutusu Vencord'a daha yakın – solda bir çubuk, metin normal renginde, sadece değişen kelimeler öne çıkar: arka planlı bir kutuda kalın. (Phoenix bir satırın tamamını tek renge boyar, tek kelimeye ayrı renk verilemez.)
- Site: stil önizlemesi seçeneklerin yanında ve kaydırırken görünür kalır; tıklayınca hemen değişir.

## 1.6.1

- Discord Phoenix: Phoenix renkli kod blokları çizemediği için mesajın altındaki düzenleme kutusu artık temanın renklerinde satırlar (ÖNCE silinen rengiyle, SONRA eklenen rengiyle, değişen kelimeler kutu içinde). Kayıt avatarlı sohbet listesiyle açılır; bir sohbet, Tümü / Silinen / Düzenlenen filtresiyle mesajlarını gösterir. Sunucuya sağ tık → DMLogger → Bu sunucuyu kaydet, Vencord'daki gibi. Kayıt, ayarlar ve önizleme 12 dilde. ID yerine sunucu adları.

## 1.6.0

- Discord Phoenix: DMLogger artık bir Sunbird wasm eklentisi. Kayıt artık avatarlar, renkli SİLİNDİ / DÜZENLENDİ rozetleri, kırmızı silinen ve yeşil eklenen kelimeler, resimleriyle sohbetler, filtreler ve arama içeren gerçek bir sayfa. Düzenlenmiş bir mesajın altında Vencord'daki kutu: "Düzenleme n · tarih", ÖNCE ve SONRA, değişiklikler işaretli, temanın renklerinde. Yeni düğme simgesi, Vencord'daki. Kayıt ve ayarlar kalır; Sunbird eklentiyi kendisi günceller.

## 1.5.7

- Sunbird 0.8.2 için düzeltme: normal Discord kurulumunun Phoenix'i için eklentilerini yeni bir klasörde (Discord\phoenix\sunbird) tutuyor ve eskisini geride bırakıyor. Yükleyici artık Sunbird'ün gerçekten kullandığı klasörü buluyor, DMLogger'ı oraya kuruyor ve Phoenix günlüğünü ve ayarlarını eski klasörden taşıyor.

## 1.5.6

- Düzeltme: Kurulum artık Sunbird onu DiscordDevelopment.exe olarak çalıştırdığında Discord Phoenix'i de kapatıyor; böylece güncelleme Phoenix'e ulaşır ve Discord Sunbird eklentileriyle geri gelir.

## 1.5.5

- Kurulumda "Her şeyi güncelle" var: DMLogger'ın nerede (Vencord'lu Discord, Sunbird'lü Discord Phoenix) ve hangi sürümde kurulu olduğunu gösterir ve hepsini tek seferde günceller. Kurulumun kendisi eskiyse önce kendini günceller, yenisi gerisini kendi yapar.

## 1.5.4

- Discord Phoenix: silinen mesajlar Discord yeniden başlatıldıktan sonra da sohbette kalır, Vencord'daki gibi – DMLogger onları Phoenix'in yüklediği geçmişe geri ekler. Normal Discord'u kullanırken silinen mesajlar da geri gelir.
- Günlük Vencord panelinine daha çok benziyor: sayaçlı filtreler, sohbetlerin düğme olarak, SİLİNDİ / DÜZENLENDİ ve ÖNCE / SONRA ile güne göre gruplanmış kayıtlar. Kurulumu bir kez daha çalıştır (Discord Phoenix'i seç): bu sürüm bir Sunbird izni daha istiyor ve Sunbird üzerinden güncelleme bunu kendisi eklemiyor.

## 1.5.3

- Discord Phoenix artık Vencord eklentisi gibi görünüyor: aynı 6 tema (DMLogger satırlarının renkleri olarak), silinen mesajlar renkli etiket, renkli metin, üstü çizili veya soluk, düzenlemeler mesajın altında kutu, metinde işaretli değişiklikler, kompakt ya da sadece eski metin, ve etiketler 12 dilde. Günlük filtreli bir sayfa (tümü, silinen, düzenlenen), /dmlog <metin> içinde arar. Gruplar ve sunucular Vencord'daki kurallara uyar. Kurulum normal Discord'daki görünüm ayarlarını da taşır.

## 1.5.2

- Discord Phoenix: artık varsayılan olarak kendi mesajların da günlüğe kaydediliyor, normal Discord'daki gibi. Günlük düğmesi Sustur'un yanı yerine mesaj kutusunda, emoji düğmesinin solunda. Boş günlük, normal Discord'daki günlüğün nasıl taşınacağını söyler.

## 1.5.1

- Discord Phoenix için kurulum artık normal Discord'daki günlüğünü taşıyor: orada yakalanan silinmiş ve düzenlenmiş mesajlar Phoenix'teki günlükte görünür, düzenlenen mesajlar Phoenix'te de eski metnini gösterir. Kurulumu yeniden çalıştırmak yalnızca yenileri ekler.

## 1.5.0

- 🔥 Discord Phoenix: DMLogger artık Discord'un yeni uygulamasında da Sunbird ile çalışıyor. Silinen mesajlar kırmızı "silindi" satırıyla sohbette kalır, düzenlenenlerin altında eski metin görünür ve Sustur'un yanındaki düğme günlüğü açar. Varsayılan olarak DM'ler ve gruplar.
- Kurulum hangi Discord olduğunu sorar: normal olan (Vencord), Discord Phoenix (Sunbird) ya da ikisi. Yeni sürümleri Sunbird kendisi indirir.
- Yeni indirme: dmlogger-sunbird.zip – yalnızca Phoenix eklentisi, Sunbird'e elle eklemek için (Ayarlar → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 tema: Discord, Siber (neon, glitch), Anime UwU (pastel, ışıltı), Terminal, Vaporwave ve Minimal – panel de temaya uyar.
- ✏ Düzenlemeler için 4 görünüm: mesajın altında kutu, mesajın içinde (değişiklikler işaretli), kompakt etiket ya da yalnızca eski metin.
- 🗑 Silinenler için 4 stil: kırmızı etiket, kırmızı metin, üstü çizili ya da soluk.
- ✨ Animasyonlar: kapalı, hafif ya da çılgın (her temanın kendine özgü). Hepsi eklenti ayarlarında, canlı önizlemeyle.

## 1.3.3

- Düzeltme: 1.3.0'dan beri Discord açılışta donabiliyordu (pencere görünüyor ama hiçbir şeye tıklanamıyordu). Başına geldiyse yükleyiciyi bir kez açıp Onar'a tıkla.

## 1.3.2

- Güncelleme penceresi yenilikleri Discord'unun dilinde gösterir.
- Discord içinden güncelleme git olmadan çalışır (Vencord sürümü doğrudan klasöründen okunur).
