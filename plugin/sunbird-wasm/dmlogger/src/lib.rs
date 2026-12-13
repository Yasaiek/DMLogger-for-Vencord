//! DMLogger for Discord Phoenix, as a Sunbird wasm plugin. The Vencord plugin lives in ../../dmLogger; the JS
//! version this replaces in ../../sunbird/dmlogger.js. Being wasm gives it what a JS plugin cannot draw: the log is
//! a real page with avatars, colored badges and removed / added words in red and green.
//!
//!   deleted  the delete is kept from reaching Phoenix, so the message stays, with a line under it (deletedLayout)
//!   edited   the older texts under the message, or the changes marked in the message itself (editLayout)
//!   log      every delete and edit, in Sunbird's storage\dmlogger.json (the same file and shape as the JS
//!            version, so its log and the one moved over from Vencord carry over); a button in the message box
//!            and /dmlog open it
//!   ghosts   a deleted message stays after Discord restarts: its copy goes back into the history Phoenix loads

mod page;
mod store;
mod text;

use std::{
   cell::RefCell,
   collections::{
      HashMap,
      HashSet,
      VecDeque,
   },
};

use exports::sunbird::plugin::{
   commands_handler::Outcome,
   rewrite_handler::Verdict,
   ui_handler::Event,
};
use sunbird::plugin::{
   commands::{
      Command,
      Parameter,
      ParameterKind,
      declare,
   },
   discord::{
      Interceptor,
      Method,
      Request,
      Response,
      Route,
   },
   discord_write::intercept_responses,
   entities::Body,
   gateway::{
      Filter,
      Payload,
      Subscription,
      subscribe,
   },
   host,
   json::{
      Kind,
      Value,
   },
   log::{
      Level,
      write,
   },
   rewrite::{
      enqueue,
      enqueue_update,
      intercept,
      set_content,
   },
   settings::{
      self,
      Choice as SettingChoice,
      Kind as SettingKind,
      Select,
      Spec,
      SwitchSpec,
      Value as Setting,
   },
   stores::{
      Cell,
      find_message,
      sql,
   },
   types::{
      Icon,
      Place,
   },
   ui::{
      self,
      Button,
      ButtonStyle,
      Component,
      Decorator,
      Mounted,
      Node,
      Piece,
      PictureShape,
      Rendered,
   },
};
use sunbird_sdk::{
   Api,
   Decoration,
   Event as Gateway,
   Slot,
   USER_SETTINGS,
   UserSettings,
};

use crate::{
   store::{
      Entry,
      Mark,
      Store,
      id_text,
      num,
      text as jtext,
   },
   text::{
      Op,
      diff,
      diff_markup,
      fill,
      id_time,
      iso,
      js,
      label,
      plain,
      short,
   },
};

pub const VERSION: &str = "1.6.0";
const CACHE_MAX: usize = 20_000;

// tags: fixed ones below 100, the log page's own from 1000 (page.rs)
const T_CREATE: u32 = 1;
const T_UPDATE: u32 = 2;
const T_DELETE: u32 = 3;
const T_BULK: u32 = 4;
const T_READY: u32 = 5;
const T_CHANNEL: u32 = 6;
const T_HISTORY: u32 = 7;
const T_LINE: u32 = 8;
const T_BUTTON: u32 = 9;
const T_COMMAND: u32 = 10;
const T_DELETED: u32 = 11;
const T_SEEN: u32 = 12;

const EYE: &str = r#"<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M12 5c5.5 0 9.3 4.4 10.6 6.4a1.1 1.1 0 0 1 0 1.2C21.3 14.6 17.5 19 12 19S2.7 14.6 1.4 12.6a1.1 1.1 0 0 1 0-1.2C2.7 9.4 6.5 5 12 5Zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Z"/></svg>"#;

pub const ICON: &str = r#"<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M5 3h13a3 3 0 0 1 3 3v5.5h-2V6a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h2v2.6L9.9 16H12v2h-1.4L5 22v-4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm2 4.5h8v2H7v-2Zm0 4h4v2H7v-2Zm10.5.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 1 1 0-11Zm0 2a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7Zm-.9 1.2h1.8v2.1l1.4.9-1 1.5-2.2-1.4v-3.1Z"/></svg>"#;

// ---- settings: the keys and values of the JS version, so what was set stays ----

/// The six themes of the Vencord plugin as 0xAARRGGBB: deleted, edited, added, label.
#[derive(Clone, Copy)]
pub struct Theme {
   pub del:   u32,
   pub ed:    u32,
   pub ins:   u32,
   pub label: u32,
}

const THEMES: [(&str, &str, Theme); 6] = [
   ("discord", "Discord", Theme { del: 0xfff2_3f43, ed: 0xfff0_b232, ins: 0xff23_a55a, label: 0xff94_9ba4 }),
   ("cyber", "Cyber", Theme { del: 0xffff_2bd6, ed: 0xff00_e5ff, ins: 0xff39_ff14, label: 0xff7d_f9ff }),
   ("anime", "Anime UwU", Theme { del: 0xffff_5fa2, ed: 0xffa7_8bfa, ins: 0xff34_d399, label: 0xfff9_a8d4 }),
   ("terminal", "Terminal", Theme { del: 0xffff_5555, ed: 0xff33_ff66, ins: 0xff33_ff66, label: 0xff2f_bf55 }),
   ("vapor", "Vaporwave", Theme { del: 0xffff_71ce, ed: 0xff01_cdfe, ins: 0xff05_ffa1, label: 0xffb9_67ff }),
   ("minimal", "Minimal", Theme { del: 0xff94_9ba4, ed: 0xff94_9ba4, ins: 0xffdb_dee1, label: 0xff94_9ba4 }),
];
pub const FADED: u32 = 0xff6d_6f78;

