package main

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// DMLogger for Discord Phoenix, through Sunbird (https://github.com/sunbird-tools/sunbird).
//
// Phoenix is Discord's new app rebuilt in Rust: no Electron, so no Vencord. Sunbird loads plugins into it.
// Sunbird keeps its things in its "home": %LOCALAPPDATA%\DiscordPhoenix\sunbird (Sunbird 0.8, and Phoenix
// from Sunbird's mirror), or for the Phoenix inside the regular Discord install <Discord install>\phoenix\sunbird
// (Sunbird 0.8.2), <Discord install>-PhoenixData\sunbird with newer Discord builds (Sunbird 0.8.5). In the home:
//   plugins\<name>.wasm     the plugins it starts with Discord (or <name>.js; a .wasm wins over a .js)
//   repos.json              plugin repositories added beside Sunbird's own catalog
//   plugin-sources.json     which repository each plugin came from, so its updates come from there
// The installer puts plugins\dmlogger.wasm into every home it finds (taking away the dmlogger.js of DMLogger
// 1.5 and older) and adds this project's GitHub releases as a repository, so Sunbird updates DMLogger by itself
// whenever a new release is out. The plugin is built from plugin/sunbird-wasm by the release workflow.

//go:embed sunbird
var sunbirdFS embed.FS

const sunbirdPlugin = "dmlogger"

// sunbirdIndex: the plugin list this project's latest release carries (external.json), Sunbird's address for it.
const sunbirdIndex = "https://github.com/" + repo + "/releases/latest/download/external.json"

var (
	reHeaderVer   = regexp.MustCompile(`(?m)^// @version[ \t]+([0-9.]+)`)
	reManifestVer = regexp.MustCompile(`"version":"([0-9.]+)"`) // in the wasm's sunbird:manifest section
)

// sunbirdSource: the Phoenix plugin this installer carries, a Sunbird wasm component (its version is built in).
func sunbirdSource() ([]byte, error) {
	return sunbirdFS.ReadFile("sunbird/" + sunbirdPlugin + ".wasm")
}

// installedSunbird: the version of DMLogger in home's plugins folder ("" none, "?" unreadable).
func installedSunbird(home string) string {
	if b, err := os.ReadFile(filepath.Join(home, "plugins", sunbirdPlugin+".wasm")); err == nil {
		if m := reManifestVer.FindSubmatch(b); m != nil {
			return string(m[1])
		}
		return "?"
	}
	if b, err := os.ReadFile(filepath.Join(home, "plugins", sunbirdPlugin+".js")); err == nil {
		if m := reHeaderVer.FindSubmatch(b); m != nil {
			return string(m[1])
		}
		return "?"
	}
	return ""
}

type sunbirdInfo struct {
	Launcher  bool     `json:"launcher"`  // Sunbird is installed (%LOCALAPPDATA%\Sunbird\sunbird.exe)
	Phoenix   bool     `json:"phoenix"`   // a Discord Phoenix install was found
	Homes     []string `json:"homes"`     // Sunbird homes DMLogger goes into
	Installed string   `json:"installed"` // version of DMLogger already in Sunbird, if any
}

func sunbirdExe() string {
	return filepath.Join(os.Getenv("LOCALAPPDATA"), "Sunbird", "sunbird.exe")
}

// phoenixInstalls: Phoenix from Sunbird's mirror (DiscordPhoenix\app) and the phoenix-<version> folders of the
// regular Discord installs, where Discord's own early access puts it.
func phoenixInstalls() []string {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return nil
	}
	var out []string
	if exists(filepath.Join(local, "DiscordPhoenix", "app", "Discord.exe")) {
		out = append(out, filepath.Join(local, "DiscordPhoenix", "app"))
	}
	for _, flavour := range discordFlavours {
		builds, _ := filepath.Glob(filepath.Join(local, flavour, "phoenix-*"))
		sort.Sort(sort.Reverse(sort.StringSlice(builds)))
		for _, b := range builds {
			if exists(filepath.Join(b, "discord_media.exe")) || exists(filepath.Join(b, "discord-packaging.json")) {
				out = append(out, b)
				break // the newest build of this install
			}
		}
	}
	return out
}

