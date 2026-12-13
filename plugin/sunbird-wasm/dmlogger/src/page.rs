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
/// The chat key that stands for every chat.
const ALL: &str = "*";

#[derive(Clone, Copy, PartialEq, Eq)]
enum Show {
   All,
   Del,
   Ed,
}

enum Act {
   Show(Show),
   /// The segmented All / Deleted / Edited control: its `input` says which.
   Filter,
   Chat(Option<String>),
   More,
   Clear,
}

struct View {
   _page:  Mounted,
   root:   u32,
   search: u32,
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
         "SELECT k, coalesce(json_extract(CAST(v AS TEXT), '$.{pic}'), json_extract(CAST(v AS TEXT), '$.properties.{pic}')), \
          json_extract(CAST(v AS TEXT), '$.global_name'), coalesce(json_extract(CAST(v AS TEXT), '$.name'), \
          json_extract(CAST(v AS TEXT), '$.properties.name')) FROM {table} WHERE k IN ({marks})"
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
      let mut found = lookup("guilds", "icon", guilds.clone()).await;
      // servers the cache has no name for: Discord's list of the account's servers
      if guilds.iter().any(|g| found.get(g).is_none_or(|k| k.name.is_none()))
         && let Ok(r) = crate::sunbird::plugin::discord::get("/users/@me/guilds".to_owned()).await
         && (200..300).contains(&r.status)
         && let Some(list) = crate::sunbird::plugin::json::Value::parse(&r.body)
      {
         for g in list.items() {
            let Some(id) = crate::store::id_text(&g, "id") else { continue };
            let k = found.entry(id).or_default();
            if k.name.is_none() {
               k.name = crate::store::text(&g, "name");
            }
            if k.pic.is_empty() {
               k.pic = crate::store::text(&g, "icon").unwrap_or_default();
            }
         }
      }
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
      return (fill(w.group, "n", &names.iter().take(3).cloned().collect::<Vec<_>>().join(", ")), pic);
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
   let Some(scroll) = node(0, &Component::Scroll(Scroll { max_height: None, columns: 1 })) else { return };
   root.insert(&scroll, None);
   let mut acts = HashMap::new();
   let Some(body) = body(Show::All, None, &query, PAGE, &mut acts) else { return };
   scroll.insert(&body, None);
   match ui::open_page(w.title, &root) {
      Ok(page) => VIEW.set(Some(View {
         _page: page,
         root: root_tag,
         search,
         scroll,
         body,
         show: Show::All,
         chat: None,
         query,
         count: PAGE,
         acts,
      })),
      Err(err) => ui::toast(&format!("DMLogger: {}", err.name())),
   }
}

fn counts_in(app: &crate::App, chat: Option<&str>) -> (usize, usize) {
   let mut d = 0;
   let mut e = 0;
   for x in app.store.log.iter().filter(|x| chat.is_none_or(|c| c == ALL || x.chat() == c)) {
      if x.is_del() { d += 1 } else { e += 1 }
   }
   (d, e)
}

/// "deleted 11 · edited 32".
fn counts_text(d: usize, e: usize, w: &Words) -> String {
   let mut parts = Vec::new();
   if d > 0 {
      parts.push(format!("{} {d}", w.tag_del.to_lowercase()));
   }
   if e > 0 {
      parts.push(format!("{} {e}", w.tag_ed.to_lowercase()));
   }
   parts.join(" · ")
}

/// The chats, newest first: (key, name, picture, deleted, edited).
fn chats(app: &crate::App, w: &Words) -> Vec<(String, String, String, usize, usize)> {
   let mut order: Vec<String> = Vec::new();
   let mut by: HashMap<String, Vec<&Entry>> = HashMap::new();
   for e in app.store.log.iter().rev() {
      let k = e.chat();
      if !by.contains_key(&k) {
         order.push(k.clone());
      }
      by.entry(k).or_default().push(e);
   }
   order
      .into_iter()
      .map(|k| {
         let es = &by[&k];
         let (name, pic) = chat_of(&k, es, app.me, &app.ch_type, w);
         let d = es.iter().filter(|e| e.is_del()).count();
         let n = es.len();
         (k, name, pic, d, n - d)
      })
      .collect()
}