/// The settings page in the account's language (Polish or English): every option says what it changes.
fn define_settings(lang: &str) {
   let pl = lang == "pl";
   let tr = |p: &'static str, e: &'static str| if pl { p } else { e };
   let select = |options: &[(&str, &str)], default: &str| {
      SettingKind::Select(Select {
         options: options
            .iter()
            .map(|(value, label)| SettingChoice { value: (*value).to_owned(), label: (*label).to_owned() })
            .collect(),
         default: default.to_owned(),
      })
   };
   let switch = |default| SettingKind::Switch(SwitchSpec { default, holds: None });
   let spec = |key: &str, title: &str, description: &str, kind| Spec {
      key: key.to_owned(),
      title: title.to_owned(),
      description: Some(description.to_owned()),
      kind,
   };
   let themes = [
      ("discord", tr("Discord – czerwony i żółty", "Discord – red and yellow")),
      ("cyber", tr("Cyber – neonowy róż i błękit", "Cyber – neon pink and cyan")),
      ("anime", tr("Anime UwU – róż i fiolet", "Anime UwU – pink and violet")),
      ("terminal", tr("Terminal – zielony jak w konsoli", "Terminal – console green")),
      ("vapor", tr("Vaporwave – róż i turkus", "Vaporwave – pink and teal")),
      ("minimal", tr("Minimal – szary, bez kolorów", "Minimal – grey, no colors")),
   ];
   let deleted = [
      ("badge", tr("Napis „usunięto” pod wiadomością", "A \"deleted\" line under the message")),
      ("tint", tr("Cała wiadomość w kolorze motywu + napis", "The whole message in the theme's color + the line")),
      ("strike", tr("Tekst przekreślony + napis", "Text struck through + the line")),
      ("faded", tr("Wiadomość przygaszona (szara) + napis", "Message faded (grey) + the line")),
   ];
   let edits = [
      ("below", tr("Ramka PRZED / PO pod wiadomością (jak w Vencordzie)", "BEFORE / AFTER box under the message (like Vencord)")),
      ("inline", tr("Zmiany zaznaczone w samej wiadomości", "Changes marked in the message itself")),
      ("compact", tr("Tylko napis „Edytowano” – szczegóły w logu", "Just \"Edited\" – the details are in the log")),
      ("minimal", tr("Tylko poprzednia treść, na szaro", "Just the previous text, in grey")),
   ];
   settings::define(&[
      spec(
         "openLog",
         tr("Otwórz log", "Open the log"),
         tr(
            "Wszystkie usunięte i edytowane wiadomości: z avatarami, filtrami i wyszukiwarką. To samo otwiera przycisk przy polu wiadomości i /dmlog.",
            "Every deleted and edited message, with avatars, filters and search. The button by the message box and /dmlog open it too.",
         ),
         SettingKind::Button(Some(Icon::Svg(ICON.to_owned()))),
      ),
      spec(
         "preview",
         tr("Podgląd wyglądu", "Preview the look"),
         tr(
            "Pokazuje, jak wyglądają usunięte i edytowane wiadomości przy ustawieniach poniżej. Zmieniaj je – podgląd odświeża się sam.",
            "Shows how deleted and edited messages look with the settings below. Change them – the preview follows.",
         ),
         SettingKind::Button(Some(Icon::Svg(EYE.to_owned()))),
      ),
      spec(
         "theme",
         tr("Motyw (kolory)", "Theme (colors)"),
         tr(
            "Kolory DMLoggera pod wiadomościami i w logu: usunięte, edycje, usunięte i dodane słowa.",
            "DMLogger's colors under messages and in the log: deleted, edits, removed and added words.",
         ),
         select(&themes, "discord"),
      ),
      spec(
         "editLayout",
         tr("Edytowane wiadomości", "Edited messages"),
         tr("Co widać przy wiadomości, którą ktoś zmienił.", "What shows at a message someone changed."),
         select(&edits, "below"),
      ),
      spec(
         "deletedLayout",
         tr("Usunięte wiadomości", "Deleted messages"),
         tr(
            "Jak wygląda wiadomość, którą ktoś usunął (zostaje na czacie, jeśli opcja niżej jest włączona).",
            "How a message someone deleted looks (it stays in the chat when the option below is on).",
         ),
         select(&deleted, "badge"),
      ),
      spec(
         "keep",
         tr("Zostawiaj usunięte wiadomości na czacie", "Keep deleted messages in the chat"),
         tr(
            "Usunięta wiadomość nie znika – zostaje z napisem, także po restarcie Discorda. Wyłączone: znika jak zwykle, ale i tak trafia do logu.",
            "A deleted message does not disappear – it stays, marked, also after Discord restarts. Off: it goes as usual but still lands in the log.",
         ),
         switch(true),
      ),
      spec(
         "toast",
         tr("Powiadomienie przy usunięciu i edycji", "Notice on delete and edit"),
         tr("Baner z avatarem osoby, gdy ktoś usunie albo zmieni wiadomość.", "A banner with the person's avatar when someone deletes or changes a message."),
         switch(true),
      ),
      spec(
         "self",
         tr("Loguj też moje wiadomości", "Log my own messages too"),
         tr("Zapisuj także to, co sam usuniesz albo zmienisz.", "Also keep what you delete or change yourself."),
         switch(true),
      ),
      spec(
         "groups",
         tr("Loguj czaty grupowe", "Log group chats"),
         tr("Zwykłe DM-y są logowane zawsze; to dokłada czaty grupowe.", "Regular DMs are always logged; this adds group chats."),
         switch(false),
      ),
      spec(
         "guildIds",
         tr("Serwery do logowania", "Servers to log"),
         tr(
            "ID serwerów po przecinku (prawy klik na serwer → Kopiuj ID serwera). Puste = żadnych serwerów, tylko DM-y.",
            "Server IDs, comma-separated (right-click a server → Copy Server ID). Empty = no servers, DMs only.",
         ),
         SettingKind::Text(String::new()),
      ),
   ]);
}

