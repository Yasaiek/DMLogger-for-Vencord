/*
 * DMLogger for Vencord (by Sówka) — https://github.com/Yasaiek/DMLogger-for-Vencord
 *
 *  - Na czacie (własny kod, bez MessageLogger):
 *      usunięte wiadomości zostają widoczne z czerwoną plakietką "usunięto",
 *      edytowane dostają pod spodem starą treść. Działa tylko w bieżącej sesji
 *      — po restarcie Discord ściąga czat od nowa z serwera, gdzie usuniętych
 *      już nie ma (tego nie da się obejść żadnym pluginem).
 *  - Na dysku (trwałe): domyślnie %APPDATA%\Vencord\dmLogger\dm-log.txt (+ .jsonl),
 *      folder można zmienić w ustawieniach pluginu.
 *  - Aktualizacje: plugin sam sprawdza GitHub Releases i pyta w Discordzie, czy pobrać.
 *  - Panel: ikonka w prawym górnym rogu (Vencord Toolbox) + przycisk przy polu
 *      pisania → lista ostatnich usuniętych/edytowanych (czytana z pliku,
 *      więc przeżywa restart): co, gdzie (DM/serwer/kanał), kto, kiedy.
 *
 *  Co jest logowane / pokazywane:
 *    - wszystkie prywatne DM-y: zawsze
 *    - grupy DM: opcjonalnie (przełącznik)
 *    - serwery: tylko zaznaczone (prawoklik na serwer → "Loguj ten serwer")
 */

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import * as DataStore from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { Text } from "@components/Text";
import { ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalRoot, ModalSize, openModal } from "@utils/modal";
import { relaunch } from "@utils/native";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import {
    ChannelStore, FluxDispatcher, GuildStore, IconUtils, LocaleStore, Menu, MessageStore, NavigationRouter,
    Parser, SelectedChannelStore, TextInput, UserStore, useEffect, useState
} from "@webpack/common";

// Vencord usunął typ ModalProps z @utils/modal — wystarczy nam to, co modal dostaje od openModal
type ModalProps = { transitionState: any; onClose: () => void; };

const Native = VencordNative.pluginHelpers.DMLogger as PluginNative<typeof import("./native")>;

/** Wersja pluginu — wydanie na GitHubie powstaje, gdy ta liczba wzrośnie. */
export const PLUGIN_VERSION = "1.7.2";
const REPO_URL = "https://github.com/Yasaiek/DMLogger-for-Vencord";