/// The page under the search box: the list of chats, or one chat's (or every chat's) entries.
fn body(show: Show, chat: Option<&str>, query: &str, count: usize, acts: &mut HashMap<u32, Act>) -> Option<Node> {
   APP.with_borrow(|app| {
      let app = app.as_ref()?;
      let w = words(app.lang);
      let t = theme();
      let col = node(0, &Component::Column(stack(Space::Md, Align::Stretch, false)))?;
      let all = chats(app, w);
      let q = query.trim().to_lowercase();

      // the list of chats: avatar, name, counts; a press opens the chat
      if chat.is_none() && q.is_empty() {
         if all.is_empty() {
            add(&col, label(w.empty, TextStyle::Muted, None));
            return Some(col);
         }
         let (d, e) = counts_in(app, None);
         let mut rows = vec![(ALL.to_owned(), w.all_chats.to_owned(), None, d, e)];
         rows.extend(all.iter().map(|(k, n, p, d, e)| (k.clone(), n.clone(), Some(p.clone()), *d, *e)));
         for (k, name, pic, d, e) in rows {
            let row = node(0, &Component::Row(stack(Space::Md, Align::Center, false)))?;
            match pic {
               Some(pic) => add(&row, picture(pic, 32)),
               None => add(&row, node(0, &Component::Icon(Icon::Svg(crate::ICON.to_owned())))),
            }
            let b = tag();
            acts.insert(b, Act::Chat(Some(k)));
            add(&row, button(b, &name, ButtonStyle::Ghost, false, None));
            add(&row, label(&counts_text(d, e, w), TextStyle::Muted, None));
            col.insert(&row, None);
         }
         return Some(col);
      }

      // one chat (or all of them, or the search over all of them)
      let back = tag();
      acts.insert(back, Act::Chat(None));
      add(&col, button(back, &format!("← {}", w.all_chats), ButtonStyle::Secondary, false, None));
      let picked = chat.filter(|c| *c != ALL);
      if let Some((_, name, pic, _, _)) = picked.and_then(|c| all.iter().find(|x| x.0 == c)) {
         let head = node(0, &Component::Row(stack(Space::Md, Align::Center, false)))?;
         add(&head, picture(pic.clone(), 40));
         add(&head, label(name, TextStyle::Heading, None));
         col.insert(&head, None);
      }
      let (d, e) = counts_in(app, picked);
      let pick = |value: &str, text: &str, n: usize| SelectEntry { value: value.to_owned(), label: fill(text, "n", &n.to_string()) };
      let f = tag();
      let select = Select {
         entries:  vec![pick("all", w.all, d + e), pick("d", w.deleted, d), pick("e", w.edited, e)],
         selected: Some(match show { Show::All => "all", Show::Del => "d", Show::Ed => "e" }.to_owned()),
      };
      match Node::create_segmented(f, &select) {
         Ok(seg) => {
            acts.insert(f, Act::Filter);
            col.insert(&seg, None);
         },
         Err(_) => {
            let row = node(0, &Component::Row(stack(Space::Sm, Align::Center, true)))?;
            for (s, text, n) in [(Show::All, w.all, d + e), (Show::Del, w.deleted, d), (Show::Ed, w.edited, e)] {
               let b = tag();
               acts.insert(b, Act::Show(s));
               add(&row, button(b, &fill(text, "n", &n.to_string()), ButtonStyle::Pill, show == s, None));
            }
            col.insert(&row, None);
         },
      }

      let names: HashMap<&str, &str> = all.iter().map(|(k, n, ..)| (k.as_str(), n.as_str())).collect();
      let list: Vec<&Entry> = app
         .store
         .log
         .iter()
         .rev()
         .filter(|e| picked.is_none_or(|c| e.chat() == c))
         .filter(|e| match show {
            Show::All => true,
            Show::Del => e.is_del(),
            Show::Ed => !e.is_del(),
         })
         .filter(|e| {
            q.is_empty()
               || [Some(e.a.as_str()), e.old.as_deref(), e.now.as_deref(), names.get(e.chat().as_str()).copied()]
                  .iter()
                  .flatten()
                  .any(|s| s.to_lowercase().contains(&q))
         })
         .collect();
      if list.is_empty() {
         add(&col, label(w.nothing, TextStyle::Muted, None));
      }
      let mut day = None;
      for e in list.iter().take(count) {
         let local = Local(e.at as i64 + i64::from(host::local_offset(e.at).unwrap_or(0)) * 1000);
         if day != Some(local.day()) {
            day = Some(local.day());
            add(&col, label(&local.day_name(w), TextStyle::Label, None));
         }
         let place = picked.is_none().then(|| names.get(e.chat().as_str()).map(|s| (*s).to_owned())).flatten();
         if let Some(n) = entry(e, local, place, t, w) {
            col.insert(&n, None);
         }
      }
      let foot = node(0, &Component::Row(stack(Space::Sm, Align::Center, true)))?;
      if list.len() > count {
         let b = tag();
         acts.insert(b, Act::More);
         add(&foot, button(b, w.more, ButtonStyle::Secondary, false, None));
      }
      if picked.is_none() && q.is_empty() {
         let b = tag();
         acts.insert(b, Act::Clear);
         add(&foot, button(b, w.clear, ButtonStyle::Danger, false, Some("Trash")));
      }
      col.insert(&foot, None);
      Some(col)
   })
}

/// One delete or edit: the avatar, then the name, badge, time and chat, then the text.
fn entry(e: &Entry, local: Local, place: Option<String>, t: crate::Theme, w: &Words) -> Option<Node> {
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
         match diff(old, &now).filter(|ops| ops.len() <= 24) {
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
      let Some(new) = body(view.show, view.chat.as_deref(), &view.query, view.count, &mut acts) else { return };
      view.scroll.remove(&view.body);
      view.scroll.insert(&new, None);
      view.body = new;
      view.acts = acts;
   });
}