pub fn opt_text(key: &str, default: &str) -> String {
   match settings::get(key) {
      Setting::Text(text) => text,
      _ => default.to_owned(),
   }
}

pub fn opt_bool(key: &str, default: bool) -> bool {
   match settings::get(key) {
      Setting::Switch(on) => on,
      _ => default,
   }
}

pub fn theme() -> Theme {
   let name = opt_text("theme", "discord");
   THEMES.iter().find(|(v, _, _)| *v == name).map_or(THEMES[0].2, |(_, _, t)| *t)
}

// ---- state ----

/// What a message said, from the gateway or the history Phoenix loaded: to know a deleted or edited one's text.
#[derive(Clone)]
struct Cached {
   c:  String,
   a:  String,
   ai: u64,
   av: Option<String>,
   f:  Vec<String>,
}

pub struct App {
   pub store:   Store,
   cache:       HashMap<u64, Cached>,
   order:       VecDeque<u64>,
   /// Channel types (1 DM, 3 group DM), from READY, new channels and Phoenix's cache.
   pub ch_type: HashMap<u64, u8>,
   pub me:      Option<u64>,
   pub lang:    &'static str,
   /// Deletes caught and kept back, waiting for `deferred` to log them: id → (channel, server).
   pending:     HashMap<u64, (u64, Option<u64>)>,
   /// Whether the line under messages takes Discord markup on this build.
   markup:      bool,
   /// Messages drawn on screen that were read from Phoenix, so each is read once.
   asked:       HashSet<u64>,
}

thread_local! {
   pub static APP: RefCell<Option<App>> = const { RefCell::new(None) };
   static HELD: RefCell<Held> = RefCell::new(Held::default());
}

#[derive(Default)]
struct Held {
   _subs:       Vec<Subscription>,
   _intercept:  Option<Interceptor>,
   line:        Option<Decorator>,
   _button:     Option<(Node, Mounted)>,
   _command:    Option<Command>,
}

pub fn with<R>(f: impl FnOnce(&mut App) -> R) -> Option<R> {
   APP.with_borrow_mut(|app| app.as_mut().map(f))
}

fn redraw(id: Option<u64>) {
   HELD.with_borrow(|held| {
      if let Some(line) = &held.line {
         line.invalidate(id);
      }
   });
}

pub fn redraw_all() {
   redraw(None);
}

fn warn(text: &str) {
   write(Level::Warn, text);
}

/// A user's display name, from Discord's JSON.
fn name_of(user: &Value) -> String {
   jtext(user, "global_name").or_else(|| jtext(user, "username")).unwrap_or_else(|| "?".to_owned())
}

fn files_of(message: &Value) -> Vec<String> {
   message
      .get("attachments")
      .map(|list| list.items().iter().filter_map(|a| jtext(a, "filename")).collect())
      .unwrap_or_default()
}

/// An avatar picture: the user's own, or Discord's default one.
pub fn avatar_url(user: &str, hash: Option<&str>) -> String {
   match hash {
      Some(hash) if !hash.is_empty() => format!("https://cdn.discordapp.com/avatars/{user}/{hash}.png?size=64"),
      _ => format!("https://cdn.discordapp.com/embed/avatars/{}.png", (num(user) >> 22) % 6),
   }
}

impl App {
   fn new() -> Self {
      let mut store = Store::load();
      store.stats.start = host::now();
      Self {
         store,
         cache: HashMap::new(),
         order: VecDeque::new(),
         ch_type: HashMap::new(),
         me: host::current_user(),
         lang: "en",
         pending: HashMap::new(),
         markup: true,
         asked: HashSet::new(),
      }
   }

   /// Keeps what a message from Discord's JSON says; the parts it leaves out stay as they were.
   fn remember(&mut self, m: &Value) {
      let Some(id) = id_text(m, "id").map(|i| num(&i)) else {
         return;
      };
      if let (Some(ch), Some(t)) = (id_text(m, "channel_id"), m.get("channel_type").and_then(|t| t.unsigned())) {
         self.ch_type.insert(num(&ch), t as u8);
      }
      let author = m.get("author");
      let old = self.cache.get(&id);
      let entry = Cached {
         c:  jtext(m, "content").or_else(|| old.map(|o| o.c.clone())).unwrap_or_default(),
         a:  author.as_ref().map(name_of).or_else(|| old.map(|o| o.a.clone())).unwrap_or_else(|| "?".to_owned()),
         ai: author
            .as_ref()
            .and_then(|a| id_text(a, "id"))
            .map(|i| num(&i))
            .or_else(|| old.map(|o| o.ai))
            .unwrap_or(0),
         av: match author.as_ref() {
            Some(a) => Some(jtext(a, "avatar").unwrap_or_default()),
            None => old.and_then(|o| o.av.clone()),
         },
         f:  if m.get("attachments").is_some() { files_of(m) } else { old.map(|o| o.f.clone()).unwrap_or_default() },
      };
      if self.cache.insert(id, entry).is_none() {
         self.order.push_back(id);
         if self.order.len() > CACHE_MAX
            && let Some(gone) = self.order.pop_front()
         {
            self.cache.remove(&gone);
         }
      }
   }

   /// Which messages go into the log, like the Vencord plugin: DMs always, group DMs when on, servers by id.
   fn wanted(&self, guild: Option<u64>, channel: Option<u64>, author: Option<u64>) -> bool {
      if !opt_bool("self", true) && author.is_some() && author == self.me {
         return false;
      }
      if let Some(guild) = guild {
         let guild = guild.to_string();
         return opt_text("guildIds", "").split([',', ';', ' ', '\n']).any(|id| id.trim() == guild);
      }
      if channel.and_then(|ch| self.ch_type.get(&ch)) == Some(&3) {
         return opt_bool("groups", false);
      }
      true
   }
}

