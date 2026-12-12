// @description DMLogger for Discord Phoenix: keeps deleted and edited messages from your DMs – in the chat and in a log
// @version 1.5.3
// @author Yasaiek
// @permissions gateway

// DMLogger for Sunbird (Discord Phoenix). The Vencord plugin lives in ../dmLogger; this is its Phoenix version.
// Phoenix draws its UI natively (no DOM, no CSS), so the Vencord look is rebuilt from what Sunbird lets a plugin draw:
//   deleted  the delete is kept from reaching Phoenix, so the message stays; how it looks (deletedLayout):
//              badge   a colored "🗑 deleted (DMLogger)" line under it
//              tint    the message itself in the theme's color, with the line
//              strike  the message's text struck through (Phoenix is handed an edit with ~~text~~)
//              faded   the message greyed out
//   edited   how the older text shows (editLayout):
//              below   "✏ Edited n times" and every older version as a quote under the message
//              inline  the changes marked in one line: removed words struck through, added ones bold
//              compact just "✏ Edited n times"; the versions are in the log
//              minimal only the last older text, grey
//   themes   the six of the Vencord plugin, as the colors of these lines (Phoenix has no backgrounds or fonts
//            for a plugin to change, and no animations)
//   log      every delete and edit, saved by Sunbird to disk (sunbird\storage\dmlogger.json); a button in the
//            message box (left of the emoji button) and /dmlog [text] open it as a page with filters
//   stats    what the plugin saw since it started, saved beside the log, for troubleshooting
// The installer moves the Vencord plugin's log and its look settings over (installer/sunbird.go).
// Phoenix runs plugins in QuickJS: no setTimeout, no DOM, no files – only the phoenix object.