fn set_view(f: impl FnOnce(&mut View)) {
   VIEW.with_borrow_mut(|v| {
      if let Some(v) = v.as_mut() {
         f(v);
      }
   });
   redraw();
}

pub async fn event(tag: u32, event: Event) {
   if matches!(event, Event::Dismissed) && preview_closed(tag) {
      return;
   }
   let (root, search, is_filter) = VIEW.with_borrow(|v| {
      v.as_ref().map_or((0, 0, false), |v| (v.root, v.search, matches!(v.acts.get(&tag), Some(Act::Filter))))
   });
   match event {
      Event::Dismissed if tag == root => VIEW.set(None),
      Event::Input(text) | Event::Submit(text) if tag == search => set_view(|v| {
         v.query = text;
         v.count = PAGE;
      }),
      Event::Input(value) if is_filter => set_view(|v| {
         v.show = match value.as_str() {
            "d" => Show::Del,
            "e" => Show::Ed,
            _ => Show::All,
         };
         v.count = PAGE;
      }),
      Event::Press => {
         let act = VIEW.with_borrow_mut(|v| v.as_mut().and_then(|v| v.acts.remove(&tag)));
         match act {
            Some(Act::Show(s)) => set_view(|v| {
               v.show = s;
               v.count = PAGE;
            }),
            Some(Act::Chat(c)) => set_view(|v| {
               v.chat = c;
               v.show = Show::All;
               v.count = PAGE;
            }),
            Some(Act::More) => set_view(|v| v.count += PAGE),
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
            Some(Act::Filter) | None => {},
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
   let w = words(lang);
   let t = theme();
   let (del, ed, ins, lab) = (rgb(t.del), rgb(t.ed), rgb(t.ins), rgb(t.label));
   let _ = ins;
   let edit = crate::opt_text("editLayout", "below");
   let gone = crate::opt_text("deletedLayout", "badge");
   let (b1, b2) = w.pv_edit.split_once("{t}").unwrap_or((w.pv_edit, ""));
   let (b1, b2) = (b1.trim(), b2.trim());
   let col = node(0, &Component::Column(stack(Space::Lg, Align::Stretch, false)))?;

   // an edited message
   let head = crate::text::label(lang, 1, 1);
   let [edit_n, _, before, after] = crate::text::edit_words(lang);
   let mut parts = Vec::new();
   if edit == "inline" {
      parts.push(words_row(&[(b1, None), ("8", Some(del)), ("9", Some(ins)), (b2, None)])?);
      parts.push(label(&head, TextStyle::Body, Some(ed))?);
   } else {
      parts.push(words_row(&[(b1, None), ("9", None), (b2, None), (w.pv_edited, None)])?);
      match edit.as_str() {
         "compact" => parts.push(label(&head, TextStyle::Body, Some(ed))?),
         "minimal" => {
            parts.push(label(&head, TextStyle::Body, Some(ed))?);
            parts.push(label(&format!("{b1} 8 {b2}"), TextStyle::Body, Some(lab))?);
         },
         _ => {
            add(&col, None);
            parts.push(label(&head, TextStyle::Body, Some(ed))?);
            parts.push(label(&format!("{} · 13.12, 21:16", fill(edit_n, "n", "1").to_uppercase()), TextStyle::Body, Some(lab))?);
            // as in the chat: the text in its own color, the change in a box
            for (word, change) in [(before, "8"), (after, "9")] {
               let row = words_row(&[(&word.to_uppercase(), Some(lab)), (b1, None)])?;
               add(&row, Node::create_badge(0, &Badge { text: change.to_owned(), color: Some(0x1e_1f22) }).ok());
               add(&row, label(b2, TextStyle::Body, None));
               parts.push(row);
            }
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
   let shown = if gone == "strike" { format!("~~{}~~", w.pv_del) } else { w.pv_del.to_owned() };
   let parts = vec![label(&shown, TextStyle::Body, text_color)?, label(&crate::text::label(lang, 0, 0), TextStyle::Body, Some(line_color))?];
   add(&col, fake_message("sam", "21:17", text_color, parts));

   add(&col, node(0, &Component::Divider));
   add(&col, label(if crate::opt_bool("keep", true) { w.pv_keep_on } else { w.pv_keep_off }, TextStyle::Muted, None));
   add(&col, label(w.pv_note, TextStyle::Muted, None));
   Some(col)
}

pub fn preview() {
   PREVIEW.set(None);
   let lang = with(|app| app.lang).unwrap_or("en");
   let root_tag = tag();
   let Some(root) = node(root_tag, &Component::Column(stack(Space::Md, Align::Stretch, false))) else { return };
   let w = words(lang);
   add(&root, label(w.pv_intro, TextStyle::Muted, None));
   let Some(box_) = node(0, &Component::Column(stack(Space::Md, Align::Stretch, false))) else { return };
   root.insert(&box_, None);
   let Some(body) = preview_body() else { return };
   box_.insert(&body, None);
   match ui::open_page(w.pv_title, &root) {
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
