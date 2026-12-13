//! What the plugin keeps: the log, the marks under messages and the deleted messages' copies, in the same
//! storage keys and shapes the JS plugin (plugin/sunbird/dmlogger.js) used, so its log carries over as it is.

use std::collections::{
   HashMap,
   HashSet,
};

use crate::{
   sunbird::plugin::{
      json::{
         Kind,
         Value,
      },
      storage,
   },
   text::{
      js,
      js_list,
      js_opt,
   },
};

pub const LOG_MAX: usize = 3000;
pub const MARK_MAX: usize = 3000;
pub const GHOST_MAX: usize = 1000;

/// One delete or edit. Ids stay strings, as the JS plugin and the installer write them.
#[derive(Clone)]
pub struct Entry {
   /// `d` deleted, `e` edited.
   pub k:   char,
   /// When it happened, ms since the epoch.
   pub at:  u64,
   pub id:  String,
   pub ch:  String,
   /// The server, or "" in DMs.
   pub g:   String,
   /// The author's name ("Name (@user)" in entries moved over from the Vencord plugin).
   pub a:   String,
   pub ai:  String,
   /// The author's avatar hash: None unknown, "" Discord's default avatar.
   pub av:  Option<String>,
   /// The text before (None when it was never seen).
   pub old: Option<String>,
   /// An edit's new text.
   pub now: Option<String>,
   /// Attachment file names.
   pub f:   Vec<String>,
   /// "vencord" for entries the installer moved over.
   pub src: Option<String>,
}

impl Entry {
   fn to_json(&self) -> String {
      let mut out = format!(
         "{{\"k\":\"{}\",\"at\":{},\"id\":{},\"ch\":{},\"g\":{},\"a\":{},\"ai\":{},\"old\":{}",
         self.k,
         self.at,
         js(&self.id),
         js(&self.ch),
         js(&self.g),
         js(&self.a),
         js(&self.ai),
         js_opt(self.old.as_deref())
      );
      if let Some(now) = &self.now {
         out.push_str(&format!(",\"now\":{}", js(now)));
      }
      if !self.f.is_empty() {
         out.push_str(&format!(",\"f\":{}", js_list(&self.f)));
      }
      if let Some(av) = &self.av {
         out.push_str(&format!(",\"av\":{}", js(av)));
      }
      if let Some(src) = &self.src {
         out.push_str(&format!(",\"src\":{}", js(src)));
      }
      out.push('}');
      out
   }

   fn from_json(v: &Value) -> Option<Self> {
      let k = text(v, "k")?.chars().next()?;
      if k != 'd' && k != 'e' {
         return None;
      }
      Some(Self {
         k,
         at: v.get("at").and_then(|n| n.number()).map_or(0, |n| n as u64),
         id: id_text(v, "id")?,
         ch: id_text(v, "ch").unwrap_or_default(),
         g: id_text(v, "g").unwrap_or_default(),
         a: text(v, "a").unwrap_or_else(|| "?".to_owned()),
         ai: id_text(v, "ai").unwrap_or_default(),
         av: text(v, "av"),
         old: text(v, "old"),
         now: text(v, "now"),
         f: v.get("f").map(|list| list.items().iter().filter_map(Value::text).collect()).unwrap_or_default(),
         src: text(v, "src"),
      })
   }

   pub fn is_del(&self) -> bool {
      self.k == 'd'
   }

   /// The chat it belongs to: a server, or a DM or group channel.
   pub fn chat(&self) -> String {
      if self.g.is_empty() { format!("c:{}", self.ch) } else { format!("g:{}", self.g) }
   }
}

/// The line under a message: deleted at, and the older texts of an edited one, oldest first.
#[derive(Clone, Default)]
pub struct Mark {
   pub d: Option<u64>,
   pub e: Vec<String>,
}

pub fn text(v: &Value, key: &str) -> Option<String> {
   v.get(key).filter(|x| x.kind() == Kind::Text).and_then(|x| x.text())
}

/// An id written as a string or a number.
pub fn id_text(v: &Value, key: &str) -> Option<String> {
   let x = v.get(key)?;
   match x.kind() {
      Kind::Text => x.text().filter(|s| !s.is_empty()),
      Kind::Number => x.unsigned().map(|n| n.to_string()),
      _ => None,
   }
}

