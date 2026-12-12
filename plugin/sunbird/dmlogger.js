// @description DMLogger for Discord Phoenix: keeps deleted and edited messages from your DMs – in the chat and in a log
// @version 1.5.5
// @author Yasaiek
// @permissions gateway discord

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
//   ghosts   a deleted message stays after Discord restarts: a copy of it is saved, and when Phoenix loads a
//            channel's history (GET /channels/<id>/messages) the copies that belong in that page are put back
//            (needs the "discord" permission). Deletes moved over from the Vencord plugin's log come back too,
//            built from the log entry (the time comes from the message id).
//   stats    what the plugin saw since it started, saved beside the log, for troubleshooting
// The installer moves the Vencord plugin's log and its look settings over (installer/sunbird.go).
// Phoenix runs plugins in QuickJS: no setTimeout, no DOM, no files – only the phoenix object.

(function () {
  "use strict";

  const VERSION = "1.5.5";
  const GHOST_MAX = 2000;   // deleted messages kept as full copies, to put back after a restart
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
    sub: "DMLogger — ostatnie zmiany",
    head: "{n} z {all} wpisów · log na dysku: sunbird\\storage\\dmlogger.json",
    search: "Szukasz: „{q}” (/dmlog bez tekstu pokazuje wszystko)",
    all: "Wszystko {n}", onlyDel: "Usunięte {n}", onlyEd: "Edytowane {n}", more: "Pokaż więcej",
    chats: "Czaty", allChats: "Wszystkie czaty", server: "Serwer",
    tagDel: "USUNIĘTO", tagEd: "EDYTOWANO", before: "PRZED", after: "PO",
    days: ["Niedziela", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota"],
    months: ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"],
    clear: "Wyczyść log", clearQ: "Wyczyścić cały log? Tego nie da się cofnąć.", cleared: "Log wyczyszczony",
    unknown: "(treść nieznana – wiadomość sprzed włączenia DMLoggera)",
    attach: "[załącznik: {x}]",
  };
  const EN = {
    toastDel: "🗑 {who} deleted: {x}",
    toastEdit: "✏ {who} edited: {x}",
    logTitle: "DMLogger – log",
    logEmpty: "Nothing caught yet. Deleted and edited messages from your DMs show up here. The DMLogger installer moves the regular Discord's log over (pick Discord Phoenix).",
    sub: "DMLogger — recent changes",
    head: "{n} of {all} entries · log on disk: sunbird\\storage\\dmlogger.json",
    search: "Searching: “{q}” (/dmlog with no text shows everything)",
    all: "All {n}", onlyDel: "Deleted {n}", onlyEd: "Edited {n}", more: "Show more",
    chats: "Chats", allChats: "All chats", server: "Server",
    tagDel: "DELETED", tagEd: "EDITED", before: "BEFORE", after: "AFTER",
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    clear: "Clear log", clearQ: "Clear the whole log? This can't be undone.", cleared: "Log cleared",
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
  let ghosts = phoenix.storage.get("ghosts") || {}; // id → the deleted message as Discord sends it (trimmed)
  const stats = { start: Date.now(), version: VERSION, create: 0, update: 0, del: 0, rendered: 0, logged: 0, skipped: 0, restored: 0 };
  const bump = (k) => { stats[k]++; if (stats[k] === 1) phoenix.storage.set("stats", stats); };
  const save = () => {
    if (log.length > LOG_MAX) log = log.slice(-LOG_MAX);
    const ids = Object.keys(marks);
    if (ids.length > MARK_MAX) for (const id of ids.slice(0, ids.length - MARK_MAX)) delete marks[id];
    const gs = Object.keys(ghosts);
    if (gs.length > GHOST_MAX) for (const id of gs.slice(0, gs.length - GHOST_MAX)) delete ghosts[id];
    phoenix.storage.set("log", log);
    phoenix.storage.set("marks", marks);
    phoenix.storage.set("ghosts", ghosts);
    phoenix.storage.set("stats", stats);
  };
  // every message the log says was deleted, the moved-over Vencord ones included
  const deleted = new Set(log.filter((e) => e.k === "d").map((e) => e.id));
  const isDeleted = (id) => deleted.has(id) || !!(marks[id] && marks[id].d);
  phoenix.storage.set("stats", stats);

  const nameOf = (u) => (u ? u.global_name || u.username || "?" : "?");
  const short = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  const files = (m) => (m && m.attachments ? m.attachments.map((x) => x.filename).filter(Boolean) : []);

  // the parts of a message Phoenix needs to draw it again, as Discord's API sends them
  function snapshot(m, old) {
    const a = m.author || (old && old.s && old.s.author) || {};
    return {
      id: m.id, channel_id: m.channel_id || (old && old.ch) || "", type: m.type || 0,
      content: m.content != null ? m.content : old ? old.c : "",
      author: { id: a.id || "", username: a.username || "?", global_name: a.global_name || null, avatar: a.avatar || null, discriminator: a.discriminator || "0" },
      timestamp: m.timestamp || (old && old.s && old.s.timestamp) || null,
      edited_timestamp: m.edited_timestamp || null,
      attachments: (m.attachments || []).map((x) => ({ id: x.id, filename: x.filename, size: x.size || 0, url: x.url, proxy_url: x.proxy_url || x.url, content_type: x.content_type, width: x.width, height: x.height })),
      embeds: [], mentions: [], mention_roles: [], pinned: false, mention_everyone: false, tts: false, flags: 0, components: [],
    };
  }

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
      s: snapshot(m, old),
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
        const mk = marks[ctx.messageId] || {};
        if (isDeleted(ctx.messageId)) {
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
    deleted.add(id);
    if (old && old.s) ghosts[id] = Object.assign({}, old.s, { channel_id: ch || old.s.channel_id }, guild ? { guild_id: guild } : {});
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

  // ---- after a restart: deleted messages put back into the history Phoenix loads ----
  // snowflakes compare as numbers; as strings they do when the lengths are equal
  const cmpId = (a, b) => (a.length - b.length) || (a < b ? -1 : a > b ? 1 : 0);
  function idTime(id) {
    try { return new Date(Number(BigInt(id) >> 22n) + 1420070400000).toISOString(); } catch (_) { return new Date().toISOString(); }
  }
  // a deleted message without a saved copy (one moved over from the Vencord plugin's log): built from its entry
  function fromEntry(e) {
    const m = /^(.*) \(@([^)]+)\)$/.exec(e.a || "");
    return {
      id: e.id, channel_id: e.ch, type: 0, content: e.old || "",
      author: { id: e.ai || "0", username: m ? m[2] : e.a || "?", global_name: m ? m[1] : null, avatar: null, discriminator: "0" },
      timestamp: idTime(e.id), edited_timestamp: null, attachments: [], embeds: [], mentions: [], mention_roles: [],
      pinned: false, mention_everyone: false, tts: false, flags: 0, components: [],
      ...(e.g ? { guild_id: e.g } : {}),
    };
  }
  function ghostsIn(ch) {
    const out = new Map();
    for (const e of log) if (e.k === "d" && e.ch === ch && e.old != null) out.set(e.id, fromEntry(e));
    for (const [id, g] of Object.entries(ghosts)) if (g.channel_id === ch) out.set(id, g);
    return [...out.values()];
  }
  const param = (path, k) => { const m = new RegExp("[?&]" + k + "=(\\d+)").exec(path); return m ? m[1] : null; };
  function restore(res) {
    const m = /^\/channels\/(\d+)\/messages(?:\?|$)/.exec(res.path || "");
    if (!m || res.status !== 200 || !set.keep) return undefined;
    const list = res.json();
    if (!Array.isArray(list)) return undefined;
    const have = new Set(list.map((x) => x.id));
    const ids = list.map((x) => x.id).sort(cmpId);
    const low = ids[0], high = ids[ids.length - 1];
    const before = param(res.path, "before"), after = param(res.path, "after"), around = param(res.path, "around");
    // only the deleted messages that belong in this page of history
    const fits = (id) => {
      if (!ids.length) return !before && !after && !around;
      if (before) return cmpId(id, low) >= 0 && cmpId(id, before) < 0;
      if (after) return cmpId(id, after) > 0 && cmpId(id, high) <= 0;
      if (around) return cmpId(id, low) >= 0 && cmpId(id, high) <= 0;
      return cmpId(id, low) >= 0; // the newest page: anything newer than its oldest message
    };
    let n = 0;
    for (const g of ghostsIn(m[1])) {
      if (have.has(g.id) || !fits(g.id)) continue;
      const copy = Object.assign({}, g);
      if (set.deletedLayout === "strike" && copy.content) copy.content = "~~" + copy.content.replace(/~~/g, "") + "~~";
      list.push(copy);
      n++;
    }
    if (!n) return undefined;
    list.sort((a, b) => cmpId(b.id, a.id)); // Discord sends the newest first
    stats.restored += n;
    phoenix.storage.set("stats", stats);
    return { body: list };
  }
  try {
    phoenix.discord.onResponse({ method: "GET", pathPrefix: "/channels/", pathSuffix: "/messages" }, restore);
  } catch (e) {
    phoenix.log.warn("history hook:", String(e));
  }

  // ---- the log: a page with filters (or a plain sheet where pages are missing) ----
  const ICON = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 1.5V8h4.5L14 3.5ZM7 12h10v1.6H7V12Zm0 3.5h10v1.6H7v-1.6Zm0 3.5h6v1.6H7V19Z"/></svg>';
  const when = (t) => { const d = new Date(t); const p = (n) => (n < 10 ? "0" : "") + n; return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const body = (e) => (e.old == null ? tr("unknown") : e.old || (e.f && e.f.length ? tr("attach", { x: e.f.join(", ") }) : ""));

  // the log as close to the Vencord plugin's panel as a Phoenix page goes: filters with counts, the chats as
  // buttons (Vencord's list on the left), entries grouped by day with DELETED / EDITED and BEFORE / AFTER
  const pad = (n) => (n < 10 ? "0" : "") + n;
  const hhmm = (t) => { const d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  const dayName = (t) => { const d = new Date(t); return `${L.days[d.getDay()]}, ${d.getDate()} ${L.months[d.getMonth()]} ${d.getFullYear()}`; };
  const chatKey = (e) => (e.g ? "g:" + e.g : "c:" + e.ch);
  const guildNames = {};
  let guildsAsked = false;
  function askGuilds() { // the servers' names, once, for their buttons
    if (guildsAsked) return;
    guildsAsked = true;
    try { // without the "discord" permission there is no phoenix.discord: the buttons keep the ids
      phoenix.discord.get("/users/@me/guilds").then((r) => { if (r.ok) for (const g of r.json() || []) guildNames[g.id] = g.name; }).catch(() => {});
    } catch (_) {}
  }
  function chatName(key, entries) {
    if (key.startsWith("g:")) { const id = key.slice(2); return "🏠 " + (guildNames[id] || tr("server") + " …" + id.slice(-4)); }
    const names = [];
    for (const e of entries) { const n = strip(e.a); if (n && n !== "?" && (!me || e.ai !== me) && !names.includes(n)) names.push(n); }
    const ch = key.slice(2);
    if (chType.get(ch) === 3 || names.length > 1) return "👥 " + (names.slice(0, 3).join(", ") || "?");
    return names[0] || (entries[0] && entries[0].a) || "?";
  }
  const strip = (s) => String(s || "").replace(/\s*\(@[^)]*\)$/, ""); // "Name (@user)" from the Vencord log → "Name"

  let page = null;
  function openLog(o) {
    o = Object.assign({ filter: "all", chat: "", query: "", count: PAGE }, o || {});
    askGuilds();
    const q = String(o.query || "").trim().toLowerCase();
    const newest = log.slice().reverse();
    const inChat = newest.filter((e) => !o.chat || chatKey(e) === o.chat);
    const list = inChat.filter((e) => (o.filter === "all" || e.k === o.filter)
      && (!q || [e.a, e.old, e.now].some((s) => String(s || "").toLowerCase().includes(q))));
    const shown = list.slice(0, o.count);
    const nDel = inChat.filter((e) => e.k === "d").length;
    const go = (p) => () => { try { page && page.close(); } catch (_) {} openLog(Object.assign({}, o, { count: PAGE }, p)); };
    const dot = (on, s) => (on ? "● " : "") + s;

    const sections = [{ type: "text", title: tr("sub"), text: log.length ? tr("head", { n: shown.length, all: list.length }) + (q ? "\n" + tr("search", { q: o.query }) : "") : tr("logEmpty") }];
    sections.push({ type: "buttons", buttons: [
      { label: dot(o.filter === "all", tr("all", { n: inChat.length })), onPress: go({ filter: "all" }) },
      { label: dot(o.filter === "d", tr("onlyDel", { n: nDel })), onPress: go({ filter: "d" }) },
      { label: dot(o.filter === "e", tr("onlyEd", { n: inChat.length - nDel })), onPress: go({ filter: "e" }) },
    ] });
    // the chats, newest first, each with its deleted / edited counts
    const chats = new Map();
    for (const e of newest) { const k = chatKey(e); if (!chats.has(k)) chats.set(k, []); chats.get(k).push(e); }
    const cb = [{ label: dot(!o.chat, `${tr("allChats")}  🗑${log.filter((e) => e.k === "d").length} ✏${log.filter((e) => e.k === "e").length}`), onPress: go({ chat: "" }) }];
    for (const [k, es] of [...chats.entries()].slice(0, 15)) {
      const d = es.filter((e) => e.k === "d").length, ed = es.length - d;
      cb.push({ label: dot(o.chat === k, `${strip(chatName(k, es))}  ${d ? "🗑" + d : ""}${d && ed ? " " : ""}${ed ? "✏" + ed : ""}`), onPress: go({ chat: k }) });
    }
    if (log.length) sections.push({ type: "buttons", title: tr("chats"), buttons: cb });
    // the entries, grouped by day
    let day = null, buf = [];
    const flush = () => { if (buf.length) sections.push({ type: "text", title: day, text: buf.join("\n\n") }); buf = []; };
    for (const e of shown) {
      const d = dayName(e.at);
      if (d !== day) { flush(); day = d; }
      buf.push(e.k === "d"
        ? `🗑 ${strip(e.a)} · ${tr("tagDel")} · ${hhmm(e.at)}\n${body(e)}`
        : `✏ ${strip(e.a)} · ${tr("tagEd")} · ${hhmm(e.at)}\n${tr("before")}: ${body(e)}\n${tr("after")}: ${e.now || ""}`);
    }
    flush();
    const tail = [];
    if (list.length > shown.length) tail.push({ label: tr("more"), onPress: () => { try { page && page.close(); } catch (_) {} openLog(Object.assign({}, o, { count: o.count + PAGE })); } });
    if (log.length) tail.push({ label: tr("clear"), danger: true, onPress: () => {
      phoenix.ui.choose({ message: tr("clearQ"), options: [{ label: tr("clear"), danger: true }, "✕"] }).then((i) => {
        if (i !== 0) return;
        log = []; marks = {}; ghosts = {}; deleted.clear(); save(); redraw(); phoenix.ui.toast(tr("cleared")); go({ chat: "" })();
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
        .then((i) => { if (i === 0) { log = []; marks = {}; ghosts = {}; deleted.clear(); save(); redraw(); phoenix.ui.toast(tr("cleared")); } })
        .catch((e2) => phoenix.log.warn("log sheet:", String(e2)));
    }
  }

  // in the message box, left of the emoji button (an SVG icon draws there on Desktop Phoenix too)
  let button = false;
  try { phoenix.ui.addComposerButton({ icon: ICON, label: "DMLogger", onPress: () => openLog() }); button = true; } catch (e) { phoenix.log.warn("message box button:", String(e)); }
  if (!button) try { phoenix.ui.addAccountButton({ icon: ICON, label: "DMLogger", onPress: () => openLog() }); } catch (e) { phoenix.log.warn("account button:", String(e)); }
  // /dmlog opens the log, /dmlog <text> searches it (shown only to you)
  try { phoenix.commands.register({ name: "dmlog", description: "DMLogger: the log, or /dmlog <text> to search it", execute: (args) => { openLog({ query: args }); } }); } catch (_) {}

  phoenix.log.info("DMLogger " + VERSION + " on; gateway events:", ["ready", "messageCreate", "messageUpdate", "messageDelete", "messageDeleteBulk"].filter((k) => gw[k]).join(", "));
})();