/// A Phoenix banner for a delete or edit, with the author's avatar.
fn notify(title: &str, who: &str, ai: u64, av: Option<&str>, body: &str) {
   if !opt_bool("toast", true) {
      return;
   }
   let title = fill(title, "who", who);
   ui::notify_picture(&title, Some(&short(body, 160)), false, &avatar_url(&ai.to_string(), av), PictureShape::Circle);
}

// ---- the line under a message ----

/// The six themes as ANSI colors (Phoenix draws ```ansi blocks in its own palette): header, removed, added,
/// labels. 30 grey, 31 red, 32 green, 33 yellow, 34 blue, 35 pink, 36 cyan, 37 white.
fn ansi() -> [&'static str; 4] {
   match opt_text("theme", "discord").as_str() {
      "cyber" => ["36", "35", "32", "34"],
      "anime" => ["35", "31", "32", "35"],
      "terminal" => ["32", "31", "32", "32"],
      "vapor" => ["36", "35", "32", "34"],
      "minimal" => ["37", "30", "37", "30"],
      _ => ["33", "31", "32", "30"],
   }
}

/// Text that can sit on one line of a code block.
fn in_block(s: &str) -> String {
   s.replace('\u{1b}', "").replace("```", "`\u{200b}``").replace("\r", "").replace('\n', " ↵ ")
}

/// The Vencord plugin's edit box, as an ANSI block: the header, then per edit (the last three) "Edit n · date"
/// and the text before with the removed words marked, over the text after with the added ones marked.
fn edit_box(app: &App, key: &str, head: &str, older: &[String], current: Option<&str>) -> String {
   const SHOWN: usize = 3;
   let [c_head, c_del, c_ins, c_label] = ansi();
   let [edit_n, latest, before, after] = text::edit_words(app.lang);
   // each edit as (when, before, after): from the log, else from the line's own older texts
   let mut edits: Vec<(Option<u64>, String, String)> = app
      .store
      .log
      .iter()
      .filter(|e| !e.is_del() && e.id == key)
      .filter_map(|e| Some((Some(e.at), e.old.clone()?, e.now.clone()?)))
      .collect();
   if edits.len() < older.len() {
      edits = older
         .iter()
         .enumerate()
         .map(|(i, old)| {
            let next = older.get(i + 1).map(String::as_str).or(current).unwrap_or("");
            (None, old.clone(), next.to_owned())
         })
         .collect();
   }
   let esc = |code: &str| format!("\u{1b}[{code}m");
   let reset = esc("0");
   let width = before.chars().count().max(after.chars().count());
   let pad = |w: &str| format!("{}{}", w.to_uppercase(), " ".repeat(width - w.chars().count()));
   let mut out = format!("```ansi\n{}{}{reset}\n", esc(&format!("1;{c_head}")), in_block(head));
   let total = edits.len();
   if total > SHOWN {
      out.push_str(&format!("{}… +{}{reset}\n", esc(c_label), total - SHOWN));
   }
   for (i, (at, old, now)) in edits.iter().enumerate().skip(total.saturating_sub(SHOWN)) {
      let mut meta = fill(edit_n, "n", &(i + 1).to_string()).to_uppercase();
      if total > 1 && i + 1 == total {
         meta.push_str(latest);
      }
      if let Some(at) = at {
         let local = text::Local(*at as i64 + i64::from(host::local_offset(*at).unwrap_or(0)) * 1000);
         meta.push_str(&format!(" · {}", local.short()));
      }
      out.push_str(&format!("{}{meta}{reset}\n", esc(c_label)));
      let mark = |side: Op, color: &str| -> String {
         match diff(old, now) {
            Some(ops) => ops
               .iter()
               .filter(|(op, _)| *op == Op::Same || *op == side)
               .map(|(op, t)| {
                  let t = in_block(t);
                  if *op == Op::Same || t.trim().is_empty() {
                     return t;
                  }
                  let lead = &t[..t.len() - t.trim_start().len()];
                  let trail = &t[t.trim_end().len()..];
                  format!("{lead}{}{}{reset}{trail}", esc(&format!("1;4;{color}")), t.trim())
               })
               .collect(),
            None => format!("{}{}{reset}", esc(color), in_block(if side == Op::Del { old } else { now })),
         }
      };
      out.push_str(&format!("{}{}{reset} {}\n", esc(c_label), pad(before), mark(Op::Del, c_del)));
      out.push_str(&format!("{}{}{reset} {}\n", esc(c_label), pad(after), mark(Op::Add, c_ins)));
   }
   out.push_str("```");
   out
}