// discordFlavours: the folders of the regular Discord installs in %LOCALAPPDATA%.
var discordFlavours = []string{"Discord", "DiscordPTB", "DiscordCanary", "DiscordDevelopment"}

// activeDiscord: the Discord Sunbird's launcher starts, which it saves in %LOCALAPPDATA%\Sunbird\discord.txt
// (a phoenix-<version> build folder, which may be gone after an update, or the install holding them).
// "" when Sunbird has not saved a Discord yet.
func activeDiscord() string {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return ""
	}
	b, err := os.ReadFile(filepath.Join(local, "Sunbird", "discord.txt"))
	if err != nil {
		return ""
	}
	p := strings.TrimSpace(string(b))
	if p == "" {
		return ""
	}
	if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
		p = filepath.Dir(p) // the Discord.exe itself
	}
	return filepath.Clean(p)
}

// activeDiscordRoot: the regular Discord install (its folder holds Update.exe) the active Discord belongs to,
// "" for Phoenix from Sunbird's own mirror.
func activeDiscordRoot() string {
	root := activeDiscord()
	if root == "" {
		return ""
	}
	if strings.HasPrefix(strings.ToLower(filepath.Base(root)), "phoenix-") {
		root = filepath.Dir(root)
	}
	if !exists(filepath.Join(root, "Update.exe")) {
		return ""
	}
	return root
}

// activeSunbirdHome: the home Sunbird uses for the active Discord. Since Sunbird 0.8.2 the Phoenix of a regular
// Discord install keeps it in that install's Phoenix data folder (phoenixData), and Sunbird does not carry the old
// %LOCALAPPDATA%\DiscordPhoenix\sunbird over; Phoenix from Sunbird's own mirror keeps the old one.
// "" when Sunbird has not saved a Discord yet.
func activeSunbirdHome() string {
	if activeDiscord() == "" {
		return ""
	}
	if root := activeDiscordRoot(); root != "" {
		return filepath.Join(phoenixData(root), "sunbird")
	}
	return filepath.Join(os.Getenv("LOCALAPPDATA"), "DiscordPhoenix", "sunbird")
}

// phoenixData: the folder Phoenix keeps the data of the Discord install root in, the parent of Sunbird's home.
// Newer Discord builds keep it beside the install, in <install>-PhoenixData, and move <install>\phoenix there at
// each start; Sunbird (0.8.5 and newer) follows as soon as that folder is there. Older builds: <install>\phoenix.
func phoenixData(root string) string {
	moved := filepath.Clean(root) + "-PhoenixData"
	if fi, err := os.Stat(moved); err == nil && fi.IsDir() {
		return moved
	}
	return filepath.Join(root, "phoenix")
}

// sunbirdSetAside: homes no longer in use, left by Discord's move to <install>-PhoenixData: <install>\phoenix\sunbird
// made anew by an older Sunbird, and the ones Discord set aside as <install>-PhoenixData.unmerged-<n>, newest first.
// Sunbird copies from the set-aside ones whatever its home lacks, so nothing is installed into them, but
// a removed plugin has to go from them too, or it would come back.
func sunbirdSetAside() []string {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return nil
	}
	roots := []string{}
	for _, f := range discordFlavours {
		roots = append(roots, filepath.Join(local, f))
	}
	if r := activeDiscordRoot(); r != "" && !strings.EqualFold(filepath.Dir(r), filepath.Clean(local)) {
		roots = append(roots, r) // a Discord installed somewhere else
	}
	var out []string
	for _, root := range roots {
		data := filepath.Clean(root) + "-PhoenixData"
		if phoenixData(root) != data {
			continue
		}
		if h := filepath.Join(root, "phoenix", "sunbird"); exists(h) {
			out = append(out, h)
		}
		entries, _ := os.ReadDir(filepath.Dir(data))
		aside := map[int]string{}
		var ns []int
		for _, e := range entries {
			num, ok := strings.CutPrefix(e.Name(), filepath.Base(data)+".unmerged-")
			n, err := strconv.Atoi(num)
			if h := filepath.Join(filepath.Dir(data), e.Name(), "sunbird"); ok && err == nil && exists(h) {
				aside[n] = h
				ns = append(ns, n)
			}
		}
		sort.Sort(sort.Reverse(sort.IntSlice(ns)))
		for _, n := range ns {
			out = append(out, aside[n])
		}
	}
	return out
}

