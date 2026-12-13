//! The log as a page of Discord's own parts, close to the Vencord plugin's panel: the chats as chips with
//! avatars, filters with counts, a search box, and the entries by day, each with the author's avatar, a colored
//! DELETED / EDITED badge and, for an edit, the old text with the removed words in red over the new one with the
//! added words in green.

use std::{
   cell::{
      Cell as Counter,
      RefCell,
   },
   collections::HashMap,
};

use crate::{
   APP,
   avatar_url,
   exports::sunbird::plugin::ui_handler::Event,
   store::{
      Entry,
      num,
   },
   sunbird::plugin::{
      host,
      stores::{
         Cell,
         sql,
      },
      types::Icon,
      ui::{
         self,
         Align,
         Badge,
         Button,
         ButtonStyle,
         Choice,
         Component,
         Image,
         Input,
         InputStyle,
         Mounted,
         Node,
         Scroll,
         Select,
         SelectEntry,
         Space,
         Stack,
         Text,
         TextStyle,
      },
   },
   text::{
      Local,
      Op,
      Words,
      diff,
      fill,
      strip_handle,
      words,
   },
   theme,
   with,
};

const PAGE: usize = 20;
/// Chips for this many chats, the most recent first.
const CHATS: usize = 12;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Show {
   All,
   Del,
   Ed,
}

enum Act {
   Show(Show),
   Chat(Option<String>),
   More,
   Clear,
   Copy(String),
}

struct View {
   _page:  Mounted,
   root:   u32,
   search: u32,
   /// The segmented control of All / Deleted / Edited, where the build has one.
   filter: Option<u32>,
   scroll: Node,
   body:   Node,
   show:   Show,
   chat:   Option<String>,
   query:  String,
   count:  usize,
   acts:   HashMap<u32, Act>,
}

/// What Phoenix's cache says about a user or a server: avatar or icon hash ("" none) and name.
#[derive(Clone, Default)]
struct Known {
   pic:  String,
   name: Option<String>,
}

thread_local! {
   static VIEW: RefCell<Option<View>> = const { RefCell::new(None) };
   static NEXT: Counter<u32> = const { Counter::new(1000) };
   static USERS: RefCell<HashMap<String, Known>> = RefCell::new(HashMap::new());
   static GUILDS: RefCell<HashMap<String, Known>> = RefCell::new(HashMap::new());
}

fn tag() -> u32 {
   NEXT.with(|n| {
      let t = n.get();
      n.set(t + 1);
      t
   })
}

fn rgb(argb: u32) -> u32 {
   argb & 0x00ff_ffff
}

fn node(t: u32, c: &Component) -> Option<Node> {
   Node::create(t, c).ok()
}

fn stack(gap: Space, align: Align, wrap: bool) -> Stack {
   Stack { gap, align, wrap }
}

fn label(value: &str, style: TextStyle, color: Option<u32>) -> Option<Node> {
   node(0, &Component::Text(Text { value: value.to_owned(), style, color }))
}

fn button(t: u32, text: &str, style: ButtonStyle, active: bool, icon: Option<&str>) -> Option<Node> {
   node(
      t,
      &Component::Button(Button {
         label: text.to_owned(),
         icon: icon.map(|i| Icon::Mana(i.to_owned())),
         style,
         active,
         disabled: false,
      }),
   )
}

fn picture(url: String, size: u32) -> Option<Node> {
   node(0, &Component::Image(Image { url, width: size, height: size }))
}

fn add(parent: &Node, child: Option<Node>) {
   if let Some(child) = child {
      parent.insert(&child, None);
   }
}

// ---- who and where: names, avatars and server icons from Phoenix's cache ----

fn key20(id: &str) -> String {
   format!("{:020}", num(id))
}

