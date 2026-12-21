//! Words, dates, JSON text and the word diff. The words are in i18n.json (12 languages, written by
//! tools/phoenix_i18n.py from the Vencord plugin's texts and the Phoenix plugin's own).

use std::{
   cell::RefCell,
   collections::HashMap,
};

use crate::sunbird::plugin::json::{
   Kind,
   Value,
};

const I18N: &str = include_str!("../i18n.json");
const LANGS: [&str; 12] = ["en", "pl", "de", "fr", "es", "it", "pt", "ru", "uk", "tr", "ja", "zh"];

/// Every text of one language. Read once per language and kept for the plugin's life.
pub struct Words {
   pub title: &'static str,
   pub head: &'static str,
   pub search: &'static str,
   pub all: &'static str,
   pub deleted: &'static str,
   pub edited: &'static str,
   pub all_chats: &'static str,
   pub group: &'static str,
   pub server: &'static str,
   pub tag_del: &'static str,
   pub tag_ed: &'static str,
   pub more: &'static str,
   pub clear: &'static str,
   pub clear_q: &'static str,
   pub cleared: &'static str,
   pub cancel: &'static str,
   pub unknown: &'static str,
   pub attach: &'static str,
   pub nothing: &'static str,
   pub in_chat: &'static str,
   pub notify_del: &'static str,
   pub notify_ed: &'static str,
   pub empty: &'static str,
   pub del: &'static str,
   pub ed1: &'static str,
   pub ed_n: &'static str,
   pub edit_n: &'static str,
   pub latest: &'static str,
   pub before: &'static str,
   pub after: &'static str,
   pub day_fmt: &'static str,
   pub s_open: &'static str,
   pub s_open_d: &'static str,
   pub s_prev: &'static str,
   pub s_prev_d: &'static str,
   pub s_theme: &'static str,
   pub s_theme_d: &'static str,
   pub s_edit: &'static str,
   pub s_edit_d: &'static str,
   pub s_del: &'static str,
   pub s_del_d: &'static str,
   pub s_keep: &'static str,
   pub s_keep_d: &'static str,
   pub s_toast: &'static str,
   pub s_toast_d: &'static str,
   pub s_self: &'static str,
   pub s_self_d: &'static str,
   pub s_groups: &'static str,
   pub s_groups_d: &'static str,
   pub s_guilds: &'static str,
   pub s_guilds_d: &'static str,
   pub th_discord: &'static str,
   pub th_cyber: &'static str,
   pub th_anime: &'static str,
   pub th_terminal: &'static str,
   pub th_vapor: &'static str,
   pub th_xmas: &'static str,
   pub th_minimal: &'static str,
   pub lyp_below: &'static str,
   pub lyp_inline: &'static str,
   pub lyp_compact: &'static str,
   pub lyp_minimal: &'static str,
   pub dl_badge: &'static str,
   pub dl_tint: &'static str,
   pub dl_strike: &'static str,
   pub dl_faded: &'static str,
   pub pv_title: &'static str,
   pub pv_intro: &'static str,
   pub pv_keep_on: &'static str,
   pub pv_keep_off: &'static str,
   pub pv_note: &'static str,
   pub pv_edited: &'static str,
   pub pv_edit: &'static str,
   pub pv_del: &'static str,
   pub ctx_log: &'static str,
   pub ctx_stop: &'static str,
   pub ctx_on: &'static str,
   pub ctx_off: &'static str,
   pub ctx_settings: &'static str,
   pub days: [&'static str; 7],
   pub months: [&'static str; 12],
}

thread_local! {
   static WORDS: RefCell<HashMap<&'static str, &'static Words>> = RefCell::new(HashMap::new());
}

fn leak(s: String) -> &'static str {
   Box::leak(s.into_boxed_str())
}

fn load(lang: &'static str) -> Words {
   let all = Value::parse(I18N);
   let pick = |l: &str| all.as_ref().and_then(|a| a.get(l));
   let (mine, en) = (pick(lang), pick("en"));
   let value = |key: &str| mine.as_ref().and_then(|m| m.get(key)).or_else(|| en.as_ref().and_then(|e| e.get(key)));
   let get = |key: &str| leak(value(key).and_then(|v| v.text()).unwrap_or_default());
   let list = |key: &str| -> Vec<&'static str> {
      value(key)
         .filter(|v| v.kind() == Kind::Array)
         .map(|v| v.items().iter().map(|x| leak(x.text().unwrap_or_default())).collect())
         .unwrap_or_default()
   };
   let days = list("days");
   let months = list("months");
   Words {
         title: get("title"),
         head: get("head"),
         search: get("search"),
         all: get("all"),
         deleted: get("deleted"),
         edited: get("edited"),
         all_chats: get("all_chats"),
         group: get("group"),
         server: get("server"),
         tag_del: get("tag_del"),
         tag_ed: get("tag_ed"),
         more: get("more"),
         clear: get("clear"),
         clear_q: get("clear_q"),
         cleared: get("cleared"),
         cancel: get("cancel"),
         unknown: get("unknown"),
         attach: get("attach"),
         nothing: get("nothing"),
         in_chat: get("in_chat"),
         notify_del: get("notify_del"),
         notify_ed: get("notify_ed"),
         empty: get("empty"),
         del: get("del"),
         ed1: get("ed1"),
         ed_n: get("edN"),
         edit_n: get("edit_n"),
         latest: get("latest"),
         before: get("before"),
         after: get("after"),
         day_fmt: get("day_fmt"),
         s_open: get("s_open"),
         s_open_d: get("s_open_d"),
         s_prev: get("s_prev"),
         s_prev_d: get("s_prev_d"),
         s_theme: get("s_theme"),
         s_theme_d: get("s_theme_d"),
         s_edit: get("s_edit"),
         s_edit_d: get("s_edit_d"),
         s_del: get("s_del"),
         s_del_d: get("s_del_d"),
         s_keep: get("s_keep"),
         s_keep_d: get("s_keep_d"),
         s_toast: get("s_toast"),
         s_toast_d: get("s_toast_d"),
         s_self: get("s_self"),
         s_self_d: get("s_self_d"),
         s_groups: get("s_groups"),
         s_groups_d: get("s_groups_d"),
         s_guilds: get("s_guilds"),
         s_guilds_d: get("s_guilds_d"),
         th_discord: get("th_discord"),
         th_cyber: get("th_cyber"),
         th_anime: get("th_anime"),
         th_terminal: get("th_terminal"),
         th_vapor: get("th_vapor"),
         th_xmas: get("th_xmas"),
         th_minimal: get("th_minimal"),
         lyp_below: get("lyp_below"),
         lyp_inline: get("lyp_inline"),
         lyp_compact: get("lyp_compact"),
         lyp_minimal: get("lyp_minimal"),
         dl_badge: get("dl_badge"),
         dl_tint: get("dl_tint"),
         dl_strike: get("dl_strike"),
         dl_faded: get("dl_faded"),
         pv_title: get("pv_title"),
         pv_intro: get("pv_intro"),
         pv_keep_on: get("pv_keep_on"),
         pv_keep_off: get("pv_keep_off"),
         pv_note: get("pv_note"),
         pv_edited: get("pv_edited"),
         pv_edit: get("pv_edit"),
         pv_del: get("pv_del"),
         ctx_log: get("ctx_log"),
         ctx_stop: get("ctx_stop"),
         ctx_on: get("ctx_on"),
         ctx_off: get("ctx_off"),
         ctx_settings: get("ctx_settings"),
      days: std::array::from_fn(|i| days.get(i).copied().unwrap_or("")),
      months: std::array::from_fn(|i| months.get(i).copied().unwrap_or("")),
   }
}