// sunbirdHomes: the Sunbird homes on this computer, the one Sunbird uses first (even before Sunbird has made
// it). With Sunbird installed but never started yet, the one Sunbird 0.8 will make.
func sunbirdHomes() []string {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return nil
	}
	cands := []string{filepath.Join(local, "DiscordPhoenix", "sunbird")}
	for _, flavour := range discordFlavours {
		cands = append(cands, filepath.Join(phoenixData(filepath.Join(local, flavour)), "sunbird"))
	}
	var out []string
	active := activeSunbirdHome()
	if active != "" {
		out = append(out, active)
	}
	for _, c := range cands {
		if exists(c) && !strings.EqualFold(c, active) {
			out = append(out, c)
		}
	}
	if len(out) == 0 && exists(sunbirdExe()) {
		out = append(out, cands[0])
	}
	return out
}

func findSunbird() sunbirdInfo {
	in := sunbirdInfo{Launcher: exists(sunbirdExe()), Phoenix: len(phoenixInstalls()) > 0, Homes: sunbirdHomes()}
	check := in.Homes
	if a := activeSunbirdHome(); a != "" {
		check = []string{a} // what Sunbird loads; a copy left in an older home does not count
	}
	for _, h := range check {
		if v := installedSunbird(h); v != "" {
			in.Installed = v
			break
		}
	}
	if in.Homes == nil {
		in.Homes = []string{}
	}
	return in
}

// installSunbird: dmlogger.wasm into every Sunbird home, and this project's releases as a repository of it, so
// Sunbird updates the plugin from there. Discord has to be closed: Sunbird reads these files once, at its start.
func (s *setupState) installSunbird() error {
	in := findSunbird()
	if !in.Launcher && len(in.Homes) == 0 {
		return errors.New("Sunbird is not installed: get it from https://sunbird.tools, start Discord through it once, then run this again")
	}
	src, err := sunbirdSource()
	if err != nil {
		return err
	}
	for _, h := range in.Homes {
		dir := filepath.Join(h, "plugins")
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		dst := filepath.Join(dir, sunbirdPlugin+".wasm")
		if err := os.WriteFile(dst+".tmp", src, 0o644); err != nil {
			return err
		}
		if err := os.Rename(dst+".tmp", dst); err != nil {
			os.Remove(dst + ".tmp")
			return err
		}
		s.line("DMLogger %s → %s", pluginVersion(), dst)
		// the JS plugin of DMLogger 1.5 and older: the .wasm replaces it
		if old := filepath.Join(dir, sunbirdPlugin+".js"); exists(old) {
			if err := os.Remove(old); err == nil {
				s.line("the older %s removed", old)
			}
		}
		if from, err := carryOverSunbird(h, append(sunbirdSetAside(), in.Homes...)); err != nil {
			s.line("log and settings from %s not moved over: %v", from, err)
		} else if from != "" {
			s.line("log and settings from the older Sunbird folder %s moved over", from)
		}
		if n, err := importVencordLook(h); err != nil {
			s.line("look from the regular Discord not moved over: %v", err)
		} else if n > 0 {
			s.line("look from the regular Discord: %d settings moved over to Phoenix (theme, edit and delete styles…)", n)
		}
		if added, had, err := importVencordLog(h); err != nil {
			s.line("log from the regular Discord not moved over: %v", err)
		} else if added+had > 0 {
			s.line("log from the regular Discord: %d entries moved over to Phoenix (%d were there already)", added, had)
		}
		if err := addSunbirdRepo(h); err != nil {
			s.line("updates through Sunbird not set up: %v", err)
		} else {
			s.line("updates: Sunbird takes new versions from %s", sunbirdIndex)
		}
	}
	if !in.Phoenix {
		s.line("Discord Phoenix was not found: DMLogger starts with it once you have it (Discord → Settings → Phoenix)")
	}
	return nil
}