// ---------- języki (12, jak instalator) ----------
// Tekst między znacznikami to czysty JSON: tools/site.py bierze go stąd dla podglądu na stronie projektu.
// Źródło do edycji: tools/plugin-i18n.json (tools/site.py wkleja go tutaj).
const I18N: Record<string, Record<string, string>> = /*I18N*/{"en":{"del":"🗑 deleted (DMLogger)","ed1":"✏ Edited once (DMLogger)","edN":"✏ Edited {n} times (DMLogger)","showFull":"show full versions","showDiff":"show changes","verN":"Version {n}","orig":" (original)","changed":"changed {d}","verNow":"Version {n} (current) — the message text above","editN":"Edit {n}","lastE":" (latest)","before":"before","after":"after","empty":"(empty)","same":"(no change in the text)","pTitle":"DMLogger — recent changes","fAll":"All","fDel":"Deleted","fEd":"Edited","search":"Search (person, place, text)…","refresh":"Refresh","folder":"Folder","clear":"Clear","hide":"Hide from chat","count":"{a} of {b} entries · log on disk: {p}","emptyList":"Nothing yet — when someone deletes or edits something, it shows up here.","noMatch":"Nothing matches the filter.","bDel":"DELETED","bEd":"EDITED","jump":"Click to go there","unk":"? (the message was not loaded)","sent":"sent {d}","noText":"(no text / unknown)","unknown":"(unknown)","lBefore":"Before","lAfter":"After","wCh":"channel {id}","wDm":"DM with: {n}","wGroup":"Group: {n}","wSrv":"Server: {g} #{c}","logWhere":"Where","logAuthor":"Author","logSent":"Sent","logText":"Text","logNotLoaded":"? (the message was not loaded in this session)","logNone":"(none / unknown)","ctxLog":"Log this server (DMLogger)","ctxHide":"Hide deleted message (DMLogger)","tool":"DMLogger panel","tip":"DMLogger panel — deleted and edited","sDel":"Save deleted messages","sEd":"Save edited messages","sChat":"Show deleted/edited messages in the chat (they stay after a Discord restart too)","sDays":"How many days to keep deleted messages in the chat (0 = no limit)","sGroups":"Also log group DMs (normal DMs are always logged)","sSelf":"Skip my own messages","sBtn":"Show the panel button next to the message box","sGuilds":"Server IDs to log, comma-separated (easier: right-click a server → “Log this server”)","sDir":"Folder where the log is saved (empty = default %APPDATA%\\Vencord\\dmLogger)","sDirT":"Log folder","sAuto":"Check for updates automatically (when Discord starts and every 6 hours)","sUpd":"Updates","sPanel":"Panel","dirNow":"Now:","dirDef":" (default)","dirPick":"Choose folder…","dirReset":"Reset to default","dirOpen":"Open folder","dirNote":"When you change the folder, the existing log is copied to the new one (if it is not there yet). The old file stays – delete it yourself if you want.","openPanel":"Open the DMLogger panel","openLog":"Open the log folder","uTitle":"DMLogger {v} is available","uHave":"You have version {v}.","uInfo":"Only DMLogger's files are downloaded (checked with SHA-256), then Vencord is rebuilt and Discord restarts. Other plugins and settings stay as they are.","uDone":"Done. Restart Discord to load the new version.","uPhx":"🔥 DMLogger now works in Discord Phoenix too, through Sunbird. Phoenix has its own copy that this update doesn't change: to get the new version there, download the installer again (pick Discord Phoenix) or the Sunbird plugin (.zip).","uPhxSetup":"Installer","uPhxZip":"Sunbird plugin (.zip)","uFail":"It did not work. The old version stays. Try again later or use the installer.","uLater":"Later","uGo":"Download and restart","uBusy":"Updating…","uRestart":"Restart Discord","uClose":"Close","uVer":"Installed version:","uCheck":"Check for updates","uChecking":"Checking…","uInstall":"Install {v}","uLog":"Changelog","uOk":"You have the latest version.","uNet":"Could not reach GitHub.","srcAll":"All chats","srcChats":"Chats","srcServers":"Servers","srcEmpty":"Nothing saved yet","srcNoServers":"No servers logged. Right-click a server → “Log this server”.","srcLogged":"logged","srcNotLogged":"not logged any more","stopLog":"Stop logging this server","logGroups":"Log group DMs","srcNothingHere":"Nothing deleted or edited here yet.","srcMembers":"{n} members","tipCount":"DMLogger — {n} deleted/edited in this chat","jumpBtn":"Go to","sure":"Sure?","sTheme":"Theme","th_discord":"🎮 Discord (default)","th_cyber":"🤖 Cyber – neon, glitch","th_anime":"🌸 Anime UwU – pastel, sparkles","th_terminal":"💻 Terminal – green on black","th_vapor":"🌴 Vaporwave – pink & cyan","th_xmas":"🎄 Christmas – snow, fairy lights and Santa","th_minimal":"◻ Minimal – no colours","sLayout":"How edits look","ly_below":"Box under the message","ly_inline":"In the message (changes marked in the text)","ly_compact":"Compact – a small chip, click to open","ly_minimal":"Minimal – just the old text in grey","sDelLayout":"How deleted messages look","dl_badge":"Red label","dl_tint":"Red text","dl_strike":"Struck through","dl_faded":"Faded","sAnim":"Animations","an_off":"Off","an_subtle":"Subtle","an_fun":"Fun (depends on the theme)","sPreview":"Preview (click to replay)","chip":"edited {n}× – show","was":"was:","pvEdit":"see you at {t} at the station 🚉","pvDel":"that was a secret 🤫"},"pl":{"del":"🗑 usunięto (DMLogger)","ed1":"✏ Edytowano 1 raz (DMLogger)","edN":"✏ Edytowano {n} razy (DMLogger)","showFull":"pokaż pełne wersje","showDiff":"pokaż zmiany","verN":"Wersja {n}","orig":" (oryginał)","changed":"zmieniona {d}","verNow":"Wersja {n} (aktualna) — treść wiadomości powyżej","editN":"Edycja {n}","lastE":" (ostatnia)","before":"przed","after":"po","empty":"(puste)","same":"(bez zmian w treści)","pTitle":"DMLogger — ostatnie zmiany","fAll":"Wszystko","fDel":"Usunięte","fEd":"Edytowane","search":"Szukaj (osoba, miejsce, treść)…","refresh":"Odśwież","folder":"Folder","clear":"Wyczyść","hide":"Ukryj z czatu","count":"{a} z {b} wpisów · log na dysku: {p}","emptyList":"Na razie pusto — jak ktoś coś usunie albo zedytuje, pojawi się tutaj.","noMatch":"Nic nie pasuje do filtra.","bDel":"USUNIĘTO","bEd":"EDYTOWANO","jump":"Kliknij, aby przejść do tego miejsca","unk":"? (wiadomość nie była załadowana)","sent":"wysłano {d}","noText":"(brak treści / nieznana)","unknown":"(nieznana)","lBefore":"Przed","lAfter":"Po","wCh":"kanał {id}","wDm":"DM z: {n}","wGroup":"Grupa: {n}","wSrv":"Serwer: {g} #{c}","logWhere":"Gdzie","logAuthor":"Autor","logSent":"Wysłano","logText":"Treść","logNotLoaded":"? (wiadomość nie była załadowana w tej sesji)","logNone":"(brak / nieznana)","ctxLog":"Loguj ten serwer (DMLogger)","ctxHide":"Ukryj usuniętą wiadomość (DMLogger)","tool":"Panel DMLogger","tip":"Panel DMLogger — usunięte i edytowane","sDel":"Zapisuj usunięte wiadomości","sEd":"Zapisuj edytowane wiadomości","sChat":"Pokazuj usunięte/edytowane na czacie (zostają też po restarcie Discorda)","sDays":"Przez ile dni trzymać usunięte wiadomości na czacie (0 = bez limitu)","sGroups":"Loguj też grupy DM (zwykłe DM-y są logowane zawsze)","sSelf":"Pomijaj moje własne wiadomości","sBtn":"Pokazuj przycisk panelu przy polu pisania wiadomości","sGuilds":"ID serwerów do logowania, po przecinku (łatwiej: prawoklik na serwer → „Loguj ten serwer”)","sDir":"Folder, w którym zapisuje się log (puste = domyślny %APPDATA%\\Vencord\\dmLogger)","sDirT":"Folder logu","sAuto":"Sprawdzaj aktualizacje automatycznie (przy starcie Discorda i co 6 godzin)","sUpd":"Aktualizacje","sPanel":"Panel","dirNow":"Teraz:","dirDef":" (domyślny)","dirPick":"Wybierz folder…","dirReset":"Przywróć domyślny","dirOpen":"Otwórz folder","dirNote":"Po zmianie folderu istniejący log jest kopiowany do nowego (jeśli tam jeszcze go nie ma). Stary plik zostaje, możesz go usunąć sam.","openPanel":"Otwórz panel DMLogger","openLog":"Otwórz folder z logiem","uTitle":"DMLogger {v} jest dostępny","uHave":"Masz wersję {v}.","uInfo":"Pobierane są tylko pliki DMLoggera (sprawdzane SHA-256), potem Vencord buduje się od nowa i Discord uruchamia się ponownie. Inne pluginy i ustawienia zostają bez zmian.","uDone":"Gotowe. Uruchom Discorda ponownie, żeby wczytać nową wersję.","uPhx":"🔥 DMLogger działa już też w Discord Phoenix, przez Sunbirda. Phoenix ma własną kopię, której ta aktualizacja nie zmienia: żeby mieć nową wersję i tam, pobierz jeszcze raz instalator (wybierz Discord Phoenix) albo zip z wtyczką do Sunbirda.","uPhxSetup":"Instalator","uPhxZip":"Wtyczka do Sunbirda (.zip)","uFail":"Nie udało się. Stara wersja została. Spróbuj później albo użyj instalatora.","uLater":"Później","uGo":"Pobierz i uruchom ponownie","uBusy":"Aktualizuję…","uRestart":"Uruchom ponownie Discorda","uClose":"Zamknij","uVer":"Zainstalowana wersja:","uCheck":"Sprawdź aktualizacje","uChecking":"Sprawdzam…","uInstall":"Zainstaluj {v}","uLog":"Lista zmian","uOk":"Masz najnowszą wersję.","uNet":"Nie udało się połączyć z GitHubem.","srcAll":"Wszystkie czaty","srcChats":"Rozmowy","srcServers":"Serwery","srcEmpty":"Nic jeszcze nie zapisano","srcNoServers":"Żaden serwer nie jest logowany. Prawoklik na serwer → „Loguj ten serwer”.","srcLogged":"logowany","srcNotLogged":"już nie logowany","stopLog":"Przestań logować ten serwer","logGroups":"Loguj grupy DM","srcNothingHere":"Tu jeszcze nikt nic nie usunął ani nie zedytował.","srcMembers":"{n} osób","tipCount":"DMLogger — {n} usuniętych/edytowanych w tym czacie","jumpBtn":"Przejdź","sure":"Na pewno?","sTheme":"Motyw","th_discord":"🎮 Discord (domyślny)","th_cyber":"🤖 Cyber – neon, glitch","th_anime":"🌸 Anime UwU – pastele, iskierki","th_terminal":"💻 Terminal – zielone na czarnym","th_vapor":"🌴 Vaporwave – róż i cyjan","th_xmas":"🎄 Święta – śnieg, lampki i Mikołaj","th_minimal":"◻ Minimalny – bez kolorów","sLayout":"Jak wyglądają edycje","ly_below":"Ramka pod wiadomością","ly_inline":"W wiadomości (zmiany zaznaczone w tekście)","ly_compact":"Kompaktowo – mała plakietka, kliknij, żeby rozwinąć","ly_minimal":"Minimalnie – sama stara treść na szaro","sDelLayout":"Jak wyglądają usunięte","dl_badge":"Czerwona plakietka","dl_tint":"Czerwony tekst","dl_strike":"Przekreślone","dl_faded":"Przygaszone","sAnim":"Animacje","an_off":"Wyłączone","an_subtle":"Delikatne","an_fun":"Szalone (zależą od motywu)","sPreview":"Podgląd (kliknij, żeby odtworzyć)","chip":"edytowano {n}× – pokaż","was":"było:","pvEdit":"widzimy się o {t} na dworcu 🚉","pvDel":"to był sekret 🤫"},"de":{"del":"🗑 gelöscht (DMLogger)","ed1":"✏ 1× bearbeitet (DMLogger)","edN":"✏ {n}× bearbeitet (DMLogger)","showFull":"ganze Versionen zeigen","showDiff":"Änderungen zeigen","verN":"Version {n}","orig":" (Original)","changed":"geändert {d}","verNow":"Version {n} (aktuell) — der Nachrichtentext oben","editN":"Bearbeitung {n}","lastE":" (letzte)","before":"vorher","after":"nachher","empty":"(leer)","same":"(Text unverändert)","pTitle":"DMLogger — letzte Änderungen","fAll":"Alle","fDel":"Gelöscht","fEd":"Bearbeitet","search":"Suchen (Person, Ort, Text)…","refresh":"Aktualisieren","folder":"Ordner","clear":"Leeren","hide":"Im Chat ausblenden","count":"{a} von {b} Einträgen · Log auf der Platte: {p}","emptyList":"Noch leer — wenn jemand etwas löscht oder bearbeitet, erscheint es hier.","noMatch":"Nichts passt zum Filter.","bDel":"GELÖSCHT","bEd":"BEARBEITET","jump":"Klicken, um dorthin zu springen","unk":"? (Nachricht war nicht geladen)","sent":"gesendet {d}","noText":"(kein Text / unbekannt)","unknown":"(unbekannt)","lBefore":"Vorher","lAfter":"Nachher","wCh":"Kanal {id}","wDm":"DM mit: {n}","wGroup":"Gruppe: {n}","wSrv":"Server: {g} #{c}","logWhere":"Wo","logAuthor":"Autor","logSent":"Gesendet","logText":"Text","logNotLoaded":"? (Nachricht war in dieser Sitzung nicht geladen)","logNone":"(nichts / unbekannt)","ctxLog":"Diesen Server loggen (DMLogger)","ctxHide":"Gelöschte Nachricht ausblenden (DMLogger)","tool":"DMLogger-Panel","tip":"DMLogger-Panel — gelöscht und bearbeitet","sDel":"Gelöschte Nachrichten speichern","sEd":"Bearbeitete Nachrichten speichern","sChat":"Gelöschte/bearbeitete im Chat zeigen (bleiben auch nach einem Discord-Neustart)","sDays":"Wie viele Tage gelöschte Nachrichten im Chat bleiben (0 = unbegrenzt)","sGroups":"Auch Gruppen-DMs loggen (normale DMs werden immer geloggt)","sSelf":"Eigene Nachrichten überspringen","sBtn":"Panel-Knopf neben dem Eingabefeld zeigen","sGuilds":"Server-IDs zum Loggen, kommagetrennt (einfacher: Rechtsklick auf Server → „Diesen Server loggen“)","sDir":"Ordner, in dem das Log gespeichert wird (leer = Standard %APPDATA%\\Vencord\\dmLogger)","sDirT":"Log-Ordner","sAuto":"Automatisch nach Updates suchen (beim Start von Discord und alle 6 Stunden)","sUpd":"Updates","sPanel":"Panel","dirNow":"Jetzt:","dirDef":" (Standard)","dirPick":"Ordner wählen…","dirReset":"Standard wiederherstellen","dirOpen":"Ordner öffnen","dirNote":"Beim Wechsel wird das vorhandene Log in den neuen Ordner kopiert (falls dort noch keins ist). Die alte Datei bleibt, lösch sie selbst, wenn du willst.","openPanel":"DMLogger-Panel öffnen","openLog":"Log-Ordner öffnen","uTitle":"DMLogger {v} ist verfügbar","uHave":"Du hast Version {v}.","uInfo":"Es werden nur die Dateien von DMLogger geladen (per SHA-256 geprüft), dann wird Vencord neu gebaut und Discord neu gestartet. Andere Plugins und Einstellungen bleiben.","uDone":"Fertig. Starte Discord neu, um die neue Version zu laden.","uPhx":"🔥 DMLogger läuft jetzt auch in Discord Phoenix, über Sunbird. Phoenix hat eine eigene Kopie, die dieses Update nicht ändert: Für die neue Version dort lade den Installer erneut (Discord Phoenix wählen) oder das Sunbird-Plugin (.zip).","uPhxSetup":"Installer","uPhxZip":"Sunbird-Plugin (.zip)","uFail":"Hat nicht geklappt. Die alte Version bleibt. Versuch es später oder nimm den Installer.","uLater":"Später","uGo":"Laden und neu starten","uBusy":"Aktualisiere…","uRestart":"Discord neu starten","uClose":"Schließen","uVer":"Installierte Version:","uCheck":"Nach Updates suchen","uChecking":"Suche…","uInstall":"{v} installieren","uLog":"Änderungen","uOk":"Du hast die neueste Version.","uNet":"GitHub nicht erreichbar.","srcAll":"Alle Chats","srcChats":"Chats","srcServers":"Server","srcEmpty":"Noch nichts gespeichert","srcNoServers":"Kein Server wird geloggt. Rechtsklick auf Server → „Diesen Server loggen“.","srcLogged":"geloggt","srcNotLogged":"nicht mehr geloggt","stopLog":"Diesen Server nicht mehr loggen","logGroups":"Gruppen-DMs loggen","srcNothingHere":"Hier wurde noch nichts gelöscht oder bearbeitet.","srcMembers":"{n} Mitglieder","tipCount":"DMLogger — {n} gelöscht/bearbeitet in diesem Chat","jumpBtn":"Hingehen","sure":"Sicher?","sTheme":"Design","th_discord":"🎮 Discord (Standard)","th_cyber":"🤖 Cyber – Neon, Glitch","th_anime":"🌸 Anime UwU – Pastell, Glitzer","th_terminal":"💻 Terminal – Grün auf Schwarz","th_vapor":"🌴 Vaporwave – Pink & Cyan","th_xmas":"🎄 Weihnachten – Schnee, Lichterkette und Weihnachtsmann","th_minimal":"◻ Minimal – ohne Farben","sLayout":"Wie Bearbeitungen aussehen","ly_below":"Kasten unter der Nachricht","ly_inline":"In der Nachricht (Änderungen im Text markiert)","ly_compact":"Kompakt – kleines Label, zum Öffnen klicken","ly_minimal":"Minimal – nur der alte Text in Grau","sDelLayout":"Wie gelöschte aussehen","dl_badge":"Rotes Label","dl_tint":"Roter Text","dl_strike":"Durchgestrichen","dl_faded":"Verblasst","sAnim":"Animationen","an_off":"Aus","an_subtle":"Dezent","an_fun":"Verrückt (je nach Design)","sPreview":"Vorschau (zum Abspielen klicken)","chip":"{n}× bearbeitet – zeigen","was":"war:","pvEdit":"wir sehen uns um {t} am Bahnhof 🚉","pvDel":"das war ein Geheimnis 🤫"},"fr":{"del":"🗑 supprimé (DMLogger)","ed1":"✏ Modifié 1 fois (DMLogger)","edN":"✏ Modifié {n} fois (DMLogger)","showFull":"voir les versions complètes","showDiff":"voir les changements","verN":"Version {n}","orig":" (originale)","changed":"modifiée {d}","verNow":"Version {n} (actuelle) — le texte du message ci-dessus","editN":"Modification {n}","lastE":" (dernière)","before":"avant","after":"après","empty":"(vide)","same":"(texte inchangé)","pTitle":"DMLogger — derniers changements","fAll":"Tout","fDel":"Supprimés","fEd":"Modifiés","search":"Rechercher (personne, lieu, texte)…","refresh":"Actualiser","folder":"Dossier","clear":"Vider","hide":"Masquer du chat","count":"{a} sur {b} entrées · journal sur le disque : {p}","emptyList":"Rien pour l'instant — quand quelqu'un supprime ou modifie quelque chose, ça apparaît ici.","noMatch":"Rien ne correspond au filtre.","bDel":"SUPPRIMÉ","bEd":"MODIFIÉ","jump":"Cliquer pour y aller","unk":"? (le message n'était pas chargé)","sent":"envoyé {d}","noText":"(pas de texte / inconnu)","unknown":"(inconnu)","lBefore":"Avant","lAfter":"Après","wCh":"salon {id}","wDm":"MP avec : {n}","wGroup":"Groupe : {n}","wSrv":"Serveur : {g} #{c}","logWhere":"Où","logAuthor":"Auteur","logSent":"Envoyé","logText":"Texte","logNotLoaded":"? (le message n'était pas chargé dans cette session)","logNone":"(rien / inconnu)","ctxLog":"Journaliser ce serveur (DMLogger)","ctxHide":"Masquer le message supprimé (DMLogger)","tool":"Panneau DMLogger","tip":"Panneau DMLogger — supprimés et modifiés","sDel":"Enregistrer les messages supprimés","sEd":"Enregistrer les messages modifiés","sChat":"Afficher les supprimés/modifiés dans le chat (ils restent même après un redémarrage)","sDays":"Nombre de jours à garder les messages supprimés dans le chat (0 = sans limite)","sGroups":"Journaliser aussi les groupes (les MP normaux le sont toujours)","sSelf":"Ignorer mes propres messages","sBtn":"Afficher le bouton du panneau près de la zone de saisie","sGuilds":"ID des serveurs à journaliser, séparés par des virgules (plus simple : clic droit sur un serveur → « Journaliser ce serveur »)","sDir":"Dossier où le journal est enregistré (vide = par défaut %APPDATA%\\Vencord\\dmLogger)","sDirT":"Dossier du journal","sAuto":"Vérifier les mises à jour automatiquement (au démarrage de Discord et toutes les 6 heures)","sUpd":"Mises à jour","sPanel":"Panneau","dirNow":"Actuel :","dirDef":" (par défaut)","dirPick":"Choisir un dossier…","dirReset":"Revenir au défaut","dirOpen":"Ouvrir le dossier","dirNote":"En changeant de dossier, le journal existant est copié dans le nouveau (s'il n'y est pas encore). L'ancien fichier reste, supprime-le toi-même si tu veux.","openPanel":"Ouvrir le panneau DMLogger","openLog":"Ouvrir le dossier du journal","uTitle":"DMLogger {v} est disponible","uHave":"Tu as la version {v}.","uInfo":"Seuls les fichiers de DMLogger sont téléchargés (vérifiés par SHA-256), puis Vencord est recompilé et Discord redémarre. Les autres plugins et réglages restent.","uDone":"Terminé. Redémarre Discord pour charger la nouvelle version.","uPhx":"🔥 DMLogger fonctionne maintenant aussi dans Discord Phoenix, via Sunbird. Phoenix a sa propre copie que cette mise à jour ne change pas : pour y avoir la nouvelle version, retélécharge l'installateur (choisis Discord Phoenix) ou le plugin Sunbird (.zip).","uPhxSetup":"Installateur","uPhxZip":"Plugin Sunbird (.zip)","uFail":"Échec. L'ancienne version reste. Réessaie plus tard ou utilise l'installateur.","uLater":"Plus tard","uGo":"Télécharger et redémarrer","uBusy":"Mise à jour…","uRestart":"Redémarrer Discord","uClose":"Fermer","uVer":"Version installée :","uCheck":"Vérifier les mises à jour","uChecking":"Vérification…","uInstall":"Installer {v}","uLog":"Nouveautés","uOk":"Tu as la dernière version.","uNet":"Impossible de joindre GitHub.","srcAll":"Tous les chats","srcChats":"Discussions","srcServers":"Serveurs","srcEmpty":"Rien d'enregistré pour l'instant","srcNoServers":"Aucun serveur journalisé. Clic droit sur un serveur → « Journaliser ce serveur ».","srcLogged":"journalisé","srcNotLogged":"plus journalisé","stopLog":"Ne plus journaliser ce serveur","logGroups":"Journaliser les groupes","srcNothingHere":"Rien de supprimé ni modifié ici pour l'instant.","srcMembers":"{n} membres","tipCount":"DMLogger — {n} supprimés/modifiés dans ce chat","jumpBtn":"Aller","sure":"Sûr ?","sTheme":"Thème","th_discord":"🎮 Discord (par défaut)","th_cyber":"🤖 Cyber – néon, glitch","th_anime":"🌸 Anime UwU – pastel, paillettes","th_terminal":"💻 Terminal – vert sur noir","th_vapor":"🌴 Vaporwave – rose et cyan","th_xmas":"🎄 Noël – neige, guirlande et Père Noël","th_minimal":"◻ Minimal – sans couleurs","sLayout":"Apparence des modifications","ly_below":"Cadre sous le message","ly_inline":"Dans le message (changements marqués dans le texte)","ly_compact":"Compact – petite étiquette, clique pour ouvrir","ly_minimal":"Minimal – juste l'ancien texte en gris","sDelLayout":"Apparence des supprimés","dl_badge":"Étiquette rouge","dl_tint":"Texte rouge","dl_strike":"Barré","dl_faded":"Estompé","sAnim":"Animations","an_off":"Désactivées","an_subtle":"Discrètes","an_fun":"Folles (selon le thème)","sPreview":"Aperçu (clique pour rejouer)","chip":"modifié {n}× – voir","was":"avant :","pvEdit":"on se voit à {t}h à la gare 🚉","pvDel":"c'était un secret 🤫"},"es":{"del":"🗑 borrado (DMLogger)","ed1":"✏ Editado 1 vez (DMLogger)","edN":"✏ Editado {n} veces (DMLogger)","showFull":"ver versiones completas","showDiff":"ver cambios","verN":"Versión {n}","orig":" (original)","changed":"cambiada {d}","verNow":"Versión {n} (actual) — el texto del mensaje de arriba","editN":"Edición {n}","lastE":" (última)","before":"antes","after":"después","empty":"(vacío)","same":"(sin cambios en el texto)","pTitle":"DMLogger — cambios recientes","fAll":"Todo","fDel":"Borrados","fEd":"Editados","search":"Buscar (persona, lugar, texto)…","refresh":"Actualizar","folder":"Carpeta","clear":"Vaciar","hide":"Ocultar del chat","count":"{a} de {b} entradas · registro en disco: {p}","emptyList":"Nada aún — cuando alguien borre o edite algo, aparecerá aquí.","noMatch":"Nada coincide con el filtro.","bDel":"BORRADO","bEd":"EDITADO","jump":"Clic para ir ahí","unk":"? (el mensaje no estaba cargado)","sent":"enviado {d}","noText":"(sin texto / desconocido)","unknown":"(desconocido)","lBefore":"Antes","lAfter":"Después","wCh":"canal {id}","wDm":"MD con: {n}","wGroup":"Grupo: {n}","wSrv":"Servidor: {g} #{c}","logWhere":"Dónde","logAuthor":"Autor","logSent":"Enviado","logText":"Texto","logNotLoaded":"? (el mensaje no estaba cargado en esta sesión)","logNone":"(nada / desconocido)","ctxLog":"Registrar este servidor (DMLogger)","ctxHide":"Ocultar mensaje borrado (DMLogger)","tool":"Panel de DMLogger","tip":"Panel de DMLogger — borrados y editados","sDel":"Guardar mensajes borrados","sEd":"Guardar mensajes editados","sChat":"Mostrar borrados/editados en el chat (se quedan también tras reiniciar Discord)","sDays":"Cuántos días mantener los mensajes borrados en el chat (0 = sin límite)","sGroups":"Registrar también grupos (los MD normales siempre se registran)","sSelf":"Omitir mis propios mensajes","sBtn":"Mostrar el botón del panel junto a la caja de mensaje","sGuilds":"ID de servidores a registrar, separados por comas (más fácil: clic derecho en un servidor → «Registrar este servidor»)","sDir":"Carpeta donde se guarda el registro (vacío = por defecto %APPDATA%\\Vencord\\dmLogger)","sDirT":"Carpeta del registro","sAuto":"Buscar actualizaciones automáticamente (al iniciar Discord y cada 6 horas)","sUpd":"Actualizaciones","sPanel":"Panel","dirNow":"Ahora:","dirDef":" (por defecto)","dirPick":"Elegir carpeta…","dirReset":"Volver al predeterminado","dirOpen":"Abrir carpeta","dirNote":"Al cambiar de carpeta, el registro existente se copia a la nueva (si aún no está allí). El archivo antiguo se queda; bórralo tú si quieres.","openPanel":"Abrir el panel de DMLogger","openLog":"Abrir la carpeta del registro","uTitle":"DMLogger {v} está disponible","uHave":"Tienes la versión {v}.","uInfo":"Solo se descargan los archivos de DMLogger (comprobados con SHA-256), luego Vencord se recompila y Discord se reinicia. Los demás plugins y ajustes se quedan.","uDone":"Listo. Reinicia Discord para cargar la nueva versión.","uPhx":"🔥 DMLogger ya funciona también en Discord Phoenix, con Sunbird. Phoenix tiene su propia copia, que esta actualización no cambia: para tener ahí la nueva versión, vuelve a descargar el instalador (elige Discord Phoenix) o el plugin para Sunbird (.zip).","uPhxSetup":"Instalador","uPhxZip":"Plugin para Sunbird (.zip)","uFail":"No funcionó. La versión antigua se queda. Inténtalo más tarde o usa el instalador.","uLater":"Más tarde","uGo":"Descargar y reiniciar","uBusy":"Actualizando…","uRestart":"Reiniciar Discord","uClose":"Cerrar","uVer":"Versión instalada:","uCheck":"Buscar actualizaciones","uChecking":"Buscando…","uInstall":"Instalar {v}","uLog":"Cambios","uOk":"Tienes la última versión.","uNet":"No se pudo conectar con GitHub.","srcAll":"Todos los chats","srcChats":"Chats","srcServers":"Servidores","srcEmpty":"Aún no hay nada guardado","srcNoServers":"Ningún servidor registrado. Clic derecho en un servidor → «Registrar este servidor».","srcLogged":"registrado","srcNotLogged":"ya no se registra","stopLog":"Dejar de registrar este servidor","logGroups":"Registrar grupos","srcNothingHere":"Aquí aún no se ha borrado ni editado nada.","srcMembers":"{n} miembros","tipCount":"DMLogger — {n} borrados/editados en este chat","jumpBtn":"Ir","sure":"¿Seguro?","sTheme":"Tema","th_discord":"🎮 Discord (predeterminado)","th_cyber":"🤖 Cyber – neón, glitch","th_anime":"🌸 Anime UwU – pastel, brillitos","th_terminal":"💻 Terminal – verde sobre negro","th_vapor":"🌴 Vaporwave – rosa y cian","th_xmas":"🎄 Navidad – nieve, luces y Papá Noel","th_minimal":"◻ Minimal – sin colores","sLayout":"Cómo se ven las ediciones","ly_below":"Cuadro bajo el mensaje","ly_inline":"En el mensaje (cambios marcados en el texto)","ly_compact":"Compacto – una etiqueta, clic para abrir","ly_minimal":"Minimal – solo el texto antiguo en gris","sDelLayout":"Cómo se ven los borrados","dl_badge":"Etiqueta roja","dl_tint":"Texto rojo","dl_strike":"Tachado","dl_faded":"Atenuado","sAnim":"Animaciones","an_off":"Desactivadas","an_subtle":"Suaves","an_fun":"Locas (según el tema)","sPreview":"Vista previa (clic para repetir)","chip":"editado {n}× – ver","was":"antes:","pvEdit":"nos vemos a las {t} en la estación 🚉","pvDel":"era un secreto 🤫"},"it":{"del":"🗑 eliminato (DMLogger)","ed1":"✏ Modificato 1 volta (DMLogger)","edN":"✏ Modificato {n} volte (DMLogger)","showFull":"mostra versioni complete","showDiff":"mostra modifiche","verN":"Versione {n}","orig":" (originale)","changed":"cambiata {d}","verNow":"Versione {n} (attuale) — il testo del messaggio sopra","editN":"Modifica {n}","lastE":" (ultima)","before":"prima","after":"dopo","empty":"(vuoto)","same":"(testo invariato)","pTitle":"DMLogger — modifiche recenti","fAll":"Tutto","fDel":"Eliminati","fEd":"Modificati","search":"Cerca (persona, luogo, testo)…","refresh":"Aggiorna","folder":"Cartella","clear":"Svuota","hide":"Nascondi dalla chat","count":"{a} di {b} voci · log su disco: {p}","emptyList":"Ancora vuoto — quando qualcuno elimina o modifica qualcosa, compare qui.","noMatch":"Nulla corrisponde al filtro.","bDel":"ELIMINATO","bEd":"MODIFICATO","jump":"Clicca per andarci","unk":"? (il messaggio non era caricato)","sent":"inviato {d}","noText":"(nessun testo / sconosciuto)","unknown":"(sconosciuto)","lBefore":"Prima","lAfter":"Dopo","wCh":"canale {id}","wDm":"DM con: {n}","wGroup":"Gruppo: {n}","wSrv":"Server: {g} #{c}","logWhere":"Dove","logAuthor":"Autore","logSent":"Inviato","logText":"Testo","logNotLoaded":"? (il messaggio non era caricato in questa sessione)","logNone":"(niente / sconosciuto)","ctxLog":"Registra questo server (DMLogger)","ctxHide":"Nascondi messaggio eliminato (DMLogger)","tool":"Pannello DMLogger","tip":"Pannello DMLogger — eliminati e modificati","sDel":"Salva i messaggi eliminati","sEd":"Salva i messaggi modificati","sChat":"Mostra eliminati/modificati nella chat (restano anche dopo il riavvio di Discord)","sDays":"Per quanti giorni tenere i messaggi eliminati nella chat (0 = senza limite)","sGroups":"Registra anche i gruppi (i DM normali sono sempre registrati)","sSelf":"Salta i miei messaggi","sBtn":"Mostra il pulsante del pannello accanto alla casella del messaggio","sGuilds":"ID dei server da registrare, separati da virgola (più facile: clic destro su un server → «Registra questo server»)","sDir":"Cartella in cui si salva il log (vuoto = predefinita %APPDATA%\\Vencord\\dmLogger)","sDirT":"Cartella del log","sAuto":"Controlla gli aggiornamenti automaticamente (all'avvio di Discord e ogni 6 ore)","sUpd":"Aggiornamenti","sPanel":"Pannello","dirNow":"Ora:","dirDef":" (predefinita)","dirPick":"Scegli cartella…","dirReset":"Ripristina predefinita","dirOpen":"Apri cartella","dirNote":"Cambiando cartella, il log esistente viene copiato nella nuova (se non c'è ancora). Il vecchio file resta, eliminalo tu se vuoi.","openPanel":"Apri il pannello DMLogger","openLog":"Apri la cartella del log","uTitle":"DMLogger {v} è disponibile","uHave":"Hai la versione {v}.","uInfo":"Vengono scaricati solo i file di DMLogger (verificati con SHA-256), poi Vencord viene ricompilato e Discord si riavvia. Gli altri plugin e le impostazioni restano.","uDone":"Fatto. Riavvia Discord per caricare la nuova versione.","uPhx":"🔥 DMLogger ora funziona anche in Discord Phoenix, tramite Sunbird. Phoenix ha una sua copia che questo aggiornamento non cambia: per avere lì la nuova versione, scarica di nuovo l'installer (scegli Discord Phoenix) o il plugin per Sunbird (.zip).","uPhxSetup":"Installer","uPhxZip":"Plugin per Sunbird (.zip)","uFail":"Non è riuscito. La vecchia versione resta. Riprova più tardi o usa l'installer.","uLater":"Più tardi","uGo":"Scarica e riavvia","uBusy":"Aggiorno…","uRestart":"Riavvia Discord","uClose":"Chiudi","uVer":"Versione installata:","uCheck":"Controlla aggiornamenti","uChecking":"Controllo…","uInstall":"Installa {v}","uLog":"Novità","uOk":"Hai l'ultima versione.","uNet":"Impossibile contattare GitHub.","srcAll":"Tutte le chat","srcChats":"Chat","srcServers":"Server","srcEmpty":"Ancora nulla di salvato","srcNoServers":"Nessun server registrato. Clic destro su un server → «Registra questo server».","srcLogged":"registrato","srcNotLogged":"non più registrato","stopLog":"Smetti di registrare questo server","logGroups":"Registra i gruppi","srcNothingHere":"Qui non è ancora stato eliminato o modificato nulla.","srcMembers":"{n} membri","tipCount":"DMLogger — {n} eliminati/modificati in questa chat","jumpBtn":"Vai","sure":"Sicuro?","sTheme":"Tema","th_discord":"🎮 Discord (predefinito)","th_cyber":"🤖 Cyber – neon, glitch","th_anime":"🌸 Anime UwU – pastello, brillantini","th_terminal":"💻 Terminale – verde su nero","th_vapor":"🌴 Vaporwave – rosa e ciano","th_xmas":"🎄 Natale – neve, lucine e Babbo Natale","th_minimal":"◻ Minimal – senza colori","sLayout":"Aspetto delle modifiche","ly_below":"Riquadro sotto il messaggio","ly_inline":"Nel messaggio (modifiche segnate nel testo)","ly_compact":"Compatto – piccola etichetta, clicca per aprire","ly_minimal":"Minimal – solo il vecchio testo in grigio","sDelLayout":"Aspetto degli eliminati","dl_badge":"Etichetta rossa","dl_tint":"Testo rosso","dl_strike":"Barrato","dl_faded":"Sbiadito","sAnim":"Animazioni","an_off":"Disattivate","an_subtle":"Leggere","an_fun":"Pazze (secondo il tema)","sPreview":"Anteprima (clicca per ripetere)","chip":"modificato {n}× – mostra","was":"era:","pvEdit":"ci vediamo alle {t} in stazione 🚉","pvDel":"era un segreto 🤫"},"pt":{"del":"🗑 apagada (DMLogger)","ed1":"✏ Editada 1 vez (DMLogger)","edN":"✏ Editada {n} vezes (DMLogger)","showFull":"ver versões completas","showDiff":"ver mudanças","verN":"Versão {n}","orig":" (original)","changed":"alterada {d}","verNow":"Versão {n} (atual) — o texto da mensagem acima","editN":"Edição {n}","lastE":" (última)","before":"antes","after":"depois","empty":"(vazio)","same":"(texto sem mudanças)","pTitle":"DMLogger — mudanças recentes","fAll":"Tudo","fDel":"Apagadas","fEd":"Editadas","search":"Buscar (pessoa, lugar, texto)…","refresh":"Atualizar","folder":"Pasta","clear":"Limpar","hide":"Ocultar do chat","count":"{a} de {b} entradas · log no disco: {p}","emptyList":"Nada ainda — quando alguém apagar ou editar algo, aparece aqui.","noMatch":"Nada corresponde ao filtro.","bDel":"APAGADA","bEd":"EDITADA","jump":"Clique para ir até lá","unk":"? (a mensagem não estava carregada)","sent":"enviada {d}","noText":"(sem texto / desconhecida)","unknown":"(desconhecida)","lBefore":"Antes","lAfter":"Depois","wCh":"canal {id}","wDm":"DM com: {n}","wGroup":"Grupo: {n}","wSrv":"Servidor: {g} #{c}","logWhere":"Onde","logAuthor":"Autor","logSent":"Enviada","logText":"Texto","logNotLoaded":"? (a mensagem não estava carregada nesta sessão)","logNone":"(nada / desconhecida)","ctxLog":"Registrar este servidor (DMLogger)","ctxHide":"Ocultar mensagem apagada (DMLogger)","tool":"Painel do DMLogger","tip":"Painel do DMLogger — apagadas e editadas","sDel":"Salvar mensagens apagadas","sEd":"Salvar mensagens editadas","sChat":"Mostrar apagadas/editadas no chat (ficam até depois de reiniciar o Discord)","sDays":"Por quantos dias manter mensagens apagadas no chat (0 = sem limite)","sGroups":"Registrar também grupos (DMs normais são sempre registradas)","sSelf":"Ignorar minhas próprias mensagens","sBtn":"Mostrar o botão do painel ao lado da caixa de mensagem","sGuilds":"IDs de servidores para registrar, separados por vírgula (mais fácil: clique direito no servidor → “Registrar este servidor”)","sDir":"Pasta onde o log é salvo (vazio = padrão %APPDATA%\\Vencord\\dmLogger)","sDirT":"Pasta do log","sAuto":"Verificar atualizações automaticamente (ao iniciar o Discord e a cada 6 horas)","sUpd":"Atualizações","sPanel":"Painel","dirNow":"Agora:","dirDef":" (padrão)","dirPick":"Escolher pasta…","dirReset":"Voltar ao padrão","dirOpen":"Abrir pasta","dirNote":"Ao trocar a pasta, o log existente é copiado para a nova (se ainda não estiver lá). O arquivo antigo fica; apague você mesmo se quiser.","openPanel":"Abrir o painel do DMLogger","openLog":"Abrir a pasta do log","uTitle":"DMLogger {v} está disponível","uHave":"Você tem a versão {v}.","uInfo":"Só os arquivos do DMLogger são baixados (conferidos com SHA-256), depois o Vencord é recompilado e o Discord reinicia. Outros plugins e configurações ficam.","uDone":"Pronto. Reinicie o Discord para carregar a nova versão.","uPhx":"🔥 O DMLogger agora também funciona no Discord Phoenix, pelo Sunbird. O Phoenix tem a própria cópia, que esta atualização não muda: para ter a nova versão lá, baixe de novo o instalador (escolha Discord Phoenix) ou o plugin para o Sunbird (.zip).","uPhxSetup":"Instalador","uPhxZip":"Plugin para o Sunbird (.zip)","uFail":"Não deu certo. A versão antiga fica. Tente depois ou use o instalador.","uLater":"Depois","uGo":"Baixar e reiniciar","uBusy":"Atualizando…","uRestart":"Reiniciar o Discord","uClose":"Fechar","uVer":"Versão instalada:","uCheck":"Verificar atualizações","uChecking":"Verificando…","uInstall":"Instalar {v}","uLog":"Novidades","uOk":"Você tem a versão mais recente.","uNet":"Não foi possível acessar o GitHub.","srcAll":"Todos os chats","srcChats":"Conversas","srcServers":"Servidores","srcEmpty":"Nada salvo ainda","srcNoServers":"Nenhum servidor registrado. Clique direito no servidor → “Registrar este servidor”.","srcLogged":"registrado","srcNotLogged":"não é mais registrado","stopLog":"Parar de registrar este servidor","logGroups":"Registrar grupos","srcNothingHere":"Nada apagado nem editado aqui ainda.","srcMembers":"{n} membros","tipCount":"DMLogger — {n} apagadas/editadas neste chat","jumpBtn":"Ir","sure":"Certeza?","sTheme":"Tema","th_discord":"🎮 Discord (padrão)","th_cyber":"🤖 Cyber – neon, glitch","th_anime":"🌸 Anime UwU – pastel, brilhinhos","th_terminal":"💻 Terminal – verde no preto","th_vapor":"🌴 Vaporwave – rosa e ciano","th_xmas":"🎄 Natal – neve, luzinhas e Papai Noel","th_minimal":"◻ Minimal – sem cores","sLayout":"Como as edições aparecem","ly_below":"Caixa embaixo da mensagem","ly_inline":"Na mensagem (mudanças marcadas no texto)","ly_compact":"Compacto – etiqueta pequena, clique para abrir","ly_minimal":"Minimal – só o texto antigo em cinza","sDelLayout":"Como as apagadas aparecem","dl_badge":"Etiqueta vermelha","dl_tint":"Texto vermelho","dl_strike":"Riscado","dl_faded":"Apagado","sAnim":"Animações","an_off":"Desligadas","an_subtle":"Suaves","an_fun":"Doidas (depende do tema)","sPreview":"Prévia (clique para repetir)","chip":"editada {n}× – ver","was":"era:","pvEdit":"te vejo às {t} na estação 🚉","pvDel":"era segredo 🤫"},"ru":{"del":"🗑 удалено (DMLogger)","ed1":"✏ Изменено 1 раз (DMLogger)","edN":"✏ Изменено раз: {n} (DMLogger)","showFull":"показать полные версии","showDiff":"показать изменения","verN":"Версия {n}","orig":" (оригинал)","changed":"изменена {d}","verNow":"Версия {n} (текущая) — текст сообщения выше","editN":"Правка {n}","lastE":" (последняя)","before":"до","after":"после","empty":"(пусто)","same":"(текст не изменился)","pTitle":"DMLogger — последние изменения","fAll":"Все","fDel":"Удалённые","fEd":"Изменённые","search":"Поиск (человек, место, текст)…","refresh":"Обновить","folder":"Папка","clear":"Очистить","hide":"Скрыть из чата","count":"{a} из {b} записей · лог на диске: {p}","emptyList":"Пока пусто — когда кто-то удалит или изменит сообщение, оно появится здесь.","noMatch":"Ничего не подходит под фильтр.","bDel":"УДАЛЕНО","bEd":"ИЗМЕНЕНО","jump":"Нажми, чтобы перейти туда","unk":"? (сообщение не было загружено)","sent":"отправлено {d}","noText":"(нет текста / неизвестно)","unknown":"(неизвестно)","lBefore":"До","lAfter":"После","wCh":"канал {id}","wDm":"ЛС с: {n}","wGroup":"Группа: {n}","wSrv":"Сервер: {g} #{c}","logWhere":"Где","logAuthor":"Автор","logSent":"Отправлено","logText":"Текст","logNotLoaded":"? (сообщение не было загружено в этой сессии)","logNone":"(нет / неизвестно)","ctxLog":"Логировать этот сервер (DMLogger)","ctxHide":"Скрыть удалённое сообщение (DMLogger)","tool":"Панель DMLogger","tip":"Панель DMLogger — удалённые и изменённые","sDel":"Сохранять удалённые сообщения","sEd":"Сохранять изменённые сообщения","sChat":"Показывать удалённые/изменённые в чате (остаются и после перезапуска Discord)","sDays":"Сколько дней держать удалённые сообщения в чате (0 = без ограничения)","sGroups":"Логировать и группы (обычные ЛС логируются всегда)","sSelf":"Пропускать мои сообщения","sBtn":"Показывать кнопку панели у поля ввода","sGuilds":"ID серверов для логирования через запятую (проще: правый клик по серверу → «Логировать этот сервер»)","sDir":"Папка, куда сохраняется лог (пусто = по умолчанию %APPDATA%\\Vencord\\dmLogger)","sDirT":"Папка лога","sAuto":"Проверять обновления автоматически (при запуске Discord и каждые 6 часов)","sUpd":"Обновления","sPanel":"Панель","dirNow":"Сейчас:","dirDef":" (по умолчанию)","dirPick":"Выбрать папку…","dirReset":"Вернуть по умолчанию","dirOpen":"Открыть папку","dirNote":"При смене папки существующий лог копируется в новую (если его там ещё нет). Старый файл остаётся, удали его сам, если хочешь.","openPanel":"Открыть панель DMLogger","openLog":"Открыть папку лога","uTitle":"Доступен DMLogger {v}","uHave":"У тебя версия {v}.","uInfo":"Скачиваются только файлы DMLogger (проверка SHA-256), затем Vencord пересобирается и Discord перезапускается. Другие плагины и настройки остаются.","uDone":"Готово. Перезапусти Discord, чтобы загрузить новую версию.","uPhx":"🔥 DMLogger теперь работает и в Discord Phoenix — через Sunbird. У Phoenix своя копия, это обновление её не меняет: чтобы получить там новую версию, скачайте установщик ещё раз (выберите Discord Phoenix) или плагин для Sunbird (.zip).","uPhxSetup":"Установщик","uPhxZip":"Плагин для Sunbird (.zip)","uFail":"Не получилось. Старая версия осталась. Попробуй позже или используй установщик.","uLater":"Позже","uGo":"Скачать и перезапустить","uBusy":"Обновляю…","uRestart":"Перезапустить Discord","uClose":"Закрыть","uVer":"Установленная версия:","uCheck":"Проверить обновления","uChecking":"Проверяю…","uInstall":"Установить {v}","uLog":"Изменения","uOk":"У тебя последняя версия.","uNet":"Не удалось связаться с GitHub.","srcAll":"Все чаты","srcChats":"Чаты","srcServers":"Серверы","srcEmpty":"Пока ничего не сохранено","srcNoServers":"Ни один сервер не логируется. Правый клик по серверу → «Логировать этот сервер».","srcLogged":"логируется","srcNotLogged":"больше не логируется","stopLog":"Перестать логировать этот сервер","logGroups":"Логировать группы","srcNothingHere":"Здесь пока ничего не удаляли и не меняли.","srcMembers":"участников: {n}","tipCount":"DMLogger — {n} удалённых/изменённых в этом чате","jumpBtn":"Перейти","sure":"Точно?","sTheme":"Тема","th_discord":"🎮 Discord (по умолчанию)","th_cyber":"🤖 Кибер – неон, глитч","th_anime":"🌸 Аниме UwU – пастель, блёстки","th_terminal":"💻 Терминал – зелёный на чёрном","th_vapor":"🌴 Вейпорвейв – розовый и голубой","th_xmas":"🎄 Новый год – снег, гирлянда и Дед Мороз","th_minimal":"◻ Минимал – без цветов","sLayout":"Как выглядят правки","ly_below":"Блок под сообщением","ly_inline":"В сообщении (изменения отмечены в тексте)","ly_compact":"Компактно – метка, нажми, чтобы открыть","ly_minimal":"Минимально – только старый текст серым","sDelLayout":"Как выглядят удалённые","dl_badge":"Красная метка","dl_tint":"Красный текст","dl_strike":"Зачёркнуто","dl_faded":"Приглушённо","sAnim":"Анимации","an_off":"Выкл.","an_subtle":"Лёгкие","an_fun":"Безумные (зависят от темы)","sPreview":"Предпросмотр (нажми, чтобы повторить)","chip":"изменено {n}× – показать","was":"было:","pvEdit":"встречаемся в {t} на вокзале 🚉","pvDel":"это был секрет 🤫"},"uk":{"del":"🗑 видалено (DMLogger)","ed1":"✏ Змінено 1 раз (DMLogger)","edN":"✏ Змінено разів: {n} (DMLogger)","showFull":"показати повні версії","showDiff":"показати зміни","verN":"Версія {n}","orig":" (оригінал)","changed":"змінена {d}","verNow":"Версія {n} (поточна) — текст повідомлення вище","editN":"Правка {n}","lastE":" (остання)","before":"до","after":"після","empty":"(порожньо)","same":"(текст не змінився)","pTitle":"DMLogger — останні зміни","fAll":"Усе","fDel":"Видалені","fEd":"Змінені","search":"Пошук (людина, місце, текст)…","refresh":"Оновити","folder":"Папка","clear":"Очистити","hide":"Сховати з чату","count":"{a} з {b} записів · лог на диску: {p}","emptyList":"Поки порожньо — коли хтось видалить або змінить повідомлення, воно з'явиться тут.","noMatch":"Нічого не підходить під фільтр.","bDel":"ВИДАЛЕНО","bEd":"ЗМІНЕНО","jump":"Натисни, щоб перейти туди","unk":"? (повідомлення не було завантажене)","sent":"надіслано {d}","noText":"(немає тексту / невідомо)","unknown":"(невідомо)","lBefore":"До","lAfter":"Після","wCh":"канал {id}","wDm":"ПП з: {n}","wGroup":"Група: {n}","wSrv":"Сервер: {g} #{c}","logWhere":"Де","logAuthor":"Автор","logSent":"Надіслано","logText":"Текст","logNotLoaded":"? (повідомлення не було завантажене в цій сесії)","logNone":"(немає / невідомо)","ctxLog":"Логувати цей сервер (DMLogger)","ctxHide":"Сховати видалене повідомлення (DMLogger)","tool":"Панель DMLogger","tip":"Панель DMLogger — видалені та змінені","sDel":"Зберігати видалені повідомлення","sEd":"Зберігати змінені повідомлення","sChat":"Показувати видалені/змінені в чаті (лишаються й після перезапуску Discord)","sDays":"Скільки днів тримати видалені повідомлення в чаті (0 = без обмеження)","sGroups":"Логувати й групи (звичайні ПП логуються завжди)","sSelf":"Пропускати мої повідомлення","sBtn":"Показувати кнопку панелі біля поля введення","sGuilds":"ID серверів для логування через кому (простіше: правий клік на сервер → «Логувати цей сервер»)","sDir":"Папка, куди зберігається лог (порожньо = типово %APPDATA%\\Vencord\\dmLogger)","sDirT":"Папка логу","sAuto":"Перевіряти оновлення автоматично (під час запуску Discord і кожні 6 годин)","sUpd":"Оновлення","sPanel":"Панель","dirNow":"Зараз:","dirDef":" (типова)","dirPick":"Вибрати папку…","dirReset":"Повернути типову","dirOpen":"Відкрити папку","dirNote":"Під час зміни папки наявний лог копіюється в нову (якщо його там ще немає). Старий файл лишається, видали його сам, якщо хочеш.","openPanel":"Відкрити панель DMLogger","openLog":"Відкрити папку логу","uTitle":"Доступний DMLogger {v}","uHave":"У тебе версія {v}.","uInfo":"Завантажуються лише файли DMLogger (перевірка SHA-256), потім Vencord перезбирається і Discord перезапускається. Інші плагіни й налаштування лишаються.","uDone":"Готово. Перезапусти Discord, щоб завантажити нову версію.","uPhx":"🔥 DMLogger тепер працює і в Discord Phoenix — через Sunbird. У Phoenix своя копія, це оновлення її не змінює: щоб отримати там нову версію, завантажте інсталятор ще раз (виберіть Discord Phoenix) або плагін для Sunbird (.zip).","uPhxSetup":"Інсталятор","uPhxZip":"Плагін для Sunbird (.zip)","uFail":"Не вдалося. Стара версія лишилась. Спробуй пізніше або скористайся інсталятором.","uLater":"Пізніше","uGo":"Завантажити й перезапустити","uBusy":"Оновлюю…","uRestart":"Перезапустити Discord","uClose":"Закрити","uVer":"Встановлена версія:","uCheck":"Перевірити оновлення","uChecking":"Перевіряю…","uInstall":"Встановити {v}","uLog":"Зміни","uOk":"У тебе остання версія.","uNet":"Не вдалося зв'язатися з GitHub.","srcAll":"Усі чати","srcChats":"Чати","srcServers":"Сервери","srcEmpty":"Поки нічого не збережено","srcNoServers":"Жоден сервер не логується. Правий клік на сервер → «Логувати цей сервер».","srcLogged":"логується","srcNotLogged":"більше не логується","stopLog":"Перестати логувати цей сервер","logGroups":"Логувати групи","srcNothingHere":"Тут поки нічого не видаляли й не змінювали.","srcMembers":"учасників: {n}","tipCount":"DMLogger — {n} видалених/змінених у цьому чаті","jumpBtn":"Перейти","sure":"Точно?","sTheme":"Тема","th_discord":"🎮 Discord (типова)","th_cyber":"🤖 Кібер – неон, глітч","th_anime":"🌸 Аніме UwU – пастель, блискітки","th_terminal":"💻 Термінал – зелене на чорному","th_vapor":"🌴 Вейпорвейв – рожевий і блакитний","th_xmas":"🎄 Різдво – сніг, гірлянда й Санта","th_minimal":"◻ Мінімал – без кольорів","sLayout":"Як виглядають правки","ly_below":"Блок під повідомленням","ly_inline":"У повідомленні (зміни позначені в тексті)","ly_compact":"Компактно – мітка, натисни, щоб відкрити","ly_minimal":"Мінімально – лише старий текст сірим","sDelLayout":"Як виглядають видалені","dl_badge":"Червона мітка","dl_tint":"Червоний текст","dl_strike":"Закреслено","dl_faded":"Приглушено","sAnim":"Анімації","an_off":"Вимк.","an_subtle":"Легкі","an_fun":"Шалені (залежать від теми)","sPreview":"Попередній перегляд (натисни, щоб повторити)","chip":"змінено {n}× – показати","was":"було:","pvEdit":"бачимось о {t} на вокзалі 🚉","pvDel":"це був секрет 🤫"},"tr":{"del":"🗑 silindi (DMLogger)","ed1":"✏ 1 kez düzenlendi (DMLogger)","edN":"✏ {n} kez düzenlendi (DMLogger)","showFull":"tam sürümleri göster","showDiff":"değişiklikleri göster","verN":"Sürüm {n}","orig":" (orijinal)","changed":"değişti {d}","verNow":"Sürüm {n} (güncel) — yukarıdaki mesaj metni","editN":"Düzenleme {n}","lastE":" (son)","before":"önce","after":"sonra","empty":"(boş)","same":"(metin değişmedi)","pTitle":"DMLogger — son değişiklikler","fAll":"Tümü","fDel":"Silinenler","fEd":"Düzenlenenler","search":"Ara (kişi, yer, metin)…","refresh":"Yenile","folder":"Klasör","clear":"Temizle","hide":"Sohbetten gizle","count":"{a} / {b} kayıt · diskteki günlük: {p}","emptyList":"Henüz boş — biri bir şey silerse ya da düzenlerse burada görünür.","noMatch":"Filtreye uyan bir şey yok.","bDel":"SİLİNDİ","bEd":"DÜZENLENDİ","jump":"Oraya gitmek için tıkla","unk":"? (mesaj yüklenmemişti)","sent":"gönderildi {d}","noText":"(metin yok / bilinmiyor)","unknown":"(bilinmiyor)","lBefore":"Önce","lAfter":"Sonra","wCh":"kanal {id}","wDm":"DM: {n}","wGroup":"Grup: {n}","wSrv":"Sunucu: {g} #{c}","logWhere":"Nerede","logAuthor":"Yazar","logSent":"Gönderildi","logText":"Metin","logNotLoaded":"? (mesaj bu oturumda yüklenmemişti)","logNone":"(yok / bilinmiyor)","ctxLog":"Bu sunucuyu kaydet (DMLogger)","ctxHide":"Silinen mesajı gizle (DMLogger)","tool":"DMLogger paneli","tip":"DMLogger paneli — silinen ve düzenlenen","sDel":"Silinen mesajları kaydet","sEd":"Düzenlenen mesajları kaydet","sChat":"Silinen/düzenlenenleri sohbette göster (Discord yeniden başlasa da kalır)","sDays":"Silinen mesajlar sohbette kaç gün kalsın (0 = sınırsız)","sGroups":"Grup DM'lerini de kaydet (normal DM'ler her zaman kaydedilir)","sSelf":"Kendi mesajlarımı atla","sBtn":"Panel düğmesini mesaj kutusunun yanında göster","sGuilds":"Kaydedilecek sunucu ID'leri, virgülle (daha kolayı: sunucuya sağ tık → “Bu sunucuyu kaydet”)","sDir":"Günlüğün kaydedildiği klasör (boş = varsayılan %APPDATA%\\Vencord\\dmLogger)","sDirT":"Günlük klasörü","sAuto":"Güncellemeleri otomatik denetle (Discord açılınca ve her 6 saatte)","sUpd":"Güncellemeler","sPanel":"Panel","dirNow":"Şu an:","dirDef":" (varsayılan)","dirPick":"Klasör seç…","dirReset":"Varsayılana dön","dirOpen":"Klasörü aç","dirNote":"Klasörü değiştirince mevcut günlük yenisine kopyalanır (orada yoksa). Eski dosya kalır; istersen kendin sil.","openPanel":"DMLogger panelini aç","openLog":"Günlük klasörünü aç","uTitle":"DMLogger {v} hazır","uHave":"Sende {v} sürümü var.","uInfo":"Yalnızca DMLogger dosyaları indirilir (SHA-256 ile denetlenir), sonra Vencord yeniden derlenir ve Discord yeniden başlar. Diğer eklentiler ve ayarlar kalır.","uDone":"Tamam. Yeni sürümü yüklemek için Discord'u yeniden başlat.","uPhx":"🔥 DMLogger artık Sunbird ile Discord Phoenix'te de çalışıyor. Phoenix'in kendi kopyası var ve bu güncelleme onu değiştirmez: yeni sürümü orada da almak için kurulumu yeniden indir (Discord Phoenix'i seç) ya da Sunbird eklentisini (.zip) indir.","uPhxSetup":"Kurulum","uPhxZip":"Sunbird eklentisi (.zip)","uFail":"Olmadı. Eski sürüm duruyor. Sonra dene ya da yükleyiciyi kullan.","uLater":"Sonra","uGo":"İndir ve yeniden başlat","uBusy":"Güncelleniyor…","uRestart":"Discord'u yeniden başlat","uClose":"Kapat","uVer":"Kurulu sürüm:","uCheck":"Güncellemeleri denetle","uChecking":"Denetleniyor…","uInstall":"{v} kur","uLog":"Değişiklikler","uOk":"En son sürüm sende.","uNet":"GitHub'a ulaşılamadı.","srcAll":"Tüm sohbetler","srcChats":"Sohbetler","srcServers":"Sunucular","srcEmpty":"Henüz bir şey kaydedilmedi","srcNoServers":"Kaydedilen sunucu yok. Sunucuya sağ tık → “Bu sunucuyu kaydet”.","srcLogged":"kaydediliyor","srcNotLogged":"artık kaydedilmiyor","stopLog":"Bu sunucuyu kaydetmeyi bırak","logGroups":"Grup DM'lerini kaydet","srcNothingHere":"Burada henüz silinen ya da düzenlenen bir şey yok.","srcMembers":"{n} üye","tipCount":"DMLogger — bu sohbette {n} silinen/düzenlenen","jumpBtn":"Git","sure":"Emin misin?","sTheme":"Tema","th_discord":"🎮 Discord (varsayılan)","th_cyber":"🤖 Siber – neon, glitch","th_anime":"🌸 Anime UwU – pastel, ışıltı","th_terminal":"💻 Terminal – siyah üstüne yeşil","th_vapor":"🌴 Vaporwave – pembe ve camgöbeği","th_xmas":"🎄 Yılbaşı – kar, ışıklar ve Noel Baba","th_minimal":"◻ Minimal – renksiz","sLayout":"Düzenlemeler nasıl görünsün","ly_below":"Mesajın altında kutu","ly_inline":"Mesajın içinde (değişiklikler metinde işaretli)","ly_compact":"Kompakt – küçük etiket, açmak için tıkla","ly_minimal":"Minimal – yalnızca gri eski metin","sDelLayout":"Silinenler nasıl görünsün","dl_badge":"Kırmızı etiket","dl_tint":"Kırmızı metin","dl_strike":"Üstü çizili","dl_faded":"Soluk","sAnim":"Animasyonlar","an_off":"Kapalı","an_subtle":"Hafif","an_fun":"Çılgın (temaya göre)","sPreview":"Önizleme (tekrar için tıkla)","chip":"{n}× düzenlendi – göster","was":"önceki:","pvEdit":"saat {t}'da istasyonda görüşürüz 🚉","pvDel":"o bir sırdı 🤫"},"ja":{"del":"🗑 削除済み (DMLogger)","ed1":"✏ 1 回編集 (DMLogger)","edN":"✏ {n} 回編集 (DMLogger)","showFull":"全バージョンを表示","showDiff":"変更を表示","verN":"バージョン {n}","orig":"（元）","changed":"変更 {d}","verNow":"バージョン {n}（現在）— 上のメッセージ本文","editN":"編集 {n}","lastE":"（最新）","before":"前","after":"後","empty":"（空）","same":"（本文の変更なし）","pTitle":"DMLogger — 最近の変更","fAll":"すべて","fDel":"削除","fEd":"編集","search":"検索（人・場所・本文）…","refresh":"更新","folder":"フォルダー","clear":"消去","hide":"チャットから隠す","count":"{b} 件中 {a} 件 · ディスク上のログ: {p}","emptyList":"まだ何もありません。誰かが削除・編集するとここに表示されます。","noMatch":"フィルターに一致するものはありません。","bDel":"削除","bEd":"編集","jump":"クリックで移動","unk":"?（メッセージが読み込まれていませんでした）","sent":"送信 {d}","noText":"（本文なし / 不明）","unknown":"（不明）","lBefore":"前","lAfter":"後","wCh":"チャンネル {id}","wDm":"DM: {n}","wGroup":"グループ: {n}","wSrv":"サーバー: {g} #{c}","logWhere":"場所","logAuthor":"送信者","logSent":"送信","logText":"本文","logNotLoaded":"?（このセッションで読み込まれていませんでした）","logNone":"（なし / 不明）","ctxLog":"このサーバーを記録 (DMLogger)","ctxHide":"削除済みメッセージを隠す (DMLogger)","tool":"DMLogger パネル","tip":"DMLogger パネル — 削除・編集","sDel":"削除されたメッセージを保存","sEd":"編集されたメッセージを保存","sChat":"削除・編集をチャットに表示（Discord 再起動後も残ります）","sDays":"削除メッセージをチャットに残す日数（0 = 無制限）","sGroups":"グループDMも記録（通常のDMは常に記録）","sSelf":"自分のメッセージは除外","sBtn":"入力欄の横にパネルボタンを表示","sGuilds":"記録するサーバーID（カンマ区切り。サーバーを右クリック →「このサーバーを記録」の方が簡単）","sDir":"ログの保存先フォルダー（空 = 既定 %APPDATA%\\Vencord\\dmLogger）","sDirT":"ログフォルダー","sAuto":"更新を自動で確認（Discord 起動時と 6 時間ごと）","sUpd":"更新","sPanel":"パネル","dirNow":"現在:","dirDef":"（既定）","dirPick":"フォルダーを選ぶ…","dirReset":"既定に戻す","dirOpen":"フォルダーを開く","dirNote":"フォルダーを変えると、既存のログが新しいフォルダーにコピーされます（まだない場合）。古いファイルは残るので、必要なら自分で削除してください。","openPanel":"DMLogger パネルを開く","openLog":"ログフォルダーを開く","uTitle":"DMLogger {v} があります","uHave":"現在のバージョンは {v} です。","uInfo":"DMLogger のファイルだけをダウンロードし（SHA-256 で確認）、Vencord を再ビルドして Discord を再起動します。ほかのプラグインや設定はそのままです。","uDone":"完了。新しいバージョンを読み込むには Discord を再起動してください。","uPhx":"🔥 DMLogger は Sunbird 経由で Discord Phoenix でも動くようになりました。Phoenix には別のコピーがあり、この更新では変わりません。Phoenix でも新しいバージョンにするには、インストーラーをもう一度ダウンロードする（Discord Phoenix を選択）か、Sunbird 用プラグイン（.zip）をダウンロードしてください。","uPhxSetup":"インストーラー","uPhxZip":"Sunbird 用プラグイン（.zip）","uFail":"失敗しました。古いバージョンのままです。あとで再試行するか、インストーラーを使ってください。","uLater":"あとで","uGo":"ダウンロードして再起動","uBusy":"更新中…","uRestart":"Discord を再起動","uClose":"閉じる","uVer":"インストール済み:","uCheck":"更新を確認","uChecking":"確認中…","uInstall":"{v} をインストール","uLog":"更新履歴","uOk":"最新バージョンです。","uNet":"GitHub に接続できませんでした。","srcAll":"すべてのチャット","srcChats":"チャット","srcServers":"サーバー","srcEmpty":"まだ何も保存されていません","srcNoServers":"記録中のサーバーはありません。サーバーを右クリック →「このサーバーを記録」。","srcLogged":"記録中","srcNotLogged":"記録停止","stopLog":"このサーバーの記録をやめる","logGroups":"グループDMを記録","srcNothingHere":"ここではまだ削除・編集はありません。","srcMembers":"{n} 人","tipCount":"DMLogger — このチャットで {n} 件の削除・編集","jumpBtn":"移動","sure":"本当に？","sTheme":"テーマ","th_discord":"🎮 Discord（既定）","th_cyber":"🤖 サイバー – ネオン、グリッチ","th_anime":"🌸 アニメ UwU – パステル、キラキラ","th_terminal":"💻 ターミナル – 黒地に緑","th_vapor":"🌴 ヴェイパーウェイヴ – ピンクとシアン","th_xmas":"🎄 クリスマス – 雪、イルミネーション、サンタ","th_minimal":"◻ ミニマル – 色なし","sLayout":"編集の表示","ly_below":"メッセージの下に枠","ly_inline":"メッセージ内（本文で変更を表示）","ly_compact":"コンパクト – 小さなラベル、クリックで展開","ly_minimal":"ミニマル – 古い文だけをグレーで","sDelLayout":"削除の表示","dl_badge":"赤いラベル","dl_tint":"赤い文字","dl_strike":"取り消し線","dl_faded":"薄く表示","sAnim":"アニメーション","an_off":"オフ","an_subtle":"控えめ","an_fun":"ハデ（テーマにより変化）","sPreview":"プレビュー（クリックで再生）","chip":"{n} 回編集 – 表示","was":"前：","pvEdit":"{t}時に駅で会おう 🚉","pvDel":"それは秘密だった 🤫"},"zh":{"del":"🗑 已删除 (DMLogger)","ed1":"✏ 已编辑 1 次 (DMLogger)","edN":"✏ 已编辑 {n} 次 (DMLogger)","showFull":"显示完整版本","showDiff":"显示改动","verN":"版本 {n}","orig":"（原始）","changed":"修改于 {d}","verNow":"版本 {n}（当前）— 即上方的消息内容","editN":"编辑 {n}","lastE":"（最新）","before":"之前","after":"之后","empty":"（空）","same":"（内容无变化）","pTitle":"DMLogger — 最近的改动","fAll":"全部","fDel":"已删除","fEd":"已编辑","search":"搜索（人、位置、内容）…","refresh":"刷新","folder":"文件夹","clear":"清空","hide":"从聊天中隐藏","count":"{b} 条中的 {a} 条 · 磁盘日志：{p}","emptyList":"还没有内容——有人删除或编辑消息时会显示在这里。","noMatch":"没有符合筛选的内容。","bDel":"已删除","bEd":"已编辑","jump":"点击前往","unk":"?（消息未加载）","sent":"发送于 {d}","noText":"（无内容 / 未知）","unknown":"（未知）","lBefore":"之前","lAfter":"之后","wCh":"频道 {id}","wDm":"私信：{n}","wGroup":"群组：{n}","wSrv":"服务器：{g} #{c}","logWhere":"位置","logAuthor":"作者","logSent":"发送","logText":"内容","logNotLoaded":"?（本次会话中消息未加载）","logNone":"（无 / 未知）","ctxLog":"记录此服务器 (DMLogger)","ctxHide":"隐藏已删除的消息 (DMLogger)","tool":"DMLogger 面板","tip":"DMLogger 面板 — 已删除和已编辑","sDel":"保存被删除的消息","sEd":"保存被编辑的消息","sChat":"在聊天中显示已删除/已编辑（Discord 重启后仍保留）","sDays":"已删除消息在聊天中保留的天数（0 = 不限）","sGroups":"也记录群聊（普通私信始终记录）","sSelf":"跳过我自己的消息","sBtn":"在输入框旁显示面板按钮","sGuilds":"要记录的服务器 ID，用逗号分隔（更简单：右键服务器 →“记录此服务器”）","sDir":"日志保存的文件夹（留空 = 默认 %APPDATA%\\Vencord\\dmLogger）","sDirT":"日志文件夹","sAuto":"自动检查更新（Discord 启动时及每 6 小时）","sUpd":"更新","sPanel":"面板","dirNow":"当前：","dirDef":"（默认）","dirPick":"选择文件夹…","dirReset":"恢复默认","dirOpen":"打开文件夹","dirNote":"更改文件夹后，现有日志会复制到新文件夹（如果那里还没有）。旧文件会保留，如需要请自行删除。","openPanel":"打开 DMLogger 面板","openLog":"打开日志文件夹","uTitle":"DMLogger {v} 可用","uHave":"你当前是 {v} 版本。","uInfo":"只下载 DMLogger 的文件（用 SHA-256 校验），然后重新构建 Vencord 并重启 Discord。其他插件和设置保持不变。","uDone":"完成。重启 Discord 以加载新版本。","uPhx":"🔥 DMLogger 现在也能通过 Sunbird 在 Discord Phoenix 中使用。Phoenix 有自己的副本，本次更新不会改变它：要在那里也用上新版本，请重新下载安装程序（选择 Discord Phoenix）或下载 Sunbird 插件（.zip）。","uPhxSetup":"安装程序","uPhxZip":"Sunbird 插件（.zip）","uFail":"没有成功，旧版本保留。请稍后再试或使用安装器。","uLater":"稍后","uGo":"下载并重启","uBusy":"正在更新…","uRestart":"重启 Discord","uClose":"关闭","uVer":"已安装版本：","uCheck":"检查更新","uChecking":"检查中…","uInstall":"安装 {v}","uLog":"更新日志","uOk":"已是最新版本。","uNet":"无法连接 GitHub。","srcAll":"所有聊天","srcChats":"聊天","srcServers":"服务器","srcEmpty":"还没有保存任何内容","srcNoServers":"没有记录任何服务器。右键服务器 →“记录此服务器”。","srcLogged":"记录中","srcNotLogged":"已停止记录","stopLog":"停止记录此服务器","logGroups":"记录群聊","srcNothingHere":"这里还没有删除或编辑过的内容。","srcMembers":"{n} 名成员","tipCount":"DMLogger — 此聊天中有 {n} 条删除/编辑","jumpBtn":"前往","sure":"确定？","sTheme":"主题","th_discord":"🎮 Discord（默认）","th_cyber":"🤖 赛博 – 霓虹、故障风","th_anime":"🌸 动漫 UwU – 粉彩、闪闪","th_terminal":"💻 终端 – 黑底绿字","th_vapor":"🌴 蒸汽波 – 粉与青","th_xmas":"🎄 圣诞 – 雪花、彩灯和圣诞老人","th_minimal":"◻ 极简 – 无颜色","sLayout":"编辑的显示方式","ly_below":"消息下方的框","ly_inline":"在消息中（在文字里标出改动）","ly_compact":"紧凑 – 小标签，点击展开","ly_minimal":"极简 – 只显示灰色旧文字","sDelLayout":"删除的显示方式","dl_badge":"红色标签","dl_tint":"红色文字","dl_strike":"删除线","dl_faded":"变淡","sAnim":"动画","an_off":"关闭","an_subtle":"轻微","an_fun":"疯狂（随主题变化）","sPreview":"预览（点击重播）","chip":"编辑了 {n} 次 – 查看","was":"原为：","pvEdit":"{t}点车站见 🚉","pvDel":"那是个秘密 🤫"}}/*I18N*/;

