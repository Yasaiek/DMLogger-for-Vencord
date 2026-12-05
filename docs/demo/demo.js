// The installer's window on the project site: made-up answers instead of the local program, and a pointer
// that clicks through an installation by itself until the visitor clicks anything.
window.DMLOGGER_DEMO = true;
(function () {
  const folders = [
    { path: "C:\\Users\\you\\Documents\\Vencord", valid: true, loaded: true, orbek: true, installed: "", others: 2 },
    { path: "C:\\Users\\you\\Desktop\\Vencord-old", valid: true, loaded: false, orbek: false, installed: "", others: 0 }
  ];
  const LOG = {
    node: ["Node.js: looking up the current LTS…", "Node.js v22.12.0: downloading…", "Node.js v22.12.0: unpacking…"],
    vencord: ["Vencord: C:\\Users\\you\\Documents\\Vencord"],
    backup: ["backup → %LOCALAPPDATA%\\Yasaiek\\DMLogger\\backup\\2026-12-05_17-02-11"],
    plugin: ["DMLogger " + (window.DMLOGGER_VERSION || "") + " → src\\userplugins\\dmLogger", "other folders in userplugins are left as they are"],
    build: ["pnpm install…", "Lockfile is up to date, resolution step is skipped", "Packages: +412", "pnpm build…", "dist/patcher.js  412.6kb", "dist/renderer.js  2.1mb", "Done in 6.4s"],
    inject: ["Discord already loads Vencord from this folder"],
    enable: ["settings.json: DMLogger on"],
    restart: ["Discord: starting…"],
    remove: ["removing src\\userplugins\\dmLogger"],
    disable: ["settings.json: DMLogger off"]
  };
  let st = { running: false, done: false, err: "", steps: [], lines: [], action: "" };
  function simulate(action, dir) {
    const keys = action === "uninstall" ? ["node", "backup", "remove", "build", "disable", "restart"] : ["node", "vencord", "backup", "plugin", "build", "inject", "enable", "restart"];
    st = { running: true, done: false, err: "", action, dir, steps: keys.map(k => ({ key: k, state: "wait" })), lines: [] };
    const loaded = folders.find(f => f.path === dir && f.loaded);
    let i = 0;
    const next = () => {
      if (i >= keys.length) {
        st.running = false; st.done = true; st.lines.push("✔ OK");
        const f = folders.find(x => x.path === dir);
        if (f) f.installed = action === "uninstall" ? "" : "1.0.0";
        return;
      }
      const k = keys[i], s = st.steps[i];
      if (k === "inject" && loaded) { s.state = "skip"; st.lines.push(LOG.inject[0]); i++; return setTimeout(next, 300); }
      s.state = "run";
      const lines = k === "inject" ? ["Vencord Installer: downloading…", "Patching Discord…"] : LOG[k] || [];
      let j = 0;
      const tick = () => {
        if (j < lines.length) { st.lines.push(lines[j++]); return setTimeout(tick, k === "build" ? 420 : 300); }
        s.state = "ok"; i++; setTimeout(next, 200);
      };
      tick();
    };
    setTimeout(next, 200);
  }
  window.demoApi = async (p, b) => {
    switch (p) {
      case "info": return { version: window.DMLOGGER_VERSION || "1.0.0", plugin: window.DMLOGGER_VERSION || "1.0.0", lang: "en", folders: folders.map(f => ({ ...f })), logDir: "C:\\Users\\you\\AppData\\Roaming\\Vencord\\dmLogger" };
      case "update": return { available: false };
      case "pick": return { path: "" };
      case "run": simulate(b.action, b.dir); return true;
      case "state": return JSON.parse(JSON.stringify(st));
      default: return true;
    }
  };

  // ---- the pointer ----
  let auto = true;
  const stop = e => { if (e.isTrusted) auto = false; };
  addEventListener("pointerdown", stop, true);
  addEventListener("keydown", stop, true);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let cur;
  function pointer() {
    cur = document.createElement("div");
    cur.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    Object.assign(cur.style, { position: "fixed", left: "60%", top: "110%", zIndex: 99, pointerEvents: "none", transition: "left .7s cubic-bezier(.2,.8,.2,1), top .7s cubic-bezier(.2,.8,.2,1), transform .15s", filter: "drop-shadow(0 3px 6px rgba(0,0,0,.6))" });
    document.body.appendChild(cur);
  }
  async function click(sel) {
    const el = typeof sel === "string" ? document.querySelector(sel) : sel;
    if (!auto || !el || !el.offsetParent) return false;
    // scroll only the window's own content, never the page around the frame
    const main = document.querySelector("main"), mr = main.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (er.bottom > mr.bottom) main.scrollBy({ top: er.bottom - mr.bottom + 16, behavior: "smooth" });
    else if (er.top < mr.top) main.scrollBy({ top: er.top - mr.top - 16, behavior: "smooth" });
    await wait(250);
    const r = el.getBoundingClientRect();
    cur.style.left = r.left + Math.min(r.width / 2, 60) + "px"; cur.style.top = r.top + r.height / 2 + "px";
    await wait(850);
    if (!auto) return false;
    cur.style.transform = "scale(.8)"; await wait(140); cur.style.transform = "";
    el.click();
    return true;
  }
  async function until(fn, ms = 30000) { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms && auto) await wait(200); }
  async function loop() {
    pointer();
    await wait(1500);
    while (auto) {
      await click("#folders .opt:nth-child(2)"); await wait(900);
      await click("#folders .opt:nth-child(1)"); await wait(700);
      await click("#go");
      await until(() => document.querySelector("#closeB"));
      await wait(500);
      await click("#det summary"); await wait(2200);
      await click("#backB"); await wait(900);
      await click('nav button[data-tab="how"]'); await wait(1200);
      for (const n of [2, 3, 4]) { await click(`#faq .qa:nth-child(${n}) > button`); await wait(2200); }
      await click('nav button[data-tab="inst"]'); await wait(800);
      await click("#un"); await until(() => document.querySelector("#closeB")); await wait(1000);
      await click("#closeB"); await wait(1500);
    }
    cur.style.top = "110%";
  }
  addEventListener("load", () => setTimeout(loop, 400));
  addEventListener("message", e => { if (e.data && e.data.lang && window.setLang) window.setLang(e.data.lang); });
})();