// carryOverSunbird: the Phoenix plugin's log (storage\dmlogger.json) and its settings (plugins.json →
// settings.dmlogger) from another Sunbird home into home, where home has none yet. Sunbird 0.8.2 moved the home
// of a regular Discord install's Phoenix and left the old one behind, so without this the log and settings would
// stay there unseen. It returns the home it took something from ("" when nothing was missing or found).
func carryOverSunbird(home string, homes []string) (string, error) {
	logName := filepath.Join("storage", sunbirdPlugin+".json")
	from := ""
	for _, o := range homes {
		if strings.EqualFold(o, home) {
			continue
		}
		if !exists(filepath.Join(home, logName)) && exists(filepath.Join(o, logName)) {
			raw, err := os.ReadFile(filepath.Join(o, logName))
			if err != nil {
				return o, err
			}
			dst := filepath.Join(home, logName)
			if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
				return o, err
			}
			if err := os.WriteFile(dst+".tmp", raw, 0o644); err != nil {
				return o, err
			}
			if err := os.Rename(dst+".tmp", dst); err != nil {
				return o, err
			}
			from = o
		}
		// a home without plugins.json gets the whole file of a set-aside one, as Sunbird itself would do: with only
		// DMLogger's settings in it, Sunbird would leave the other plugins' settings behind
		if n, err := carryPlugins(o, home); err != nil {
			return o, err
		} else if n {
			from = o
		}
		n, err := carrySettings(o, home)
		if err != nil {
			return o, err
		}
		if n {
			from = o
		}
	}
	return from, nil
}

// carryPlugins: the whole plugins.json of src, a home Discord set aside, into dst when dst has none.
func carryPlugins(src, dst string) (bool, error) {
	path := filepath.Join(dst, "plugins.json")
	if exists(path) || !contains(sunbirdSetAside(), src) {
		return false, nil
	}
	raw, err := os.ReadFile(filepath.Join(src, "plugins.json"))
	if errors.Is(err, os.ErrNotExist) || (err == nil && !json.Valid(raw)) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := os.MkdirAll(dst, 0o755); err != nil {
		return false, err
	}
	if err := os.WriteFile(path+".tmp", raw, 0o644); err != nil {
		return false, err
	}
	return true, os.Rename(path+".tmp", path)
}

// carrySettings: settings.dmlogger of src's plugins.json into dst's, when dst has none.
func carrySettings(src, dst string) (bool, error) {
	var sdoc struct {
		Settings map[string]json.RawMessage `json:"settings"`
	}
	if readJSON(filepath.Join(src, "plugins.json"), &sdoc) != nil || len(sdoc.Settings[sunbirdPlugin]) == 0 {
		return false, nil
	}
	path := filepath.Join(dst, "plugins.json")
	doc := map[string]json.RawMessage{}
	if raw, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(raw, &doc); err != nil {
			return false, fmt.Errorf("%s: %w", path, err)
		}
	}
	all := map[string]json.RawMessage{}
	if r, ok := doc["settings"]; ok {
		json.Unmarshal(r, &all)
	}
	if len(all[sunbirdPlugin]) > 0 && string(all[sunbirdPlugin]) != "{}" {
		return false, nil
	}
	all[sunbirdPlugin] = sdoc.Settings[sunbirdPlugin]
	b, _ := json.Marshal(all)
	doc["settings"] = b
	if _, ok := doc["disabled"]; !ok {
		doc["disabled"] = json.RawMessage("[]")
	}
	if _, ok := doc["enabled"]; !ok {
		doc["enabled"] = json.RawMessage("[]")
	}
	out, err := json.Marshal(doc)
	if err != nil {
		return false, err
	}
	if err := os.MkdirAll(dst, 0o755); err != nil {
		return false, err
	}
	if err := os.WriteFile(path+".tmp", out, 0o644); err != nil {
		return false, err
	}
	return true, os.Rename(path+".tmp", path)
}

