# Changelog

<!-- Translations of each version for the update window: changelog/<lang>.md (same "## x.y.z" headings). -->

## 1.7.2

- Christmas style: Santa is no longer cut off at the edge of the edit box. He flies smoothly across its whole width, however wide it is, and fades out before the edge.
- Christmas style: a new label for deleted messages. The snow lies on its edge instead of covering the text, a Santa hat hangs on the corner, and it sways more gently.

## 1.7.1

- Discord Phoenix: ready for Sunbird 0.8.7 and newer Discord builds, which keep Sunbird's plugins in a new folder (Discord-PhoenixData\sunbird). The installer finds it, installs DMLogger there and brings your log and settings over, also from folders Discord has set aside.
- Uninstalling DMLogger removes it from the set-aside folders too, so Sunbird doesn't bring it back.

## 1.7.0

- New style: 🎄 Christmas. Edit boxes get falling snow, fairy lights, a candy-cane edge and snowdrifts, the label of a deleted message a snowcap and Santa. With animations set to Fun, the lights run, the label swings and Santa's sleigh flies across the box. Pick it in the plugin's settings under Theme; Animations: Off keeps it still.
- Discord Phoenix gets the same style's colors.
- With "reduce motion" switched on in the system, no style moves any more.

## 1.6.3

- Vencord: the text of edits in the DMLogger panel is readable again – newer Discord sets no text colour in that window, so it came out black. The panel and the edit box now use Discord's text colour (also under its new name), with a light fallback.

## 1.6.2

- Discord Phoenix: the edit box under a message is closer to Vencord's – a bar on its left, the text in its normal color and only the changed words stand out, bold in a box with a background. (Phoenix colors a whole line in one color, so a single word can't get its own color.)
- Site: the style picker shows its preview right beside the options and keeps it in view while you scroll; a click changes it at once.

## 1.6.1

- Discord Phoenix: Phoenix can't draw colored code blocks, so the edit box under a message is now lines in your theme's colors (BEFORE in the removed color, AFTER in the added one, the changed words boxed). The log opens on the list of your chats with avatars; a chat opens its deleted and edited messages with the All / Deleted / Edited filter. Right-click a server → DMLogger → Log this server, as in Vencord. The log, settings and preview speak all 12 languages. Server names show instead of their IDs.

## 1.6.0

- Discord Phoenix: DMLogger is rebuilt as a Sunbird wasm plugin. The log is now a real page with avatars, colored DELETED / EDITED badges, the removed words in red and the added ones in green, the chats with their pictures, filters and search. Under an edited message, the Vencord edit box: "Edit n · date", BEFORE and AFTER with the changed words marked, in your theme's colors. A new button icon, the one from Vencord. Your log and settings stay; Sunbird updates the plugin by itself.

## 1.5.7

- Fix for Sunbird 0.8.2: it keeps its plugins in a new folder for the Phoenix of a regular Discord install (Discord\phoenix\sunbird) and leaves the old one behind. The installer now finds the folder Sunbird really uses, installs DMLogger there and brings the Phoenix log and settings over from the old folder.

## 1.5.6

- Fix: the installer now also closes Discord Phoenix when Sunbird runs it as DiscordDevelopment.exe, so an update reaches Phoenix and Discord comes back with Sunbird's plugins.

## 1.5.5

- The installer has "Update everything": it shows where DMLogger is installed (Discord with Vencord, Discord Phoenix with Sunbird) and in which version, and updates it in every place at once. When the installer itself is older, it updates itself first and the new one goes on by itself.

## 1.5.4

- Discord Phoenix: deleted messages stay in the chat after Discord restarts, like in Vencord – DMLogger puts them back into the history Phoenix loads. Messages deleted while you used the regular Discord come back too.
- The log looks closer to the Vencord panel: filters with counts, your chats as buttons, entries grouped by day with DELETED / EDITED and BEFORE / AFTER. Run the installer once more (pick Discord Phoenix): this version needs one more Sunbird permission, which an update through Sunbird does not add by itself.

## 1.5.3

