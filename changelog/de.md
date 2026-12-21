# DMLogger – de

## 1.7.2

- Weihnachtsstil: Der Weihnachtsmann wird am Rand der Bearbeitungsbox nicht mehr abgeschnitten. Er fliegt flüssig über ihre ganze Breite, egal wie breit sie ist, und verblasst vor dem Rand.
- Weihnachtsstil: ein neues Etikett für gelöschte Nachrichten. Der Schnee liegt auf der Kante und verdeckt den Text nicht mehr, an der Ecke hängt eine Weihnachtsmütze, und es schaukelt sanfter.

## 1.7.1

- Discord Phoenix: bereit für Sunbird 0.8.7 und neuere Discord-Versionen, die Sunbirds Plugins in einem neuen Ordner ablegen (Discord-PhoenixData\sunbird). Der Installer findet ihn, installiert DMLogger dort und übernimmt dein Log und deine Einstellungen, auch aus Ordnern, die Discord beiseitegelegt hat.
- Beim Deinstallieren verschwindet DMLogger auch aus den beiseitegelegten Ordnern, sodass Sunbird ihn nicht zurückholt.

## 1.7.0

- Neuer Stil: 🎄 Weihnachten. Die Bearbeitungs-Boxen bekommen fallenden Schnee, eine Lichterkette, einen Zuckerstangen-Rand und Schneewehen, das Etikett gelöschter Nachrichten eine Schneehaube und den Weihnachtsmann. Bei verrückten Animationen laufen die Lichter, das Etikett schaukelt und der Schlitten fliegt durch die Box. Auswahl in den Plugin-Einstellungen unter Design; ohne Animationen bleibt alles still.
- Discord Phoenix bekommt die Farben dieses Stils.
- Ist im System „Bewegung reduzieren“ aktiv, bewegt sich kein Stil mehr.

## 1.6.3

- Vencord: Der Text von Bearbeitungen im DMLogger-Panel ist wieder lesbar – das neuere Discord setzt in diesem Fenster keine Textfarbe, er war schwarz. Panel und Bearbeitungsbox nutzen jetzt Discords Textfarbe (auch unter ihrem neuen Namen) mit hellem Ersatz.

## 1.6.2

- Discord Phoenix: die Bearbeitungsbox ist näher an Vencord – ein Balken links, der Text in normaler Farbe, nur die geänderten Wörter fallen auf: fett in einem Kasten mit Hintergrund. (Phoenix färbt eine ganze Zeile in einer Farbe, ein einzelnes Wort bekommt keine eigene.)
- Website: die Stilvorschau steht neben den Optionen und bleibt beim Scrollen sichtbar; ein Klick ändert sie sofort.

## 1.6.1

- Discord Phoenix: Phoenix zeichnet keine farbigen Codeblöcke, daher ist die Bearbeitungsbox jetzt Zeilen in den Farben deines Themes (VORHER in der Farbe für Entferntes, NACHHER für Hinzugefügtes, geänderte Wörter umrahmt). Das Protokoll öffnet mit der Liste deiner Chats mit Avataren; ein Chat zeigt seine gelöschten und bearbeiteten Nachrichten mit dem Filter Alle / Gelöscht / Bearbeitet. Rechtsklick auf einen Server → DMLogger → Diesen Server protokollieren, wie in Vencord. Protokoll, Einstellungen und Vorschau in 12 Sprachen. Servernamen statt IDs.

## 1.6.0

- Discord Phoenix: DMLogger ist jetzt ein Sunbird-Wasm-Plugin. Das Protokoll ist eine echte Seite mit Avataren, farbigen Abzeichen GELÖSCHT / BEARBEITET, entfernten Wörtern in Rot und hinzugefügten in Grün, Chats mit Bildern, Filtern und Suche. Unter einer bearbeiteten Nachricht die Bearbeitungsbox wie in Vencord: „Bearbeitung n · Datum“, VORHER und NACHHER mit markierten Änderungen, in den Farben deines Themes. Neues Button-Symbol wie in Vencord. Protokoll und Einstellungen bleiben; Sunbird aktualisiert das Plugin selbst.

## 1.5.7

- Fix für Sunbird 0.8.2: Für das Phoenix einer normalen Discord-Installation legt es seine Plugins in einem neuen Ordner ab (Discord\phoenix\sunbird) und lässt den alten zurück. Der Installer findet jetzt den Ordner, den Sunbird wirklich nutzt, installiert DMLogger dort und übernimmt das Phoenix-Log und die Einstellungen aus dem alten Ordner.

## 1.5.6