/// The language code a locale like `pl-PL` or `en_US` starts with, when DMLogger speaks it.
pub fn lang_of(locale: &str) -> &'static str {
   let code = locale.split(['-', '_']).next().unwrap_or("en").to_ascii_lowercase();
   LANGS.iter().find(|c| **c == code).copied().unwrap_or("en")
}

pub fn words(lang: &str) -> &'static Words {
   let lang = lang_of(lang);
   WORDS.with_borrow_mut(|cache| *cache.entry(lang).or_insert_with(|| Box::leak(Box::new(load(lang)))))
}

/// Line `i` under a message (0 deleted, 1 edited once, 2 edited n times).
pub fn label(lang: &str, i: usize, n: usize) -> String {
   let w = words(lang);
   [w.del, w.ed1, w.ed_n][i.min(2)].replace("{n}", &n.to_string())
}

/// "Edit {n}", " (latest)", before, after.
pub fn edit_words(lang: &str) -> [&'static str; 4] {
   let w = words(lang);
   [w.edit_n, w.latest, w.before, w.after]
}

pub fn fill(template: &str, key: &str, value: &str) -> String {
   template.replace(&format!("{{{key}}}"), value)
}

/// `s` on one line, cut at `n` characters.
pub fn short(s: &str, n: usize) -> String {
   let one: String = s.split_whitespace().collect::<Vec<_>>().join(" ");
   if one.chars().count() > n {
      let mut cut: String = one.chars().take(n.saturating_sub(1)).collect();
      cut.push('…');
      cut
   } else {
      one
   }
}