fn line(id: u64) -> Option<Rendered> {
   with(|app| {
      // every message drawn: its text is known if it is edited or deleted later
      if !app.cache.contains_key(&id) && app.asked.insert(id) {
         if app.asked.len() > 50_000 {
            app.asked.clear();
         }
         host::defer(T_SEEN, id);
      }
      let t = theme();
      let key = id.to_string();
      let piece = |text: String, color: u32| Piece { text, color: Some(color), icons: Vec::new() };
      if app.store.is_deleted(&key) {
         let text = label(app.lang, 0, 0);
         let (color, tint) = match opt_text("deletedLayout", "badge").as_str() {
            "tint" => (t.del, Some(t.del)),
            "faded" => (FADED, Some(FADED)),
            "strike" => (t.del, Some(FADED)),
            _ => (t.del, None),
         };
         return Some(Rendered { pieces: vec![piece(text, color)], tint });
      }
      let mark = app.store.marks.get(&key)?;
      if mark.e.is_empty() {
         return None;
      }
      let n = mark.e.len();
      let head = if n == 1 { label(app.lang, 1, 1) } else { label(app.lang, 2, n) };
      let last = &mark.e[n - 1];
      let cached = app.cache.get(&id);
      let (text, color) = match opt_text("editLayout", "below").as_str() {
         "compact" => (head, t.ed),
         "minimal" => (short(last, 400), t.label),
         "inline" => {
            // someone else's message shows the changes in its own text; the line under one's own has them
            let mine = cached.is_some_and(|c| Some(c.ai) == app.me);
            match cached.filter(|_| mine) {
               Some(c) if app.markup => (edit_box(app, &key, &head, &mark.e, Some(&c.c)), t.label),
               Some(c) => (plain(&format!("{head}\n{}", diff_markup(last, &c.c))), t.ed),
               None => (head, t.ed),
            }
         },
         _ if !app.markup => {
            let quotes = mark.e.iter().map(|v| format!("  {}", short(v, 300))).collect::<Vec<_>>().join("\n");
            (format!("{head}\n{quotes}"), t.label)
         },
         _ => (edit_box(app, &key, &head, &mark.e, cached.map(|c| c.c.as_str())), t.label),
      };
      Some(Rendered { pieces: vec![piece(text, color)], tint: None })
   })
   .flatten()
}

// ---- edits ----

fn on_update(payload: &Payload) -> Verdict {
   let json = payload.json();
   let Some(id) = payload.id() else {
      return Verdict::Keep;
   };
   let (channel, guild) = (payload.channel(), payload.guild());
   // an embed arriving for a link also comes as an update, without new text: not an edit
   let Some(content) = payload.content() else {
      return Verdict::Keep;
   };
   let logged = with(|app| {
      app.store.stats.update += 1;
      let old = app.cache.get(&id).cloned();
      app.remember(&json);
      let old = old?;
      if old.c == content {
         return None;
      }
      let author = payload.author().or(Some(old.ai)).filter(|a| *a != 0);
      if !app.wanted(guild, channel, author) {
         app.store.stats.skipped += 1;
         return None;
      }
      let now = app.cache.get(&id).cloned().unwrap_or_else(|| old.clone());
      let key = id.to_string();
      app.store.marks.entry(key.clone()).or_insert_with(Mark::default).e.push(old.c.clone());
      app.store.log.push(Entry {
         k:   'e',
         at:  host::now(),
         id:  key,
         ch:  channel.map(|c| c.to_string()).unwrap_or_default(),
         g:   guild.map(|g| g.to_string()).unwrap_or_default(),
         a:   now.a.clone(),
         ai:  author.map(|a| a.to_string()).unwrap_or_default(),
         av:  now.av.clone(),
         old: Some(old.c.clone()),
         now: Some(content.clone()),
         f:   Vec::new(),
         src: None,
      });
      app.store.stats.logged += 1;
      app.store.save();
      let mine = author.is_some() && author == app.me;
      Some((now, old.c, mine))
   })
   .flatten();
   let Some((who, old, mine)) = logged else {
      return Verdict::Keep;
   };
   let w = text::words(with(|app| app.lang).unwrap_or("en"));
   notify(w.notify_ed, &who.a, who.ai, who.av.as_deref(), &format!("{} → {}", short(&old, 70), short(&content, 70)));
   if opt_text("editLayout", "below") == "inline" && !mine {
      let _ = set_content(payload, &diff_markup(&old, &content));
   }
   redraw(Some(id));
   Verdict::Keep
}

// ---- deletes: kept back right away, logged once Phoenix's copy of the message is read ----

/// Catches one delete. True when it is logged (and kept back, with "keep" on).
fn catch_delete(app: &mut App, id: u64, channel: u64, guild: Option<u64>) -> bool {
   app.store.stats.del += 1;
   let author = app.cache.get(&id).map(|c| c.ai).filter(|a| *a != 0);
   if !app.wanted(guild, Some(channel), author) {
      app.store.stats.skipped += 1;
      return false;
   }
   let key = id.to_string();
   app.store.marks.insert(key.clone(), Mark { d: Some(host::now()), e: Vec::new() });
   app.store.deleted.insert(key);
   app.pending.insert(id, (channel, guild));
   host::defer(T_DELETED, id);
   true
}

fn on_delete(payload: &Payload) -> Verdict {
   let (Some(id), Some(channel)) = (payload.id(), payload.channel()) else {
      return Verdict::Keep;
   };
   let caught = with(|app| catch_delete(app, id, channel, payload.guild())).unwrap_or(false);
   redraw(Some(id));
   if caught && opt_bool("keep", true) { Verdict::Drop } else { Verdict::Keep }
}

fn on_bulk(payload: &Payload) -> Verdict {
   let json = payload.json();
   let Some(channel) = payload.channel() else {
      return Verdict::Keep;
   };
   let guild = payload.guild();
   let ids: Vec<u64> =
      json.get("ids").map(|l| l.items().iter().filter_map(|i| i.unsigned()).collect()).unwrap_or_default();
   let (kept, passed): (Vec<u64>, Vec<u64>) =
      ids.iter().partition(|id| with(|app| catch_delete(app, **id, channel, guild)).unwrap_or(false));
   if kept.is_empty() || !opt_bool("keep", true) {
      return Verdict::Keep;
   }
   for id in &kept {
      redraw(Some(*id));
   }
   if !passed.is_empty() {
      // the rest of the bulk still goes through
      let ids = passed.iter().map(|i| js(&i.to_string())).collect::<Vec<_>>().join(",");
      let g = guild.map(|g| format!(",\"guild_id\":{}", js(&g.to_string()))).unwrap_or_default();
      let _ = enqueue(Gateway::MessageDeleteBulk.name(), &format!("{{\"ids\":[{ids}],\"channel_id\":\"{channel}\"{g}}}"));
   }
   Verdict::Drop
}