/** Język interfejsu Discorda (pl, en-US, pt-BR, zh-CN…) → jeden z naszych. */
function lang(): string {
    let l = "";
    try { l = LocaleStore?.locale ?? ""; } catch { /* Discord jeszcze nie gotowy */ }
    l = (l || navigator.language || "en").toLowerCase();
    const c = l.slice(0, 2);
    return I18N[c] ? c : "en";
}

function t(key: string, vars: Record<string, string | number> = {}): string {
    const s = I18N[lang()]?.[key] ?? I18N.en[key] ?? key;
    return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

/** Format daty w języku Discorda. */
function dateTag() { return lang() === "en" ? "en-GB" : lang(); }

type Kind = "USUNIĘTO" | "EDYTOWANO";

interface CachedMsg {
    content: string;
    authorId: string;
    authorName: string;
    attachments: string[];
    timestamp: string;
}

interface LogEntry {
    at: string;
    kind: Kind;
    channelId: string;
    guildId: string | null;
    where: string;
    messageId: string;
    authorId: string | null;
    author: string | null;
    sentAt: string | null;
    content: string | null;
    newContent: string | null;
    attachments: string[];
}

// Discord NIE wysyła treści przy usunięciu — dlatego trzymamy w pamięci
// wszystko co przeszło przez klienta w tej sesji, żeby wiedzieć co usunięto.
const cache = new Map<string, CachedMsg>();
const MAX_CACHE = 30000;

// Stan dla podglądu w chacie:
/** Set/Map, które po każdej zmianie odświeżają reguły CSS dla wiadomości (układy i style usuniętych). */
class WatchedSet<T> extends Set<T> {
    add(v: T) { super.add(v); bumpStyle(); return this; }
    delete(v: T) { const r = super.delete(v); bumpStyle(); return r; }
    clear() { super.clear(); bumpStyle(); }
}
class WatchedMap<K, V> extends Map<K, V> {
    set(k: K, v: V) { super.set(k, v); bumpStyle(); return this; }
    delete(k: K) { const r = super.delete(k); bumpStyle(); return r; }
    clear() { super.clear(); bumpStyle(); }
}

const deletedIds = new WatchedSet<string>();              // wiadomości oznaczone jako usunięte
// id -> wszystkie poprzednie wersje wiadomości (od najstarszej), aktualna treść to sama wiadomość
interface EditVersion { content: string; at: number; }
const editHistory = new WatchedMap<string, EditVersion[]>();

// ---------- "widma": usunięte wiadomości trzymane między restartami ----------
//
// Discord po restarcie ściąga wiadomości od nowa z serwera, więc usuniętych już tam
// nie ma. Dlatego przy usunięciu robimy pełny zrzut wiadomości (w formacie surowego
// API Discorda) do IndexedDB Vencorda, a potem przy LOAD_MESSAGES_SUCCESS wstrzykujemy
// je z powrotem do listy – Discord renderuje je jak zwykłe wiadomości, a nasza
// plakietka oznacza je jako usunięte.

interface Ghost {
    raw: any;        // surowa wiadomość w formacie API (id, content, author, attachments…)
    deletedAt: number;
}

const GHOSTS_KEY = "DMLogger_ghosts";
const EDITS_KEY = "DMLogger_edits";
const HIDDEN_KEY = "DMLogger_hidden";
const MAX_GHOSTS_PER_CHANNEL = 300;
const MAX_EDITS = 3000;

// channelId -> messageId -> Ghost
let ghosts: Record<string, Record<string, Ghost>> = {};
// messageId -> { channelId, at (ostatnia edycja), history: poprzednie wersje od najstarszej }
interface EditRecord { channelId: string; at: number; history: EditVersion[]; before?: string; }
let edits: Record<string, EditRecord> = {};
const MAX_VERSIONS = 50; // max zapamiętanych wersji jednej wiadomości
// id wiadomości, które użytkownik ręcznie ukrył — import z pliku ich nie przywraca
let hidden: string[] = [];
const hiddenSet = new Set<string>();

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
        saveTimer = undefined;
        try {
            await DataStore.set(GHOSTS_KEY, ghosts);
            await DataStore.set(EDITS_KEY, edits);
            await DataStore.set(HIDDEN_KEY, hidden);
        } catch (e) {
            console.error("[DMLogger] Nie udało się zapisać widm:", e);
        }
    }, 400);
}