(function () {
  "use strict";

  const VERSION = "1.5.3";
  const LOG_MAX = 3000;     // entries kept in the log
  const MARK_MAX = 3000;    // messages remembered as deleted / edited (for the lines under them)
  const CACHE_MAX = 20000;  // message texts kept in memory, to know what a deleted or edited one said
  const PAGE = 100;         // log entries per page

  // ---- language: the chat labels in the Vencord plugin's 12 languages, the rest in Polish or English ----
  const LABELS = {
    en: ["🗑 deleted (DMLogger)", "✏ Edited once (DMLogger)", "✏ Edited {n} times (DMLogger)"],
    pl: ["🗑 usunięto (DMLogger)", "✏ Edytowano 1 raz (DMLogger)", "✏ Edytowano {n} razy (DMLogger)"],
    de: ["🗑 gelöscht (DMLogger)", "✏ 1× bearbeitet (DMLogger)", "✏ {n}× bearbeitet (DMLogger)"],
    fr: ["🗑 supprimé (DMLogger)", "✏ Modifié 1 fois (DMLogger)", "✏ Modifié {n} fois (DMLogger)"],
    es: ["🗑 borrado (DMLogger)", "✏ Editado 1 vez (DMLogger)", "✏ Editado {n} veces (DMLogger)"],
    it: ["🗑 eliminato (DMLogger)", "✏ Modificato 1 volta (DMLogger)", "✏ Modificato {n} volte (DMLogger)"],
    pt: ["🗑 apagada (DMLogger)", "✏ Editada 1 vez (DMLogger)", "✏ Editada {n} vezes (DMLogger)"],
    ru: ["🗑 удалено (DMLogger)", "✏ Изменено 1 раз (DMLogger)", "✏ Изменено раз: {n} (DMLogger)"],
    uk: ["🗑 видалено (DMLogger)", "✏ Змінено 1 раз (DMLogger)", "✏ Змінено разів: {n} (DMLogger)"],
    tr: ["🗑 silindi (DMLogger)", "✏ 1 kez düzenlendi (DMLogger)", "✏ {n} kez düzenlendi (DMLogger)"],
    ja: ["🗑 削除済み (DMLogger)", "✏ 1 回編集 (DMLogger)", "✏ {n} 回編集 (DMLogger)"],
    zh: ["🗑 已删除 (DMLogger)", "✏ 已编辑 1 次 (DMLogger)", "✏ 已编辑 {n} 次 (DMLogger)"],
  };
  const PL = {
    toastDel: "🗑 {who} usunął(-ęła): {x}",
    toastEdit: "✏ {who} edytował(a): {x}",
    logTitle: "DMLogger – log",
    logEmpty: "Nic jeszcze nie złapane. Usunięte i edytowane wiadomości z DM-ów pojawią się tutaj. Log ze zwykłego Discorda przenosi instalator DMLoggera (wybierz Discord Phoenix).",
    summary: "{n} wpisów · 🗑 {d} usuniętych · ✏ {e} edycji",
    showing: "Widać {n} z {all}",
    search: "Szukasz: „{q}”",
    all: "Wszystko", onlyDel: "🗑 Usunięte", onlyEd: "✏ Edytowane", more: "Pokaż więcej",
    clear: "Wyczyść log", clearQ: "Wyczyścić cały log? Tego nie da się cofnąć.", cleared: "Log wyczyszczony",
    was: "było", now: "teraz",
    unknown: "(treść nieznana – wiadomość sprzed włączenia DMLoggera)",
    attach: "[załącznik: {x}]",
  };
  const EN = {
    toastDel: "🗑 {who} deleted: {x}",
    toastEdit: "✏ {who} edited: {x}",
    logTitle: "DMLogger – log",
    logEmpty: "Nothing caught yet. Deleted and edited messages from your DMs show up here. The DMLogger installer moves the regular Discord's log over (pick Discord Phoenix).",
    summary: "{n} entries · 🗑 {d} deleted · ✏ {e} edits",
    showing: "Showing {n} of {all}",
    search: "Searching: “{q}”",
    all: "All", onlyDel: "🗑 Deleted", onlyEd: "✏ Edited", more: "Show more",
    clear: "Clear log", clearQ: "Clear the whole log? This can't be undone.", cleared: "Log cleared",
    was: "was", now: "now",
    unknown: "(text unknown – the message is older than DMLogger's start)",
    attach: "[attachment: {x}]",
  };
  let lang = "en", L = EN;
  const setLang = (locale) => {
    const c = String(locale || "en").toLowerCase().split(/[-_]/)[0];
    lang = LABELS[c] ? c : "en";
    L = lang === "pl" ? PL : EN;
  };
  const tr = (k, v) => String(L[k] != null ? L[k] : EN[k]).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] != null ? v[n] : ""));
  const label = (i, n) => LABELS[lang][i].replace("{n}", n);

  // ---- the six themes of the Vencord plugin, as 32-bit ARGB colors (THEME_CSS in ../dmLogger/index.tsx) ----
  const THEMES = {
    discord: { del: 0xfff23f43, ed: 0xfff0b232, ins: 0xff23a55a, label: 0xff949ba4 },
    cyber: { del: 0xffff2bd6, ed: 0xff00e5ff, ins: 0xff39ff14, label: 0xff7df9ff },
    anime: { del: 0xffff5fa2, ed: 0xffa78bfa, ins: 0xff34d399, label: 0xfff9a8d4 },
    terminal: { del: 0xffff5555, ed: 0xff33ff66, ins: 0xff33ff66, label: 0xff2fbf55 },
    vapor: { del: 0xffff71ce, ed: 0xff01cdfe, ins: 0xff05ffa1, label: 0xffb967ff },
    minimal: { del: 0xff949ba4, ed: 0xff949ba4, ins: 0xffdbdee1, label: 0xff949ba4 },
  };
  const FADED = 0xff6d6f78;

  let accessory = null;
  const redraw = (id) => { try { accessory && accessory.update && accessory.update(id); } catch (_) {} };
  const set = phoenix.settings.define({
    theme: {
      type: "select", title: "Theme / Motyw",
      options: [
        { value: "discord", label: "🎮 Discord" }, { value: "cyber", label: "🤖 Cyber" }, { value: "anime", label: "🌸 Anime UwU" },
        { value: "terminal", label: "💻 Terminal" }, { value: "vapor", label: "🌴 Vaporwave" }, { value: "minimal", label: "◻ Minimal" },
      ],
      default: "discord", onChange: () => redraw(),
    },
    deletedLayout: {
      type: "select", title: "Deleted messages / Jak wyglądają usunięte",
      options: [
        { value: "badge", label: "Colored line under it / Kolorowa plakietka" }, { value: "tint", label: "Colored text / Kolorowy tekst" },
        { value: "strike", label: "Struck through / Przekreślone" }, { value: "faded", label: "Faded / Przygaszone" },
      ],
      default: "badge", onChange: () => redraw(),
    },
    editLayout: {
      type: "select", title: "Edits / Jak wyglądają edycje",
      options: [
        { value: "below", label: "Box under the message / Ramka pod wiadomością" }, { value: "inline", label: "Changes marked in the text / Zmiany zaznaczone w tekście" },
        { value: "compact", label: "Compact / Kompaktowo" }, { value: "minimal", label: "Just the old text / Sama stara treść" },
      ],
      default: "below", onChange: () => redraw(),
    },
    keep: { type: "switch", title: "Keep deleted messages in the chat / Zostawiaj usunięte na czacie", description: "Until Discord restarts. / Do ponownego uruchomienia Discorda.", default: true },
    toast: { type: "switch", title: "Pop-up on delete and edit / Dymek przy usunięciu i edycji", default: true },
    self: { type: "switch", title: "Log my own messages too / Loguj też moje wiadomości", default: true },
    groups: { type: "switch", title: "Log group DMs / Loguj grupy", default: false },
    guildIds: { type: "text", title: "Servers to log (IDs, comma-separated) / Serwery do logowania (ID po przecinku)", default: "" },
  });
  const theme = () => THEMES[set.theme] || THEMES.discord;

  // ---- state ----
  const cache = new Map();    // id → { c: content, a: author name, ai: author id, ch: channel, g: guild|""|null, f: [file names] }
  const chType = new Map();   // channel → type (1 DM, 3 group DM), from the messages that come in
  let me = null;
  let log = phoenix.storage.get("log") || [];     // newest last: { k: "d"|"e", at, id, ch, g, a, ai, old, now, f }
  let marks = phoenix.storage.get("marks") || {}; // id → { d: deletedAt } | { e: [older texts] }
  const stats = { start: Date.now(), version: VERSION, create: 0, update: 0, del: 0, rendered: 0, logged: 0, skipped: 0 };
  const bump = (k) => { stats[k]++; if (stats[k] === 1) phoenix.storage.set("stats", stats); };
  const save = () => {
    if (log.length > LOG_MAX) log = log.slice(-LOG_MAX);
    const ids = Object.keys(marks);
    if (ids.length > MARK_MAX) for (const id of ids.slice(0, ids.length - MARK_MAX)) delete marks[id];
    phoenix.storage.set("log", log);
    phoenix.storage.set("marks", marks);
    phoenix.storage.set("stats", stats);
  };
  phoenix.storage.set("stats", stats);

  const nameOf = (u) => (u ? u.global_name || u.username || "?" : "?");
  const short = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  const files = (m) => (m && m.attachments ? m.attachments.map((x) => x.filename).filter(Boolean) : []);

  function remember(m, guild) {
    if (!m || !m.id) return;
    const old = cache.get(m.id);
    cache.set(m.id, {
      c: m.content != null ? m.content : old ? old.c : "",
      a: m.author ? nameOf(m.author) : old ? old.a : "?",
      ai: m.author ? m.author.id : old ? old.ai : "",
      ch: m.channel_id || (old && old.ch) || "",
      g: guild != null ? guild : old ? old.g : null,
      f: m.attachments ? files(m) : old ? old.f : [],
    });
    if (m.channel_type != null && m.channel_id) chType.set(m.channel_id, m.channel_type);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }

  // which messages go into the log, like the Vencord plugin: DMs always, group DMs when on, servers by id
  function wanted(guild, channel, authorId) {
    if (!set.self && me && authorId === me) return false;
    if (guild) return String(set.guildIds || "").split(/[\s,;]+/).filter(Boolean).includes(guild);
    if (chType.get(channel) === 3) return !!set.groups;
    return true;
  }

  // ---- edits: a word diff for "inline" (removed ~~struck~~, added **bold**) ----
  function diff(a, b) {
    const x = String(a || "").split(/(\s+)/), y = String(b || "").split(/(\s+)/);
    if (x.length * y.length > 90000) return `~~${a}~~ → **${b}**`; // too long to compare word by word
    const dp = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--)
      dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let out = "", i = 0, j = 0;
    // a marked word right after another marked word gets a space, so "~~old~~ **new**" does not run together
    const word = (w, mark) => { if (/^\s+$/.test(w) || !w) return w; const sep = /[~*]$/.test(out) ? " " : ""; return sep + mark + w + mark; };
    while (i < x.length && j < y.length) {
      if (x[i] === y[j]) { out += x[i]; i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) out += word(x[i++], "~~");
      else out += word(y[j++], "**");
    }
    while (i < x.length) out += word(x[i++], "~~");
    while (j < y.length) out += word(y[j++], "**");
    return out;
  }

  // ---- the lines under a message ----
  function deletedLine(m) {
    const t = theme(), text = label(0, 0);
    switch (set.deletedLayout) {
      case "tint": return { text, color: t.del, tint: t.del };
      case "faded": return { text, color: FADED, tint: FADED };
      case "strike": return { text, color: t.del, tint: FADED }; // the text itself was handed over struck through
      default: return { text, color: t.del };
    }
  }
  function editedLine(mk, m) {
    const t = theme(), n = mk.e.length, head = n === 1 ? label(1, 1) : label(2, n);
    const last = mk.e[n - 1];
    switch (set.editLayout) {
      case "compact": return { text: head, color: t.ed };
      case "minimal": return { text: short(last, 400), color: t.label };
      case "inline": return { text: `**${head}**\n${diff(last, m ? m.content : "")}`, color: t.ed, markup: true };
      default: return { text: `**${head}**\n` + mk.e.map((v) => "> " + String(v || " ").replace(/\n/g, "\n> ")).join("\n"), color: t.label, markup: true };
    }
  }
  try {
    accessory = phoenix.ui.addMessageAccessory({
      placement: "content",
      render(ctx) {
        const m = ctx.message;
        bump("rendered");
        if (m) remember(m, null); // every message Phoenix draws: its text is known if it is deleted later
        const mk = marks[ctx.messageId];
        if (!mk) return null;
        if (mk.d) {
          // the log entry made at delete time may lack the text (a message from before the start): fill it in now
          for (let i = log.length - 1; i >= 0 && i >= log.length - 50; i--) {
            const e = log[i];
            if (e.id === ctx.messageId && e.k === "d" && e.old == null && m) { e.old = m.content; e.a = nameOf(m.author); e.f = files(m); save(); break; }
          }
          return deletedLine(m);
        }
        if (mk.e && mk.e.length) return editedLine(mk, m);
        return null;
      },
    });
  } catch (e) {
    phoenix.log.warn("message line unavailable on this build:", String(e));
  }

  // ---- gateway ----
  const gw = phoenix.gateway || {};

  if (gw.ready) phoenix.on(gw.ready, (r) => { if (r && r.user) { me = r.user.id; setLang(r.user.locale); } });
  if (gw.messageCreate) phoenix.on(gw.messageCreate, (m) => { bump("create"); remember(m, m.guild_id || ""); });

  if (gw.messageUpdate) {
    phoenix.hook(gw.messageUpdate, {
      before(m) {
        bump("update");
        const old = cache.get(m.id);
        const guild = m.guild_id || "";
        // an embed arriving for a link also comes as an update, without new text: not an edit
        if (!old || m.content == null || old.c === m.content) return undefined;
        const author = (m.author && m.author.id) || old.ai;
        if (!wanted(guild, m.channel_id, author)) { stats.skipped++; return undefined; }
        const mk = marks[m.id] && marks[m.id].e ? marks[m.id] : (marks[m.id] = { e: [] });
        mk.e.push(old.c);
        log.push({ k: "e", at: Date.now(), id: m.id, ch: m.channel_id, g: guild, a: m.author ? nameOf(m.author) : old.a, ai: author, old: old.c, now: m.content });
        stats.logged++;
        save();
        if (set.toast) phoenix.ui.toast(tr("toastEdit", { who: old.a, x: short(old.c, 60) + " → " + short(m.content, 60) }));
        return undefined; // the edit goes on to Phoenix as it came
      },
      after(m) { remember(m, m.guild_id || ""); redraw(m.id); },
    });
  }

  function onDeleted(id, ch, guild) {
    bump("del");
    const old = cache.get(id);
    const author = old ? old.ai : "";
    if (!wanted(guild, ch, author)) { stats.skipped++; phoenix.storage.set("stats", stats); return false; }
    marks[id] = { d: Date.now() };
    log.push({ k: "d", at: Date.now(), id, ch, g: guild, a: old ? old.a : "?", ai: author, old: old ? old.c : null, f: old ? old.f : [] });
    stats.logged++;
    save();
    if (set.toast) {
      const what = old ? (old.c ? short(old.c, 80) : old.f && old.f.length ? tr("attach", { x: old.f.join(", ") }) : "") : tr("unknown");
      phoenix.ui.toast(tr("toastDel", { who: old ? old.a : "?", x: what }));
    }
    return true;
  }

  // "strike": while the delete is being dropped, Phoenix is handed the message with its text struck through
  // (dispatch works only inside a gateway hook, and skips this plugin's own hooks, so it is not logged as an edit)
  function strike(id, ch, guild) {
    const old = cache.get(id);
    if (set.deletedLayout !== "strike" || !old || !old.c || !gw.messageUpdate) return;
    try { phoenix.dispatch(gw.messageUpdate, { id, channel_id: ch, guild_id: guild || undefined, content: "~~" + old.c.replace(/~~/g, "") + "~~" }); } catch (e) { phoenix.log.warn("strike:", String(e)); }
  }

  if (gw.messageDelete) {
    phoenix.hook(gw.messageDelete, {
      before(d) {
        const logged = onDeleted(d.id, d.channel_id, d.guild_id || "");
        if (logged && set.keep) { strike(d.id, d.channel_id, d.guild_id); redraw(d.id); return false; } // the message stays
        return undefined;
      },
    });
  }
  if (gw.messageDeleteBulk) {
    phoenix.hook(gw.messageDeleteBulk, {
      before(d) {
        let kept = 0;
        for (const id of d.ids || []) if (onDeleted(id, d.channel_id, d.guild_id || "")) kept++;
        if (kept && set.keep) { for (const id of d.ids || []) { strike(id, d.channel_id, d.guild_id); redraw(id); } return false; }
        return undefined;
      },
    });
  }

  // ---- the log: a page with filters (or a plain sheet where pages are missing) ----
  const ICON = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 1.5V8h4.5L14 3.5ZM7 12h10v1.6H7V12Zm0 3.5h10v1.6H7v-1.6Zm0 3.5h6v1.6H7V19Z"/></svg>';
  const when = (t) => { const d = new Date(t); const p = (n) => (n < 10 ? "0" : "") + n; return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const body = (e) => (e.old == null ? tr("unknown") : e.old || (e.f && e.f.length ? tr("attach", { x: e.f.join(", ") }) : ""));

  let page = null;
  function openLog(filter, query, count) {
    filter = filter || "all"; count = count || PAGE;
    const q = String(query || "").trim().toLowerCase();
    const all = log.slice().reverse();
    const list = all.filter((e) => (filter === "all" || e.k === filter)
      && (!q || [e.a, e.old, e.now].some((s) => String(s || "").toLowerCase().includes(q))));
    const shown = list.slice(0, count);
    const dels = log.filter((e) => e.k === "d").length;
    const reopen = (f, c) => () => { try { page && page.close(); } catch (_) {} openLog(f, query, c); };
    const sections = [
      { type: "text", text: log.length ? tr("summary", { n: log.length, d: dels, e: log.length - dels }) + (q ? "\n" + tr("search", { q: query }) : "") + "\n" + tr("showing", { n: shown.length, all: list.length }) : tr("logEmpty") },
      { type: "buttons", buttons: [
        { label: (filter === "all" ? "● " : "") + tr("all"), onPress: reopen("all", PAGE) },
        { label: (filter === "d" ? "● " : "") + tr("onlyDel"), onPress: reopen("d", PAGE) },
        { label: (filter === "e" ? "● " : "") + tr("onlyEd"), onPress: reopen("e", PAGE) },
      ] },
    ];
    for (const e of shown) {
      sections.push(e.k === "d"
        ? { type: "text", title: `🗑 ${e.a} · ${when(e.at)}`, text: body(e) }
        : { type: "text", title: `✏ ${e.a} · ${when(e.at)}`, text: `${tr("was")}: ${body(e)}\n${tr("now")}: ${e.now || ""}` });
    }
    const tail = [];
    if (list.length > shown.length) tail.push({ label: tr("more"), onPress: reopen(filter, count + PAGE) });
    if (log.length) tail.push({ label: tr("clear"), danger: true, onPress: () => {
      phoenix.ui.choose({ message: tr("clearQ"), options: [{ label: tr("clear"), danger: true }, "OK ✕"] }).then((i) => {
        if (i !== 0) return;
        log = []; marks = {}; save(); redraw(); phoenix.ui.toast(tr("cleared")); reopen(filter, PAGE)();
      });
    } });
    if (tail.length) sections.push({ type: "buttons", buttons: tail });
    try {
      if (!phoenix.ui.openPage) throw new Error("no pages on this build");
      page = phoenix.ui.openPage({ title: tr("logTitle"), sections });
    } catch (err) {
      phoenix.log.warn("log page:", String(err), "– a sheet instead");
      const text = shown.map((e) => e.k === "d" ? `[${when(e.at)}] 🗑 ${e.a}: ${body(e)}` : `[${when(e.at)}] ✏ ${e.a}: ${body(e)}\n        → ${e.now}`).join("\n");
      phoenix.ui.showSheet({ title: tr("logTitle") + ` (${list.length})`, text: text || tr("logEmpty"), monospace: true, options: [{ label: tr("clear"), danger: true }] })
        .then((i) => { if (i === 0) { log = []; marks = {}; save(); redraw(); phoenix.ui.toast(tr("cleared")); } })
        .catch((e2) => phoenix.log.warn("log sheet:", String(e2)));
    }
  }

  // in the message box, left of the emoji button (an SVG icon draws there on Desktop Phoenix too)
  let button = false;
  try { phoenix.ui.addComposerButton({ icon: ICON, label: "DMLogger", onPress: () => openLog() }); button = true; } catch (e) { phoenix.log.warn("message box button:", String(e)); }
  if (!button) try { phoenix.ui.addAccountButton({ icon: ICON, label: "DMLogger", onPress: () => openLog() }); } catch (e) { phoenix.log.warn("account button:", String(e)); }
  // /dmlog opens the log, /dmlog <text> searches it (shown only to you)
  try { phoenix.commands.register({ name: "dmlog", description: "DMLogger: the log, or /dmlog <text> to search it", execute: (args) => { openLog("all", args); } }); } catch (_) {}

  phoenix.log.info("DMLogger " + VERSION + " on; gateway events:", ["ready", "messageCreate", "messageUpdate", "messageDelete", "messageDeleteBulk"].filter((k) => gw[k]).join(", "));
})();
