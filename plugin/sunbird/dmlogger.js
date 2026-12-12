// @description DMLogger for Discord Phoenix: keeps deleted and edited messages from your DMs – in the chat and in a log
// @version 1.5.2
// @author Yasaiek
// @permissions gateway

// DMLogger for Sunbird (Discord Phoenix). The Vencord plugin lives in ../dmLogger; this is its Phoenix version.
// Phoenix draws its UI natively (no DOM, no CSS), so:
//   deleted  the delete is kept from reaching Phoenix, so the message stays, with a red "deleted" line under it
//   edited   the older text is shown under the message, grey
//   log      every delete and edit, saved by Sunbird to disk (sunbird\storage\dmlogger.json); a button in the
//            message box (left of the emoji button) and /dmlog open it
//   stats    what the plugin saw since it started, saved beside the log, so a "nothing shows up" can be told
//            apart from "nothing was deleted" without Sunbird's console
// Phoenix runs plugins in QuickJS: no setTimeout, no DOM, no files – only the phoenix object.

(function () {
  "use strict";

  const LOG_MAX = 3000;     // entries kept in the log
  const MARK_MAX = 3000;    // messages remembered as deleted / edited (for the lines under them)
  const CACHE_MAX = 20000;  // message texts kept in memory, to know what a deleted or edited one said

  // ---- language: Polish or English (the Vencord plugin speaks 12, this one starts with two) ----
  const PL = {
    deleted: "🗑 usunięta",
    deletedAt: "🗑 usunięta {t}",
    was: "✏ było: {x}",
    toastDel: "🗑 {who} usunął(-ęła): {x}",
    toastEdit: "✏ {who} edytował(a): {x}",
    logTitle: "DMLogger – log",
    logEmpty: "Nic jeszcze nie złapane. Usunięte i edytowane wiadomości z DM-ów pojawią się tutaj. Log ze zwykłego Discorda przenosi instalator DMLoggera (wybierz Discord Phoenix).",
    clear: "Wyczyść log",
    cleared: "Log wyczyszczony",
    unknown: "(treść nieznana – wiadomość sprzed włączenia DMLoggera)",
    attach: "[załącznik: {x}]",
    sKeep: "Zostawiaj usunięte wiadomości na czacie",
    sKeepD: "Usunięta wiadomość nie znika, tylko dostaje czerwony podpis. Do ponownego uruchomienia Discorda.",
    sEdits: "Pokazuj poprzednią treść pod edytowanymi",
    sToast: "Dymek przy usunięciu i edycji",
    sServers: "Loguj też serwery",
    sServersD: "Domyślnie tylko DM-y i grupy.",
    sSelf: "Loguj też moje wiadomości",
    loaded: "DMLogger działa",
  };
  const EN = {
    deleted: "🗑 deleted",
    deletedAt: "🗑 deleted {t}",
    was: "✏ was: {x}",
    toastDel: "🗑 {who} deleted: {x}",
    toastEdit: "✏ {who} edited: {x}",
    logTitle: "DMLogger – log",
    logEmpty: "Nothing caught yet. Deleted and edited messages from your DMs show up here. The DMLogger installer moves the regular Discord's log over (pick Discord Phoenix).",
    clear: "Clear log",
    cleared: "Log cleared",
    unknown: "(text unknown – the message is older than DMLogger's start)",
    attach: "[attachment: {x}]",
    sKeep: "Keep deleted messages in the chat",
    sKeepD: "A deleted message stays, with a red line under it. Until Discord restarts.",
    sEdits: "Show the older text under edited messages",
    sToast: "Pop-up when a message is deleted or edited",
    sServers: "Log servers too",
    sServersD: "Only DMs and group DMs by default.",
    sSelf: "Log my own messages too",
    loaded: "DMLogger is on",
  };
  let L = EN;
  const tr = (k, v) => String(L[k] || EN[k]).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] != null ? v[n] : ""));

  const set = phoenix.settings.define({
    keep: { type: "switch", title: "Keep deleted messages in the chat / Zostawiaj usunięte", description: EN.sKeepD + " / " + PL.sKeepD, default: true },
    edits: { type: "switch", title: "Show older text of edits / Pokazuj poprzednią treść", default: true },
    toast: { type: "switch", title: "Pop-up on delete and edit / Dymek przy usunięciu i edycji", default: true },
    servers: { type: "switch", title: "Log servers too / Loguj też serwery", description: EN.sServersD + " / " + PL.sServersD, default: false },
    // on, like the Vencord plugin (its ignoreSelf is off by default)
    self: { type: "switch", title: "Log my own messages too / Loguj też moje wiadomości", default: true },
  });

  // ---- state ----
  const cache = new Map(); // id → { c: content, a: author name, ai: author id, ch: channel, g: guild|"" , f: [file names], t: time }
  let me = null;           // the signed-in user's id
  let log = phoenix.storage.get("log") || [];     // newest last: { k: "d"|"e", at, id, ch, g, a, ai, old, now, f }
  let marks = phoenix.storage.get("marks") || {}; // id → { d: deletedAt } | { e: [older texts] }
  // what the plugin saw since it started: written on the first event of each kind and with every log entry
  const stats = { start: Date.now(), version: "1.5.2", create: 0, update: 0, del: 0, rendered: 0, logged: 0, skipped: 0 };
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
      g: guild != null ? guild : old ? old.g : null, // null: not known (a message Phoenix drew from history)
      f: m.attachments ? files(m) : old ? old.f : [],
      t: old ? old.t : Date.now(),
    });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }

  // whether an event of this guild / author goes into the log
  const wanted = (guild, authorId) => (set.servers || !guild) && (set.self || !me || authorId !== me);

  // ---- the line under a message: red "deleted", grey "was: …" ----
  let accessory = null;
  const redraw = (id) => { try { accessory && accessory.update && accessory.update(id); } catch (_) {} };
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
          return { text: tr("deleted"), color: 0xfff23f42, tint: 0xfff23f42 };
        }
        if (mk.e && mk.e.length && set.edits) {
          return { text: mk.e.map((x) => tr("was", { x: short(x, 300) })).join("\n"), color: 0xff8f949c };
        }
        return null;
      },
    });
  } catch (e) {
    phoenix.log.warn("message line unavailable on this build:", String(e));
  }

  // ---- gateway ----
  const gw = phoenix.gateway || {};

  if (gw.ready) phoenix.on(gw.ready, (r) => { if (r && r.user) { me = r.user.id; L = /^pl/i.test(r.user.locale || "") ? PL : EN; } });
  if (gw.messageCreate) phoenix.on(gw.messageCreate, (m) => { bump("create"); remember(m, m.guild_id || ""); });

  if (gw.messageUpdate) {
    phoenix.hook(gw.messageUpdate, {
      before(m) {
        bump("update");
        const old = cache.get(m.id);
        const guild = m.guild_id || "";
        // an embed arriving for a link also comes as an update, without new text: not an edit
        if (old && m.content != null && old.c !== m.content && !wanted(guild, (m.author && m.author.id) || old.ai)) stats.skipped++;
        if (old && m.content != null && old.c !== m.content && wanted(guild, (m.author && m.author.id) || old.ai)) {
          const mk = marks[m.id] && marks[m.id].e ? marks[m.id] : (marks[m.id] = { e: [] });
          mk.e.push(old.c);
          log.push({ k: "e", at: Date.now(), id: m.id, ch: m.channel_id, g: guild, a: m.author ? nameOf(m.author) : old.a, ai: (m.author && m.author.id) || old.ai, old: old.c, now: m.content });
          stats.logged++;
          save();
          if (set.toast) phoenix.ui.toast(tr("toastEdit", { who: old.a, x: short(old.c, 60) + " → " + short(m.content, 60) }));
        }
        return undefined; // the edit goes on to Phoenix as it came
      },
      after(m) { remember(m, m.guild_id || ""); redraw(m.id); },
    });
  }

  function onDeleted(id, ch, guild) {
    bump("del");
    const old = cache.get(id);
    const author = old ? old.ai : "";
    if (!wanted(guild, author)) { stats.skipped++; phoenix.storage.set("stats", stats); return false; }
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

  if (gw.messageDelete) {
    phoenix.hook(gw.messageDelete, {
      before(d) {
        const logged = onDeleted(d.id, d.channel_id, d.guild_id || "");
        if (logged && set.keep) { redraw(d.id); return false; } // Phoenix never hears of it: the message stays
        return undefined;
      },
    });
  }
  if (gw.messageDeleteBulk) {
    phoenix.hook(gw.messageDeleteBulk, {
      before(d) {
        let kept = 0;
        for (const id of d.ids || []) if (onDeleted(id, d.channel_id, d.guild_id || "")) kept++;
        if (kept && set.keep) { for (const id of d.ids || []) redraw(id); return false; }
        return undefined;
      },
    });
  }

  // ---- the log: a button next to Mute in the account row ----
  const ICON = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm8 1.5V8h4.5L14 3.5ZM7 12h10v1.6H7V12Zm0 3.5h10v1.6H7v-1.6Zm0 3.5h6v1.6H7V19Z"/></svg>';
  const when = (t) => { const d = new Date(t); const p = (n) => (n < 10 ? "0" : "") + n; return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  function logText() {
    if (!log.length) return tr("logEmpty");
    return log.slice(-300).reverse().map((e) => {
      const body = e.old == null ? tr("unknown") : e.old || (e.f && e.f.length ? tr("attach", { x: e.f.join(", ") }) : "");
      return e.k === "d"
        ? `[${when(e.at)}] 🗑 ${e.a}: ${body}`
        : `[${when(e.at)}] ✏ ${e.a}: ${body}\n        → ${e.now}`;
    }).join("\n");
  }
  function openLog() {
    phoenix.ui.showSheet({ title: tr("logTitle") + ` (${log.length})`, text: logText(), monospace: true, options: [{ label: tr("clear"), danger: true }] })
      .then((i) => { if (i === 0) { log = []; marks = {}; save(); phoenix.ui.toast(tr("cleared")); } })
      .catch((e) => phoenix.log.warn("log sheet:", String(e)));
  }
  // in the message box, left of the emoji button (an SVG icon draws there on Desktop Phoenix too)
  let button = false;
  try { phoenix.ui.addComposerButton({ icon: ICON, label: "DMLogger", onPress: openLog }); button = true; } catch (e) { phoenix.log.warn("message box button:", String(e)); }
  // only where the message box button could not be added: the account row, so the log stays reachable
  if (!button) try { phoenix.ui.addAccountButton({ icon: ICON, label: "DMLogger", onPress: openLog }); } catch (e) { phoenix.log.warn("account button:", String(e)); }
  try { phoenix.commands.register && phoenix.commands.register({ name: "dmlog", description: "DMLogger log", execute: () => { openLog(); } }); } catch (_) {}

  phoenix.log.info("DMLogger on; gateway events:", ["ready", "messageCreate", "messageUpdate", "messageDelete", "messageDeleteBulk"].filter((k) => gw[k]).join(", "));
})();
