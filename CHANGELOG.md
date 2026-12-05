# Changelog

## 1.0.0

- First public release of DMLogger for Vencord.
- Small installer (12 languages): picks the Vencord folder Discord uses (Orbek's too), backs up, writes only `src/userplugins/dmLogger`, builds Vencord, hooks it into Discord, and can repair or uninstall.
- Updates inside Discord: a small window asks to download and restart, or later. Files are checked with SHA-256. Manual check and auto-check switch in the plugin's settings.
- The log folder can be changed in the plugin's settings (Choose folder / Reset to default); the existing log is copied over.
