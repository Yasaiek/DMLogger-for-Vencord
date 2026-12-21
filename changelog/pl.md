# DMLogger – pl

## 1.7.2

- Styl świąteczny: krawędź ramki edycji już nie przycina Mikołaja. Leci płynnie przez całą jej szerokość, niezależnie od rozmiaru, i znika łagodnie przed krawędzią.
- Styl świąteczny: nowa etykieta usuniętych wiadomości. Śnieg leży na jej krawędzi i nie zasłania napisu, na rogu wisi czapka Mikołaja, a kołysanie jest delikatniejsze.

## 1.7.1

- Discord Phoenix: gotowe na Sunbirda 0.8.7 i nowsze wersje Discorda, które trzymają pluginy Sunbirda w nowym folderze (Discord-PhoenixData\sunbird). Instalator go znajduje, instaluje tam DMLoggera i przenosi Twój log i ustawienia, także z folderów odłożonych przez Discorda.
- Odinstalowanie usuwa DMLoggera też z odłożonych folderów, więc Sunbird już go nie przywróci.

## 1.7.0

- Nowy styl: 🎄 Święta. Na ramkach edycji pada śnieg, wiszą lampki, z boku jest laska cukrowa, a na dole zaspy; plakietka usuniętej wiadomości ma czapę śniegu i Mikołaja. Przy animacjach „Szalone” lampki biegają, plakietka się buja, a przez ramkę przelatują sanie Mikołaja. Wybierzesz go w ustawieniach pluginu, w polu Motyw; animacje „Wyłączone” zatrzymują ruch.
- Discord Phoenix dostał kolory tego stylu.
- Gdy w systemie jest włączone ograniczanie ruchu, żaden styl już się nie rusza.

## 1.6.3

- Vencord: tekst edycji w panelu DMLoggera znów jest czytelny – nowszy Discord nie ustawia w tym oknie koloru tekstu, więc wychodził czarny. Panel i ramka edycji biorą teraz kolor tekstu Discorda (także pod jego nową nazwą), z jasnym zapasowym.

## 1.6.2

- Discord Phoenix: ramka edycji pod wiadomością bliżej Vencorda – pasek z lewej, tekst w zwykłym kolorze, a wyróżniają się tylko zmienione słowa: pogrubione, w ramce z tłem. (Phoenix koloruje całą linijkę jednym kolorem, więc pojedyncze słowo nie dostanie własnego koloru.)
- Strona: podgląd stylu jest obok opcji i nie ucieka przy przewijaniu; kliknięcie zmienia go od razu.

## 1.6.1

- Discord Phoenix: Phoenix nie rysuje kolorowych bloków kodu, więc ramka edycji pod wiadomością to teraz linijki w kolorach motywu (PRZED w kolorze usuniętych, PO w kolorze dodanych, zmienione słowa w ramkach). Log otwiera się na liście czatów z avatarami; kliknięty czat pokazuje usunięte i edytowane wiadomości z filtrem Wszystko / Usunięte / Edytowane. Prawy klik na serwer → DMLogger → Loguj ten serwer, jak w Vencordzie. Log, ustawienia i podgląd są w 12 językach. Zamiast ID serwerów widać ich nazwy.

## 1.6.0

- Discord Phoenix: DMLogger przepisany na wtyczkę WASM do Sunbirda. Log to teraz prawdziwa strona z avatarami, kolorowymi plakietkami USUNIĘTO / EDYTOWANO, usuniętymi słowami na czerwono i dodanymi na zielono, czatami z ich zdjęciami, filtrami i wyszukiwarką. Pod edytowaną wiadomością ramka jak w Vencordzie: „Edycja n · data”, PRZED i PO z zaznaczonymi zmianami, w kolorach Twojego motywu. Nowa ikonka przycisku, ta z Vencorda. Log i ustawienia zostają; Sunbird sam aktualizuje wtyczkę.

## 1.5.7

- Poprawka pod Sunbirda 0.8.2: dla Phoenixa ze zwykłej instalacji Discorda trzyma on pluginy w nowym folderze (Discord\phoenix\sunbird) i zostawia stary. Instalator znajduje teraz folder, którego Sunbird naprawdę używa, instaluje tam DMLoggera i przenosi log oraz ustawienia z Phoenixa ze starego folderu.

## 1.5.6