// ---- the regular Discord's log, moved over to Phoenix ----
//
// The Vencord plugin writes dm-log.jsonl (one LogEntry per line, plugin/dmLogger/index.tsx). The Phoenix plugin
// keeps its log in Sunbird's storage\dmlogger.json: {"log": [...], "marks": {...}} (plugin/sunbird-wasm, and dmlogger.js before it).
// Sunbird reads that file once, when the plugin starts, so this runs while Discord is closed.

const (
	sunbirdLogMax  = 3000 // LOG_MAX in plugin/sunbird-wasm/dmlogger/src/store.rs
	sunbirdMarkMax = 3000 // MARK_MAX there
)

type vencordEntry struct {
	At          string   `json:"at"`
	Kind        string   `json:"kind"` // USUNIĘTO | EDYTOWANO
	ChannelID   string   `json:"channelId"`
	GuildID     *string  `json:"guildId"`
	MessageID   string   `json:"messageId"`
	AuthorID    *string  `json:"authorId"`
	Author      *string  `json:"author"`
	Content     *string  `json:"content"`
	NewContent  *string  `json:"newContent"`
	Attachments []string `json:"attachments"`
}

// vencordLogFiles: dm-log.jsonl in the folder set in the plugin's settings, the default one, and next to the
// Vencord folders this installer knows (Vencord's dev install keeps its data there).
func vencordLogFiles() []string {
	var set struct {
		Plugins map[string]struct {
			LogDir string `json:"logDir"`
		} `json:"plugins"`
	}
	readJSON(filepath.Join(vencordData(), "settings", "settings.json"), &set)
	dirs := []string{}
	if d := strings.TrimSpace(set.Plugins["DMLogger"].LogDir); d != "" {
		dirs = append(dirs, d)
	}
	dirs = append(dirs, defaultLogDir())
	for _, f := range findVencords() {
		dirs = append(dirs, filepath.Join(f.Path, "dmLogger"))
	}
	var out []string
	for _, d := range dirs {
		p := filepath.Join(d, "dm-log.jsonl")
		dup := false
		for _, o := range out {
			dup = dup || sameDir(o, p)
		}
		if !dup && exists(p) {
			out = append(out, p)
		}
	}
	return out
}

func readVencordLog(p string) []vencordEntry {
	raw, err := os.ReadFile(p)
	if err != nil {
		return nil
	}
	var out []vencordEntry
	for _, line := range strings.Split(string(raw), "\n") {
		var e vencordEntry
		if strings.TrimSpace(line) == "" || json.Unmarshal([]byte(line), &e) != nil || e.MessageID == "" {
			continue // a broken line: skipped, like the plugin does
		}
		out = append(out, e)
	}
	return out
}