pub fn num(id: &str) -> u64 {
   id.parse().unwrap_or(0)
}

#[derive(Default)]
pub struct Stats {
   pub start:    u64,
   pub create:   u64,
   pub update:   u64,
   pub del:      u64,
   pub logged:   u64,
   pub skipped:  u64,
   pub restored: u64,
}

pub struct Store {
   /// Oldest first.
   pub log:     Vec<Entry>,
   pub marks:   HashMap<String, Mark>,
   /// Deleted messages as Discord's JSON with their channel, to put back into the history after a restart.
   pub ghosts:  HashMap<String, (u64, String)>,
   /// Every message the log says was deleted.
   pub deleted: HashSet<String>,
   pub stats:   Stats,
}

impl Store {
   pub fn load() -> Self {
      let parse = |key: &str| storage::get(key).and_then(|s| Value::parse(&s));
      let log: Vec<Entry> = parse("log")
         .map(|v| v.items().iter().filter_map(Entry::from_json).collect())
         .unwrap_or_default();
      let mut marks = HashMap::new();
      if let Some(v) = parse("marks") {
         for (id, m) in v.entries() {
            let d = m.get("d").and_then(|n| n.number()).map(|n| n as u64);
            let e = m.get("e").map(|l| l.items().iter().filter_map(Value::text).collect()).unwrap_or_default();
            marks.insert(id, Mark { d, e });
         }
      }
      let mut ghosts = HashMap::new();
      if let Some(v) = parse("ghosts") {
         for (id, g) in v.entries() {
            if g.kind() == Kind::Object {
               let ch = id_text(&g, "channel_id").map_or(0, |c| num(&c));
               ghosts.insert(id, (ch, g.to_text()));
            }
         }
      }
      let deleted = log.iter().filter(|e| e.is_del()).map(|e| e.id.clone()).collect();
      Self { log, marks, ghosts, deleted, stats: Stats::default() }
   }

   pub fn is_deleted(&self, id: &str) -> bool {
      self.deleted.contains(id) || self.marks.get(id).is_some_and(|m| m.d.is_some())
   }

   /// Writes everything back, trimmed to its limits (the oldest messages go first).
   pub fn save(&mut self) {
      if self.log.len() > LOG_MAX {
         let cut = self.log.len() - LOG_MAX;
         self.log.drain(..cut);
      }
      trim(&mut self.marks, MARK_MAX);
      trim(&mut self.ghosts, GHOST_MAX);
      let log = format!("[{}]", self.log.iter().map(Entry::to_json).collect::<Vec<_>>().join(","));
      let marks = format!(
         "{{{}}}",
         self
            .marks
            .iter()
            .map(|(id, m)| {
               match m.d {
                  Some(d) => format!("{}:{{\"d\":{d}}}", js(id)),
                  None => format!("{}:{{\"e\":{}}}", js(id), js_list(&m.e)),
               }
            })
            .collect::<Vec<_>>()
            .join(",")
      );
      let ghosts = format!(
         "{{{}}}",
         self.ghosts.iter().map(|(id, (_, g))| format!("{}:{g}", js(id))).collect::<Vec<_>>().join(",")
      );
      let _ = storage::set("log", &log);
      let _ = storage::set("marks", &marks);
      let _ = storage::set("ghosts", &ghosts);
      self.save_stats();
   }

   pub fn save_stats(&self) {
      let s = &self.stats;
      let _ = storage::set(
         "stats",
         &format!(
            "{{\"start\":{},\"version\":{},\"create\":{},\"update\":{},\"del\":{},\"logged\":{},\"skipped\":{},\"restored\":{},\"runtime\":\"wasm\"}}",
            s.start,
            js(crate::VERSION),
            s.create,
            s.update,
            s.del,
            s.logged,
            s.skipped,
            s.restored
         ),
      );
   }

   pub fn clear(&mut self) {
      self.log.clear();
      self.marks.clear();
      self.ghosts.clear();
      self.deleted.clear();
      self.save();
   }
}

fn trim<V>(map: &mut HashMap<String, V>, max: usize) {
   if map.len() <= max {
      return;
   }
   let mut ids: Vec<String> = map.keys().cloned().collect();
   ids.sort_by_key(|id| num(id));
   for id in &ids[..ids.len() - max] {
      map.remove(id);
   }
}