- Poprawka: instalator zamyka też Discord Phoenix, gdy Sunbird uruchamia go jako DiscordDevelopment.exe, więc aktualizacja trafia do Phoenixa, a Discord wraca z wtyczkami Sunbirda.

## 1.5.5

- Instalator ma przycisk „Aktualizuj wszystko”: pokazuje, gdzie DMLogger jest zainstalowany (Discord z Vencordem, Discord Phoenix z Sunbirdem) i w jakiej wersji, i aktualizuje go od razu we wszystkich miejscach. Gdy sam instalator jest starszy, najpierw się aktualizuje, a nowy dalej robi wszystko sam.

## 1.5.4

- Discord Phoenix: usunięte wiadomości zostają na czacie także po ponownym uruchomieniu Discorda, jak w Vencordzie – DMLogger wstawia je z powrotem do historii, którą pobiera Phoenix. Wracają też wiadomości usunięte, gdy używałeś zwykłego Discorda.
- Log wygląda bliżej panelu z Vencorda: filtry z licznikami, Twoje czaty jako przyciski, wpisy pogrupowane po dniach z USUNIĘTO / EDYTOWANO i PRZED / PO. Uruchom instalator jeszcze raz (wybierz Discord Phoenix): ta wersja potrzebuje jednego uprawnienia Sunbirda więcej, którego aktualizacja przez Sunbirda sama nie doda.

## 1.5.3

- Discord Phoenix wygląda jak wtyczka do Vencorda: te same 6 motywów (jako kolory linijek DMLoggera), usunięte jako kolorowa plakietka, kolorowy tekst, przekreślone albo przygaszone, edycje jako ramka pod wiadomością, zmiany zaznaczone w tekście, kompaktowo albo sama stara treść, a napisy w 12 językach. Log to strona z filtrami (wszystko, usunięte, edytowane), a /dmlog <tekst> go przeszukuje. Grupy i serwery działają jak w Vencordzie. Instalator przenosi też Twoje ustawienia wyglądu ze zwykłego Discorda.

## 1.5.2

- Discord Phoenix: domyślnie logowane są też Twoje własne wiadomości, tak jak w zwykłym Discordzie. Przycisk logu jest w polu pisania wiadomości, obok emoji, zamiast obok Wycisz. Pusty log podpowiada, jak przenieść log ze zwykłego Discorda.

## 1.5.1

- Instalacja do Discord Phoenix przenosi teraz log ze zwykłego Discorda: usunięte i edytowane wiadomości złapane tam pojawią się w logu w Phoenixie, a pod edytowanymi wiadomościami Phoenix też pokaże poprzednią treść. Ponowne uruchomienie instalatora dopisuje tylko nowe wpisy.

## 1.5.0

- 🔥 Discord Phoenix: DMLogger działa też w nowej aplikacji Discorda, przez Sunbirda. Usunięte wiadomości zostają na czacie z czerwonym podpisem „usunięta”, pod edytowanymi widać poprzednią treść, a przycisk obok Wycisz otwiera log. Domyślnie DM-y i grupy.
- Instalator pyta, który Discord: zwykły (Vencord), Discord Phoenix (Sunbird) czy oba. Nowe wersje Sunbird pobiera sam.
- Nowy plik do pobrania: dmlogger-sunbird.zip – sama wtyczka do Phoenixa, do ręcznego dodania w Sunbirdzie (Ustawienia → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 motywów: Discord, Cyber (neon, glitch), Anime UwU (pastele, iskierki), Terminal, Vaporwave i Minimalny – panel też zmienia wygląd.
- ✏ 4 sposoby pokazywania edycji: ramka pod wiadomością, w samej wiadomości (zmiany zaznaczone w tekście), mała plakietka albo sama stara treść.
- 🗑 4 style usuniętych: czerwona plakietka, czerwony tekst, przekreślone albo przygaszone.
- ✨ Animacje: wyłączone, delikatne albo szalone (każdy motyw ma swoje). Wszystko w ustawieniach pluginu, z podglądem na żywo.

## 1.3.3

- Poprawka: od 1.3.0 Discord mógł się zawieszać przy starcie (okno było widać, ale nic nie dało się kliknąć). Jeśli Ci się to zdarzyło, uruchom raz instalator i kliknij Napraw.

## 1.3.2

- Okienko aktualizacji pokazuje, co nowego, w języku Twojego Discorda.
- Aktualizacja w Discordzie działa bez gita (wersja Vencorda jest czytana prosto z jego folderu).