async function loadPersisted() {
    try {
        ghosts = (await DataStore.get(GHOSTS_KEY)) ?? {};
        edits = (await DataStore.get(EDITS_KEY)) ?? {};
        hidden = (await DataStore.get(HIDDEN_KEY)) ?? [];
    } catch (e) {
        console.error("[DMLogger] Nie udało się wczytać widm:", e);
        ghosts = {};
        edits = {};
        hidden = [];
    }
    hiddenSet.clear();
    for (const id of hidden) hiddenSet.add(id);

    // migracja edycji ze starego formatu (jedno pole "before") na listę wersji
    for (const e of Object.values(edits)) {
        if (!Array.isArray(e.history)) {
            e.history = [{ content: e.before ?? "", at: e.at }];
            delete e.before;
        }
    }

    // dołóż to, co jest w pliku logu, a czego nie ma jeszcze w bazie widm
    // (wiadomości usunięte zanim ta funkcja istniała)
    await importFromLog();

    // wyrzuć stare (ustawienie ghostDays), zbuduj stan w pamięci
    const maxAge = Math.max(0, settings.store.ghostDays) * 86_400_000;
    const cutoff = maxAge > 0 ? Date.now() - maxAge : 0;
    let changed = false;

    for (const chId of Object.keys(ghosts)) {
        for (const [id, g] of Object.entries(ghosts[chId])) {
            if (cutoff && g.deletedAt < cutoff) { delete ghosts[chId][id]; changed = true; continue; }
            deletedIds.add(id);
        }
        if (Object.keys(ghosts[chId]).length === 0) { delete ghosts[chId]; changed = true; }
    }
    for (const [id, e] of Object.entries(edits)) {
        if (cutoff && e.at < cutoff) { delete edits[id]; changed = true; continue; }
        editHistory.set(id, e.history);
    }
    if (changed) scheduleSave();
}

/** "Nazwa (@user)" albo "@user" → { global_name, username } */
function parseAuthorName(s: string | null): { global_name: string | null; username: string; } {
    if (!s) return { global_name: null, username: "?" };
    const m = /^(.*?)\s*\(@([^)]+)\)$/.exec(s);
    if (m) return { global_name: m[1] || null, username: m[2] };
    return { global_name: null, username: s.replace(/^@/, "") || "?" };
}

/** Składa surową wiadomość z wpisu w dm-log.jsonl (mniej danych niż przy zrzucie na żywo, ale wystarczy). */
function rawFromLogEntry(e: LogEntry): any {
    const user = e.authorId ? UserStore.getUser(e.authorId) : null;
    const parsed = parseAuthorName(e.author);

    return {
        id: e.messageId,
        channel_id: e.channelId,
        type: 0,
        content: e.content ?? "",
        author: {
            id: e.authorId ?? "0",
            username: user?.username ?? parsed.username,
            discriminator: user?.discriminator ?? "0",
            avatar: user?.avatar ?? null,
            global_name: user?.globalName ?? parsed.global_name,
            bot: !!user?.bot,
            public_flags: 0
        },
        attachments: (e.attachments ?? []).map((url, i) => {
            let filename = "plik";
            try { filename = decodeURIComponent(new URL(url).pathname.split("/").pop() || filename); } catch { /* nie URL */ }
            return { id: String(i), filename, url, proxy_url: url, size: 0, spoiler: false };
        }),
        embeds: [],
        mentions: [],
        mention_roles: [],
        mention_everyone: false,
        pinned: false,
        tts: false,
        timestamp: e.sentAt ?? e.at,
        edited_timestamp: null,
        flags: 0,
        components: []
    };
}

/** Przywraca widma z pliku logu (wpisy USUNIĘTO/EDYTOWANO, których nie ma jeszcze w bazie). */
async function importFromLog() {
    let fromFile: LogEntry[];
    try {
        fromFile = await Native.readRecent(settings.store.logDir, 100_000) as LogEntry[];
    } catch (e) {
        console.error("[DMLogger] Nie udało się wczytać logu do importu:", e);
        return;
    }

    let changed = 0;
    const logHistory: Record<string, EditRecord> = {};
    // readRecent zwraca od najnowszego — idziemy od najstarszego, żeby wersje edycji były po kolei
    for (const e of fromFile.reverse()) {
        if (!e?.messageId || !e.channelId || !/^\d+$/.test(e.messageId)) continue;
        if (hiddenSet.has(e.messageId)) continue;

        if (e.kind === "USUNIĘTO") {
            if (ghosts[e.channelId]?.[e.messageId]) continue;
            const ch = (ghosts[e.channelId] ??= {});
            ch[e.messageId] = { raw: rawFromLogEntry(e), deletedAt: Date.parse(e.at) || Date.now() };
            changed++;
        } else if (e.kind === "EDYTOWANO") {
            // każdy wpis EDYTOWANO w logu to jedna poprzednia wersja ("Przed")
            const at = Date.parse(e.at) || Date.now();
            const list = (logHistory[e.messageId] ??= { channelId: e.channelId, at, history: [] });
            list.history.push({ content: e.content ?? "", at });
            list.at = at;
        }
    }

    // log jest pełniejszy (np. sprzed tej wersji pluginu) → bierzemy jego historię
    for (const [id, rec] of Object.entries(logHistory)) {
        const have = edits[id]?.history?.length ?? 0;
        if (rec.history.length > have) {
            rec.history = rec.history.slice(-MAX_VERSIONS);
            edits[id] = rec;
            changed++;
        }
    }

    if (changed) {
        console.log(`[DMLogger] Przywrócono z pliku logu ${changed} wpisów.`);
        scheduleSave();
    }
}

/** Składa surowy obiekt wiadomości (format API) z rekordu MessageStore albo z naszego cache. */
function toRaw(channelId: string, id: string, m: any, cached: CachedMsg | null): any {
    const authorId = m?.author?.id ?? cached?.authorId ?? "0";
    const user = m?.author ?? UserStore.getUser(authorId);

    const author = {
        id: authorId,
        username: user?.username ?? (cached?.authorName?.replace(/^.*@/, "") || "?"),
        discriminator: user?.discriminator ?? "0",
        avatar: user?.avatar ?? null,
        global_name: user?.globalName ?? user?.global_name ?? null,
        bot: !!user?.bot,
        public_flags: user?.publicFlags ?? 0
    };

    const attachments = (m?.attachments ?? []).map((a: any, i: number) => ({
        id: a.id ?? String(i),
        filename: a.filename ?? "plik",
        url: a.url ?? a.proxy_url ?? "",
        proxy_url: a.proxy_url ?? a.url ?? "",
        size: a.size ?? 0,
        content_type: a.content_type ?? a.contentType ?? undefined,
        width: a.width ?? undefined,
        height: a.height ?? undefined,
        spoiler: !!a.spoiler
    }));

    const ts = m?.timestamp
        ? (typeof m.timestamp === "string" ? m.timestamp : (m.timestamp?.toISOString?.() ?? new Date(m.timestamp).toISOString()))
        : (cached?.timestamp || new Date().toISOString());

    const raw: any = {
        id,
        channel_id: channelId,
        type: 0,
        content: m?.content ?? cached?.content ?? "",
        author,
        attachments,
        embeds: [],
        mentions: [],
        mention_roles: [],
        mention_everyone: false,
        pinned: false,
        tts: false,
        timestamp: ts,
        edited_timestamp: null,
        flags: 0,
        components: []
    };
    if (m?.messageReference?.message_id) {
        raw.type = 19;
        raw.message_reference = {
            channel_id: m.messageReference.channel_id ?? channelId,
            guild_id: m.messageReference.guild_id,
            message_id: m.messageReference.message_id
        };
    }
    return raw;
}

function addGhost(channelId: string, id: string, m: any, cached: CachedMsg | null) {
    const ch = (ghosts[channelId] ??= {});
    ch[id] = { raw: toRaw(channelId, id, m, cached), deletedAt: Date.now() };

    const keys = Object.keys(ch);
    if (keys.length > MAX_GHOSTS_PER_CHANNEL) {
        keys.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
        for (const k of keys.slice(0, keys.length - MAX_GHOSTS_PER_CHANNEL)) {
            delete ch[k];
            deletedIds.delete(k);
        }
    }
    scheduleSave();
}

/** Dopisuje kolejną poprzednią wersję wiadomości do historii edycji. */
function addEdit(channelId: string, id: string, before: string) {
    const now = Date.now();
    const rec = (edits[id] ??= { channelId, at: now, history: [] });
    const last = rec.history[rec.history.length - 1];
    // nie dubluj, jeśli ta sama treść już jest ostatnią wersją
    if (!last || last.content !== before) rec.history.push({ content: before, at: now });
    if (rec.history.length > MAX_VERSIONS) rec.history.splice(0, rec.history.length - MAX_VERSIONS);
    rec.at = now;
    editHistory.set(id, rec.history);

    const keys = Object.keys(edits);
    if (keys.length > MAX_EDITS) {
        keys.sort((a, b) => edits[a].at - edits[b].at);
        for (const k of keys.slice(0, keys.length - MAX_EDITS)) {
            delete edits[k];
            editHistory.delete(k);
        }
    }
    scheduleSave();
}

/** Usuwa widmo z bazy i – jeśli jest na czacie – z czatu (przez MESSAGE_DELETE z flagą omijającą interceptor). */
function markHidden(id: string) {
    if (hiddenSet.has(id)) return;
    hiddenSet.add(id);
    hidden.push(id);
    if (hidden.length > 20_000) {
        const dropped = hidden.splice(0, hidden.length - 20_000);
        for (const d of dropped) hiddenSet.delete(d);
    }
}

function removeGhost(channelId: string, id: string) {
    markHidden(id);
    if (ghosts[channelId]) {
        delete ghosts[channelId][id];
        if (Object.keys(ghosts[channelId]).length === 0) delete ghosts[channelId];
    }
    deletedIds.delete(id);
    scheduleSave();
    try {
        FluxDispatcher.dispatch({ type: "MESSAGE_DELETE", channelId, id, __dmlogger: true } as any);
    } catch { /* ok */ }
}

function clearGhosts() {
    for (const chId of Object.keys(ghosts)) {
        for (const id of Object.keys(ghosts[chId])) {
            deletedIds.delete(id);
            markHidden(id);
            try {
                FluxDispatcher.dispatch({ type: "MESSAGE_DELETE", channelId: chId, id, __dmlogger: true } as any);
            } catch { /* ok */ }
        }
    }
    for (const id of Object.keys(edits)) markHidden(id);
    ghosts = {};
    edits = {};
    editHistory.clear();
    scheduleSave();
}