async fn finish_delete(id: u64) {
   let Some((channel, guild)) = with(|app| app.pending.remove(&id)).flatten() else {
      return;
   };
   let cached = with(|app| app.cache.get(&id).cloned()).flatten();
   let message = find_message(id).await;
   let json = message.as_ref().map(|m| m.json());
   let author = json.as_ref().and_then(|j| j.get("author"));
   let ai = author.as_ref().and_then(|a| id_text(a, "id")).map(|i| num(&i)).or(cached.as_ref().map(|c| c.ai)).unwrap_or(0);
   let name = author.as_ref().map(name_of).or(cached.as_ref().map(|c| c.a.clone())).unwrap_or_else(|| "?".to_owned());
   let av = author.as_ref().map(|a| jtext(a, "avatar").unwrap_or_default()).or(cached.as_ref().and_then(|c| c.av.clone()));
   // the cache keeps the real text: Phoenix's copy may show the changes marked in it
   let content = cached.as_ref().map(|c| c.c.clone()).or_else(|| json.as_ref().and_then(|j| jtext(j, "content")));
   let files = json.as_ref().map(files_of).or(cached.as_ref().map(|c| c.f.clone())).unwrap_or_default();
   let keep = opt_bool("keep", true);
   let me = with(|app| app.me).flatten();

   if !opt_bool("self", true) && ai != 0 && Some(ai) == me {
      // one's own message, with "log my own" off: undone, and the delete goes through after all
      with(|app| {
         let key = id.to_string();
         app.store.marks.remove(&key);
         app.store.deleted.remove(&key);
      });
      if keep {
         let g = guild.map(|g| format!(",\"guild_id\":\"{g}\"")).unwrap_or_default();
         let _ = enqueue(Gateway::MessageDelete.name(), &format!("{{\"id\":\"{id}\",\"channel_id\":\"{channel}\"{g}}}"));
      }
      redraw(Some(id));
      return;
   }

   // the copy that goes back into the history after a restart
   let ghost = json.as_ref().and_then(|j| Value::parse(&j.to_text())).map(|g| {
      if let Some(c) = &content {
         g.set("content", &js(c));
      }
      g.set("channel_id", &js(&channel.to_string()));
      if let Some(guild) = guild {
         g.set("guild_id", &js(&guild.to_string()));
      }
      g.remove("referenced_message");
      g.to_text()
   });
   with(|app| {
      let key = id.to_string();
      if let Some(g) = ghost {
         app.store.ghosts.insert(key.clone(), (channel, g));
      }
      app.store.log.push(Entry {
         k: 'd',
         at: host::now(),
         id: key,
         ch: channel.to_string(),
         g: guild.map(|g| g.to_string()).unwrap_or_default(),
         a: name.clone(),
         ai: if ai == 0 { String::new() } else { ai.to_string() },
         av: av.clone(),
         old: content.clone(),
         now: None,
         f: files.clone(),
         src: None,
      });
      app.store.stats.logged += 1;
      app.store.save();
   });
   let w = text::words(with(|app| app.lang).unwrap_or("en"));
   let body = match &content {
      Some(c) if !c.is_empty() => c.clone(),
      Some(_) if !files.is_empty() => fill(w.attach, "x", &files.join(", ")),
      Some(_) => String::new(),
      None => w.unknown.to_owned(),
   };
   notify(w.notify_del, &name, ai, av.as_deref(), &body);
   // "strike": Phoenix is handed the message with its text struck through
   if keep
      && opt_text("deletedLayout", "badge") == "strike"
      && let (Some(m), Some(c)) = (&message, &content)
      && !c.is_empty()
      && let Ok(copy) = m.detach()
      && copy.set_content(&format!("~~{}~~", c.replace("~~", ""))).is_ok()
   {
      let _ = enqueue_update(&copy);
   }
   redraw(Some(id));
}

// ---- after a restart: deleted messages put back into the history Phoenix loads ----

/// A deleted message without a saved copy (one moved over from the Vencord plugin's log), built from its entry.
fn from_entry(e: &Entry) -> String {
   let (global, user) = match e.a.rfind(" (@") {
      Some(i) if e.a.ends_with(')') => (Some(&e.a[..i]), &e.a[i + 3..e.a.len() - 1]),
      _ => (None, e.a.as_str()),
   };
   let ai = if e.ai.is_empty() { "0" } else { &e.ai };
   let av = e.av.as_deref().filter(|a| !a.is_empty()).map_or_else(|| "null".to_owned(), js);
   let g = if e.g.is_empty() { String::new() } else { format!(",\"guild_id\":{}", js(&e.g)) };
   format!(
      "{{\"id\":{},\"channel_id\":{},\"type\":0,\"content\":{},\"author\":{{\"id\":{},\"username\":{},\"global_name\":{},\"avatar\":{av},\"discriminator\":\"0\"}},\"timestamp\":{},\"edited_timestamp\":null,\"attachments\":[],\"embeds\":[],\"mentions\":[],\"mention_roles\":[],\"pinned\":false,\"mention_everyone\":false,\"tts\":false,\"flags\":0,\"components\":[]{g}}}",
      js(&e.id),
      js(&e.ch),
      js(e.old.as_deref().unwrap_or("")),
      js(ai),
      js(user),
      text::js_opt(global),
      js(&iso(id_time(num(&e.id))))
   )
}

fn query(request: &Request, key: &str) -> Option<u64> {
   request.query.iter().find(|(k, _)| k == key).and_then(|(_, v)| v.parse().ok())
}