- Discord Phoenix looks like the Vencord plugin: the same 6 themes (as the colors of DMLogger's lines), deleted messages as a colored label, colored text, struck through or faded, edits as a box under the message, changes marked in the text, compact or just the old text, and the labels in 12 languages. The log is a page with filters (all, deleted, edited) and /dmlog <text> searches it. Group DMs and servers follow the same rules as in Vencord. The installer also brings your look settings over from the regular Discord.

## 1.5.2

- Discord Phoenix: your own messages are logged too by default, like in the regular Discord. The log button is in the message box, left of the emoji button, instead of next to Mute. An empty log says how to bring the regular Discord's log over.

## 1.5.1

- Installing for Discord Phoenix now moves your log from the regular Discord over: deleted and edited messages caught there show up in Phoenix's log, and edited messages show their older text in Phoenix too. Running the installer again adds only what's new.

## 1.5.0

- 🔥 Discord Phoenix: DMLogger works in Discord's new app too, through Sunbird. Deleted messages stay in the chat with a red "deleted" line, edited ones show the older text under them, and the button next to Mute opens the log. DMs and group DMs by default.
- The installer asks which Discord: the regular one (Vencord), Discord Phoenix (Sunbird) or both. Sunbird updates DMLogger by itself from new releases.
- New download: dmlogger-sunbird.zip – the Phoenix plugin alone, to add it in Sunbird by hand (Settings → Sunbird → Plugins → + File).

## 1.4.0

- 🎨 6 themes: Discord, Cyber (neon, glitch), Anime UwU (pastel, sparkles), Terminal, Vaporwave and Minimal – the panel follows the theme too.
- ✏ 4 ways to show edits: box under the message, inside the message (changes marked in the text), compact chip or just the old text.
- 🗑 4 ways to show deleted messages: red label, red text, struck through or faded.
- ✨ Animations: off, subtle or fun (each theme has its own). Everything is in the plugin's settings, with a live preview.

## 1.3.3

- Fix: since 1.3.0 Discord could freeze on start (the window showed but nothing could be clicked). If that happened to you, run the installer once and click Repair.

## 1.3.2

- The update window shows what's new in your Discord language.
- Updating inside Discord works without git (Vencord's version is read straight from its folder).

## 1.3.1

- Fix: updating from inside Discord failed with "'git' is not recognized" when Discord was started without git in its PATH. The updater now reads the Vencord commit straight from the .git folder and does not need git at all.

## 1.3.0

- Panel redesigned: entries look like Discord messages (avatar, nickname, time, a small DELETED/EDITED tag), edits show before/after with the changed words marked, like in the chat.
- Day separators, attachments as small file chips instead of long links, a "Go to" button on hover.
- One tidy toolbar: All / Deleted / Edited with counts, search, and icon buttons (refresh, folder, hide from chat, clear – clear asks "Sure?" first).
- The header shows who you are looking at (avatar and name); thin scrollbars; the list on the left no longer cuts names.
- Website and README: the 🤫 in the headline is now the "SH…" sticker.

## 1.2.0

- New icon by the message box: a message bubble with a history clock, plus a red number with how many messages were deleted or edited in the open chat.
- The panel opens on the chat you are in and shows only that person's (or group's, or channel's) deleted and edited messages.
- New list on the left of the panel: every chat with its avatar and nickname, groups, and the servers you log (with their icons), each with red/yellow counters. Click one to show only it; "All chats" shows everything.
- Stop logging a server right from that list (×), and switch group DM logging on or off there.
- Every entry shows the author's avatar.

## 1.1.0

- The plugin speaks 12 languages (it follows Discord's language): the deleted label, the edit box, the panel, the settings and the update window.
- Updates take every file the release lists, so later versions can add files.
- README and website: screenshots and a live preview of how DMLogger really looks in Discord, in every language.

## 1.0.0

- First public release of DMLogger for Vencord.
- Small installer (12 languages): picks the Vencord folder Discord uses (Orbek's too), backs up, writes only `src/userplugins/dmLogger`, builds Vencord, hooks it into Discord, and can repair or uninstall.
- Updates inside Discord: a small window asks to download and restart, or later. Files are checked with SHA-256. Manual check and auto-check switch in the plugin's settings.
- The log folder can be changed in the plugin's settings (Choose folder / Reset to default); the existing log is copied over.