/** Wstrzykuje widma do listy wiadomości ładowanej przez Discorda (LOAD_MESSAGES_SUCCESS). */
function injectGhosts(action: any) {
    const chGhosts = ghosts[action.channelId];
    if (!chGhosts || !Array.isArray(action.messages)) return;

    const msgs: any[] = action.messages;
    const present = new Set(msgs.map(m => m.id));

    let minId: bigint | null = null, maxId: bigint | null = null;
    for (const m of msgs) {
        const v = BigInt(m.id);
        if (minId === null || v < minId) minId = v;
        if (maxId === null || v > maxId) maxId = v;
    }
    // Discord zwraca od najnowszej do najstarszej; sprawdzamy na wypadek odwrotnej kolejności
    const descending = msgs.length < 2 || BigInt(msgs[0].id) > BigInt(msgs[1].id);

    let added = false;
    for (const [id, g] of Object.entries(chGhosts)) {
        if (present.has(id)) continue;
        const v = BigInt(id);
        const inRange =
            minId === null ||
            (v > minId && v < maxId!) ||
            (v > maxId! && !action.hasMoreAfter) ||
            (v < minId && !action.hasMoreBefore);
        if (!inRange) continue;

        msgs.push(g.raw);
        deletedIds.add(id);
        added = true;
    }
    if (!added) return;

    msgs.sort((a, b) => {
        const x = BigInt(a.id), y = BigInt(b.id);
        if (x === y) return 0;
        return (x > y) === descending ? -1 : 1;
    });
}

// Kopia ostatnich wpisów w pamięci — panel pokazuje je od razu, potem dociąga z pliku.
const recent: LogEntry[] = [];
const MAX_RECENT = 500;
const listeners = new Set<() => void>();

let active = false; // czy plugin jest włączony (do interceptora Fluxa)

const settings = definePluginSettings({
    logDeleted: {
        type: OptionType.BOOLEAN,
        get description() { return t("sDel"); },
        default: true
    },
    logEdited: {
        type: OptionType.BOOLEAN,
        get description() { return t("sEd"); },
        default: true
    },
    keepInChat: {
        type: OptionType.BOOLEAN,
        get description() { return t("sChat"); },
        default: true
    },
    ghostDays: {
        type: OptionType.NUMBER,
        get description() { return t("sDays"); },
        default: 0
    },
    logGroupDMs: {
        type: OptionType.BOOLEAN,
        get description() { return t("sGroups"); },
        default: false
    },
    ignoreSelf: {
        type: OptionType.BOOLEAN,
        get description() { return t("sSelf"); },
        default: false
    },
    chatBarButton: {
        type: OptionType.BOOLEAN,
        get description() { return t("sBtn"); },
        default: true
    },
    guildIds: {
        type: OptionType.STRING,
        get description() { return t("sGuilds"); },
        default: ""
    },
    theme: {
        type: OptionType.SELECT,
        get description() { return t("sTheme"); },
        get options() {
            return (["discord", "cyber", "anime", "terminal", "vapor", "xmas", "minimal"] as const).map(v => ({ label: t("th_" + v), value: v, default: v === "discord" }));
        },
        onChange: () => bumpStyle()
    },
    editLayout: {
        type: OptionType.SELECT,
        get description() { return t("sLayout"); },
        get options() {
            return (["below", "inline", "compact", "minimal"] as const).map(v => ({ label: t("ly_" + v), value: v, default: v === "below" }));
        },
        onChange: () => bumpStyle()
    },
    deletedLayout: {
        type: OptionType.SELECT,
        get description() { return t("sDelLayout"); },
        get options() {
            return (["badge", "tint", "strike", "faded"] as const).map(v => ({ label: t("dl_" + v), value: v, default: v === "badge" }));
        },
        onChange: () => bumpStyle()
    },
    animations: {
        type: OptionType.SELECT,
        get description() { return t("sAnim"); },
        get options() {
            return (["off", "subtle", "fun"] as const).map(v => ({ label: t("an_" + v), value: v, default: v === "subtle" }));
        }
    },
    lookPreview: {
        type: OptionType.COMPONENT,
        get description() { return t("sPreview"); },
        component: () => <LookPreview />
    },
    logDir: {
        type: OptionType.STRING,
        get description() { return t("sDir"); },
        default: ""
    },
    logDirPicker: {
        type: OptionType.COMPONENT,
        get description() { return t("sDirT"); },
        component: () => <LogDirPicker />
    },
    autoCheckUpdates: {
        type: OptionType.BOOLEAN,
        get description() { return t("sAuto"); },
        default: true
    },
    updates: {
        type: OptionType.COMPONENT,
        get description() { return t("sUpd"); },
        component: () => <UpdateSection />
    },
    panel: {
        type: OptionType.COMPONENT,
        get description() { return t("sPanel"); },
        component: () => (
            <div style={{ display: "flex", gap: 8 }}>
                <Button onClick={() => openPanel()}>{t("openPanel")}</Button>
                <Button variant="secondary" onClick={() => Native.openFolder(settings.store.logDir)}>
                    {t("openLog")}
                </Button>
            </div>
        )
    }
});

// ---------- lista serwerów ----------

function getGuildSet(): Set<string> {
    return new Set(
        (settings.store.guildIds ?? "")
            .split(/[,\s]+/)
            .map(s => s.trim())
            .filter(Boolean)
    );
}

function isGuildTracked(guildId?: string | null): boolean {
    return !!guildId && getGuildSet().has(guildId);
}

function toggleGuild(guildId: string) {
    const set = getGuildSet();
    if (set.has(guildId)) set.delete(guildId);
    else set.add(guildId);
    settings.store.guildIds = [...set].join(",");
}

const guildContextPatch: NavContextMenuPatchCallback = (children, { guild }: { guild?: any; }) => {
    if (!guild?.id) return;

    const item = (
        <Menu.MenuCheckboxItem
            id="dmlogger-toggle-guild"
            label={t("ctxLog")}
            checked={isGuildTracked(guild.id)}
            action={() => toggleGuild(guild.id)}
        />
    );

    const group = findGroupChildrenByChildId("privacy", children);
    if (group) group.push(item);
    else children.push(<Menu.MenuGroup>{item}</Menu.MenuGroup>);
};

/** Prawoklik na usuniętą wiadomość → "Ukryj usuniętą wiadomość (DMLogger)" */
const messageContextPatch: NavContextMenuPatchCallback = (children, { message }: { message?: any; }) => {
    if (!message?.id || !deletedIds.has(message.id)) return;

    const item = (
        <Menu.MenuItem
            id="dmlogger-hide-ghost"
            label={t("ctxHide")}
            color="danger"
            action={() => removeGhost(message.channel_id, message.id)}
        />
    );

    const group = findGroupChildrenByChildId("delete", children) ?? findGroupChildrenByChildId("copy-text", children);
    if (group) group.push(item);
    else children.push(<Menu.MenuGroup>{item}</Menu.MenuGroup>);
};

// ---------- które kanały logujemy ----------

/** typ 1 = DM, 3 = grupa DM, reszta = kanały serwerowe */
function isTracked(channelId: string): boolean {
    const ch = ChannelStore.getChannel(channelId);
    if (!ch) return false;
    if (ch.type === 1) return true;
    if (ch.type === 3) return settings.store.logGroupDMs;
    return isGuildTracked(ch.guild_id);
}

// ---------- pomocnicze ----------

function nameOf(author: any): string {
    if (!author) return "?";
    const global = author.globalName ?? author.global_name;
    const user = author.username ?? "?";
    return global ? `${global} (@${user})` : `@${user}`;
}

/** Opis miejsca: "DM z: X", "Grupa: nazwa" albo "Serwer: nazwa #kanał" */
function whereOf(channelId: string): string {
    const ch = ChannelStore.getChannel(channelId);
    if (!ch) return t("wCh", { id: channelId });

    if (ch.type === 1) {
        const id = ch.recipients?.[0];
        const user = id ? UserStore.getUser(id) : null;
        return t("wDm", { n: user ? nameOf(user) : id ?? "?" });
    }
    if (ch.type === 3) {
        return t("wGroup", { n: ch.name || ch.recipients?.map((id: string) => nameOf(UserStore.getUser(id))).join(", ") || channelId });
    }
    const guild = GuildStore.getGuild(ch.guild_id);
    return t("wSrv", { g: guild?.name ?? ch.guild_id, c: ch.name ?? channelId });
}

function toCached(m: any): CachedMsg | null {
    if (!m?.id) return null;
    return {
        content: m.content ?? "",
        authorId: m.author?.id ?? "?",
        authorName: nameOf(m.author),
        attachments: (m.attachments ?? []).map((a: any) => a.url ?? a.filename ?? "?"),
        timestamp: m.timestamp ?? ""
    };
}

function remember(m: any) {
    const c = toCached(m);
    if (!c) return;
    cache.set(m.id, c);
    if (cache.size > MAX_CACHE) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
    }
}

function isSelf(authorId?: string | null) {
    return !!authorId && authorId === UserStore.getCurrentUser()?.id;
}

function pushRecent(entry: LogEntry) {
    recent.unshift(entry);
    if (recent.length > MAX_RECENT) recent.length = MAX_RECENT;
    for (const l of listeners) l();
}

const pad = (s: string) => (s + ":").padEnd(10);

async function writeEntry(kind: Kind, channelId: string, id: string, msg: CachedMsg | null, newContent?: string) {
    const now = new Date();
    const where = whereOf(channelId);
    const sent = msg?.timestamp ? new Date(msg.timestamp).toLocaleString(dateTag()) : "?";

    const lines = [
        `[${now.toLocaleString(dateTag())}] ${kind === "USUNIĘTO" ? t("bDel") : t("bEd")}`,
        `  ${pad(t("logWhere"))}${where}`,
        `  ${pad(t("logAuthor"))}${msg?.authorName ?? t("logNotLoaded")}`,
        `  ${pad(t("logSent"))}${sent}   (id: ${id})`
    ];

    if (kind === "USUNIĘTO") {
        lines.push(`  ${pad(t("logText"))}${msg?.content || t("logNone")}`);
    } else {
        lines.push(`  ${pad(t("lBefore"))}${msg?.content || t("unknown")}`);
        lines.push(`  ${pad(t("lAfter"))}${newContent ?? ""}`);
    }

    if (msg?.attachments?.length) {
        lines.push(`  Załączniki: ${msg.attachments.join(", ")}`);
    }

    const text = lines.join("\n") + "\n\n";
    const ch = ChannelStore.getChannel(channelId);
    const entry: LogEntry = {
        at: now.toISOString(),
        kind,
        channelId,
        guildId: ch?.guild_id ?? null,
        where,
        messageId: id,
        authorId: msg?.authorId ?? null,
        author: msg?.authorName ?? null,
        sentAt: msg?.timestamp ?? null,
        content: msg?.content ?? null,
        newContent: newContent ?? null,
        attachments: msg?.attachments ?? []
    };

    pushRecent(entry);

    try {
        await Native.appendLog(settings.store.logDir, text, JSON.stringify(entry) + "\n");
    } catch (e) {
        console.error("[DMLogger] Nie udało się zapisać logu:", e);
    }
}

// ---------- obsługa usunięcia (wywoływana z interceptora Fluxa) ----------

function onDeleteTracked(channelId: string, id: string) {
    // już oznaczona jako usunięta (np. Discord ponownie strzela DELETE dla widma) — nic nie rób
    if (deletedIds.has(id)) return;

    const record = MessageStore.getMessage(channelId, id);
    const msg = cache.get(id) ?? toCached(record);

    if (settings.store.logDeleted && !(settings.store.ignoreSelf && isSelf(msg?.authorId))) {
        void writeEntry("USUNIĘTO", channelId, id, msg);
    }

    if (settings.store.keepInChat) {
        deletedIds.add(id);
        addGhost(channelId, id, record, msg);
        // delikatny re-render, żeby pojawiła się plakietka (poza bieżącym dispatchem)
        setTimeout(() => {
            try {
                const m = MessageStore.getMessage(channelId, id);
                if (m) FluxDispatcher.dispatch({ type: "MESSAGE_UPDATE", message: m });
            } catch { /* nieważne — wiadomość i tak zostaje na czacie */ }
        }, 0);
    }
}

/** Interceptor: łapie MESSAGE_DELETE zanim store usunie wiadomość i blokuje usunięcie. */
function fluxInterceptor(action: any): boolean | void {
    if (!active) return;
    try {
        if (action.type === "LOAD_MESSAGES_SUCCESS") {
            if (settings.store.keepInChat && isTracked(action.channelId)) injectGhosts(action);
            return;
        }
        if (action.type === "MESSAGE_DELETE") {
            if (action.__dmlogger) return; // nasze własne "ukryj widmo" — przepuść
            if (!isTracked(action.channelId)) return;
            onDeleteTracked(action.channelId, action.id);
            return settings.store.keepInChat ? true : undefined; // true = nie usuwaj z czatu
        }
        if (action.type === "MESSAGE_DELETE_BULK") {
            if (!isTracked(action.channelId) || !Array.isArray(action.ids)) return;
            for (const id of action.ids) onDeleteTracked(action.channelId, id);
            return settings.store.keepInChat ? true : undefined;
        }
    } catch (e) {
        console.error("[DMLogger] interceptor:", e);
    }
}

// ---------- plakietki pod wiadomościami (MessageAccessories) ----------

// ---------- wygląd: motywy, układy i animacje (jedna porcja CSS, wstrzykiwana przy starcie) ----------
//
// Motyw = zestaw zmiennych --dml-* na elemencie z klasą .dml-t-<motyw>; animacje = .dml-an-<off|subtle|fun>.
// Ten sam CSS dostaje panel, podgląd w ustawieniach i (przez tools/site.py) podgląd na stronie projektu.

type Theme = "discord" | "cyber" | "anime" | "terminal" | "vapor" | "xmas" | "minimal";
type EditLayout = "below" | "inline" | "compact" | "minimal";
type DelLayout = "badge" | "tint" | "strike" | "faded";
type Anim = "off" | "subtle" | "fun";