fn restore(request: &Request, status: u16, body: &Body) -> Option<Response> {
   if !(200..300).contains(&status) {
      return None;
   }
   let channel = request.channel?;
   let list = Value::parse(&body.text()?)?;
   if list.kind() != Kind::Array {
      return None;
   }
   let mut items = list.items();
   with(|app| {
      for m in &items {
         app.remember(m);
      }
   });
   let keep = opt_bool("keep", true);
   let strike = opt_text("deletedLayout", "badge") == "strike";
   let inline = opt_text("editLayout", "below") == "inline";
   let mut changed = false;

   // someone else's edited message shows its changes in its own text
   if inline {
      with(|app| {
         for m in &items {
            let Some(id) = id_text(m, "id") else { continue };
            let Some(mark) = app.store.marks.get(&id).filter(|mk| !mk.e.is_empty()) else { continue };
            let mine = m.get("author").and_then(|a| id_text(&a, "id")).map(|a| num(&a)) == app.me;
            if mine {
               continue;
            }
            let now = jtext(m, "content").unwrap_or_default();
            if m.set("content", &js(&diff_markup(&mark.e[mark.e.len() - 1], &now))) {
               changed = true;
            }
         }
      });
   }

   let mut added = 0u64;
   if keep {
      let ids: Vec<u64> = items.iter().filter_map(|m| id_text(m, "id")).map(|i| num(&i)).collect();
      let have: HashSet<u64> = ids.iter().copied().collect();
      let (low, high) = (ids.iter().min().copied(), ids.iter().max().copied());
      let (before, after, around) = (query(request, "before"), query(request, "after"), query(request, "around"));
      // only the deleted messages that belong in this page of history
      let fits = |id: u64| match (low, high) {
         (Some(low), Some(high)) => {
            if let Some(b) = before {
               id >= low && id < b
            } else if let Some(a) = after {
               id > a && id <= high
            } else if around.is_some() {
               id >= low && id <= high
            } else {
               id >= low
            }
         },
         _ => before.is_none() && after.is_none() && around.is_none(),
      };
      let ghosts: Vec<(u64, String)> = with(|app| {
         let mut out: HashMap<u64, String> = HashMap::new();
         for e in &app.store.log {
            if e.is_del() && num(&e.ch) == channel && e.old.is_some() {
               out.insert(num(&e.id), from_entry(e));
            }
         }
         for (id, (ch, g)) in &app.store.ghosts {
            if *ch == channel {
               out.insert(num(id), g.clone());
            }
         }
         out.into_iter().collect()
      })
      .unwrap_or_default();
      for (id, g) in ghosts {
         if have.contains(&id) || !fits(id) {
            continue;
         }
         let Some(copy) = Value::parse(&g) else { continue };
         if strike && let Some(c) = jtext(&copy, "content").filter(|c| !c.is_empty()) {
            copy.set("content", &js(&format!("~~{}~~", c.replace("~~", ""))));
         }
         items.push(copy);
         added += 1;
      }
   }
   if added == 0 && !changed {
      return None;
   }
   // Discord sends the newest first
   items.sort_by_key(|m| std::cmp::Reverse(id_text(m, "id").map_or(0, |i| num(&i))));
   with(|app| {
      app.store.stats.restored += added;
      app.store.save_stats();
   });
   Some(Response { status, body: format!("[{}]", items.iter().map(Value::to_text).collect::<Vec<_>>().join(",")) })
}

// ---- start ----

/// The account's language, from the settings Phoenix keeps, and the DM and group channels it knows.
async fn learn() {
   if let Ok(rows) = sql(USER_SETTINGS.to_owned(), Vec::new()).await
      && let Some(Cell::Blob(proto)) = rows.rows.into_iter().next().and_then(|r| r.into_iter().next())
      && let Some(locale) = UserSettings::new(&proto).locale()
   {
      let lang = text::lang_of(locale);
      with(|app| app.lang = lang);
   }
   let types = sql(
      "SELECT k, json_extract(CAST(v AS TEXT), '$.type') FROM channels WHERE json_extract(CAST(v AS TEXT), '$.type') IN (1, 3)"
         .to_owned(),
      Vec::new(),
   )
   .await;
   if let Ok(rows) = types {
      with(|app| {
         for row in rows.rows {
            let mut cells = row.into_iter();
            let (Some(Cell::Text(k)), Some(Cell::Integer(t))) = (cells.next(), cells.next()) else { continue };
            if let Some(id) = k.rsplit(':').next().and_then(|i| i.trim_start_matches('0').parse::<u64>().ok()) {
               app.ch_type.insert(id, t as u8);
            }
         }
      });
   }
   redraw(None);
}

/// Content edits this plugin made to messages on screen, made again after "editLayout" changed.
async fn reshow_edits() {
   let inline = opt_text("editLayout", "below") == "inline";
   let marked: Vec<(u64, String, String)> = with(|app| {
      app.store
         .marks
         .iter()
         .filter(|(_, m)| !m.e.is_empty())
         .filter_map(|(id, m)| {
            let id = num(id);
            let c = app.cache.get(&id).filter(|c| Some(c.ai) != app.me)?;
            Some((id, m.e[m.e.len() - 1].clone(), c.c.clone()))
         })
         .take(300)
         .collect()
   })
   .unwrap_or_default();
   for (id, last, now) in marked {
      let Some(m) = find_message(id).await else { continue };
      let Ok(copy) = m.detach() else { continue };
      let shown = if inline { diff_markup(&last, &now) } else { now };
      if copy.set_content(&shown).is_ok() {
         let _ = enqueue_update(&copy);
      }
   }
}

struct DmLogger;