func str(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// fileName: the name at the end of an attachment's address.
func fileName(u string) string {
	if i := strings.IndexAny(u, "?#"); i >= 0 {
		u = u[:i]
	}
	if i := strings.LastIndex(u, "/"); i >= 0 {
		u = u[i+1:]
	}
	return u
}

// importVencordLog merges the regular Discord's log into the Phoenix plugin's storage in home. It returns how many
// entries it added and how many were there already (from an earlier run).
func importVencordLog(home string) (added, had int, err error) {
	var entries []vencordEntry
	for _, f := range vencordLogFiles() {
		entries = append(entries, readVencordLog(f)...)
	}
	if len(entries) == 0 {
		return 0, 0, nil
	}
	path := filepath.Join(home, "storage", sunbirdPlugin+".json")
	store := map[string]json.RawMessage{}
	if raw, rerr := os.ReadFile(path); rerr == nil {
		if err := json.Unmarshal(raw, &store); err != nil {
			return 0, 0, fmt.Errorf("%s: %w", path, err)
		}
	}
	var log []map[string]any
	marks := map[string]map[string]any{}
	if r, ok := store["log"]; ok {
		json.Unmarshal(r, &log)
	}
	if r, ok := store["marks"]; ok {
		json.Unmarshal(r, &marks)
	}
	key := func(k, id string, old, now any) string { return fmt.Sprintf("%s|%s|%v|%v", k, id, old, now) }
	seen := map[string]bool{}
	for _, e := range log {
		seen[key(fmt.Sprint(e["k"]), fmt.Sprint(e["id"]), e["old"], e["now"])] = true
	}
	sort.SliceStable(entries, func(i, j int) bool { return entries[i].At < entries[j].At })
	for _, e := range entries {
		k := map[string]string{"USUNIĘTO": "d", "EDYTOWANO": "e"}[e.Kind]
		if k == "" {
			continue
		}
		at, perr := time.Parse(time.RFC3339Nano, e.At)
		if perr != nil {
			continue
		}
		var old, now any = nil, nil
		if e.Content != nil {
			old = *e.Content
		}
		if k == "e" {
			now = str(e.NewContent)
		}
		if seen[key(k, e.MessageID, old, now)] {
			had++
			continue
		}
		seen[key(k, e.MessageID, old, now)] = true
		files := []string{}
		for _, a := range e.Attachments {
			if n := fileName(a); n != "" {
				files = append(files, n)
			}
		}
		author := str(e.Author)
		if author == "" {
			author = "?"
		}
		entry := map[string]any{"k": k, "at": at.UnixMilli(), "id": e.MessageID, "ch": e.ChannelID, "g": str(e.GuildID),
			"a": author, "ai": str(e.AuthorID), "old": old, "f": files, "src": "vencord"}
		if k == "e" {
			entry["now"] = now
			// the line under the message in Phoenix: "was: …" for every older text, oldest first
			if old != nil {
				mk := marks[e.MessageID]
				if mk == nil || mk["e"] == nil {
					mk = map[string]any{"e": []any{}}
				}
				list, _ := mk["e"].([]any)
				mk["e"] = append(list, old)
				marks[e.MessageID] = mk
			}
		}
		log = append(log, entry)
		added++
	}
	if added == 0 {
		return 0, had, nil
	}
	// the Phoenix plugin keeps the log newest last, cut to its size
	sort.SliceStable(log, func(i, j int) bool { return num(log[i]["at"]) < num(log[j]["at"]) })
	if len(log) > sunbirdLogMax {
		log = log[len(log)-sunbirdLogMax:]
	}
	if len(marks) > sunbirdMarkMax { // the oldest go: the ids of messages are snowflakes, smaller = older
		ids := make([]string, 0, len(marks))
		for id := range marks {
			ids = append(ids, id)
		}
		sort.Slice(ids, func(i, j int) bool { return len(ids[i]) < len(ids[j]) || len(ids[i]) == len(ids[j]) && ids[i] < ids[j] })
		for _, id := range ids[:len(ids)-sunbirdMarkMax] {
			delete(marks, id)
		}
	}
	lb, _ := json.Marshal(log)
	mb, _ := json.Marshal(marks)
	store["log"], store["marks"] = lb, mb
	out, err := json.Marshal(store)
	if err != nil {
		return 0, had, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return 0, had, err
	}
	if err := os.WriteFile(path+".tmp", out, 0o644); err != nil {
		return 0, had, err
	}
	return added, had, os.Rename(path+".tmp", path)
}

// importVencordLook copies the Vencord plugin's look and filter settings into Sunbird's plugins.json
// ({"settings": {"dmlogger": {...}}}), where the Phoenix plugin's settings live. Only settings not set in Phoenix
// yet are written, so a choice made there stays. It returns how many it wrote.
func importVencordLook(home string) (int, error) {
	var vs struct {
		Plugins map[string]map[string]any `json:"plugins"`
	}
	if readJSON(filepath.Join(vencordData(), "settings", "settings.json"), &vs) != nil {
		return 0, nil
	}
	v := vs.Plugins["DMLogger"]
	if v == nil {
		return 0, nil
	}
	want := map[string]any{}
	for _, k := range []string{"theme", "editLayout", "deletedLayout", "guildIds"} {
		if s, ok := v[k].(string); ok {
			want[k] = s
		}
	}
	if b, ok := v["keepInChat"].(bool); ok {
		want["keep"] = b
	}
	if b, ok := v["ignoreSelf"].(bool); ok {
		want["self"] = !b
	}
	if b, ok := v["logGroupDMs"].(bool); ok {
		want["groups"] = b
	}
	if len(want) == 0 {
		return 0, nil
	}
	path := filepath.Join(home, "plugins.json")
	doc := map[string]json.RawMessage{}
	if raw, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(raw, &doc); err != nil {
			return 0, fmt.Errorf("%s: %w", path, err)
		}
	}
	all := map[string]map[string]any{}
	if r, ok := doc["settings"]; ok {
		json.Unmarshal(r, &all)
	}
	mine := all[sunbirdPlugin]
	if mine == nil {
		mine = map[string]any{}
	}
	n := 0
	for k, val := range want {
		if _, set := mine[k]; !set {
			mine[k] = val
			n++
		}
	}
	if n == 0 {
		return 0, nil
	}
	all[sunbirdPlugin] = mine
	b, _ := json.Marshal(all)
	doc["settings"] = b
	if _, ok := doc["disabled"]; !ok {
		doc["disabled"] = json.RawMessage("[]")
	}
	if _, ok := doc["enabled"]; !ok {
		doc["enabled"] = json.RawMessage("[]")
	}
	out, err := json.Marshal(doc)
	if err != nil {
		return 0, err
	}
	if err := os.WriteFile(path+".tmp", out, 0o644); err != nil {
		return 0, err
	}
	return n, os.Rename(path+".tmp", path)
}