const THEME_CSS = `
.dml-t-discord, :where(.dml-acc, .dml-wrap, .dml-prev) { --dml-del: #f23f43; --dml-ed: #f0b232; --dml-ins: #23a55a; --dml-bg: var(--background-secondary, #2b2d31); --dml-radius: 4px; --dml-font: inherit; --dml-glow: none; --dml-label: var(--text-muted, #949ba4); --dml-text: var(--text-default, var(--text-normal, #dbdee1)); }
.dml-t-cyber { --dml-del: #ff2bd6; --dml-ed: #00e5ff; --dml-ins: #39ff14; --dml-bg: linear-gradient(90deg, rgba(0,229,255,.09), rgba(255,43,214,.07)); --dml-radius: 0px; --dml-font: "Cascadia Code", "JetBrains Mono", Consolas, monospace; --dml-glow: 0 0 14px rgba(0,229,255,.25); --dml-label: #7df9ff; }
.dml-t-anime { --dml-del: #ff5fa2; --dml-ed: #a78bfa; --dml-ins: #34d399; --dml-bg: linear-gradient(135deg, rgba(255,95,162,.15), rgba(167,139,250,.15)); --dml-radius: 16px; --dml-glow: 0 4px 18px rgba(255,95,162,.18); --dml-label: #f9a8d4; }
.dml-t-terminal { --dml-del: #ff5555; --dml-ed: #33ff66; --dml-ins: #33ff66; --dml-bg: #070b07; --dml-radius: 2px; --dml-font: "Cascadia Mono", Consolas, "Courier New", monospace; --dml-glow: inset 0 0 0 1px #1f5f2f; --dml-label: #2fbf55; --dml-text: #b6ffb6; }
.dml-t-vapor { --dml-del: #ff71ce; --dml-ed: #01cdfe; --dml-ins: #05ffa1; --dml-bg: linear-gradient(135deg, rgba(185,103,255,.2), rgba(1,205,254,.12)); --dml-radius: 10px; --dml-glow: 0 0 18px rgba(255,113,206,.2); --dml-label: #b967ff; }
.dml-t-xmas { --dml-del: #ff4d5a; --dml-ed: #ffcf5c; --dml-ins: #4ade80; --dml-bg: linear-gradient(120deg, rgba(22,101,62,.34), rgba(150,24,42,.26)); --dml-radius: 12px; --dml-glow: 0 4px 18px rgba(255,77,90,.14); --dml-label: #9fd8b8; --dml-snow: radial-gradient(circle at 12px 14px, #fff 1px, transparent 1.7px), radial-gradient(circle at 48px 38px, #fff 1.5px, transparent 2.2px), radial-gradient(circle at 74px 66px, #fff .9px, transparent 1.5px), radial-gradient(circle at 28px 74px, #fff 1.3px, transparent 2px), radial-gradient(circle at 84px 8px, #fff .8px, transparent 1.4px); --dml-lights: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 14' width='96' height='14'%3E%3Cpath d='M0 1q12 6 24 0q12 6 24 0q12 6 24 0q12 6 24 0' fill='none' stroke='%232f6b4a' stroke-width='1.200'/%3E%3Cellipse cx='12' cy='8' rx='5' ry='5.500' fill='%23ff4d5a' opacity='.22'/%3E%3Cellipse cx='12' cy='8' rx='2.100' ry='3.100' fill='%23ff4d5a'/%3E%3Cpath d='M11 4h2.400' stroke='%235b6b60' stroke-width='1.600'/%3E%3Cellipse cx='36' cy='8' rx='5' ry='5.500' fill='%23ffcf5c' opacity='.22'/%3E%3Cellipse cx='36' cy='8' rx='2.100' ry='3.100' fill='%23ffcf5c'/%3E%3Cpath d='M35 4h2.400' stroke='%235b6b60' stroke-width='1.600'/%3E%3Cellipse cx='60' cy='8' rx='5' ry='5.500' fill='%234ade80' opacity='.22'/%3E%3Cellipse cx='60' cy='8' rx='2.100' ry='3.100' fill='%234ade80'/%3E%3Cpath d='M59 4h2.400' stroke='%235b6b60' stroke-width='1.600'/%3E%3Cellipse cx='84' cy='8' rx='5' ry='5.500' fill='%235ab8ff' opacity='.22'/%3E%3Cellipse cx='84' cy='8' rx='2.100' ry='3.100' fill='%235ab8ff'/%3E%3Cpath d='M83 4h2.400' stroke='%235b6b60' stroke-width='1.600'/%3E%3C/svg%3E"); --dml-sleigh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 30' width='96' height='30'%3E%3Cpath d='M24 15h46M24 12h22' stroke='%238a5a33' stroke-width='.900'/%3E%3Cpath d='M3 26h20q5 0 4-5' stroke='%23ffd45c' stroke-width='1.500' fill='none' stroke-linecap='round'/%3E%3Cpath d='M4 9q6-2 7 0l-1 7H4z' fill='%233fae6b'/%3E%3Cellipse cx='16' cy='13' rx='4.500' ry='5' fill='%23d92f3d'/%3E%3Ccircle cx='17' cy='7.500' r='2.900' fill='%23f3bf95'/%3E%3Cpath d='M14 7q0 6 4 6t3-5q-3 2-7-1z' fill='%23fff'/%3E%3Cpath d='M13.500 6q1-6-3-5.500 7-2.500 10 5z' fill='%23d92f3d'/%3E%3Ccircle cx='10.500' cy='1.400' r='1.300' fill='%23fff'/%3E%3Cpath d='M13.500 6h7' stroke='%23fff' stroke-width='1.600' stroke-linecap='round'/%3E%3Cpath d='M1 11q3-1 3 4h17q4 0 5-4 3 9-6 11H7q-6-1-6-11z' fill='%23e8333f'/%3E%3Cpath d='M4 18h19' stroke='%23ffd45c' stroke-width='1'/%3E%3Cg transform='translate(42 0)'%3E%3Cpath d='M4 17l-2 7M7 18l1 6M14 18l-1 6M16 17l3 6' stroke='%2383501f' stroke-width='1.500' stroke-linecap='round'/%3E%3Cellipse cx='10' cy='15.500' rx='7.500' ry='3.700' fill='%23b57638'/%3E%3Cpath d='M14 14l3-7 4 1-3 8z' fill='%23b57638'/%3E%3Cellipse cx='20.500' cy='7.500' rx='3.500' ry='2.200' fill='%23c98f52'/%3E%3Cpath d='M18 6q-3-3-1-6M16.500 3l-3-1M19.500 5.500q0-3 2.500-5' stroke='%23e2bd84' stroke-width='1' fill='none' stroke-linecap='round'/%3E%3Ccircle cx='23.700' cy='8' r='1.400' fill='%232b1a10'/%3E%3C/g%3E%3Cg transform='translate(70 0)'%3E%3Cpath d='M4 17l-2 7M7 18l1 6M14 18l-1 6M16 17l3 6' stroke='%2383501f' stroke-width='1.500' stroke-linecap='round'/%3E%3Cellipse cx='10' cy='15.500' rx='7.500' ry='3.700' fill='%23b57638'/%3E%3Cpath d='M14 14l3-7 4 1-3 8z' fill='%23b57638'/%3E%3Cellipse cx='20.500' cy='7.500' rx='3.500' ry='2.200' fill='%23c98f52'/%3E%3Cpath d='M18 6q-3-3-1-6M16.500 3l-3-1M19.500 5.500q0-3 2.500-5' stroke='%23e2bd84' stroke-width='1' fill='none' stroke-linecap='round'/%3E%3Ccircle cx='23.700' cy='8' r='1.400' fill='%23ff3b46'/%3E%3C/g%3E%3C/svg%3E"); }
.dml-t-minimal { --dml-del: var(--text-muted, #949ba4); --dml-ed: var(--text-muted, #949ba4); --dml-ins: var(--text-default, var(--text-normal, #dbdee1)); --dml-bg: transparent; --dml-radius: 0px; --dml-glow: none; }

/* usunięta wiadomość: plakietka i efekty na samej treści */
.dml-badge { display: inline-block; margin-top: 2px; font-size: 12px; font-weight: 700; color: #fff; background: var(--dml-del); border-radius: 8px; padding: 1px 8px; font-family: var(--dml-font); }
.dml-badge.sm { font-size: 11px; padding: 0 6px; opacity: .85; }
.dml-t-cyber .dml-badge { background: transparent; color: var(--dml-del); border: 1px solid var(--dml-del); border-radius: 0; text-shadow: 0 0 6px var(--dml-del); box-shadow: 0 0 10px rgba(255,43,214,.35); text-transform: uppercase; letter-spacing: .06em; }
.dml-t-cyber .dml-badge::after { content: " //ERASED"; opacity: .7; }
.dml-t-anime .dml-badge { border-radius: 99px; background: linear-gradient(90deg, #ff5fa2, #ff9ecb); box-shadow: 0 3px 12px rgba(255,95,162,.4); }
.dml-t-anime .dml-badge::after { content: " (｡•́︿•̀｡)"; }
.dml-t-terminal .dml-badge { background: transparent; color: var(--dml-del); border-radius: 0; padding: 0; }
.dml-t-terminal .dml-badge::before { content: "["; } .dml-t-terminal .dml-badge::after { content: "]_"; }
.dml-t-vapor .dml-badge { background: linear-gradient(90deg, #ff71ce, #b967ff, #01cdfe); letter-spacing: .08em; }
/* święta: czapa śniegu na plakietce, lampki, śnieg i laska cukrowa na ramce, w "szalonych" przelatuje Mikołaj */
.dml-t-xmas .dml-badge { position: relative; margin: 12px 8px 2px 0; padding: 4px 14px 2px 10px; border-radius: 8px; line-height: 17px; background: linear-gradient(180deg, #dc3340, #a51a30); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14), 0 2px 7px rgba(0,0,0,.28); text-shadow: 0 1px 1px rgba(70,0,12,.45); transform-origin: 50% 0; }
.dml-t-xmas .dml-badge.sm { padding: 4px 10px 2px 7px; opacity: 1; }
.dml-t-xmas .dml-badge::before { content: ""; position: absolute; left: 2px; right: 2px; top: -4px; height: 9px; border-radius: 5px 5px 4px 4px; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='52' height='9' viewBox='0 0 52 9'%3E%3Cpath d='M0 3.2C4 1 8 1 12 2.4 17 .2 23 .2 28 2.2 33 .6 38 1 42 2.6 46 1.6 49 2 52 3.2V6C49 6 48.500 5.600 46 5.600 43.500 5.600 43.500 8 41.500 8 39.500 8 39.500 5.800 37 5.800 30 5.800 28 6.400 23 6.200 20.500 6.100 20.500 7.200 18.700 7.200 17 7.200 17 5.800 14.500 5.800 8 5.800 4 6 0 6Z' fill='%23fff'/%3E%3Cpath d='M0 6C4 6 8 5.800 14.500 5.800 17 5.800 17 7.200 18.700 7.200 20.500 7.200 20.500 6.100 23 6.200 28 6.400 30 5.800 37 5.800 39.500 5.800 39.500 8 41.500 8 43.500 8 43.500 5.600 46 5.600 48.500 5.600 49 6 52 6' fill='none' stroke='%23cfe0f2' stroke-width='.700'/%3E%3C/svg%3E") 0 0 repeat-x; pointer-events: none; }
.dml-t-xmas .dml-badge::after { content: ""; position: absolute; right: -9px; top: -12px; width: 24px; height: 20px; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='20' viewBox='0 0 24 20'%3E%3Cpath d='M3.500 14.500C4 7 8.500 2.500 13 2.500 17.500 2.500 20.500 6 21 10.500L18.200 11C17.800 9.200 17 8 15.800 7.600 17 9.800 17.500 12 17.500 14.500Z' fill='%23f0444f' stroke='%238f1226' stroke-width='.600'/%3E%3Cpath d='M12.500 4C9.500 5.500 7.500 9 7.200 13.500' fill='none' stroke='%23fff' stroke-opacity='.28' stroke-width='1.200' stroke-linecap='round'/%3E%3Crect x='1.200' y='12.800' width='18.600' height='5.600' rx='2.800' fill='%23fff' stroke='%23c9d8ea' stroke-width='.600'/%3E%3Ccircle cx='20' cy='12' r='2.700' fill='%23fff' stroke='%23c9d8ea' stroke-width='.600'/%3E%3C/svg%3E") no-repeat; transform: rotate(16deg); pointer-events: none; }
.dml-t-xmas .dml-badge.sm::after { right: -12px; top: -13px; transform: rotate(16deg) scale(.8); }
.dml-t-minimal .dml-badge { background: transparent; color: var(--text-muted, #949ba4); border: 1px solid var(--background-modifier-accent, rgba(255,255,255,.15)); font-weight: 600; }
.dml-c-tint { color: var(--dml-del) !important; }
.dml-c-strike { text-decoration: line-through; text-decoration-color: var(--dml-del); text-decoration-thickness: 2px; opacity: .75; }
.dml-c-faded { opacity: .42; filter: grayscale(.7); }

/* edycja: ramka pod wiadomością */
.dml-ebox { margin-top: 4px; padding: 6px 10px; border-left: 3px solid var(--dml-ed); border-radius: var(--dml-radius); background: var(--dml-bg); box-shadow: var(--dml-glow); font-size: 13px; max-width: 720px; font-family: var(--dml-font); color: var(--dml-text, #dbdee1); position: relative; overflow: hidden; }
.dml-t-cyber .dml-ebox { border-left-width: 2px; clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%); background-image: var(--dml-bg), repeating-linear-gradient(0deg, rgba(255,255,255,.035) 0 1px, transparent 1px 3px); }
.dml-t-anime .dml-ebox { border-left: 0; border: 1px solid rgba(255,95,162,.35); padding: 8px 12px; }
.dml-t-terminal .dml-ebox { border-left: 0; }
.dml-t-xmas .dml-ebox { border-left: 0; padding: 18px 12px 12px 16px; isolation: isolate; background: repeating-linear-gradient(-45deg, #e8333f 0 6px, #fff 6px 12px) 0 0 / 5px 100% no-repeat, radial-gradient(ellipse 90px 8px at 16% 100%, rgba(255,255,255,.88) 96%, transparent), radial-gradient(ellipse 130px 6px at 52% 100%, rgba(255,255,255,.8) 96%, transparent), radial-gradient(ellipse 100px 9px at 88% 100%, rgba(255,255,255,.88) 96%, transparent), var(--dml-bg); }
.dml-t-xmas .dml-ebox::before { content: ""; position: absolute; z-index: -1; left: 5px; right: 0; top: -90px; bottom: 0; background: var(--dml-snow); background-size: 90px 90px; opacity: .5; pointer-events: none; }
.dml-t-xmas .dml-ebox::after, .dml-t-xmas.dml-wrap::after { content: ""; position: absolute; left: 0; right: -96px; top: 0; height: 14px; background: var(--dml-lights) 0 0 repeat-x; pointer-events: none; }
.dml-t-xmas.dml-wrap { position: relative; overflow: hidden; }
.dml-t-minimal .dml-ebox { border-left: 2px solid var(--background-modifier-accent, rgba(255,255,255,.12)); padding: 2px 10px; }
.dml-h { color: var(--dml-ed); font-weight: 700; font-size: 12px; margin-bottom: 4px; }
.dml-t-cyber .dml-h { text-transform: uppercase; letter-spacing: .08em; text-shadow: 0 0 8px var(--dml-ed); }
.dml-t-anime .dml-h::after { content: " ✨"; }
.dml-t-terminal .dml-h::before { content: "> "; }
.dml-t-vapor .dml-h { letter-spacing: .14em; background: linear-gradient(90deg, #ff71ce, #01cdfe); -webkit-background-clip: text; background-clip: text; color: transparent; }
.dml-t-xmas .dml-h::after { content: " 🎄"; display: inline-block; margin-left: 4px; }
.dml-t-minimal .dml-h { color: var(--text-muted, #949ba4); font-weight: 600; }
.dml-tg { margin-left: 8px; color: var(--text-link, #00a8fc); cursor: pointer; font-weight: 600; font-size: 11px; text-transform: none; letter-spacing: 0; text-shadow: none; -webkit-text-fill-color: var(--text-link, #00a8fc); }
.dml-tg:hover { text-decoration: underline; }
.dml-vl { color: var(--dml-label); font-size: 11px; font-weight: 700; text-transform: uppercase; margin-top: 4px; }
.dml-ln { margin-top: 3px; line-height: 1.5; }
.dml-sl { display: inline-block; min-width: 38px; color: var(--dml-label); font-size: 10px; font-weight: 700; text-transform: uppercase; margin-right: 6px; opacity: .85; }
.dml-vt { opacity: .8; white-space: pre-wrap; word-break: break-word; line-height: 1.35; }
.dml-now { margin-top: 6px; color: var(--dml-label); font-size: 11px; font-style: italic; }
.dml-d { background: color-mix(in srgb, var(--dml-del) 22%, transparent); color: var(--dml-del); text-decoration: line-through; border: 1px solid color-mix(in srgb, var(--dml-del) 55%, transparent); border-radius: 4px; padding: 0 2px; }
.dml-i { background: color-mix(in srgb, var(--dml-ins) 22%, transparent); color: var(--dml-ins); border: 1px solid color-mix(in srgb, var(--dml-ins) 55%, transparent); border-radius: 4px; padding: 0 2px; }
.dml-t-cyber .dml-d, .dml-t-cyber .dml-i { border-radius: 0; text-shadow: 0 0 6px currentColor; }
.dml-same { opacity: .8; }

/* edycja: w samej wiadomości, kompaktowo, minimalnie */
.dml-inl { color: var(--dml-text); font-size: 1rem; line-height: 1.375; white-space: pre-wrap; word-break: break-word; font-family: var(--dml-font); }
.dml-inl .dml-mark { margin-left: 6px; font-size: 10px; color: var(--dml-ed); cursor: pointer; font-weight: 700; vertical-align: 1px; }
.dml-chip { display: inline-flex; align-items: center; gap: 6px; margin-top: 3px; padding: 1px 9px; font-size: 12px; font-weight: 600; color: var(--dml-ed); border: 1px solid color-mix(in srgb, var(--dml-ed) 45%, transparent); background: color-mix(in srgb, var(--dml-ed) 10%, transparent); border-radius: 99px; cursor: pointer; font-family: var(--dml-font); }
.dml-t-cyber .dml-chip, .dml-t-terminal .dml-chip { border-radius: 0; }
.dml-chip:hover { background: color-mix(in srgb, var(--dml-ed) 20%, transparent); }
.dml-t-xmas .dml-chip::before { content: "🎁"; }
.dml-t-xmas .dml-chip { background: repeating-linear-gradient(-45deg, rgba(232,51,63,.2) 0 7px, rgba(255,255,255,.07) 7px 14px); }
.dml-t-xmas .dml-min::before { content: "❄"; display: inline-block; margin-right: 5px; color: #bfe6ff; }
.dml-t-xmas .dml-mark::after { content: " 🎄"; }
.dml-min { margin-top: 2px; font-size: 13px; color: var(--dml-label); font-family: var(--dml-font); }
.dml-min s { text-decoration-color: var(--dml-ed); opacity: .85; }

/* animacje */
@keyframes dml-in { from { opacity: 0; transform: translateY(5px); } }
@keyframes dml-pop { from { transform: scale(.3); opacity: 0; } }
@keyframes dml-pulse { 50% { box-shadow: 0 0 0 4px color-mix(in srgb, var(--dml-del) 25%, transparent); } }
@keyframes dml-glitch { 0%, 92%, 100% { transform: none; text-shadow: 0 0 6px var(--dml-del); } 93% { transform: translate(-2px, 1px) skewX(-8deg); text-shadow: 2px 0 #00e5ff, -2px 0 #ff2bd6; } 95% { transform: translate(2px, -1px); text-shadow: -2px 0 #00e5ff, 2px 0 #ff2bd6; } 97% { transform: translate(-1px, 0) skewX(6deg); } }
@keyframes dml-scan { from { transform: translateY(-100%); } to { transform: translateY(400%); } }
@keyframes dml-bounce { 0%, 100% { transform: translateY(0) rotate(0); } 25% { transform: translateY(-3px) rotate(-3deg); } 50% { transform: translateY(0) rotate(0); } 75% { transform: translateY(-2px) rotate(3deg); } }
@keyframes dml-twinkle { 50% { opacity: .35; transform: scale(.85); } }
@keyframes dml-blink { 50% { opacity: 0; } }
@keyframes dml-snow { to { transform: translateY(90px); } }
@keyframes dml-chase { to { transform: translateX(-96px); } }
@keyframes dml-jingle { 0%, 60%, 100% { transform: rotate(0); } 66% { transform: rotate(-2deg); } 74% { transform: rotate(1.6deg); } 82% { transform: rotate(-1.1deg); } 90% { transform: rotate(.6deg); } }
@keyframes dml-sleigh { 0% { translate: 8px 0; opacity: 0; } 6%, 47% { opacity: 1; } 55%, 100% { translate: calc(100% - 104px) 0; opacity: 0; } }
@keyframes dml-ride { from { transform: translateY(7px) rotate(-3deg); } to { transform: translateY(0) rotate(3deg); } }
@keyframes dml-spin { to { transform: rotate(360deg); } }
@keyframes dml-hue { to { filter: hue-rotate(360deg); } }
.dml-an-subtle .dml-ebox, .dml-an-subtle .dml-chip, .dml-an-subtle .dml-min, .dml-an-subtle .dml-inl,
.dml-an-fun .dml-ebox, .dml-an-fun .dml-chip, .dml-an-fun .dml-min, .dml-an-fun .dml-inl { animation: dml-in .35s cubic-bezier(.2,.8,.2,1) both; }
.dml-an-subtle .dml-badge, .dml-an-fun .dml-badge { animation: dml-pop .45s cubic-bezier(.3,1.8,.5,1) both; }
.dml-an-fun.dml-t-discord .dml-badge { animation: dml-pop .45s cubic-bezier(.3,1.8,.5,1) both, dml-pulse 2.2s .5s ease-in-out infinite; }
.dml-an-fun.dml-t-cyber .dml-badge { animation: dml-pop .45s both, dml-glitch 3s .5s infinite; }
.dml-an-fun.dml-t-cyber .dml-ebox::after { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 30%; background: linear-gradient(180deg, transparent, rgba(0,229,255,.12), transparent); animation: dml-scan 2.8s linear infinite; pointer-events: none; }
.dml-an-fun.dml-t-anime .dml-badge { animation: dml-pop .45s both, dml-bounce 1.8s .5s ease-in-out infinite; }
.dml-an-fun.dml-t-anime .dml-h::after { display: inline-block; animation: dml-twinkle 1.4s ease-in-out infinite; }
.dml-an-fun.dml-t-terminal .dml-badge::after { animation: dml-blink 1s steps(1) infinite; }
.dml-an-fun.dml-t-vapor .dml-ebox, .dml-an-fun.dml-t-vapor .dml-badge { animation: dml-in .35s both, dml-hue 8s linear infinite; }
.dml-an-subtle.dml-t-xmas .dml-ebox::before { animation: dml-snow 14s linear infinite; }
.dml-an-fun.dml-t-xmas .dml-ebox::before { animation: dml-snow 6s linear infinite; }
.dml-an-fun.dml-t-xmas .dml-ebox::after, .dml-an-fun.dml-t-xmas.dml-wrap::after { animation: dml-chase 3.2s steps(4) infinite; }
.dml-an-fun.dml-t-xmas .dml-badge { animation: dml-pop .45s cubic-bezier(.3,1.8,.5,1) both, dml-jingle 3.4s .6s ease-in-out infinite; }
.dml-an-fun.dml-t-xmas .dml-h::before { content: ""; position: absolute; z-index: -1; left: 0; top: 12px; width: 100%; height: 30px; background: var(--dml-sleigh) no-repeat; transform-origin: 48px 15px; opacity: 0; animation: dml-sleigh 11s .8s linear infinite, dml-ride 1.9s ease-in-out infinite alternate; pointer-events: none; }
.dml-an-fun.dml-t-xmas .dml-h::after { animation: dml-twinkle 1.4s ease-in-out infinite; }
.dml-an-fun.dml-t-xmas .dml-min::before { animation: dml-spin 5s linear infinite; }
.dml-an-off *, .dml-an-off { animation: none !important; transition: none !important; }
@media (prefers-reduced-motion: reduce) { .dml-acc *, .dml-prev *, .dml-wrap *, .dml-acc *::before, .dml-acc *::after, .dml-prev *::before, .dml-prev *::after, .dml-wrap::after, .dml-wrap *::before, .dml-wrap *::after { animation: none !important; } }

/* podgląd w ustawieniach */
.dml-prev { display: flex; flex-direction: column; gap: 14px; padding: 12px 14px; border-radius: 8px; background: var(--background-primary, #313338); border: 1px solid var(--background-modifier-accent, rgba(255,255,255,.06)); }
.dml-pm { display: flex; gap: 12px; }
.dml-pav { width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; display: grid; place-items: center; color: #fff; font-weight: 700; background: #e67e22; }
.dml-pn { color: var(--header-primary, #f2f3f5); font-weight: 500; } .dml-pn small { color: var(--text-muted); font-size: 12px; font-weight: 400; margin-left: 6px; }
.dml-pc { color: var(--text-default, var(--text-normal, #dbdee1)); }
`;

const CONTENT_FX: Record<DelLayout, string> = {
    badge: "",
    tint: "color: var(--dml-del) !important;",
    strike: "text-decoration: line-through; text-decoration-color: var(--dml-del); text-decoration-thickness: 2px; opacity: .75;",
    faded: "opacity: .42; filter: grayscale(.7);"
};

function look() {
    const s = settings.store as any;
    return {
        theme: (s.theme ?? "discord") as Theme,
        edit: (s.editLayout ?? "below") as EditLayout,
        del: (s.deletedLayout ?? "badge") as DelLayout,
        anim: (s.animations ?? "subtle") as Anim
    };
}
const lookClass = (l = look()) => `dml-t-${l.theme} dml-an-${l.anim}`;

let staticStyle: HTMLStyleElement | null = null;
let dynStyle: HTMLStyleElement | null = null;
let dynTimer: ReturnType<typeof setTimeout> | undefined;

/** Reguły dla samych wiadomości (treść usuniętej na czerwono/przekreślona, ukrycie oryginału przy układzie „w wiadomości”). */
function rebuildDynamicCss() {
    dynTimer = undefined;
    if (!dynStyle) return;
    const l = look();
    const rules: string[] = [];
    if (l.del !== "badge" && deletedIds.size) {
        // treść wiadomości nie dziedziczy naszych zmiennych, więc kolor motywu idzie wprost
        const fx = CONTENT_FX[l.del].replace(/var\(--dml-del\)/g, THEME_DEL[l.theme]);
        rules.push([...deletedIds].map(id => `#message-content-${id}`).join(",") + `{${fx}}`);
    }
    if (l.edit === "inline" && editHistory.size) {
        const ids = [...editHistory.keys()].filter(id => !deletedIds.has(id));
        if (ids.length) rules.push(ids.map(id => `#message-content-${id}`).join(",") + "{display:none !important}");
    }
    dynStyle.textContent = rules.join("\n");
}

const THEME_DEL: Record<Theme, string> = { discord: "#f23f43", cyber: "#ff2bd6", anime: "#ff5fa2", terminal: "#ff5555", vapor: "#ff71ce", xmas: "#ff4d5a", minimal: "#949ba4" };

function bumpStyle() {
    if (!dynTimer) dynTimer = setTimeout(rebuildDynamicCss, 50);
}

function injectStyles() {
    staticStyle ??= Object.assign(document.createElement("style"), { id: "dmlogger-theme" });
    staticStyle.textContent = THEME_CSS;
    dynStyle ??= Object.assign(document.createElement("style"), { id: "dmlogger-dynamic" });
    document.head.append(staticStyle, dynStyle);
    rebuildDynamicCss();
}

function removeStyles() {
    staticStyle?.remove(); dynStyle?.remove();
    staticStyle = dynStyle = null;
}