/// "Name (@user)" from the Vencord plugin's log → "Name".
pub fn strip_handle(s: &str) -> &str {
   match s.rfind(" (@") {
      Some(i) if s.ends_with(')') => &s[..i],
      _ => s,
   }
}

// ---- JSON text ----

/// `s` as a JSON string, quotes included.
pub fn js(s: &str) -> String {
   let mut out = String::with_capacity(s.len() + 2);
   out.push('"');
   for c in s.chars() {
      match c {
         '"' => out.push_str("\\\""),
         '\\' => out.push_str("\\\\"),
         '\n' => out.push_str("\\n"),
         '\r' => out.push_str("\\r"),
         '\t' => out.push_str("\\t"),
         c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
         c => out.push(c),
      }
   }
   out.push('"');
   out
}

pub fn js_opt(s: Option<&str>) -> String {
   s.map_or_else(|| "null".to_owned(), js)
}

pub fn js_list(items: &[String]) -> String {
   format!("[{}]", items.iter().map(|s| js(s)).collect::<Vec<_>>().join(","))
}

// ---- dates ----

/// (year, month 1-12, day) of `days` since 1970-01-01.
fn civil(days: i64) -> (i64, u32, u32) {
   let z = days + 719_468;
   let era = z.div_euclid(146_097);
   let doe = z.rem_euclid(146_097);
   let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
   let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
   let mp = (5 * doy + 2) / 153;
   let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
   let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
   let y = yoe + era * 400 + i64::from(m <= 2);
   (y, m, d)
}

/// A local time, as milliseconds since the epoch shifted by the time zone.
#[derive(Clone, Copy)]
pub struct Local(pub i64);

impl Local {
   pub fn day(self) -> i64 {
      self.0.div_euclid(86_400_000)
   }

   /// "13.12, 21:16".
   pub fn short(self) -> String {
      let (_, m, d) = civil(self.day());
      format!("{d:02}.{m:02}, {}", self.hhmm())
   }

   pub fn hhmm(self) -> String {
      let mins = self.0.rem_euclid(86_400_000) / 60_000;
      format!("{:02}:{:02}", mins / 60, mins % 60)
   }

   /// "Sunday, 13 December 2026" / "Niedziela, 13 grudnia 2026", in the language's own order.
   pub fn day_name(self, w: &Words) -> String {
      let day = self.day();
      let (y, m, d) = civil(day);
      let weekday = (day.rem_euclid(7) + 4) % 7;
      w.day_fmt
         .replace("{wd}", w.days[weekday as usize])
         .replace("{mn}", &m.to_string())
         .replace("{m}", w.months[(m - 1) as usize])
         .replace("{d}", &d.to_string())
         .replace("{y}", &y.to_string())
   }
}

