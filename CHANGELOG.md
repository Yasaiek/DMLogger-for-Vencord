# Changelog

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