/// Asks Phoenix's cache about `ids` in `table` ("users" or "guilds"), `pic` being the avatar or icon field.
async fn lookup(table: &str, pic: &str, ids: Vec<String>) -> HashMap<String, Known> {
   let mut out = HashMap::new();
   for chunk in ids.chunks(200) {
      let marks = vec!["?"; chunk.len()].join(",");
      let query = format!(
         "SELECT k, json_extract(CAST(v AS TEXT), '$.{pic}'), json_extract(CAST(v AS TEXT), '$.global_name'), \
          json_extract(CAST(v AS TEXT), '$.name') FROM {table} WHERE k IN ({marks})"
      );
      let Ok(rows) = sql(query, chunk.iter().map(|id| key20(id)).collect()).await else { continue };
      for row in rows.rows {
         let cell = |c: Option<&Cell>| match c {
            Some(Cell::Text(t)) => Some(t.clone()),
            _ => None,
         };
         let Some(k) = cell(row.first()) else { continue };
         let id = k.trim_start_matches('0').to_owned();
         out.insert(id, Known { pic: cell(row.get(1)).unwrap_or_default(), name: cell(row.get(2)).or(cell(row.get(3))) });
      }
   }
   out
}

/// Fills in the avatars the log lacks (entries from the Vencord plugin, or from before the author was seen) and
/// the servers' names and icons, once per id.
async fn learn_people() {
   let (users, guilds) = with(|app| {
      let mut users: Vec<String> = Vec::new();
      let mut guilds: Vec<String> = Vec::new();
      USERS.with_borrow(|known| {
         for e in &app.store.log {
            if e.av.is_none() && !e.ai.is_empty() && !known.contains_key(&e.ai) && !users.contains(&e.ai) {
               users.push(e.ai.clone());
            }
         }
      });
      GUILDS.with_borrow(|known| {
         for e in &app.store.log {
            if !e.g.is_empty() && !known.contains_key(&e.g) && !guilds.contains(&e.g) {
               guilds.push(e.g.clone());
            }
         }
      });
      (users, guilds)
   })
   .unwrap_or_default();
   if !users.is_empty() {
      let found = lookup("users", "avatar", users.clone()).await;
      USERS.with_borrow_mut(|known| {
         for id in users {
            known.insert(id.clone(), found.get(&id).cloned().unwrap_or_default());
         }
      });
      // what was found goes into the log, so it is known next time
      with(|app| {
         let mut changed = false;
         USERS.with_borrow(|known| {
            for e in app.store.log.iter_mut().filter(|e| e.av.is_none()) {
               if let Some(k) = known.get(&e.ai).filter(|k| !k.pic.is_empty()) {
                  e.av = Some(k.pic.clone());
                  changed = true;
               }
            }
         });
         if changed {
            app.store.save();
         }
      });
   }
   if !guilds.is_empty() {
      let found = lookup("guilds", "icon", guilds.clone()).await;
      GUILDS.with_borrow_mut(|known| {
         for id in guilds {
            known.insert(id.clone(), found.get(&id).cloned().unwrap_or_default());
         }
      });
   }
}

fn avatar_of(e: &Entry) -> String {
   let known = USERS.with_borrow(|k| k.get(&e.ai).map(|k| k.pic.clone()));
   avatar_url(&e.ai, e.av.as_deref().or(known.as_deref()))
}

/// A chat's name and picture: the other person of a DM, the people of a group, or the server.
fn chat_of(key: &str, entries: &[&Entry], me: Option<u64>, groups: &HashMap<u64, u8>, w: &Words) -> (String, String) {
   if let Some(g) = key.strip_prefix("g:") {
      let known = GUILDS.with_borrow(|k| k.get(g).cloned()).unwrap_or_default();
      let name = known.name.unwrap_or_else(|| format!("{} …{}", w.server, &g[g.len().saturating_sub(4)..]));
      let pic = if known.pic.is_empty() {
         avatar_url("0", None)
      } else {
         format!("https://cdn.discordapp.com/icons/{g}/{}.png?size=64", known.pic)
      };
      return (name, pic);
   }
   let others: Vec<&&Entry> = entries.iter().filter(|e| me.is_none_or(|m| num(&e.ai) != m) && e.a != "?").collect();
   let mut names: Vec<String> = Vec::new();
   for e in &others {
      let n = strip_handle(&e.a).to_owned();
      if !names.contains(&n) {
         names.push(n);
      }
   }
   let first = others.first().map(|e| **e).or(entries.first().copied());
   let pic = first.map_or_else(|| avatar_url("0", None), avatar_of);
   let channel = key.strip_prefix("c:").map_or(0, num);
   if groups.get(&channel) == Some(&3) || names.len() > 1 {
      return (format!("{}: {}", w.group, names.iter().take(3).cloned().collect::<Vec<_>>().join(", ")), pic);
   }
   let name = names.into_iter().next().or_else(|| entries.first().map(|e| strip_handle(&e.a).to_owned()));
   (name.unwrap_or_else(|| "?".to_owned()), pic)
}