- Fix: Der Installer schließt jetzt auch Discord Phoenix, wenn Sunbird es als DiscordDevelopment.exe startet, damit ein Update in Phoenix ankommt und Discord mit den Sunbird-Plugins zurückkommt.

## 1.5.5

- Der Installer hat „Alles aktualisieren“: Er zeigt, wo DMLogger installiert ist (Discord mit Vencord, Discord Phoenix mit Sunbird) und in welcher Version, und aktualisiert ihn überall auf einmal. Ist der Installer selbst älter, aktualisiert er sich zuerst und der neue macht von selbst weiter.

## 1.5.4

- Discord Phoenix: Gelöschte Nachrichten bleiben auch nach einem Neustart von Discord im Chat, wie in Vencord – DMLogger setzt sie in den Verlauf ein, den Phoenix lädt. Auch im normalen Discord gelöschte Nachrichten kommen zurück.
- Das Log ähnelt mehr dem Vencord-Panel: Filter mit Zählern, deine Chats als Knöpfe, Einträge nach Tagen gruppiert mit GELÖSCHT / BEARBEITET und VORHER / NACHHER. Starte den Installer noch einmal (Discord Phoenix wählen): Diese Version braucht eine Sunbird-Berechtigung mehr, die ein Update über Sunbird nicht selbst hinzufügt.

## 1.5.3

- Discord Phoenix sieht aus wie das Vencord-Plugin: dieselben 6 Themes (als Farben der DMLogger-Zeilen), gelöschte Nachrichten als farbiges Label, farbiger Text, durchgestrichen oder verblasst, Bearbeitungen als Kasten unter der Nachricht, Änderungen im Text markiert, kompakt oder nur der alte Text, und die Beschriftungen in 12 Sprachen. Das Log ist eine Seite mit Filtern (alles, gelöscht, bearbeitet), /dmlog <Text> durchsucht es. Gruppen und Server folgen denselben Regeln wie in Vencord. Der Installer übernimmt auch deine Aussehen-Einstellungen aus dem normalen Discord.

## 1.5.2

- Discord Phoenix: Deine eigenen Nachrichten werden jetzt standardmäßig mitgeloggt, wie im normalen Discord. Der Log-Knopf sitzt im Nachrichtenfeld links vom Emoji-Knopf statt neben Stummschalten. Ein leeres Log sagt, wie du das Log aus dem normalen Discord übernimmst.

## 1.5.1

- Die Installation für Discord Phoenix übernimmt jetzt dein Log aus dem normalen Discord: dort erfasste gelöschte und bearbeitete Nachrichten erscheinen im Log in Phoenix, und bearbeitete Nachrichten zeigen auch in Phoenix ihren alten Text. Ein erneuter Start des Installers fügt nur Neues hinzu.

## 1.5.0

- 🔥 Discord Phoenix: DMLogger läuft jetzt auch in Discords neuer App, über Sunbird. Gelöschte Nachrichten bleiben mit einer roten Zeile „gelöscht“ im Chat, unter bearbeiteten steht der alte Text, und der Knopf neben Stummschalten öffnet das Log. Standardmäßig DMs und Gruppen.
- Der Installer fragt, welcher Discord: der normale (Vencord), Discord Phoenix (Sunbird) oder beide. Neue Versionen holt Sunbird selbst.
- Neuer Download: dmlogger-sunbird.zip – nur das Phoenix-Plugin, zum Hinzufügen in Sunbird von Hand (Einstellungen → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 Designs: Discord, Cyber (Neon, Glitch), Anime UwU (Pastell, Glitzer), Terminal, Vaporwave und Minimal – auch das Panel passt sich an.
- ✏ 4 Arten für Bearbeitungen: Kasten unter der Nachricht, in der Nachricht (Änderungen im Text markiert), kompaktes Label oder nur der alte Text.
- 🗑 4 Stile für Gelöschtes: rotes Label, roter Text, durchgestrichen oder verblasst.
- ✨ Animationen: aus, dezent oder verrückt (jedes Design hat eigene). Alles in den Plugin-Einstellungen, mit Live-Vorschau.

## 1.3.3

- Fix: Seit 1.3.0 konnte Discord beim Start einfrieren (Fenster sichtbar, aber nichts klickbar). Falls dir das passiert ist, starte einmal den Installer und klicke Reparieren.

## 1.3.2

- Das Update-Fenster zeigt die Neuerungen in deiner Discord-Sprache.
- Updates in Discord funktionieren ohne git (die Vencord-Version wird direkt aus dem Ordner gelesen).
