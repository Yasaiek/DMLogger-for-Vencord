#!/usr/bin/env python3
"""Screenshots for the READMEs: docs/mock.html (the plugin's real look and texts) in every language,
taken with headless Edge/Chrome. Serve docs/ first:  python -m http.server 47811 --directory docs
then:  python tools/shots.py
"""
import os
import subprocess
import sys

LANGS = ["en", "pl", "de", "fr", "es", "it", "pt", "ru", "uk", "tr", "ja", "zh"]
BASE = "http://127.0.0.1:47811/mock.html"
CANDS = [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
         r"C:\Program Files\Google\Chrome\Application\chrome.exe"]
browser = next((c for c in CANDS if os.path.exists(c)), None) or sys.exit("no Edge/Chrome found")

# the Phoenix (Sunbird) look: docs/img/<lang>/phoenix-chat.png and phoenix-panel.png (python tools/shots.py phoenix
# takes only these)
for lang in LANGS:
    os.makedirs("docs/img/" + lang, exist_ok=True)
    for scene, w, h in (("chat", 760, 520), ("panel", 760, 640)):
        out = os.path.abspath("docs/img/%s/phoenix-%s.png" % (lang, scene))
        subprocess.run([browser, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                        "--window-size=%d,%d" % (w, h), "--virtual-time-budget=4000", "--screenshot=" + out,
                        "%s?lang=%s&scene=%s&static=1&client=phoenix" % (BASE, lang, scene)], check=True, capture_output=True, timeout=60)
        print(out)
if sys.argv[1:] == ["phoenix"]:
    sys.exit(0)

for lang in LANGS:
    os.makedirs("docs/img/" + lang, exist_ok=True)
    for scene, w, h in (("chat", 760, 520), ("panel", 980, 640)):
        out = os.path.abspath("docs/img/%s/%s.png" % (lang, scene))
        subprocess.run([browser, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                        "--window-size=%d,%d" % (w, h), "--virtual-time-budget=4000", "--screenshot=" + out,
                        "%s?lang=%s&scene=%s&static=1" % (BASE, lang, scene)], check=True, capture_output=True, timeout=60)
        print(out)

# theme gallery for the READMEs (English texts, the same pictures for every language)
os.makedirs("docs/img/themes", exist_ok=True)
for theme, edit, dl in (("discord", "below", "badge"), ("cyber", "below", "badge"), ("anime", "below", "tint"),
                        ("terminal", "below", "strike"), ("vapor", "compact", "badge"), ("minimal", "minimal", "faded"), ("xmas", "below", "badge")):
    out = os.path.abspath("docs/img/themes/%s.png" % theme)
    subprocess.run([browser, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    "--window-size=640,440", "--virtual-time-budget=4000", "--screenshot=" + out,
                    "%s?lang=en&scene=chat&static=1&theme=%s&edit=%s&del=%s&anim=off" % (BASE, theme, edit, dl)], check=True, capture_output=True, timeout=60)
    print(out)