// ---- the page ----

pub async fn open(query: String) {
   learn_people().await;
   VIEW.set(None); // an open log closes, the new one takes its place
   let w = words(with(|app| app.lang).unwrap_or("en"));
   let root_tag = tag();
   let search = tag();
   let Some(root) = node(root_tag, &Component::Column(stack(Space::Md, Align::Stretch, false))) else { return };
   let total = with(|app| app.store.log.len()).unwrap_or(0);
   add(&root, label(&fill(w.head, "n", &total.to_string()), TextStyle::Muted, None));
   add(
      &root,
      node(
         search,
         &Component::Input(Input {
            initial:     query.clone(),
            placeholder: w.search.to_owned(),
            style:       InputStyle::Search,
            multiline:   false,
         }),
      ),
   );
   let filter_tag = tag();
   let filter = Node::create_segmented(filter_tag, &filters(Show::All, w)).ok();
   let has_filter = filter.is_some();
   add(&root, filter);
   let Some(scroll) = node(0, &Component::Scroll(Scroll { max_height: None, columns: 1 })) else { return };
   root.insert(&scroll, None);
   let mut view_acts = HashMap::new();
   let Some(body) = body(Show::All, None, &query, PAGE, !has_filter, &mut view_acts) else { return };
   scroll.insert(&body, None);
   match ui::open_page(w.title, &root) {
      Ok(page) => VIEW.set(Some(View {
         _page: page,
         root: root_tag,
         search,
         filter: has_filter.then_some(filter_tag),
         scroll,
         body,
         show: Show::All,
         chat: None,
         query,
         count: PAGE,
         acts: view_acts,
      })),
      Err(err) => ui::toast(&format!("DMLogger: {}", err.name())),
   }
}

/// The counts on the filters, over the chat picked.
fn counts_in(app: &crate::App, chat: Option<&str>) -> (usize, usize) {
   let mut d = 0;
   let mut e = 0;
   for x in app.store.log.iter().filter(|x| chat.is_none_or(|c| x.chat() == c)) {
      if x.is_del() { d += 1 } else { e += 1 }
   }
   (d, e)
}

fn counts(chat: Option<&str>) -> (usize, usize) {
   with(|app| counts_in(app, chat)).unwrap_or_default()
}

fn filters(show: Show, w: &Words) -> Select {
   let (d, e) = counts(None);
   let entry = |value: &str, text: &str, n: usize| SelectEntry { value: value.to_owned(), label: fill(text, "n", &n.to_string()) };
   Select {
      entries:  vec![entry("all", w.all, d + e), entry("d", w.deleted, d), entry("e", w.edited, e)],
      selected: Some(match show {
         Show::All => "all",
         Show::Del => "d",
         Show::Ed => "e",
      }
      .to_owned()),
   }
}