#[sunbird_sdk::plugin(
   grants: [rewrite, discord_write],
   description: "DMLogger: keeps deleted and edited messages from your DMs – in the chat and in a log with avatars",
   version: "1.6.0",
   author: "Yasaiek",
)]
impl Plugin for DmLogger {
   async fn init() -> Result<(), String> {
      define_settings("en");
      APP.set(Some(App::new()));
      let all = Filter { channel: None, guild: None, author: None };
      let mut subs = Vec::new();
      for (tag, event, rewrite) in [
         (T_CREATE, Gateway::MessageCreate, false),
         (T_READY, Gateway::Ready, false),
         (T_CHANNEL, Gateway::ChannelCreate, false),
         (T_UPDATE, Gateway::MessageUpdate, true),
         (T_DELETE, Gateway::MessageDelete, true),
         (T_BULK, Gateway::MessageDeleteBulk, true),
      ] {
         let sub = if rewrite { intercept(tag, event.name(), all) } else { subscribe(tag, event.name(), all) };
         match sub {
            Ok(sub) => subs.push(sub),
            Err(err) => warn(&format!("{}: {}", event.name(), err.name())),
         }
      }
      let interceptor =
         intercept_responses(T_HISTORY, &Route { method: Some(Method::Get), endpoint: Api::Messages.into() });
      let line = match ui::decorate(T_LINE, Decoration::MessageContentMarkup.name(), 0) {
         Ok(d) => Some(d),
         Err(_) => {
            with(|app| app.markup = false);
            ui::decorate(T_LINE, Decoration::MessageContent.name(), 0).inspect_err(|e| warn(&format!("line: {}", e.name()))).ok()
         },
      };
      let button = Node::create(T_BUTTON, &Component::Button(Button {
         label:    "DMLogger".to_owned(),
         icon:     Some(Icon::Svg(ICON.to_owned())),
         style:    ButtonStyle::Icon,
         active:   false,
         disabled: false,
      }))
      .ok()
      .and_then(|node| match ui::mount(Slot::ComposerActions.name(), &node) {
         Ok(mounted) => Some((node, mounted)),
         Err(err) => {
            warn(&format!("message box button: {}", err.name()));
            None
         },
      });
      let command = declare(T_COMMAND, "dmlog", "DMLogger: opens the log, or searches it", None, &[Parameter {
         name:        "search".to_owned(),
         description: "Text to look for / Tekst do znalezienia".to_owned(),
         kind:        ParameterKind::Text,
         required:    false,
      }])
      .inspect_err(|e| warn(&format!("/dmlog: {e:?}")))
      .ok();
      HELD.set(Held { _subs: subs, _intercept: Some(interceptor), line, _button: button, _command: command });
      with(|app| app.store.save_stats());
      learn().await;
      define_settings(with(|app| app.lang).unwrap_or("en"));
      write(Level::Info, &format!("DMLogger {VERSION} (wasm) on"));
      Ok(())
   }

   async fn deferred(tag: u32, id: u64) {
      match tag {
         T_DELETED => finish_delete(id).await,
         T_SEEN => {
            if let Some(m) = find_message(id).await {
               let json = m.json();
               with(|app| {
                  let guild = id_text(&json, "guild_id").map(|g| num(&g));
                  if !app.cache.contains_key(&id) && guild.is_none_or(|g| app.wanted(Some(g), None, None)) {
                     app.remember(&json);
                  }
               });
            }
         },
         _ => {},
      }
   }

   async fn gateway_event(tag: u32, payload: &Payload) {
      let json = payload.json();
      match tag {
         T_CREATE => {
            with(|app| {
               app.store.stats.create += 1;
               // servers that are not logged need no memory of what was said
               if payload.guild().is_none_or(|g| app.wanted(Some(g), None, None)) {
                  app.remember(&json);
               }
            });
         },
         T_READY => {
            with(|app| {
               if let Some(user) = json.get("user") {
                  if let Some(id) = id_text(&user, "id") {
                     app.me = Some(num(&id));
                  }
                  if let Some(locale) = jtext(&user, "locale") {
                     app.lang = text::lang_of(&locale);
                  }
               }
               for ch in json.get("private_channels").map(|l| l.items()).unwrap_or_default() {
                  if let (Some(id), Some(t)) = (id_text(&ch, "id"), ch.get("type").and_then(|t| t.unsigned())) {
                     app.ch_type.insert(num(&id), t as u8);
                  }
               }
            });
         },
         T_CHANNEL => {
            with(|app| {
               if let (Some(id), Some(t)) = (id_text(&json, "id"), json.get("type").and_then(|t| t.unsigned())) {
                  app.ch_type.insert(num(&id), t as u8);
               }
            });
         },
         _ => {},
      }
   }

   fn rewrite(tag: u32, payload: &Payload) -> Verdict {
      match tag {
         T_UPDATE => on_update(payload),
         T_DELETE => on_delete(payload),
         T_BULK => on_bulk(payload),
         _ => Verdict::Keep,
      }
   }

   async fn discord_rewrite_response(tag: u32, request: Request, status: u16, body: &Body) -> Option<Response> {
      if tag != T_HISTORY || request.method != Method::Get {
         return None;
      }
      restore(&request, status, body)
   }

   fn render(tag: u32, id: u64) -> Option<Rendered> {
      if tag == T_LINE { line(id) } else { None }
   }

   async fn ui_event(tag: u32, event: Event, _place: Place) {
      if tag == T_BUTTON {
         if matches!(event, Event::Press) {
            page::open(String::new()).await;
         }
         return;
      }
      page::event(tag, event).await;
   }

   async fn command(tag: u32, args: String, _place: Place) -> Outcome {
      if tag == T_COMMAND {
         page::open(args.trim().to_owned()).await;
      }
      Outcome::None
   }

   async fn setting_changed(key: String, _value: Setting) {
      redraw(None);
      page::preview_changed();
      if key == "editLayout" {
         reshow_edits().await;
      }
   }

   async fn setting_pressed(key: String) {
      match key.as_str() {
         "openLog" => page::open(String::new()).await,
         "preview" => page::preview(),
         _ => {},
      }
   }
}
