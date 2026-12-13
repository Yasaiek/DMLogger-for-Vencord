//! Words, dates, JSON text and the word diff: everything here is plain Rust, no host calls.

/// The line under a message in the 12 languages of the Vencord plugin: deleted, edited once, edited n times.
const LABELS: [(&str, [&str; 3]); 12] = [
   ("en", ["🗑 deleted (DMLogger)", "✏ Edited once (DMLogger)", "✏ Edited {n} times (DMLogger)"]),
   ("pl", ["🗑 usunięto (DMLogger)", "✏ Edytowano 1 raz (DMLogger)", "✏ Edytowano {n} razy (DMLogger)"]),
   ("de", ["🗑 gelöscht (DMLogger)", "✏ 1× bearbeitet (DMLogger)", "✏ {n}× bearbeitet (DMLogger)"]),
   ("fr", ["🗑 supprimé (DMLogger)", "✏ Modifié 1 fois (DMLogger)", "✏ Modifié {n} fois (DMLogger)"]),
   ("es", ["🗑 borrado (DMLogger)", "✏ Editado 1 vez (DMLogger)", "✏ Editado {n} veces (DMLogger)"]),
   ("it", ["🗑 eliminato (DMLogger)", "✏ Modificato 1 volta (DMLogger)", "✏ Modificato {n} volte (DMLogger)"]),
   ("pt", ["🗑 apagada (DMLogger)", "✏ Editada 1 vez (DMLogger)", "✏ Editada {n} vezes (DMLogger)"]),
   ("ru", ["🗑 удалено (DMLogger)", "✏ Изменено 1 раз (DMLogger)", "✏ Изменено раз: {n} (DMLogger)"]),
   ("uk", ["🗑 видалено (DMLogger)", "✏ Змінено 1 раз (DMLogger)", "✏ Змінено разів: {n} (DMLogger)"]),
   ("tr", ["🗑 silindi (DMLogger)", "✏ 1 kez düzenlendi (DMLogger)", "✏ {n} kez düzenlendi (DMLogger)"]),
   ("ja", ["🗑 削除済み (DMLogger)", "✏ 1 回編集 (DMLogger)", "✏ {n} 回編集 (DMLogger)"]),
   ("zh", ["🗑 已删除 (DMLogger)", "✏ 已编辑 1 次 (DMLogger)", "✏ 已编辑 {n} 次 (DMLogger)"]),
];

/// The edit box under a message, in the Vencord plugin's words: "Edit {n}", " (latest)", before, after.
const EDIT_WORDS: [(&str, [&str; 4]); 12] = [
   ("en", ["Edit {n}", " (latest)", "before", "after"]),
   ("pl", ["Edycja {n}", " (ostatnia)", "przed", "po"]),
   ("de", ["Bearbeitung {n}", " (letzte)", "vorher", "nachher"]),
   ("fr", ["Modification {n}", " (dernière)", "avant", "après"]),
   ("es", ["Edición {n}", " (última)", "antes", "después"]),
   ("it", ["Modifica {n}", " (ultima)", "prima", "dopo"]),
   ("pt", ["Edição {n}", " (última)", "antes", "depois"]),
   ("ru", ["Правка {n}", " (последняя)", "до", "после"]),
   ("uk", ["Правка {n}", " (остання)", "до", "після"]),
   ("tr", ["Düzenleme {n}", " (son)", "önce", "sonra"]),
   ("ja", ["編集 {n}", "（最新）", "前", "後"]),
   ("zh", ["编辑 {n}", "（最新）", "之前", "之后"]),
];

pub fn edit_words(lang: &str) -> [&'static str; 4] {
   EDIT_WORDS.iter().find(|(c, _)| *c == lang).unwrap_or(&EDIT_WORDS[0]).1
}