fn body(show: Show, chat: Option<&str>, query: &str, count: usize, filter_buttons: bool, acts: &mut HashMap<u32, Act>) -> Option<Node> {
   APP.with_borrow(|app| {
      let app = app.as_ref()?;
      let w = words(app.lang);
      let t = theme();
      let col = node(0, &Component::Column(stack(Space::Md, Align::Stretch, false)))?;

      // the filters as buttons, where there is no segmented control
      if filter_buttons {
         let (d, e) = counts_in(app, chat);
         let row = node(0, &Component::Row(stack(Space::Sm, Align::Center, true)))?;
         for (s, text, n) in [(Show::All, w.all, d + e), (Show::Del, w.deleted, d), (Show::Ed, w.edited, e)] {
            let b = tag();
            acts.insert(b, Act::Show(s));
            add(&row, button(b, &fill(text, "n", &n.to_string()), ButtonStyle::Pill, show == s, None));
         }
         col.insert(&row, None);
      }

      // the chats, newest first, each with its picture and counts
      let newest: Vec<&Entry> = app.store.log.iter().rev().collect();
      let mut order: Vec<String> = Vec::new();
      let mut by: HashMap<String, Vec<&Entry>> = HashMap::new();
      for e in &newest {
         let k = e.chat();
         if !by.contains_key(&k) {
            order.push(k.clone());
         }
         by.entry(k).or_default().push(e);
      }
      let mut names: HashMap<String, String> = HashMap::new();
      if !newest.is_empty() {
         let chips = node(0, &Component::Row(stack(Space::Sm, Align::Center, true)))?;
         let all = tag();
         acts.insert(all, Act::Chat(None));
         add(&chips, button(all, w.all_chats, ButtonStyle::Pill, chat.is_none(), None));
         for k in order.iter() {
            let es = &by[k];
            let (name, pic) = chat_of(k, es, app.me, &app.ch_type, w);
            names.insert(k.clone(), name.clone());
            if names.len() > CHATS && chat != Some(k.as_str()) {
               continue;
            }
            let d = es.iter().filter(|e| e.is_del()).count();
            let ed = es.len() - d;
            let mut text = name;
            if d > 0 {
               text.push_str(&format!(" · {} {d}", w.tag_del.to_lowercase()));
            }
            if ed > 0 {
               text.push_str(&format!(" · {} {ed}", w.tag_ed.to_lowercase()));
            }
            let chip = node(0, &Component::Row(stack(Space::Xs, Align::Center, false)))?;
            add(&chip, picture(pic, 20));
            let b = tag();
            acts.insert(b, Act::Chat(Some(k.clone())));
            add(&chip, button(b, &text, ButtonStyle::Pill, chat == Some(k.as_str()), None));
            chips.insert(&chip, None);
         }
         col.insert(&chips, None);
         add(&col, node(0, &Component::Divider));
      }

      // the entries
      let q = query.trim().to_lowercase();
      let list: Vec<&Entry> = newest
         .iter()
         .copied()
         .filter(|e| chat.is_none_or(|c| e.chat() == c))
         .filter(|e| match show {
            Show::All => true,
            Show::Del => e.is_del(),
            Show::Ed => !e.is_del(),
         })
         .filter(|e| {
            q.is_empty()
               || [Some(e.a.as_str()), e.old.as_deref(), e.now.as_deref()]
                  .iter()
                  .flatten()
                  .any(|s| s.to_lowercase().contains(&q))
         })
         .collect();
      if list.is_empty() {
         add(&col, label(if app.store.log.is_empty() { w.empty } else { w.nothing }, TextStyle::Muted, None));
      }
      let mut day = None;
      for e in list.iter().take(count) {
         let local = Local(e.at as i64 + i64::from(host::local_offset(e.at).unwrap_or(0)) * 1000);
         if day != Some(local.day()) {
            day = Some(local.day());
            add(&col, label(&local.day_name(w), TextStyle::Label, None));
         }
         let place = chat.is_none().then(|| names.get(&e.chat()).cloned()).flatten();
         if let Some(n) = entry(e, local, place, t, w, acts) {
            col.insert(&n, None);
         }
      }

      let foot = node(0, &Component::Row(stack(Space::Sm, Align::Center, true)))?;
      if list.len() > count {
         let b = tag();
         acts.insert(b, Act::More);
         add(&foot, button(b, w.more, ButtonStyle::Secondary, false, None));
      }
      if !app.store.log.is_empty() {
         let b = tag();
         acts.insert(b, Act::Clear);
         add(&foot, button(b, w.clear, ButtonStyle::Danger, false, Some("Trash")));
      }
      col.insert(&foot, None);
      Some(col)
   })
}