func num(v any) float64 {
	f, _ := v.(float64)
	if i, ok := v.(int64); ok {
		f = float64(i)
	}
	return f
}

// addSunbirdRepo: this project in repos.json, and dmlogger's source in plugin-sources.json.
func addSunbirdRepo(home string) error {
	var repos []string
	readJSON(filepath.Join(home, "repos.json"), &repos)
	if !contains(repos, sunbirdIndex) {
		repos = append(repos, sunbirdIndex)
		if err := writeJSON(filepath.Join(home, "repos.json"), repos); err != nil {
			return err
		}
	}
	sources := map[string]string{}
	readJSON(filepath.Join(home, "plugin-sources.json"), &sources)
	if sources[sunbirdPlugin] != sunbirdIndex {
		sources[sunbirdPlugin] = sunbirdIndex
		return writeJSON(filepath.Join(home, "plugin-sources.json"), sources)
	}
	return nil
}

// uninstallSunbird: the plugin and its repository out of every home, the set-aside ones too. Its log
// (storage\dmlogger.json) stays.
func (s *setupState) uninstallSunbird() error {
	for _, h := range append(sunbirdHomes(), sunbirdSetAside()...) {
		for _, ext := range []string{".wasm", ".js"} {
			p := filepath.Join(h, "plugins", sunbirdPlugin+ext)
			if exists(p) {
				s.line("removing %s", p)
				if err := os.Remove(p); err != nil {
					return err
				}
			}
		}
		var repos []string
		if readJSON(filepath.Join(h, "repos.json"), &repos) == nil && contains(repos, sunbirdIndex) {
			kept := repos[:0]
			for _, r := range repos {
				if r != sunbirdIndex {
					kept = append(kept, r)
				}
			}
			writeJSON(filepath.Join(h, "repos.json"), kept)
		}
		sources := map[string]string{}
		if readJSON(filepath.Join(h, "plugin-sources.json"), &sources) == nil {
			if _, ok := sources[sunbirdPlugin]; ok {
				delete(sources, sunbirdPlugin)
				writeJSON(filepath.Join(h, "plugin-sources.json"), sources)
			}
		}
		if log := filepath.Join(h, "storage", sunbirdPlugin+".json"); exists(log) {
			s.line("the log stays in %s", log)
		}
	}
	return nil
}

// startSunbird starts Discord Phoenix through Sunbird, so the plugins load (a plain Discord start skips them).
func startSunbird() error {
	if !exists(sunbirdExe()) {
		return startDiscord()
	}
	return exec.Command(sunbirdExe()).Start()
}

// sunbirdLogDir: where the Phoenix plugin keeps its log (storage\dmlogger.json), for "Open the log folder".
func sunbirdLogDir() string {
	for _, h := range sunbirdHomes() {
		if d := filepath.Join(h, "storage"); exists(d) {
			return d
		}
	}
	return ""
}