function fmtShort(ts: number) {
    const d = new Date(ts);
    return isNaN(d.getTime()) ? "?" : d.toLocaleString(dateTag(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/**
 * Renderuje treść wiadomości przez parser Discorda, żeby emotki <:name:id>,
 * wzmianki i markdown wyświetlały się tak jak na czacie, a nie jako surowy tekst.
 * W razie błędu parsera spada z powrotem na zwykły tekst.
 */
function renderContent(text: string): any {
    if (!text) return text;
    try {
        return Parser.parse(text, true);
    } catch {
        return text;
    }
}

// ---------- diff słowo-po-słowie (żeby zaznaczyć co zmieniono) ----------

type DiffPart = { type: "same" | "del" | "ins"; text: string; };

/** Dzieli tekst na słowa, białe znaki i pojedyncze znaki interpunkcji.
 *  Emotki <:nazwa:id>, wzmianki i znaczniki czasu traktujemy jako JEDEN token,
 *  żeby diff nie rozbijał ich na kawałki (inaczej nie widać, która emotka się zmieniła). */
function tokenize(s: string): string[] {
    return s.match(/<a?:\w+:\d+>|<@[!&]?\d+>|<#\d+>|<t:\d+(?::[tTdDfFR])?>|\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
}

const MAX_DIFF_CELLS = 4_000_000; // zabezpieczenie dla gigantycznych wiadomości

/** Diff na najdłuższym wspólnym podciągu (LCS) tokenów. */
function diffWords(a: string, b: string): DiffPart[] {
    const A = tokenize(a), B = tokenize(b);

    // wspólny początek i koniec obcinamy od razu — mniej liczenia
    let start = 0;
    while (start < A.length && start < B.length && A[start] === B[start]) start++;
    let endA = A.length, endB = B.length;
    while (endA > start && endB > start && A[endA - 1] === B[endB - 1]) { endA--; endB--; }

    const out: DiffPart[] = [];
    const push = (type: DiffPart["type"], text: string) => {
        if (!text) return;
        const last = out[out.length - 1];
        if (last && last.type === type) last.text += text;
        else out.push({ type, text });
    };

    push("same", A.slice(0, start).join(""));

    const a2 = A.slice(start, endA), b2 = B.slice(start, endB);
    const n = a2.length, m = b2.length;

    if (n * m > MAX_DIFF_CELLS) {
        // za duże — pokaż jako "wszystko w środku podmienione"
        push("del", a2.join(""));
        push("ins", b2.join(""));
    } else {
        // dp[i][j] = długość LCS dla a2[i..], b2[j..]
        const dp: Uint32Array[] = [];
        for (let i = 0; i <= n; i++) dp.push(new Uint32Array(m + 1));
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                dp[i][j] = a2[i] === b2[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }
        let i = 0, j = 0;
        while (i < n && j < m) {
            if (a2[i] === b2[j]) { push("same", a2[i]); i++; j++; }
            else if (dp[i + 1][j] >= dp[i][j + 1]) { push("del", a2[i]); i++; }
            else { push("ins", b2[j]); j++; }
        }
        while (i < n) push("del", a2[i++]);
        while (j < m) push("ins", b2[j++]);
    }

    push("same", A.slice(endA).join(""));

    // samotna spacja "same" między dwoma zmianami wygląda brzydko — doklej ją do zmian
    for (let k = 1; k < out.length - 1; k++) {
        if (out[k].type === "same" && /^\s+$/.test(out[k].text) && out[k - 1].type !== "same" && out[k + 1].type !== "same") {
            const sp = out[k].text;
            out.splice(k, 1, { type: "del", text: sp }, { type: "ins", text: sp });
        }
    }
    // po wstawce scal sąsiadujące tego samego typu (del,ins,del,ins → del,ins)
    const merged: DiffPart[] = [];
    let dels = "", inss = "";
    const flush = () => {
        if (dels) merged.push({ type: "del", text: dels });
        if (inss) merged.push({ type: "ins", text: inss });
        dels = inss = "";
    };
    for (const p of out) {
        if (p.type === "del") dels += p.text;
        else if (p.type === "ins") inss += p.text;
        else { flush(); merged.push(p); }
    }
    flush();
    return merged;
}

function DiffText({ from, to }: { from: string; to: string; }) {
    const parts = diffWords(from, to);
    if (!parts.some(p => p.type !== "same")) {
        return <span className="dml-same">{to ? renderContent(to) : t("empty")} <i style={{ color: "var(--text-muted)" }}>{t("same")}</i></span>;
    }
    return (
        <>
            {parts.map((p, i) => (
                <span key={i} className={p.type === "del" ? "dml-d" : p.type === "ins" ? "dml-i" : undefined}>{renderContent(p.text)}</span>
            ))}
        </>
    );
}

/** Pokazuje edycję jako dwie pełne linie: "przed" (z usuniętymi na czerwono)
 *  i "po" (z dodanymi na zielono) — czytelniejsze niż scalony diff, zwłaszcza dla emotek. */
function BeforeAfterDiff({ from, to }: { from: string; to: string; }) {
    const parts = diffWords(from, to);
    if (!parts.some(p => p.type !== "same")) {
        return (
            <div className="dml-ln">
                {to ? renderContent(to) : t("empty")} <i style={{ color: "var(--text-muted)" }}>{t("same")}</i>
            </div>
        );
    }
    const before = parts.filter(p => p.type !== "ins");
    const after = parts.filter(p => p.type !== "del");
    return (
        <>
            <div className="dml-ln">
                <span className="dml-sl">{t("before")}</span>
                {before.map((p, i) => <span key={i} className={p.type === "del" ? "dml-d" : undefined}>{renderContent(p.text)}</span>)}
            </div>
            <div className="dml-ln">
                <span className="dml-sl">{t("after")}</span>
                {after.map((p, i) => <span key={i} className={p.type === "ins" ? "dml-i" : undefined}>{renderContent(p.text)}</span>)}
            </div>
        </>
    );
}

function EditHistoryView({ history, current, onCollapse }: { history: EditVersion[]; current: string; onCollapse?: () => void; }) {
    const [full, setFull] = useState(false);
    const n = history.length;
    // wersje po kolei: oryginał, ..., aktualna treść wiadomości
    const versions = [...history.map(v => v.content), current];

    return (
        <div className="dml-ebox">
            <div className="dml-h">
                {n === 1 ? t("ed1") : t("edN", { n })}
                <span className="dml-tg" onClick={() => setFull(f => !f)}>{full ? t("showDiff") : t("showFull")}</span>
                {onCollapse && <span className="dml-tg" onClick={onCollapse}>✕</span>}
            </div>
            {full ? (
                <>
                    {history.map((v, i) => (
                        <div key={i}>
                            <div className="dml-vl">{t("verN", { n: i + 1 })}{i === 0 ? t("orig") : ""} · {t("changed", { d: fmtShort(v.at) })}</div>
                            <div className="dml-vt">{v.content ? renderContent(v.content) : <i style={{ color: "var(--text-muted)" }}>{t("empty")}</i>}</div>
                        </div>
                    ))}
                    <div className="dml-now">{t("verNow", { n: n + 1 })}</div>
                </>
            ) : (
                history.map((v, i) => (
                    <div key={i}>
                        <div className="dml-vl">{t("editN", { n: i + 1 })}{n > 1 && i === n - 1 ? t("lastE") : ""} · {fmtShort(v.at)}</div>
                        <div className="dml-vt" style={{ opacity: 1 }}><BeforeAfterDiff from={versions[i]} to={versions[i + 1]} /></div>
                    </div>
                ))
            )}
        </div>
    );
}

/** Edycja w wybranym układzie. */
function EditView({ layout, history, current }: { layout: EditLayout; history: EditVersion[]; current: string; }) {
    const [open, setOpen] = useState(false);
    const n = history.length;
    if (open || layout === "below") return <EditHistoryView history={history} current={current} onCollapse={layout === "below" ? undefined : () => setOpen(false)} />;
    if (layout === "inline") {
        // oryginalna treść jest ukryta (CSS), a tu stoi ta sama wiadomość ze zmianami zaznaczonymi w tekście
        return (
            <div className="dml-inl">
                <DiffText from={history[n - 1].content} to={current} />
                <span className="dml-mark" title={t("showFull")} onClick={() => setOpen(true)}>✏ {n > 1 ? `×${n}` : ""}</span>
            </div>
        );
    }
    if (layout === "compact") {
        return <span className="dml-chip" onClick={() => setOpen(true)}>✏ {t("chip", { n })}</span>;
    }
    return (
        <div className="dml-min" onClick={() => setOpen(true)} style={{ cursor: "pointer" }} title={t("showFull")}>
            ↳ {t("was")} <s>{history[n - 1].content ? renderContent(history[n - 1].content) : t("empty")}</s>
        </div>
    );
}

function MessageAccessory({ message }: { message: any; }) {
    settings.use(["theme", "editLayout", "deletedLayout", "animations"] as any);
    if (!message?.id) return null;

    const deleted = deletedIds.has(message.id);
    const history = editHistory.get(message.id);
    if (!deleted && !history?.length) return null;
    const l = look();

    return (
        <div className={"dml-acc " + lookClass(l)}>
            {history?.length ? <EditView layout={l.edit} history={history} current={message.content ?? ""} /> : null}
            {deleted && (l.del === "badge"
                ? <span className="dml-badge">{t("del")}</span>
                : <span className="dml-badge sm" title={t("del")}>🗑</span>)}
        </div>
    );
}

/** Podgląd w ustawieniach: dwie zmyślone wiadomości w aktualnym wyglądzie. */
function LookPreview() {
    settings.use(["theme", "editLayout", "deletedLayout", "animations"] as any);
    const l = look();
    const [k, setK] = useState(0); // przerysowanie = animacje od nowa
    const before = t("pvEdit", { t: "8" }), after = t("pvEdit", { t: "9" });
    const hist: EditVersion[] = [{ content: before, at: Date.now() - 60_000 }];
    return (
        <div key={k} className={"dml-prev " + lookClass(l)} onClick={() => setK(x => x + 1)} title="↻">
            <div className="dml-pm">
                <div className="dml-pav">S</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="dml-pn">sam<small>21:15</small></div>
                    {l.edit !== "inline" && <div className="dml-pc">{after} <small style={{ color: "var(--text-muted)", fontSize: 10 }}>({t("bEd").toLowerCase()})</small></div>}
                    <div><EditView layout={l.edit} history={hist} current={after} /></div>
                </div>
            </div>
            <div className="dml-pm">
                <div className="dml-pav">S</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="dml-pn">sam<small>21:17</small></div>
                    <div className={"dml-pc" + (l.del === "badge" ? "" : " dml-c-" + l.del)}>{t("pvDel")}</div>
                    <div>
                        {l.del === "badge" ? <span className="dml-badge">{t("del")}</span> : <span className="dml-badge sm">🗑</span>}
                    </div>
                </div>
            </div>
        </div>
    );
}

// ---------- panel ----------

function fmt(iso: string | null) {
    if (!iso) return "?";
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "?" : d.toLocaleString(dateTag());
}

function jumpTo(e: LogEntry) {
    NavigationRouter.transitionTo(`/channels/${e.guildId ?? "@me"}/${e.channelId}/${e.messageId}`);
}

const DANGER = "var(--text-danger, #f23f43)";
const WARN = "var(--text-warning, #f0b232)";

// Wygląd panelu: jedna porcja CSS (wstrzykiwana razem z panelem), kolory ze zmiennych Discorda,
// więc pasuje do każdego motywu.
const PANEL_CSS = `
/* the panel's text in Discord's text colour: a modal of newer Discord sets none, and the edits came out black */
.dml-wrap { color: var(--dml-text, #dbdee1); font-family: var(--dml-font); display: flex; gap: 0; height: min(70vh, 720px); margin: 0 -16px -16px; border-top: 1px solid var(--background-modifier-accent, rgba(255,255,255,.06)); }
.dml-side { width: 244px; flex-shrink: 0; overflow-y: auto; padding: 10px 8px; background: var(--background-secondary, #2b2d31); }
.dml-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dml-scroll { flex: 1; overflow-y: auto; padding: 4px 16px 16px; }
.dml-side::-webkit-scrollbar, .dml-scroll::-webkit-scrollbar { width: 8px; }
.dml-side::-webkit-scrollbar-track, .dml-scroll::-webkit-scrollbar-track { background: transparent; }
.dml-side::-webkit-scrollbar-thumb, .dml-scroll::-webkit-scrollbar-thumb { background: var(--scrollbar-thin-thumb, rgba(255,255,255,.14)); border-radius: 8px; border: 2px solid transparent; background-clip: padding-box; }
.dml-sh { color: var(--text-muted); font-size: 11px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; padding: 14px 8px 6px; }
.dml-src { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 6px; cursor: pointer; min-width: 0; position: relative; transition: background .12s; }
.dml-src:hover { background: var(--background-modifier-hover, rgba(78,80,88,.3)); }
.dml-src.on { background: var(--background-modifier-selected, rgba(78,80,88,.6)); }
.dml-src .n { flex: 1; min-width: 0; line-height: 1.2; }
.dml-src .n b { display: block; color: var(--interactive-active, #fff); font-size: 14.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dml-src:not(.on) .n b { color: var(--interactive-normal, #b5bac1); }
.dml-src:hover .n b { color: var(--interactive-hover, #dbdee1); }
.dml-src .n i { display: block; font-style: normal; color: var(--text-muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dml-cnt { display: flex; gap: 3px; flex-shrink: 0; }
.dml-pill { font-size: 11px; font-weight: 700; color: #fff; border-radius: 8px; min-width: 18px; padding: 0 5px; line-height: 16px; text-align: center; }
.dml-pill.dml-pd { background: var(--dml-del); } .dml-pill.dml-pe { background: var(--dml-ed); color: #1e1f22; }
.dml-x { position: absolute; right: 4px; top: 50%; margin-top: -10px; width: 20px; height: 20px; border-radius: 50%; display: none; place-items: center; color: var(--text-muted); background: var(--background-tertiary, #1e1f22); font-size: 13px; }
.dml-src:hover .dml-x { display: grid; } .dml-x:hover { color: var(--dml-del); }
.dml-chk { display: flex; align-items: center; gap: 10px; padding: 8px; margin-top: 10px; border-radius: 6px; cursor: pointer; color: var(--interactive-normal, #b5bac1); font-size: 14px; }
.dml-chk:hover { background: var(--background-modifier-hover, rgba(78,80,88,.3)); }
.dml-box { width: 18px; height: 18px; border-radius: 5px; display: grid; place-items: center; font-size: 12px; color: #fff; border: 2px solid var(--text-muted); flex-shrink: 0; }
.dml-box.on { background: var(--brand-500, #5865f2); border-color: var(--brand-500, #5865f2); }
.dml-bar { display: flex; align-items: center; gap: 8px; padding: 12px 16px 8px; }
.dml-seg { display: flex; gap: 2px; padding: 3px; border-radius: 8px; background: var(--background-tertiary, #1e1f22); flex-shrink: 0; }
.dml-seg button { border: 0; background: none; color: var(--interactive-normal, #b5bac1); font: inherit; font-size: 13.5px; font-weight: 500; padding: 4px 10px; border-radius: 6px; cursor: pointer; display: flex; align-items: center; gap: 6px; }
.dml-seg button:hover { color: var(--interactive-hover, #dbdee1); }
.dml-seg button.on { background: var(--background-modifier-selected, #404249); color: var(--interactive-active, #fff); }
.dml-seg button small { font-size: 11px; color: var(--text-muted); }
.dml-search { flex: 1; min-width: 80px; display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px; border-radius: 8px; background: var(--background-tertiary, #1e1f22); color: var(--text-muted); }
.dml-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: var(--text-default, var(--text-normal, #dbdee1)); font: inherit; font-size: 14px; }
.dml-ib { width: 32px; height: 32px; border-radius: 8px; border: 0; display: grid; place-items: center; cursor: pointer; background: var(--background-tertiary, #1e1f22); color: var(--interactive-normal, #b5bac1); flex-shrink: 0; transition: background .12s, color .12s; }
.dml-ib:hover { color: var(--interactive-hover, #fff); background: var(--background-modifier-selected, #404249); }
.dml-ib.danger:hover, .dml-ib.sure { color: #fff; background: var(--status-danger, #da373c); }
.dml-ib.sure { width: auto; padding: 0 10px; font: inherit; font-size: 13px; font-weight: 600; }
.dml-ib svg { width: 18px; height: 18px; }
.dml-meta { color: var(--text-muted); font-size: 12px; padding: 0 16px 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dml-day { display: flex; align-items: center; gap: 8px; margin: 14px 0 4px; color: var(--text-muted); font-size: 12px; font-weight: 600; }
.dml-day::before, .dml-day::after { content: ""; flex: 1; height: 1px; background: var(--background-modifier-accent, rgba(255,255,255,.08)); }
.dml-msg { position: relative; display: flex; gap: 14px; padding: 8px 10px 8px 12px; margin-top: 4px; border-radius: 8px; border-left: 3px solid transparent; transition: background .12s; }
.dml-msg:hover { background: var(--background-message-hover, rgba(2,2,6,.08)); }
.dml-msg.dml-del { border-left-color: var(--dml-del); }
.dml-msg.dml-ed { border-left-color: var(--dml-ed); }
.dml-mb { flex: 1; min-width: 0; }
.dml-mh { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.dml-mh .who { color: var(--header-primary, #f2f3f5); font-weight: 600; font-size: 15px; }
.dml-mh .at { color: var(--text-muted); font-size: 12.5px; }
.dml-mh .time { color: var(--text-muted); font-size: 12px; }
.dml-tag { font-size: 10.5px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; border-radius: 4px; padding: 1px 5px; align-self: center; }
.dml-tag.dml-del { color: #fff; background: var(--dml-del); } .dml-tag.dml-ed { color: #1e1f22; background: var(--dml-ed); }
.dml-where { display: inline-flex; align-items: center; gap: 5px; margin-top: 3px; color: var(--text-muted); font-size: 12px; cursor: pointer; }
.dml-where:hover { color: var(--text-link, #00a8fc); text-decoration: underline; }
.dml-text { color: var(--text-default, var(--text-normal, #dbdee1)); font-size: 15px; line-height: 1.375; white-space: pre-wrap; word-break: break-word; margin-top: 2px; }
.dml-atts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.dml-att { display: inline-flex; align-items: center; gap: 6px; max-width: 260px; padding: 4px 9px; border-radius: 6px; background: var(--background-secondary, #2b2d31); border: 1px solid var(--background-modifier-accent, rgba(255,255,255,.06)); color: var(--text-link, #00a8fc); font-size: 13px; text-decoration: none; }
.dml-att span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dml-att:hover { text-decoration: underline; }
.dml-go { position: absolute; right: 8px; top: 6px; display: none; border: 0; border-radius: 6px; padding: 3px 9px; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; color: var(--interactive-active, #fff); background: var(--background-tertiary, #1e1f22); }
.dml-msg:hover .dml-go { display: block; } .dml-go:hover { background: var(--brand-500, #5865f2); }
.dml-empty { text-align: center; color: var(--text-muted); padding: 50px 20px; font-size: 15px; }
.dml-empty div { font-size: 38px; margin-bottom: 8px; }
`;

// funkcje, nie gotowe elementy: JSX na poziomie modułu wykonuje się, zanim React Discorda jest gotowy
const I = {
    refresh: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><polyline points="21 3 21 9 15 9" /></svg>,
    folder: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>,
    hide: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.5 10.5 0 0 1 12 20C5 20 1 12 1 12a18.4 18.4 0 0 1 5.06-5.94M9.9 4.24A9.7 9.7 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>,
    trash: () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" /></svg>,
    search: () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>,
    all: () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
};

/** "Melbi (@nr_1)" → ["Melbi", "@nr_1"]; "@nick" → ["nick", ""] */
function splitAuthor(a: string | null): [string, string] {
    if (!a) return [t("unk"), ""];
    const m = a.match(/^(.*) \((@[^)]+)\)$/);
    if (m) return [m[1], m[2]];
    return [a.replace(/^@/, ""), ""];
}

function fileName(url: string) {
    try { return decodeURIComponent(new URL(url).pathname.split("/").pop() || url); } catch { return url; }
}

function timeOf(iso: string | null) {
    if (!iso) return "?";
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "?" : d.toLocaleTimeString(dateTag(), { hour: "2-digit", minute: "2-digit" });
}

function dayOf(iso: string) {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "?" : d.toLocaleDateString(dateTag(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function EntryCard({ e, showWhere }: { e: LogEntry; showWhere: boolean; }) {
    const deleted = e.kind === "USUNIĘTO";
    const [name, handle] = splitAuthor(e.author);
    const user = e.authorId ? UserStore.getUser(e.authorId) : null;
    const src = e.guildId ? null : channelInfo(e.channelId, e.where);
    return (
        <div className={"dml-msg " + (deleted ? "dml-del" : "dml-ed")}>
            <Avatar src={userAvatar(user, 80)} name={name} size={40} />
            <div className="dml-mb">
                <div className="dml-mh">
                    <span className="who">{name}</span>
                    {handle && <span className="at">{handle}</span>}
                    <span className={"dml-tag " + (deleted ? "dml-del" : "dml-ed")}>{deleted ? t("bDel") : t("bEd")}</span>
                    <span className="time" title={t("sent", { d: fmt(e.sentAt) })}>{timeOf(e.at)}</span>
                </div>
                {showWhere && (
                    <div className="dml-where" onClick={() => jumpTo(e)} title={t("jump")}>
                        {src ? <Avatar src={src.avatar} name={src.name} size={16} round={src.round} /> : null}
                        {e.where}
                    </div>
                )}
                {deleted ? (
                    <div className="dml-text">{e.content ? renderContent(e.content) : <i style={{ color: "var(--text-muted)" }}>{t("noText")}</i>}</div>
                ) : (
                    <div style={{ fontSize: 14.5, marginTop: 2 }}>
                        <BeforeAfterDiff from={e.content ?? ""} to={e.newContent ?? ""} />
                    </div>
                )}
                {e.attachments?.length > 0 && (
                    <div className="dml-atts">
                        {e.attachments.map((a, i) => (
                            <a key={i} className="dml-att" href={a} target="_blank" rel="noreferrer" title={a}>📎 <span>{fileName(a)}</span></a>
                        ))}
                    </div>
                )}
            </div>
            <button className="dml-go" onClick={() => jumpTo(e)}>{t("jumpBtn")} ↗</button>
        </div>
    );
}

// ---------- źródła: kto / gdzie (avatary, nicki, serwery) ----------

interface SourceInfo { name: string; sub: string; avatar: string | null; round: boolean; }

function userAvatar(user: any, size = 64): string | null {
    if (!user) return null;
    try { return IconUtils.getUserAvatarURL(user, false, size); } catch { return null; }
}

function guildInfo(guildId: string): SourceInfo {
    const g = GuildStore.getGuild(guildId);
    let avatar: string | null = null;
    try { avatar = g?.icon ? IconUtils.getGuildIconURL({ id: guildId, icon: g.icon, size: 64 }) ?? null : null; } catch { /* brak */ }
    return { name: g?.name ?? guildId, sub: "", avatar, round: false };
}

/** Nazwa i obrazek kanału: DM → avatar rozmówcy, grupa → ikona grupy, serwer → ikona serwera + #kanał. */
function channelInfo(channelId: string, fallback?: string): SourceInfo {
    const ch = ChannelStore.getChannel(channelId);
    if (!ch) return { name: fallback ?? t("wCh", { id: channelId }), sub: "", avatar: null, round: true };
    if (ch.type === 1) {
        const user = UserStore.getUser(ch.recipients?.[0]);
        return {
            name: user ? (user.globalName ?? user.username) : fallback ?? "?",
            sub: user ? "@" + user.username : "",
            avatar: userAvatar(user),
            round: true
        };
    }
    if (ch.type === 3) {
        let avatar: string | null = null;
        try { avatar = ch.icon ? IconUtils.getChannelIconURL({ id: ch.id, icon: ch.icon, size: 64 }) ?? null : null; } catch { /* brak */ }
        const names = (ch.recipients ?? []).map((id: string) => { const u = UserStore.getUser(id); return u?.globalName ?? u?.username ?? "?"; });
        return { name: ch.name || names.join(", ") || channelId, sub: t("srcMembers", { n: names.length + 1 }), avatar, round: true };
    }
    const g = guildInfo(ch.guild_id);
    return { name: "#" + (ch.name ?? channelId), sub: g.name, avatar: g.avatar, round: false };
}

function Avatar({ src, name, size = 32, round = true }: { src: string | null; name: string; size?: number; round?: boolean; }) {
    const [broken, setBroken] = useState(false);
    const r = round ? "50%" : Math.round(size / 3);
    if (src && !broken) return <img src={src} onError={() => setBroken(true)} style={{ width: size, height: size, borderRadius: r, flexShrink: 0, objectFit: "cover" }} />;
    const letter = (name.replace(/^[#@]/, "")[0] ?? "?").toUpperCase();
    let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
    return (
        <div style={{
            width: size, height: size, borderRadius: r, flexShrink: 0, display: "grid", placeItems: "center",
            background: `hsl(${h} 55% 45%)`, color: "#fff", fontWeight: 700, fontSize: size * .42
        }}>{letter}</div>
    );
}

type Sel = { kind: "all"; } | { kind: "ch"; id: string; } | { kind: "guild"; id: string; };

interface SourceRow { key: string; sel: Sel; info: SourceInfo; del: number; ed: number; last: string; logged?: boolean; }

/** Lista źródeł z wpisów + logowane serwery (nawet bez wpisów). */
function buildSources(entries: LogEntry[]): { chats: SourceRow[]; servers: SourceRow[]; } {
    const byCh = new Map<string, SourceRow>();
    const byGuild = new Map<string, SourceRow>();
    for (const e of entries) {
        const isDel = e.kind === "USUNIĘTO";
        if (e.guildId) {
            let g = byGuild.get(e.guildId);
            if (!g) byGuild.set(e.guildId, g = { key: "g" + e.guildId, sel: { kind: "guild", id: e.guildId }, info: guildInfo(e.guildId), del: 0, ed: 0, last: e.at });
            isDel ? g.del++ : g.ed++;
            continue;
        }
        let c = byCh.get(e.channelId);
        if (!c) byCh.set(e.channelId, c = { key: "c" + e.channelId, sel: { kind: "ch", id: e.channelId }, info: channelInfo(e.channelId, e.where), del: 0, ed: 0, last: e.at });
        isDel ? c.del++ : c.ed++;
        if (e.at > c.last) c.last = e.at;
    }
    for (const id of getGuildSet()) {
        if (!byGuild.has(id)) byGuild.set(id, { key: "g" + id, sel: { kind: "guild", id }, info: guildInfo(id), del: 0, ed: 0, last: "" });
    }
    for (const g of byGuild.values()) g.logged = isGuildTracked(g.sel.kind === "guild" ? g.sel.id : "");
    const sort = (a: SourceRow, b: SourceRow) => (b.last || "").localeCompare(a.last || "");
    return { chats: [...byCh.values()].sort(sort), servers: [...byGuild.values()].sort(sort) };
}

function matchesSel(e: LogEntry, sel: Sel) {
    if (sel.kind === "all") return true;
    if (sel.kind === "guild") return e.guildId === sel.id;
    return e.channelId === sel.id;
}

function SourceItem({ row, on, onPick, onStop, icon }: { row: SourceRow; on: boolean; onPick: () => void; onStop?: () => void; icon?: any; }) {
    return (
        <div className={"dml-src" + (on ? " on" : "")} onClick={onPick} title={row.info.name}>
            {icon ?? <Avatar src={row.info.avatar} name={row.info.name} size={32} round={row.info.round} />}
            <div className="n">
                <b>{row.info.name}</b>
                {row.info.sub && <i>{row.info.sub}</i>}
            </div>
            <div className="dml-cnt">
                {row.del > 0 && <span className="dml-pill dml-pd">{row.del}</span>}
                {row.ed > 0 && <span className="dml-pill dml-pe">{row.ed}</span>}
            </div>
            {onStop && <span className="dml-x" title={t("stopLog")} onClick={e => { e.stopPropagation(); onStop(); }}>✕</span>}
        </div>
    );
}

function Panel({ modalProps, channelId }: { modalProps: ModalProps; channelId?: string; }) {
    const [entries, setEntries] = useState<LogEntry[]>(recent);
    const [filter, setFilter] = useState<"all" | Kind>("all");
    const [query, setQuery] = useState("");
    const [loading, setLoading] = useState(false);
    const [sure, setSure] = useState(false);
    const [sel, setSel] = useState<Sel>(channelId && isTracked(channelId) ? { kind: "ch", id: channelId } : { kind: "all" });
    const { guildIds, logGroupDMs } = settings.use(["guildIds", "logGroupDMs"]);

    const load = async () => {
        setLoading(true);
        try {
            const fromFile = await Native.readRecent(settings.store.logDir, 5000) as LogEntry[];
            // plik jest źródłem prawdy; pamięć dokłada tylko to, czego plik jeszcze nie ma
            const seen = new Set(fromFile.map(x => x.at + x.messageId + x.kind));
            const merged = [...recent.filter(x => !seen.has(x.at + x.messageId + x.kind)), ...fromFile];
            setEntries(merged);
        } catch (e) {
            console.error("[DMLogger] Nie udało się wczytać logu:", e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void load();
        const l = () => setEntries(prev => {
            const first = recent[0];
            return first && prev[0] !== first ? [first, ...prev] : prev;
        });
        listeners.add(l);
        return () => void listeners.delete(l);
    }, []);
    useEffect(() => { if (!sure) return; const id = setTimeout(() => setSure(false), 4000); return () => clearTimeout(id); }, [sure]);

    const { chats, servers } = buildSources(entries);
    // czat, w którym otwarto panel, jest na liście nawet bez wpisów
    const here = channelId ? ChannelStore.getChannel(channelId) : null;
    const hereRow: SourceRow | null = channelId && here && isTracked(channelId) && !chats.some(c => c.sel.kind === "ch" && c.sel.id === channelId)
        ? { key: "here", sel: { kind: "ch", id: channelId }, info: channelInfo(channelId), del: 0, ed: 0, last: "" }
        : null;
    const allChats = hereRow ? [hereRow, ...chats] : chats;

    const isSel = (s: Sel) => s.kind === sel.kind && (s.kind === "all" || (s as any).id === (sel as any).id);
    const q = query.trim().toLowerCase();
    const inSel = entries.filter(e => matchesSel(e, sel));
    const nDel = inSel.filter(e => e.kind === "USUNIĘTO").length;
    const shown = inSel.filter(e => {
        if (filter !== "all" && e.kind !== filter) return false;
        if (!q) return true;
        return [e.where, e.author, e.content, e.newContent].some(s => s?.toLowerCase().includes(q));
    });
    const selInfo: SourceInfo = sel.kind === "all" ? { name: t("srcAll"), sub: "", avatar: null, round: false }
        : sel.kind === "guild" ? guildInfo(sel.id) : channelInfo(sel.id);

    // separatory dni, jak na czacie Discorda
    const rows: any[] = [];
    let lastDay = "";
    shown.forEach((e, i) => {
        const day = dayOf(e.at);
        if (day !== lastDay) { rows.push(<div key={"d" + i} className="dml-day">{day}</div>); lastDay = day; }
        rows.push(<EntryCard key={e.at + e.messageId + i} e={e} showWhere={sel.kind !== "ch"} />);
    });

    const Seg = ({ v, label, n }: { v: "all" | Kind; label: string; n: number; }) => (
        <button className={filter === v ? "on" : ""} onClick={() => setFilter(v)}>{label}<small>{n}</small></button>
    );
    const logPath = (settings.store.logDir || "%APPDATA%\\Vencord\\dmLogger") + "\\dm-log.txt";

    return (
        <ModalRoot {...modalProps} size={ModalSize.LARGE}>
            <style>{PANEL_CSS}</style>
            <ModalHeader>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexGrow: 1, minWidth: 0 }}>
                    {sel.kind === "all"
                        ? <div style={{ width: 36, height: 36, borderRadius: 12, display: "grid", placeItems: "center", background: "var(--brand-500, #5865f2)", color: "#fff" }}>{I.all()}</div>
                        : <Avatar src={selInfo.avatar} name={selInfo.name} size={36} round={selInfo.round} />}
                    <div style={{ minWidth: 0 }}>
                        <Text size="lg" weight="semibold" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{selInfo.name}</Text>
                        <Text size="xs" style={{ color: "var(--text-muted)" }}>{t("pTitle")}</Text>
                    </div>
                </div>
                <ModalCloseButton onClick={modalProps.onClose} />
            </ModalHeader>
            <ModalContent>
                <div className={"dml-wrap " + lookClass()}>
                    <div className="dml-side">
                        <SourceItem
                            row={{ key: "all", sel: { kind: "all" }, info: { name: t("srcAll"), sub: "", avatar: null, round: false }, del: entries.filter(e => e.kind === "USUNIĘTO").length, ed: entries.filter(e => e.kind !== "USUNIĘTO").length, last: "" }}
                            on={sel.kind === "all"}
                            onPick={() => setSel({ kind: "all" })}
                            icon={<div style={{ width: 32, height: 32, borderRadius: 11, display: "grid", placeItems: "center", background: "var(--brand-500, #5865f2)", color: "#fff", flexShrink: 0 }}>{I.all()}</div>}
                        />
                        <div className="dml-sh">{t("srcChats")}</div>
                        {allChats.length === 0 && <div style={{ color: "var(--text-muted)", fontSize: 13, padding: "2px 8px" }}>{t("srcEmpty")}</div>}
                        {allChats.map(r => <SourceItem key={r.key} row={r} on={isSel(r.sel)} onPick={() => setSel(r.sel)} />)}
                        <div className="dml-sh">{t("srcServers")}</div>
                        {servers.length === 0 && <div style={{ color: "var(--text-muted)", fontSize: 12.5, padding: "2px 8px", lineHeight: 1.35 }}>{t("srcNoServers")}</div>}
                        {servers.map(r => (
                            <SourceItem
                                key={r.key + guildIds}
                                row={{ ...r, info: { ...r.info, sub: r.logged ? t("srcLogged") : t("srcNotLogged") } }}
                                on={isSel(r.sel)}
                                onPick={() => setSel(r.sel)}
                                onStop={r.logged ? () => toggleGuild((r.sel as any).id) : undefined}
                            />
                        ))}
                        <div className="dml-chk" onClick={() => { settings.store.logGroupDMs = !logGroupDMs; }}>
                            <span className={"dml-box" + (logGroupDMs ? " on" : "")}>{logGroupDMs ? "✓" : ""}</span>
                            {t("logGroups")}
                        </div>
                    </div>

                    <div className="dml-main">
                        <div className="dml-bar">
                            <div className="dml-seg">
                                <Seg v="all" label={t("fAll")} n={inSel.length} />
                                <Seg v="USUNIĘTO" label={t("fDel")} n={nDel} />
                                <Seg v="EDYTOWANO" label={t("fEd")} n={inSel.length - nDel} />
                            </div>
                            <label className="dml-search">
                                {I.search()}
                                <input value={query} onChange={e => setQuery(e.currentTarget.value)} placeholder={t("search")} />
                            </label>
                            <button className="dml-ib" title={t("refresh")} onClick={load} disabled={loading} style={loading ? { opacity: .5 } : undefined}>{I.refresh()}</button>
                            <button className="dml-ib" title={t("folder")} onClick={() => Native.openFolder(settings.store.logDir)}>{I.folder()}</button>
                            <button className="dml-ib" title={t("hide")} onClick={clearGhosts}>{I.hide()}</button>
                            <button
                                className={"dml-ib danger" + (sure ? " sure" : "")}
                                title={t("clear")}
                                onClick={async () => {
                                    if (!sure) return setSure(true);
                                    await Native.clearLog(settings.store.logDir);
                                    recent.length = 0;
                                    setEntries([]);
                                    setSure(false);
                                }}
                            >{sure ? t("sure") : I.trash()}</button>
                        </div>
                        <div className="dml-meta" title={logPath}>{t("count", { a: shown.length, b: entries.length, p: logPath })}</div>
                        <div className="dml-scroll">
                            {shown.length === 0
                                ? <div className="dml-empty"><div>🤫</div>{entries.length === 0 ? t("emptyList") : inSel.length === 0 ? t("srcNothingHere") : t("noMatch")}</div>
                                : rows}
                        </div>
                    </div>
                </div>
            </ModalContent>
        </ModalRoot>
    );
}

function openPanel(channelId?: string) {
    const ch = typeof channelId === "string" ? channelId : SelectedChannelStore.getChannelId();
    openModal(modalProps => (
        <ErrorBoundary>
            <Panel modalProps={modalProps} channelId={ch ?? undefined} />
        </ErrorBoundary>
    ));
}

// ---------- przycisk przy polu pisania ----------

/** Dymek wiadomości z zegarem „historii”: to, co ktoś usunął albo zmienił. */
const Icon = ({ width = 24, height = 24, className }: { width?: number | string; height?: number | string; className?: string; } = {}) => (
    <svg width={width} height={height} className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 11.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1v3.5L10.5 17H12" />
        <line x1="7" y1="8.5" x2="15" y2="8.5" />
        <line x1="7" y1="12.5" x2="11" y2="12.5" />
        <circle cx="17.5" cy="17.5" r="4.5" />
        <path d="M17.5 15.3v2.4l1.6 1" />
    </svg>
);

/** Ile zmian (z tej sesji) jest w danym czacie — liczba na ikonce. */
function useChannelCount(channelId?: string) {
    const count = () => channelId ? recent.filter(e => e.channelId === channelId).length : 0;
    const [n, setN] = useState(count);
    useEffect(() => {
        setN(count());
        const l = () => setN(count());
        listeners.add(l);
        return () => void listeners.delete(l);
    }, [channelId]);
    return n;
}

const DMLoggerChatButton: ChatBarButtonFactory = ({ isMainChat, channel }) => {
    const n = useChannelCount(channel?.id);
    if (!isMainChat || !settings.store.chatBarButton) return null;
    return (
        <ChatBarButton tooltip={n ? t("tipCount", { n }) : t("tip")} onClick={() => openPanel(channel?.id)}>
            <div style={{ position: "relative", display: "grid" }}>
                <Icon />
                {n > 0 && (
                    <span style={{
                        position: "absolute", right: -6, top: -5, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 8,
                        background: DANGER, color: "#fff", fontSize: 10, fontWeight: 800, lineHeight: "16px", textAlign: "center",
                        boxShadow: "0 0 0 3px var(--channeltextarea-background, #383a40)"
                    }}>{n > 99 ? "99+" : n}</span>
                )}
            </div>
        </ChatBarButton>
    );
};

// ---------- folder logu (tylko w ustawieniach pluginu) ----------

function LogDirPicker() {
    const { logDir } = settings.use(["logDir"]);
    const [def, setDef] = useState("");
    useEffect(() => { Native.getDefaultDir().then(setDef).catch(() => { }); }, []);
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Text size="sm" style={{ color: "var(--text-muted)" }}>
                {t("dirNow")} <code>{logDir || def}</code>{!logDir && t("dirDef")}
            </Text>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button onClick={async () => {
                    const p = await Native.pickFolder(settings.store.logDir);
                    if (p) settings.store.logDir = p;
                }}>{t("dirPick")}</Button>
                <Button variant="secondary" disabled={!logDir} onClick={async () => {
                    await Native.moveLogs(settings.store.logDir, "");
                    settings.store.logDir = "";
                }}>{t("dirReset")}</Button>
                <Button variant="secondary" onClick={() => Native.openFolder(settings.store.logDir)}>{t("dirOpen")}</Button>
            </div>
            <Text size="xs" style={{ color: "var(--text-muted)" }}>
                {t("dirNote")}
            </Text>
        </div>
    );
}

// ---------- aktualizacje (bez odpalania instalatora) ----------

const SNOOZE_KEY = "DMLogger_updateSnooze"; // { version, until }
const SNOOZE_MS = 24 * 60 * 60 * 1000;
let updTimer: ReturnType<typeof setInterval> | undefined;
let updStartTimer: ReturnType<typeof setTimeout> | undefined;
let updModalOpen = false;

interface Latest { version: string; notes: string; notesI18n?: Record<string, string>; }

/** Opis zmian w języku Discorda, a jeśli go nie ma – po angielsku. */
const notesOf = (l: Latest) => l.notesI18n?.[lang()] || l.notes;

function verNums(v: string) {
    return v.replace(/^v/, "").split(".").map(x => parseInt(x, 10) || 0);
}
function isNewer(a: string, b: string) {
    const x = verNums(a), y = verNums(b);
    for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
    return false;
}

async function autoCheck() {
    if (!settings.store.autoCheckUpdates || updModalOpen) return;
    try {
        const latest = await Native.checkUpdate();
        if (!isNewer(latest.version, PLUGIN_VERSION)) return;
        const snooze = await DataStore.get(SNOOZE_KEY) as { version: string; until: number; } | undefined;
        if (snooze && snooze.version === latest.version && snooze.until > Date.now()) return;
        openUpdateModal(latest);
    } catch (e) {
        console.warn("[DMLogger] Sprawdzanie aktualizacji nie wyszło:", e);
    }
}

function openUpdateModal(latest: Latest) {
    updModalOpen = true;
    openModal(props => (
        <ErrorBoundary>
            <UpdateModal modalProps={props} latest={latest} />
        </ErrorBoundary>
    ), { onCloseCallback: () => { updModalOpen = false; } });
}

function UpdateProgress({ onDone }: { onDone?: (ok: boolean) => void; }) {
    const [st, setSt] = useState<{ running: boolean; done: boolean; error: string; lines: string[]; } | null>(null);
    useEffect(() => {
        let alive = true;
        const tick = async () => {
            const s = await Native.updateStatus();
            if (!alive) return;
            setSt(s);
            if (s.running) setTimeout(tick, 500);
            else onDone?.(s.done && !s.error);
        };
        tick();
        return () => { alive = false; };
    }, []);
    if (!st) return null;
    return (
        <pre style={{
            maxHeight: 180, overflow: "auto", fontSize: 12, margin: "8px 0 0", padding: 8, borderRadius: 6,
            background: "var(--background-secondary)", color: "var(--text-default, var(--text-normal, #dbdee1))", whiteSpace: "pre-wrap"
        }}>
            {st.lines.slice(-40).join("\n") || "…"}
        </pre>
    );
}

function UpdateModal({ modalProps, latest }: { modalProps: ModalProps; latest: Latest; }) {
    const [phase, setPhase] = useState<"ask" | "work" | "ok" | "fail">("ask");
    const later = async () => {
        await DataStore.set(SNOOZE_KEY, { version: latest.version, until: Date.now() + SNOOZE_MS });
        modalProps.onClose();
    };
    return (
        <ModalRoot {...modalProps} size={ModalSize.SMALL}>
            <ModalHeader>
                <Text size="lg" weight="semibold" style={{ flexGrow: 1 }}>{t("uTitle", { v: latest.version })}</Text>
                {phase !== "work" && <ModalCloseButton onClick={modalProps.onClose} />}
            </ModalHeader>
            <ModalContent>
                <div style={{ padding: "12px 0", display: "flex", flexDirection: "column", gap: 8 }}>
                    <Text size="sm">{t("uHave", { v: PLUGIN_VERSION })}</Text>
                    {notesOf(latest) && (
                        <Text size="sm" style={{ whiteSpace: "pre-wrap", color: "var(--text-muted)" }}>{notesOf(latest)}</Text>
                    )}
                    {phase === "ask" && (
                        <Text size="xs" style={{ color: "var(--text-muted)" }}>
                            {t("uInfo")}
                        </Text>
                    )}
                    {phase !== "ask" && <UpdateProgress onDone={ok => setPhase(ok ? "ok" : "fail")} />}
                    {phase === "ok" && <Text size="sm">{t("uDone")}</Text>}
                    {phase === "ok" && (
                        // Discord Phoenix (Sunbird) keeps its own copy, which this update does not touch
                        <div style={{ padding: "10px 12px", borderRadius: 8, background: "rgba(255,120,60,.1)", border: "1px solid rgba(255,120,60,.35)", display: "flex", flexDirection: "column", gap: 8 }}>
                            <Text size="sm">{t("uPhx")}</Text>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                <Button size="small" onClick={() => VencordNative.native.openExternal(REPO_URL + "/releases/latest/download/DMLogger-Setup.exe")}>{t("uPhxSetup")}</Button>
                                <Button size="small" variant="secondary" onClick={() => VencordNative.native.openExternal(REPO_URL + "/releases/latest/download/dmlogger-sunbird.zip")}>{t("uPhxZip")}</Button>
                            </div>
                        </div>
                    )}
                    {phase === "fail" && <Text size="sm" style={{ color: "var(--text-danger)" }}>{t("uFail")}</Text>}
                </div>
            </ModalContent>
            <ModalFooter>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", width: "100%" }}>
                    {phase === "ask" && <>
                        <Button variant="secondary" onClick={later}>{t("uLater")}</Button>
                        <Button onClick={async () => { await Native.installUpdate(); setPhase("work"); }}>
                            {t("uGo")}
                        </Button>
                    </>}
                    {phase === "work" && <Button disabled>{t("uBusy")}</Button>}
                    {phase === "ok" && <>
                        <Button variant="secondary" onClick={modalProps.onClose}>{t("uLater")}</Button>
                        <Button onClick={relaunch}>{t("uRestart")}</Button>
                    </>}
                    {phase === "fail" && <Button variant="secondary" onClick={modalProps.onClose}>{t("uClose")}</Button>}
                </div>
            </ModalFooter>
        </ModalRoot>
    );
}

function UpdateSection() {
    const [state, setState] = useState<"" | "checking" | "current" | "failed">("");
    const [latest, setLatest] = useState<Latest | null>(null);
    const check = async () => {
        setState("checking");
        try {
            const l = await Native.checkUpdate();
            if (isNewer(l.version, PLUGIN_VERSION)) {
                setLatest(l);
                setState("");
                openUpdateModal(l);
            } else {
                setLatest(null);
                setState("current");
            }
        } catch {
            setState("failed");
        }
    };
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Text size="sm">{t("uVer")} <b>{PLUGIN_VERSION}</b></Text>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Button onClick={check} disabled={state === "checking"}>
                    {state === "checking" ? t("uChecking") : t("uCheck")}
                </Button>
                {latest && <Button variant="secondary" onClick={() => openUpdateModal(latest)}>{t("uInstall", { v: latest.version })}</Button>}
                <Button variant="link" onClick={() => VencordNative.native.openExternal(REPO_URL + "/blob/main/CHANGELOG.md")}>{t("uLog")}</Button>
                {state === "current" && <Text size="sm" style={{ color: "var(--text-positive)" }}>{t("uOk")}</Text>}
                {state === "failed" && <Text size="sm" style={{ color: "var(--text-danger)" }}>{t("uNet")}</Text>}
            </div>
        </div>
    );
}

// ---------- plugin ----------

export default definePlugin({
    name: "DMLogger",
    description: "Keeps deleted and edited messages from DMs and chosen servers – in the chat, in a panel and in a file. Updates itself from GitHub. 12 languages (by Sówka)",
    authors: [{ name: "Sówka", id: 0n }],
    // VencordToolbox daje ikonkę w prawym górnym rogu. Podgląd na czacie robimy sami.
    dependencies: ["VencordToolbox"],
    settings,

    toolboxActions: {
        "DMLogger": () => openPanel()
    },

    // Nowe API Vencorda: przycisk przy polu pisania to obiekt { render, icon }
    chatBarButton: {
        render: DMLoggerChatButton,
        icon: Icon
    },

    // Nowe API Vencorda: akcesorium wiadomości rejestruje się deklaratywnie
    renderMessageAccessory: (props: any) => <MessageAccessory message={props.message} />,

    contextMenus: {
        "guild-context": guildContextPatch,
        "message": messageContextPatch
    },

    async start() {
        active = true;
        injectStyles();
        try {
            FluxDispatcher.addInterceptor(fluxInterceptor);
        } catch (e) {
            console.error("[DMLogger] Nie udało się dodać interceptora:", e);
        }
        // wczytaj widma zapisane w poprzednich sesjach — od teraz wstrzykujemy je przy ładowaniu kanałów
        await loadPersisted();
        // aktualizacje: chwilę po starcie, potem co 6 godzin
        updStartTimer = setTimeout(autoCheck, 20_000);
        updTimer = setInterval(autoCheck, 6 * 60 * 60 * 1000);
    },

    flux: {
        MESSAGE_CREATE({ message, optimistic }: any) {
            if (optimistic || !message || !isTracked(message.channel_id)) return;
            remember(message);
        },

        LOAD_MESSAGES_SUCCESS({ channelId, messages }: any) {
            if (!isTracked(channelId) || !Array.isArray(messages)) return;
            for (const m of messages) remember(m);
        },

        MESSAGE_UPDATE({ message }: any) {
            if (!message?.id || !isTracked(message.channel_id)) return;
            if (deletedIds.has(message.id)) return; // nasz własny re-render usuniętej — ignoruj

            // częściowy update bez treści (np. dociągnięty embed/podgląd linku) — to nie edycja
            if (typeof message.content !== "string") return;

            const old = cache.get(message.id);
            const newContent = message.content;

            // Discord strzela MESSAGE_UPDATE też przy embedach/linkach — reagujemy
            // tylko gdy treść faktycznie się zmieniła.
            if (old && old.content === newContent) return;

            if (!(settings.store.ignoreSelf && isSelf(message.author?.id))) {
                if (old && settings.store.keepInChat) {
                    addEdit(message.channel_id, message.id, old.content);
                }
                if (settings.store.logEdited) {
                    void writeEntry("EDYTOWANO", message.channel_id, message.id, old ?? null, newContent);
                }
            }

            remember(message);
        }

        // MESSAGE_DELETE / _BULK obsługujemy w interceptorze (żeby zablokować usunięcie z czatu)
    },

    stop() {
        active = false;
        removeStyles();
        clearTimeout(updStartTimer);
        clearInterval(updTimer);
        cache.clear();
        deletedIds.clear();
        editHistory.clear();
    }
});