/// One delete or edit: the avatar, then the name, badge, time and chat, then the text.
fn entry(e: &Entry, local: Local, place: Option<String>, t: crate::Theme, w: &Words, acts: &mut HashMap<u32, Act>) -> Option<Node> {
   let row = node(0, &Component::Row(stack(Space::Md, Align::Start, false)))?;
   add(&row, picture(avatar_of(e), 40));
   let col = node(0, &Component::Column(stack(Space::Xs, Align::Stretch, false)))?;
   let head = node(0, &Component::Row(stack(Space::Sm, Align::Center, true)))?;
   add(&head, label(strip_handle(&e.a), TextStyle::Body, None));
   let (tag_text, color) = if e.is_del() { (w.tag_del, t.del) } else { (w.tag_ed, t.ed) };
   add(&head, Node::create_badge(0, &Badge { text: tag_text.to_owned(), color: Some(rgb(color)) }).ok());
   add(&head, label(&local.hhmm(), TextStyle::Muted, None));
   if let Some(place) = place {
      add(&head, label(&fill(w.in_chat, "x", &place), TextStyle::Muted, None));
   }
   let copy = tag();
   acts.insert(copy, Act::Copy(if e.is_del() { e.old.clone() } else { e.now.clone() }.unwrap_or_default()));
   add(&head, button(copy, w.copy, ButtonStyle::Icon, false, Some("Copy")));
   col.insert(&head, None);

   match (&e.old, e.is_del()) {
      (None, _) => add(&col, label(w.unknown, TextStyle::Muted, None)),
      (Some(old), true) => {
         if !old.is_empty() {
            add(&col, label(old, TextStyle::Body, None));
         }
      },
      (Some(old), false) => {
         let now = e.now.clone().unwrap_or_default();
         let ops = diff(old, &now).filter(|ops| ops.len() <= 24);
         match ops {
            Some(ops) => {
               add(&col, side(&ops, Op::Del, "−", rgb(t.del), rgb(t.label)));
               add(&col, side(&ops, Op::Add, "+", rgb(t.ins), 0));
            },
            None => {
               add(&col, label(&format!("− {old}"), TextStyle::Body, Some(rgb(t.del))));
               add(&col, label(&format!("+ {now}"), TextStyle::Body, Some(rgb(t.ins))));
            },
         }
      },
   }
   if !e.f.is_empty() {
      add(&col, label(&fill(w.attach, "x", &e.f.join(", ")), TextStyle::Muted, None));
   }
   row.insert(&col, None);
   Some(row)
}

/// One side of an edit: the old text with what was removed in `color`, or the new one with what was added.
fn side(ops: &[(Op, String)], keep: Op, sign: &str, color: u32, same: u32) -> Option<Node> {
   let row = node(0, &Component::Row(stack(Space::Xs, Align::Center, true)))?;
   add(&row, label(sign, TextStyle::Body, Some(color)));
   for (op, text) in ops {
      if *op != Op::Same && *op != keep {
         continue;
      }
      let text = text.trim();
      if text.is_empty() {
         continue;
      }
      let c = if *op == keep { Some(color) } else if same == 0 { None } else { Some(same) };
      add(&row, label(text, TextStyle::Body, c));
   }
   Some(row)
}

/// Draws the page's list again after a filter, chat, search or the log changed.
fn redraw() {
   VIEW.with_borrow_mut(|view| {
      let Some(view) = view.as_mut() else { return };
      let mut acts = HashMap::new();
      let Some(new) = body(view.show, view.chat.as_deref(), &view.query, view.count, view.filter.is_none(), &mut acts) else {
         return;
      };
      view.scroll.remove(&view.body);
      view.scroll.insert(&new, None);
      view.body = new;
      view.acts = acts;
   });
}

pub async fn event(tag: u32, event: Event) {
   if matches!(event, Event::Dismissed) && preview_closed(tag) {
      return;
   }
   let (root, search, filter) = VIEW.with_borrow(|v| v.as_ref().map_or((0, 0, None), |v| (v.root, v.search, v.filter)));
   match event {
      Event::Dismissed if tag == root => VIEW.set(None),
      Event::Input(text) | Event::Submit(text) if tag == search => {
         VIEW.with_borrow_mut(|v| {
            if let Some(v) = v.as_mut() {
               v.query = text;
               v.count = PAGE;
            }
         });
         redraw();
      },
      Event::Input(value) if Some(tag) == filter => {
         let show = match value.as_str() {
            "d" => Show::Del,
            "e" => Show::Ed,
            _ => Show::All,
         };
         VIEW.with_borrow_mut(|v| {
            if let Some(v) = v.as_mut() {
               v.show = show;
               v.count = PAGE;
            }
         });
         redraw();
      },
      Event::Press => {
         let act = VIEW.with_borrow_mut(|v| v.as_mut().and_then(|v| v.acts.remove(&tag)));
         match act {
            Some(Act::Show(s)) => {
               VIEW.with_borrow_mut(|v| {
                  if let Some(v) = v.as_mut() {
                     v.show = s;
                     v.count = PAGE;
                  }
               });
               redraw();
            },
            Some(Act::Chat(c)) => {
               VIEW.with_borrow_mut(|v| {
                  if let Some(v) = v.as_mut() {
                     v.chat = c;
                     v.count = PAGE;
                  }
               });
               redraw();
            },
            Some(Act::More) => {
               VIEW.with_borrow_mut(|v| {
                  if let Some(v) = v.as_mut() {
                     v.count += PAGE;
                  }
               });
               redraw();
            },
            Some(Act::Copy(text)) => {
               ui::copy(&text);
               ui::toast(words(with(|app| app.lang).unwrap_or("en")).copied);
               redraw(); // the pressed button's action was taken out of the list; this puts it back
            },
            Some(Act::Clear) => {
               let w = words(with(|app| app.lang).unwrap_or("en"));
               let picked = ui::choose(
                  Some(w.clear.to_owned()),
                  Some(w.clear_q.to_owned()),
                  vec![
                     Choice { label: w.clear.to_owned(), icon: None, danger: true },
                     Choice { label: w.cancel.to_owned(), icon: None, danger: false },
                  ],
               )
               .await;
               if picked == Some(0) {
                  with(|app| app.store.clear());
                  crate::redraw_all();
                  ui::toast(w.cleared);
               }
               redraw();
            },
            None => {},
         }
      },
      _ => {},
   }
}