/// The time a snowflake was made, in ms since the epoch.
pub fn id_time(id: u64) -> u64 {
   (id >> 22) + 1_420_070_400_000
}

/// An ISO 8601 time (UTC) for `ms`, as Discord writes message timestamps.
pub fn iso(ms: u64) -> String {
   let ms = ms as i64;
   let (y, m, d) = civil(ms.div_euclid(86_400_000));
   let rest = ms.rem_euclid(86_400_000);
   format!(
      "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}000+00:00",
      rest / 3_600_000,
      rest / 60_000 % 60,
      rest / 1000 % 60,
      rest % 1000
   )
}

// ---- the word diff ----

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Op {
   Same,
   Del,
   Add,
}

/// Words and the whitespace between them, kept, so the text can be put back together.
fn tokens(s: &str) -> Vec<&str> {
   let mut out = Vec::new();
   let mut start = 0;
   let mut space = None;
   for (i, c) in s.char_indices() {
      let ws = c.is_whitespace();
      if space.is_some_and(|was| was != ws) {
         out.push(&s[start..i]);
         start = i;
      }
      space = Some(ws);
   }
   if start < s.len() {
      out.push(&s[start..]);
   }
   out
}

/// `a` → `b` word by word: runs of kept, removed and added text. None when the texts are too long to compare.
pub fn diff(a: &str, b: &str) -> Option<Vec<(Op, String)>> {
   let x = tokens(a);
   let y = tokens(b);
   if x.len().saturating_mul(y.len()) > 60_000 {
      return None;
   }
   let w = y.len() + 1;
   let mut dp = vec![0u16; (x.len() + 1) * w];
   for i in (0..x.len()).rev() {
      for j in (0..y.len()).rev() {
         dp[i * w + j] = if x[i] == y[j] {
            dp[(i + 1) * w + j + 1] + 1
         } else {
            dp[(i + 1) * w + j].max(dp[i * w + j + 1])
         };
      }
   }
   let mut ops: Vec<(Op, String)> = Vec::new();
   let mut push = |op: Op, t: &str| {
      // whitespace that changed counts as kept: only words are marked
      let op = if t.trim().is_empty() { Op::Same } else { op };
      match ops.last_mut() {
         Some((last, text)) if *last == op => text.push_str(t),
         _ => ops.push((op, t.to_owned())),
      }
   };
   let (mut i, mut j) = (0, 0);
   while i < x.len() && j < y.len() {
      if x[i] == y[j] {
         push(Op::Same, x[i]);
         i += 1;
         j += 1;
      } else if dp[(i + 1) * w + j] >= dp[i * w + j + 1] {
         push(Op::Del, x[i]);
         i += 1;
      } else {
         push(Op::Add, y[j]);
         j += 1;
      }
   }
   for t in &x[i..] {
      push(Op::Del, t);
   }
   for t in &y[j..] {
      push(Op::Add, t);
   }
   Some(ops)
}

/// The diff as Discord markup in one text: removed words ~~struck~~, added ones **bold**.
pub fn diff_markup(a: &str, b: &str) -> String {
   let Some(ops) = diff(a, b) else {
      return format!("~~{}~~ → **{}**", a.replace("~~", ""), b.replace("**", ""));
   };
   let mut out = String::new();
   for (op, t) in ops {
      let mark = match op {
         Op::Same => {
            out.push_str(&t);
            continue;
         },
         Op::Del => "~~",
         Op::Add => "**",
      };
      // the mark goes around the words, the spaces around it stay outside
      let lead = &t[..t.len() - t.trim_start().len()];
      let trail = &t[t.trim_end().len()..];
      let body = t.trim().replace(mark, "");
      if out.ends_with(['~', '*']) && lead.is_empty() {
         out.push(' ');
      }
      out.push_str(lead);
      out.push_str(mark);
      out.push_str(&body);
      out.push_str(mark);
      out.push_str(trail);
   }
   out
}