/// The page's words, in Polish or English.
pub struct Words {
   pub title:      &'static str,
   pub empty:      &'static str,
   pub head:       &'static str,
   pub search:     &'static str,
   pub all:        &'static str,
   pub deleted:    &'static str,
   pub edited:     &'static str,
   pub all_chats:  &'static str,
   pub group:      &'static str,
   pub server:     &'static str,
   pub tag_del:    &'static str,
   pub tag_ed:     &'static str,
   pub more:       &'static str,
   pub clear:      &'static str,
   pub clear_q:    &'static str,
   pub cleared:    &'static str,
   pub cancel:     &'static str,
   pub unknown:    &'static str,
   pub attach:     &'static str,
   pub nothing:    &'static str,
   pub copy:       &'static str,
   pub copied:     &'static str,
   pub in_chat:    &'static str,
   pub notify_del: &'static str,
   pub notify_ed:  &'static str,
   pub days:       [&'static str; 7],
   pub months:     [&'static str; 12],
}

pub const PL: Words = Words {
   title:      "DMLogger – log",
   empty:      "Nic jeszcze nie złapane. Usunięte i edytowane wiadomości z DM-ów pojawią się tutaj.",
   head:       "{n} wpisów · log na dysku: sunbird\\storage\\dmlogger.json",
   search:     "Szukaj w logu",
   all:        "Wszystko {n}",
   deleted:    "Usunięte {n}",
   edited:     "Edytowane {n}",
   all_chats:  "Wszystkie czaty",
   group:      "Grupa",
   server:     "Serwer",
   tag_del:    "USUNIĘTO",
   tag_ed:     "EDYTOWANO",
   more:       "Pokaż więcej",
   clear:      "Wyczyść log",
   clear_q:    "Wyczyścić cały log? Tego nie da się cofnąć.",
   cleared:    "Log wyczyszczony",
   cancel:     "Anuluj",
   unknown:    "(treść nieznana – wiadomość sprzed włączenia DMLoggera)",
   attach:     "Załączniki: {x}",
   nothing:    "Nic nie pasuje.",
   copy:       "Kopiuj",
   copied:     "Skopiowano",
   in_chat:    "w: {x}",
   notify_del: "{who} usunął(-ęła) wiadomość",
   notify_ed:  "{who} edytował(a) wiadomość",
   days:       ["Niedziela", "Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota"],
   months:     [
      "stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września",
      "października", "listopada", "grudnia",
   ],
};

pub const EN: Words = Words {
   title:      "DMLogger – log",
   empty:      "Nothing caught yet. Deleted and edited messages from your DMs show up here.",
   head:       "{n} entries · log on disk: sunbird\\storage\\dmlogger.json",
   search:     "Search the log",
   all:        "All {n}",
   deleted:    "Deleted {n}",
   edited:     "Edited {n}",
   all_chats:  "All chats",
   group:      "Group",
   server:     "Server",
   tag_del:    "DELETED",
   tag_ed:     "EDITED",
   more:       "Show more",
   clear:      "Clear log",
   clear_q:    "Clear the whole log? This can't be undone.",
   cleared:    "Log cleared",
   cancel:     "Cancel",
   unknown:    "(text unknown – the message is older than DMLogger's start)",
   attach:     "Attachments: {x}",
   nothing:    "Nothing matches.",
   copy:       "Copy",
   copied:     "Copied",
   in_chat:    "in: {x}",
   notify_del: "{who} deleted a message",
   notify_ed:  "{who} edited a message",
   days:       ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
   months:     [
      "January", "February", "March", "April", "May", "June", "July", "August", "September",
      "October", "November", "December",
   ],
};

/// The language code a locale like `pl-PL` or `en_US` starts with, when the Vencord plugin had it.
pub fn lang_of(locale: &str) -> &'static str {
   let code = locale.split(['-', '_']).next().unwrap_or("en").to_ascii_lowercase();
   LABELS.iter().find(|(c, _)| *c == code).map_or("en", |(c, _)| c)
}

pub fn words(lang: &str) -> &'static Words {
   if lang == "pl" { &PL } else { &EN }
}

/// Line `i` under a message (0 deleted, 1 edited once, 2 edited n times).
pub fn label(lang: &str, i: usize, n: usize) -> String {
   let set = LABELS.iter().find(|(c, _)| *c == lang).unwrap_or(&LABELS[0]).1;
   set[i].replace("{n}", &n.to_string())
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

   /// "Sunday, 13 December 2026" / "Niedziela, 13 grudnia 2026".
   pub fn day_name(self, w: &Words) -> String {
      let day = self.day();
      let (y, m, d) = civil(day);
      let weekday = (day.rem_euclid(7) + 4) % 7;
      format!("{}, {d} {} {y}", w.days[weekday as usize], w.months[(m - 1) as usize])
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

/// Markup a line under a message drops where it is drawn as plain text.
pub fn plain(s: &str) -> String {
   s.replace("**", "").replace("~~", "").replace("\n> ", "\n").trim_start_matches("> ").to_owned()
}