// ---- the look preview, from the settings page ----

struct Preview {
   _page: Mounted,
   root:  u32,
   box_:  Node,
   body:  Node,
}

thread_local! {
   static PREVIEW: RefCell<Option<Preview>> = const { RefCell::new(None) };
}

/// A made-up message as Phoenix lays one out: avatar, name and time, then its parts.
fn fake_message(name: &str, time: &str, color: Option<u32>, parts: Vec<Node>) -> Option<Node> {
   let row = node(0, &Component::Row(stack(Space::Md, Align::Start, false)))?;
   add(&row, picture(avatar_url("0", None), 40));
   let col = node(0, &Component::Column(stack(Space::Xs, Align::Stretch, false)))?;
   let head = node(0, &Component::Row(stack(Space::Sm, Align::Center, false)))?;
   add(&head, label(name, TextStyle::Body, color));
   add(&head, label(time, TextStyle::Muted, None));
   col.insert(&head, None);
   for p in parts {
      col.insert(&p, None);
   }
   row.insert(&col, None);
   Some(row)
}

/// Words in a row, each with its own color.
fn words_row(parts: &[(&str, Option<u32>)]) -> Option<Node> {
   let row = node(0, &Component::Row(stack(Space::Xs, Align::Center, true)))?;
   for (text, color) in parts {
      add(&row, label(text, TextStyle::Body, *color));
   }
   Some(row)
}

fn preview_body() -> Option<Node> {
   let lang = with(|app| app.lang).unwrap_or("en");
   let pl = lang == "pl";
   let t = theme();
   let (del, ed, ins, lab) = (rgb(t.del), rgb(t.ed), rgb(t.ins), rgb(t.label));
   let edit = crate::opt_text("editLayout", "below");
   let gone = crate::opt_text("deletedLayout", "badge");
   let (b1, b2, m3) = if pl {
      ("jasne, o", "na dworcu 🚉", "tylko nikomu nie mów o niespodziance 🤫")
   } else {
      ("yeah, at", "at the station 🚉", "don't tell anyone about the surprise 🤫")
   };
   let col = node(0, &Component::Column(stack(Space::Lg, Align::Stretch, false)))?;

   // an edited message
   let head = crate::text::label(lang, 1, 1);
   let [edit_n, _, before, after] = crate::text::edit_words(lang);
   let mut parts = Vec::new();
   if edit == "inline" {
      parts.push(words_row(&[(b1, None), ("8", Some(del)), ("9", Some(ins)), (b2, None)])?);
      parts.push(label(&head, TextStyle::Muted, Some(ed))?);
   } else {
      parts.push(words_row(&[(b1, None), ("9", None), (b2, None), (if pl { "(edytowano)" } else { "(edited)" }, None)])?);
      match edit.as_str() {
         "compact" => parts.push(label(&head, TextStyle::Body, Some(ed))?),
         "minimal" => parts.push(label(&format!("{b1} 8 {b2}"), TextStyle::Body, Some(lab))?),
         _ => {
            let bx = node(0, &Component::Column(stack(Space::Xs, Align::Stretch, false)))?;
            add(&bx, label(&head, TextStyle::Body, Some(ed)));
            add(&bx, label(&format!("{} · 13.12, 21:16", fill(edit_n, "n", "1").to_uppercase()), TextStyle::Muted, Some(lab)));
            add(&bx, words_row(&[(&before.to_uppercase(), Some(lab)), (b1, None), ("8", Some(del)), (b2, None)]));
            add(&bx, words_row(&[(&after.to_uppercase(), Some(lab)), (b1, None), ("9", Some(ins)), (b2, None)]));
            parts.push(bx);
         },
      }
   }
   add(&col, fake_message("sam", "21:15", None, parts));

   // a deleted message
   let (text_color, line_color) = match gone.as_str() {
      "tint" => (Some(del), del),
      "faded" => (Some(rgb(crate::FADED)), rgb(crate::FADED)),
      "strike" => (Some(rgb(crate::FADED)), del),
      _ => (None, del),
   };
   let shown = if gone == "strike" { format!("~~{m3}~~") } else { m3.to_owned() };
   let parts = vec![label(&shown, TextStyle::Body, text_color)?, label(&crate::text::label(lang, 0, 0), TextStyle::Body, Some(line_color))?];
   add(&col, fake_message("sam", "21:17", text_color, parts));

   add(&col, node(0, &Component::Divider));
   let keep = crate::opt_bool("keep", true);
   let note = match (pl, keep) {
      (true, true) => "Usunięte wiadomości zostają na czacie, także po restarcie Discorda.",
      (true, false) => "Usunięte wiadomości znikają z czatu jak zwykle – zostają tylko w logu.",
      (false, true) => "Deleted messages stay in the chat, also after Discord restarts.",
      (false, false) => "Deleted messages leave the chat as usual – only the log keeps them.",
   };
   add(&col, label(note, TextStyle::Muted, None));
   add(
      &col,
      label(
         if pl {
            "Na czacie ramka edycji to kolorowy blok w kolorach motywu. Phoenix nie daje wtyczkom animacji ani własnych ramek, więc wygląd jest najbliższy Vencordowi, jaki się da."
         } else {
            "In the chat the edit box is a colored block in the theme's colors. Phoenix gives plugins no animations or boxes of their own, so this is as close to Vencord as it gets."
         },
         TextStyle::Muted,
         None,
      ),
   );
   Some(col)
}

pub fn preview() {
   PREVIEW.set(None);
   let lang = with(|app| app.lang).unwrap_or("en");
   let root_tag = tag();
   let Some(root) = node(root_tag, &Component::Column(stack(Space::Md, Align::Stretch, false))) else { return };
   add(
      &root,
      label(
         if lang == "pl" {
            "Tak wyglądają wiadomości przy Twoich ustawieniach. Zmień motyw albo styl w ustawieniach DMLoggera – podgląd odświeży się sam."
         } else {
            "This is how messages look with your settings. Change the theme or a style in DMLogger's settings – the preview follows."
         },
         TextStyle::Muted,
         None,
      ),
   );
   let Some(box_) = node(0, &Component::Column(stack(Space::Md, Align::Stretch, false))) else { return };
   root.insert(&box_, None);
   let Some(body) = preview_body() else { return };
   box_.insert(&body, None);
   let title = if lang == "pl" { "DMLogger – podgląd" } else { "DMLogger – preview" };
   match ui::open_page(title, &root) {
      Ok(page) => PREVIEW.set(Some(Preview { _page: page, root: root_tag, box_, body })),
      Err(err) => ui::toast(&format!("DMLogger: {}", err.name())),
   }
}

/// Draws the preview again after a setting changed, if it is open.
pub fn preview_changed() {
   PREVIEW.with_borrow_mut(|p| {
      let Some(p) = p.as_mut() else { return };
      let Some(new) = preview_body() else { return };
      p.box_.remove(&p.body);
      p.box_.insert(&new, None);
      p.body = new;
   });
}

pub fn preview_closed(tag: u32) -> bool {
   let open = PREVIEW.with_borrow(|p| p.as_ref().is_some_and(|p| p.root == tag));
   if open {
      PREVIEW.set(None);
   }
   open
}
