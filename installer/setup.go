package main

import (
	"archive/zip"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

// What the installer does, step by step (each step is shown live in the window):
//   node     a portable Node.js in the installer's own folder (nothing is installed system-wide)
//   vencord  the Vencord source folder: the one picked, or a fresh download
//   backup   a copy of what is about to change: the old dmLogger folder and Vencord's dist
//   plugin   DMLogger into src/userplugins/dmLogger – nothing else in userplugins is touched
//   build    pnpm install + pnpm build
//   inject   Vencord hooked into Discord (only when Discord does not load this folder already)
//   enable   DMLogger switched on in Vencord's settings
//   restart  Discord started again

//go:embed plugin
var pluginFS embed.FS

const pluginFolder = "dmLogger"
const repo = "Yasaiek/DMLogger-for-Vencord"

var rePluginVer = regexp.MustCompile(`PLUGIN_VERSION = "([0-9.]+)"`)

// pluginVersion: the version of the plugin files this installer carries.
func pluginVersion() string {
	raw, _ := pluginFS.ReadFile("plugin/index.tsx")
	if m := rePluginVer.FindSubmatch(raw); m != nil {
		return string(m[1])
	}
	return ""
}

// dataDir: the installer's own folder (portable Node.js, pnpm, backups).
func dataDir() string {
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base, _ = os.UserCacheDir()
	}
	return filepath.Join(base, "Yasaiek", "DMLogger")
}

func toolsDir() string { return filepath.Join(dataDir(), "tools") }

// vencordData: %APPDATA%\Vencord – Vencord's settings, themes and the plugin's log. The installer never deletes it.
func vencordData() string {
	base, _ := os.UserConfigDir()
	return filepath.Join(base, "Vencord")
}

func defaultLogDir() string { return filepath.Join(vencordData(), "dmLogger") }

// ---- state shown in the window ----

type setupStep struct {
	Key   string `json:"key"`
	State string `json:"state"` // wait | run | ok | skip | fail
}

type setupState struct {
	mu      sync.Mutex
	Running bool        `json:"running"`
	Done    bool        `json:"done"`
	Err     string      `json:"err"`
	Action  string      `json:"action"`
	Dir     string      `json:"dir"`
	Steps   []setupStep `json:"steps"`
	Lines   []string    `json:"lines"`
}

func (s *setupState) busy() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.Running
}

func (s *setupState) view() map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	lines := s.Lines
	if len(lines) > 300 {
		lines = lines[len(lines)-300:]
	}
	return map[string]any{"running": s.Running, "done": s.Done, "err": s.Err, "action": s.Action, "dir": s.Dir,
		"steps": append([]setupStep(nil), s.Steps...), "lines": append([]string(nil), lines...)}
}

func (s *setupState) line(format string, a ...any) {
	s.mu.Lock()
	s.Lines = append(s.Lines, strings.TrimSpace(fmt.Sprintf(format, a...)))
	if len(s.Lines) > 2000 {
		s.Lines = s.Lines[len(s.Lines)-2000:]
	}
	s.mu.Unlock()
}

func (s *setupState) mark(key, state string) {
	s.mu.Lock()
	for i := range s.Steps {
		if s.Steps[i].Key == key {
			s.Steps[i].State = state
		}
	}
	s.mu.Unlock()
}

// targets: where DMLogger goes – the regular Discord through Vencord, Discord Phoenix through Sunbird, or both.
type targets struct {
	Vencord bool `json:"vencord"`
	Sunbird bool `json:"sunbird"`
}

func (s *setupState) start(action, dir string, t targets) bool {
	if !t.Vencord && !t.Sunbird {
		t.Vencord = true // what the installer did before it knew Sunbird
	}
	s.mu.Lock()
	if s.Running {
		s.mu.Unlock()
		return false
	}
	var keys []string
	switch action {
	case "install", "repair":
		if t.Vencord {
			keys = append(keys, "node", "vencord", "backup", "plugin", "build", "inject", "enable")
		}
		if t.Sunbird {
			keys = append(keys, "sunbird")
		}
	case "uninstall":
		if t.Vencord {
			keys = append(keys, "node", "backup", "remove", "build", "disable")
		}
		if t.Sunbird {
			keys = append(keys, "sunbirdRemove")
		}
	default:
		s.mu.Unlock()
		return false
	}
	keys = append(keys, "restart")
	s.Running, s.Done, s.Err, s.Lines, s.Action, s.Dir = true, false, "", nil, action, dir
	s.Steps = nil
	for _, k := range keys {
		s.Steps = append(s.Steps, setupStep{Key: k, State: "wait"})
	}
	s.mu.Unlock()
	go func() {
		var err error
		if action == "uninstall" {
			err = s.runUninstall(dir, t)
		} else {
			err = s.runInstall(action, dir, t)
		}
		s.mu.Lock()
		s.Running, s.Done = false, err == nil
		if err != nil {
			s.Err = err.Error()
			for i := range s.Steps {
				if s.Steps[i].State == "run" {
					s.Steps[i].State = "fail"
				}
			}
		}
		s.mu.Unlock()
		if err != nil {
			s.line("✖ %v", err)
		} else {
			s.line("✔ OK")
		}
	}()
	return true
}

func (s *setupState) step(key string, fn func() error) error {
	s.mark(key, "run")
	if err := fn(); err != nil {
		return err
	}
	s.mark(key, "ok")
	return nil
}

func (s *setupState) runInstall(action, dir string, t targets) error {
	if runtime.GOOS != "windows" && os.Getenv("DMLOGGER_TEST") == "" {
		return errors.New("Windows only")
	}
	if t.Vencord {
		if err := s.installVencord(action, dir); err != nil {
			return err
		}
	} else {
		s.line("Discord: closing…")
		killDiscord()
	}
	if t.Sunbird {
		if err := s.step("sunbird", s.installSunbird); err != nil {
			return err
		}
	}
	return s.step("restart", func() error { return restartDiscord(t) })
}

// restartDiscord: through Sunbird when DMLogger went there (a plain start would leave Sunbird's plugins out).
func restartDiscord(t targets) error {
	if t.Sunbird {
		return startSunbird()
	}
	return startDiscord()
}

func (s *setupState) installVencord(action, dir string) error {
	var node, pnpm string
	if err := s.step("node", func() (err error) {
		if node, err = s.ensureNode(); err != nil {
			return err
		}
		return nil
	}); err != nil {
		return err
	}
	if err := s.step("vencord", func() (err error) {
		if dir != "" {
			if !isVencordSource(dir) {
				return fmt.Errorf("%s: not a Vencord source folder (package.json + src/plugins)", dir)
			}
			s.line("Vencord: %s", dir)
			return nil
		}
		dir, err = s.fetchVencord()
		s.mu.Lock()
		s.Dir = dir
		s.mu.Unlock()
		return err
	}); err != nil {
		return err
	}
	if err := s.step("backup", func() error { return s.backup(dir) }); err != nil {
		return err
	}
	if err := s.step("plugin", func() error { return s.writePlugin(dir) }); err != nil {
		return err
	}
	if err := s.step("build", func() (err error) { pnpm, err = s.buildVencord(node, dir); return }); err != nil {
		return err
	}
	writeInstallInfo(dir, node, pnpm)
	s.line("Discord: closing…")
	killDiscord()
	if loadedVencord() != "" && sameDir(loadedVencord(), dir) && action != "repair" {
		s.line("Discord already loads Vencord from this folder")
		s.mark("inject", "skip")
	} else if err := s.step("inject", func() error { return s.injectVencord(dir) }); err != nil {
		return err
	}
	return s.step("enable", func() error { return setPluginEnabled(true) })
}

func (s *setupState) runUninstall(dir string, t targets) error {
	if t.Vencord {
		if err := s.uninstallVencord(dir); err != nil {
			return err
		}
	} else {
		s.line("Discord: closing…")
		killDiscord()
	}
	if t.Sunbird {
		if err := s.step("sunbirdRemove", s.uninstallSunbird); err != nil {
			return err
		}
	}
	return s.step("restart", func() error { return restartDiscord(t) })
}

func (s *setupState) uninstallVencord(dir string) error {
	if dir == "" || !isVencordSource(dir) {
		return errors.New("no Vencord source folder")
	}
	var node string
	if err := s.step("node", func() (err error) { node, err = s.ensureNode(); return }); err != nil {
		return err
	}
	if err := s.step("backup", func() error { return s.backup(dir) }); err != nil {
		return err
	}
	if err := s.step("remove", func() error {
		p := filepath.Join(dir, "src", "userplugins", pluginFolder)
		s.line("removing %s", p)
		return os.RemoveAll(p)
	}); err != nil {
		return err
	}
	if err := s.step("build", func() error { _, err := s.buildVencord(node, dir); return err }); err != nil {
		return err
	}
	os.Remove(filepath.Join(defaultLogDir(), "install.json"))
	s.line("Discord: closing…")
	killDiscord()
	if err := s.step("disable", func() error { return setPluginEnabled(false) }); err != nil {
		return err
	}
	s.line("the log stays in %s (delete it yourself if you want)", defaultLogDir())
	return nil
}

// ---- node ----

func (s *setupState) ensureNode() (string, error) {
	nodeExe := "node.exe"
	if runtime.GOOS != "windows" {
		nodeExe = "node"
	}
	// already there: ours, or the one Orbek downloaded
	for _, base := range []string{filepath.Join(toolsDir(), "node"), filepath.Join(filepath.Dir(dataDir()), "Orbek", "tools", "node")} {
		if p := findIn(base, nodeExe); p != "" {
			s.line("Node.js: %s", p)
			return p, nil
		}
	}
	if runtime.GOOS != "windows" {
		if p, err := exec.LookPath("node"); err == nil {
			return p, nil
		}
	}
	s.line("Node.js: looking up the current LTS…")
	res, err := httpGet("https://nodejs.org/dist/index.json")
	if err != nil {
		return "", err
	}
	var list []struct {
		Version string   `json:"version"`
		Files   []string `json:"files"`
		LTS     any      `json:"lts"`
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&list)
	res.Body.Close()
	if err != nil {
		return "", err
	}
	ver := ""
	for _, v := range list { // newest first
		if lts, _ := v.LTS.(string); lts != "" && verNums(v.Version)[0] >= 22 && contains(v.Files, "win-x64-zip") {
			ver = v.Version
			break
		}
	}
	if ver == "" {
		return "", errors.New("no Node.js LTS found")
	}
	name := "node-" + ver + "-win-x64"
	zipPath := filepath.Join(toolsDir(), name+".zip")
	s.line("Node.js %s: downloading…", ver)
	if err := download("https://nodejs.org/dist/"+ver+"/"+name+".zip", zipPath); err != nil {
		return "", err
	}
	s.line("Node.js %s: unpacking…", ver)
	base := filepath.Join(toolsDir(), "node")
	os.RemoveAll(base)
	if err := unzip(zipPath, base); err != nil {
		return "", err
	}
	os.Remove(zipPath)
	if p := findIn(base, nodeExe); p != "" {
		return p, nil
	}
	return "", errors.New("node.exe missing in the download")
}

// ---- vencord source ----

const vencordCommitFile = ".vencord-commit"

func (s *setupState) fetchVencord() (string, error) {
	home, _ := os.UserHomeDir()
	dst := filepath.Join(home, "Documents", "Vencord")
	for i := 2; exists(dst); i++ {
		dst = filepath.Join(home, "Documents", fmt.Sprintf("Vencord-%d", i))
	}
	zipPath := filepath.Join(toolsDir(), "vencord.zip")
	s.line("Vencord: downloading the source from github.com/Vendicated/Vencord…")
	if err := download("https://codeload.github.com/Vendicated/Vencord/zip/refs/heads/main", zipPath); err != nil {
		return "", err
	}
	tmp := dst + ".tmp"
	os.RemoveAll(tmp)
	if err := unzip(zipPath, tmp); err != nil {
		return "", err
	}
	commit := zipComment(zipPath)
	os.Remove(zipPath)
	root := tmp
	if ents, _ := os.ReadDir(tmp); len(ents) == 1 && ents[0].IsDir() {
		root = filepath.Join(tmp, ents[0].Name())
	}
	if err := os.Rename(root, dst); err != nil {
		return "", err
	}
	os.RemoveAll(tmp)
	if isCommit(commit) {
		os.WriteFile(filepath.Join(dst, vencordCommitFile), []byte(commit), 0o644)
	}
	s.line("Vencord: %s", dst)
	return dst, nil
}

func zipComment(p string) string {
	r, err := zip.OpenReader(p)
	if err != nil {
		return ""
	}
	defer r.Close()
	return strings.TrimSpace(r.Comment)
}

func isCommit(c string) bool {
	if len(c) != 40 {
		return false
	}
	for _, ch := range c {
		if !strings.ContainsRune("0123456789abcdef", ch) {
			return false
		}
	}
	return true
}

// vencordGitEnv: Vencord's build asks git for the commit and stops when the folder is a zip download
// (no .git) or git is missing. VENCORD_HASH and VENCORD_REMOTE stand in for git then.
func vencordGitEnv(vdir string) []string {
	if exists(filepath.Join(vdir, ".git")) {
		if _, err := exec.LookPath("git"); err == nil {
			return nil
		}
	}
	hash := "unknown"
	for _, n := range []string{vencordCommitFile, ".orbek-vencord-commit"} {
		if b, err := os.ReadFile(filepath.Join(vdir, n)); err == nil {
			if c := strings.TrimSpace(string(b)); isCommit(c) {
				hash = c[:7]
				break
			}
		}
	}
	return []string{"VENCORD_HASH=" + hash, "VENCORD_REMOTE=Vendicated/Vencord"}
}

// ---- backup ----

func (s *setupState) backup(vdir string) error {
	dst := filepath.Join(dataDir(), "backup", time.Now().Format("2006-01-02_15-04-05"))
	n := 0
	if p := filepath.Join(vdir, "src", "userplugins", pluginFolder); exists(p) {
		if err := copyTree(p, filepath.Join(dst, pluginFolder)); err != nil {
			return err
		}
		n++
	}
	if p := filepath.Join(vdir, "dist"); exists(p) {
		if err := copyTree(p, filepath.Join(dst, "dist")); err != nil {
			return err
		}
		n++
	}
	if n == 0 {
		s.line("backup: nothing to save yet")
		return nil
	}
	os.WriteFile(filepath.Join(dst, "from.txt"), []byte(vdir+"\r\n"), 0o644)
	s.line("backup → %s", dst)
	// keep the last five
	ents, _ := os.ReadDir(filepath.Dir(dst))
	var names []string
	for _, e := range ents {
		if e.IsDir() {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	for len(names) > 5 {
		os.RemoveAll(filepath.Join(filepath.Dir(dst), names[0]))
		names = names[1:]
	}
	return nil
}

// ---- plugin ----

func (s *setupState) writePlugin(vdir string) error {
	dst := filepath.Join(vdir, "src", "userplugins", pluginFolder)
	if err := os.MkdirAll(dst, 0o755); err != nil {
		return err
	}
	ents, err := pluginFS.ReadDir("plugin")
	if err != nil {
		return err
	}
	for _, e := range ents {
		raw, err := pluginFS.ReadFile("plugin/" + e.Name())
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(dst, e.Name()), raw, 0o644); err != nil {
			return err
		}
	}
	s.line("DMLogger %s → %s", pluginVersion(), dst)
	s.line("other folders in userplugins are left as they are")
	return nil
}

// ---- build ----

type lineWriter struct {
	s   *setupState
	buf []byte
}

func (w *lineWriter) Write(p []byte) (int, error) {
	w.buf = append(w.buf, p...)
	for {
		i := strings.IndexAny(string(w.buf), "\r\n")
		if i < 0 {
			break
		}
		if l := strings.TrimSpace(stripANSI(string(w.buf[:i]))); l != "" {
			w.s.line("%s", l)
		}
		w.buf = w.buf[i+1:]
	}
	return len(p), nil
}

func stripANSI(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == 0x1b {
			for i++; i < len(s) && !((s[i] >= 'A' && s[i] <= 'Z') || (s[i] >= 'a' && s[i] <= 'z')); i++ {
			}
			continue
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

// buildVencord runs pnpm install + pnpm build and returns the pnpm entry it used.
func (s *setupState) buildVencord(node, vdir string) (string, error) {
	ver := "latest"
	var pkg struct {
		PM string `json:"packageManager"`
	}
	if readJSON(filepath.Join(vdir, "package.json"), &pkg) == nil && strings.HasPrefix(pkg.PM, "pnpm@") {
		ver = strings.SplitN(strings.TrimPrefix(pkg.PM, "pnpm@"), "+", 2)[0]
	}
	nodeDir := filepath.Dir(node)
	env := append(os.Environ(), "PATH="+nodeDir+string(os.PathListSeparator)+os.Getenv("PATH"), "CI=1", "npm_config_update_notifier=false")
	if g := vencordGitEnv(vdir); len(g) > 0 {
		s.line("Vencord: building without git (%s)", strings.Join(g, " "))
		env = append(env, g...)
	}
	run := func(dir string, args ...string) error {
		cmd := exec.Command(node, args...)
		cmd.Dir, cmd.Env = dir, env
		w := &lineWriter{s: s}
		cmd.Stdout, cmd.Stderr = w, w
		hideWindow(cmd)
		return cmd.Run()
	}
	pnpmDir := filepath.Join(toolsDir(), "pnpm-"+ver)
	pnpm := pnpmEntry(pnpmDir)
	if pnpm == "" { // Orbek may have it already
		pnpm = pnpmEntry(filepath.Join(filepath.Dir(dataDir()), "Orbek", "tools", "pnpm-"+ver))
	}
	if pnpm == "" {
		npm := findIn(nodeDir, "npm-cli.js")
		if npm == "" {
			npm = findIn(filepath.Join(filepath.Dir(nodeDir), "lib"), "npm-cli.js")
		}
		if npm == "" {
			return "", errors.New("npm missing next to node")
		}
		s.line("pnpm %s: installing…", ver)
		os.RemoveAll(pnpmDir)
		os.MkdirAll(pnpmDir, 0o755)
		if err := run(pnpmDir, npm, "install", "--no-audit", "--no-fund", "--ignore-scripts", "--prefix", pnpmDir, "pnpm@"+ver); err != nil {
			return "", fmt.Errorf("pnpm: %w", err)
		}
		if pnpm = pnpmEntry(pnpmDir); pnpm == "" {
			return "", errors.New("pnpm: no entry point found after installing")
		}
	}
	s.line("pnpm install…")
	if err := run(vdir, pnpm, "install", "--frozen-lockfile"); err != nil {
		if err := run(vdir, pnpm, "install"); err != nil {
			return "", fmt.Errorf("pnpm install: %w", err)
		}
	}
	s.line("pnpm build…")
	if err := run(vdir, pnpm, "build"); err != nil {
		return "", fmt.Errorf("pnpm build: %w", err)
	}
	return pnpm, nil
}

func pnpmEntry(dir string) string {
	base := filepath.Join(dir, "node_modules", "pnpm", "bin")
	for _, n := range []string{"pnpm.cjs", "pnpm.mjs", "pnpm.js"} {
		if exists(filepath.Join(base, n)) {
			return filepath.Join(base, n)
		}
	}
	return ""
}

// writeInstallInfo tells the plugin's updater which Node.js and pnpm to build with.
func writeInstallInfo(vdir, node, pnpm string) {
	os.MkdirAll(defaultLogDir(), 0o755)
	writeJSON(filepath.Join(defaultLogDir(), "install.json"), map[string]string{
		"vencordDir": vdir, "node": node, "pnpm": pnpm, "installer": version,
	})
}

// ---- into Discord ----

func (s *setupState) injectVencord(vdir string) error {
	if runtime.GOOS != "windows" {
		return nil
	}
	cli := filepath.Join(vdir, "dist", "Installer", "VencordInstallerCli.exe")
	s.line("Vencord Installer: downloading…")
	if err := download("https://github.com/Vencord/Installer/releases/latest/download/VencordInstallerCli.exe", cli); err != nil {
		return err
	}
	try := func(args ...string) error {
		cmd := exec.Command(cli, args...)
		cmd.Dir = vdir
		cmd.Env = append(os.Environ(), "VENCORD_USER_DATA_DIR="+vdir, "VENCORD_DEV_INSTALL=1")
		w := &lineWriter{s: s}
		cmd.Stdout, cmd.Stderr = w, w
		hideWindow(cmd)
		return cmd.Run()
	}
	if err := try("--install", "--branch", "auto"); err != nil {
		s.line("retrying without --branch…")
		return try("--install")
	}
	return nil
}

func setPluginEnabled(on bool) error {
	p := filepath.Join(vencordData(), "settings", "settings.json")
	m := map[string]any{}
	if raw, err := os.ReadFile(p); err == nil {
		if err := json.Unmarshal(raw, &m); err != nil {
			return fmt.Errorf("Vencord settings: %w", err)
		}
	}
	plugins, _ := m["plugins"].(map[string]any)
	if plugins == nil {
		plugins = map[string]any{}
	}
	names := []string{"DMLogger"}
	if on {
		names = append(names, "VencordToolbox") // the panel's icon lives there
	}
	for _, name := range names {
		pl, _ := plugins[name].(map[string]any)
		if pl == nil {
			pl = map[string]any{}
		}
		pl["enabled"] = on
		plugins[name] = pl
	}
	m["plugins"] = plugins
	raw, err := json.MarshalIndent(m, "", "    ")
	if err != nil {
		return err
	}
	os.MkdirAll(filepath.Dir(p), 0o755)
	return os.WriteFile(p, raw, 0o644)
}

func killDiscord() {
	if runtime.GOOS != "windows" {
		return
	}
	// DiscordDevelopment.exe: Discord Phoenix after Sunbird installs the build it supports (it renames the exe)
	for _, n := range []string{"Discord.exe", "DiscordPTB.exe", "DiscordCanary.exe", "DiscordDevelopment.exe"} {
		cmd := exec.Command("taskkill", "/F", "/IM", n)
		hideWindow(cmd)
		cmd.Run()
	}
	time.Sleep(2 * time.Second)
}

func startDiscord() error {
	if runtime.GOOS != "windows" {
		return nil
	}
	upd := filepath.Join(os.Getenv("LOCALAPPDATA"), "Discord", "Update.exe")
	if !exists(upd) {
		return nil // not the usual place: the user starts it
	}
	return exec.Command(upd, "--processStart", "Discord.exe").Start()
}

// ---- helpers ----

func httpGet(u string) (*http.Response, error) {
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", "DMLogger-Setup/"+version)
	res, err := (&http.Client{Timeout: 15 * time.Minute}).Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != 200 {
		res.Body.Close()
		return nil, fmt.Errorf("%s: HTTP %d", u, res.StatusCode)
	}
	return res, nil
}

func download(u, dst string) error {
	res, err := httpGet(u)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	os.MkdirAll(filepath.Dir(dst), 0o755)
	f, err := os.Create(dst + ".part")
	if err != nil {
		return err
	}
	_, err = io.Copy(f, io.LimitReader(res.Body, 1<<30))
	f.Close()
	if err != nil {
		os.Remove(dst + ".part")
		return err
	}
	os.Remove(dst)
	return os.Rename(dst+".part", dst)
}

func unzip(src, dst string) error {
	r, err := zip.OpenReader(src)
	if err != nil {
		return err
	}
	defer r.Close()
	root := filepath.Clean(dst) + string(os.PathSeparator)
	for _, f := range r.File {
		p := filepath.Join(dst, filepath.FromSlash(f.Name))
		if !strings.HasPrefix(p, root) {
			continue
		}
		if f.FileInfo().IsDir() {
			os.MkdirAll(p, 0o755)
			continue
		}
		os.MkdirAll(filepath.Dir(p), 0o755)
		in, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, f.Mode()|0o600)
		if err != nil {
			in.Close()
			return err
		}
		_, err = io.Copy(out, in)
		in.Close()
		out.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func copyTree(src, dst string) error {
	return filepath.WalkDir(src, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		t := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(t, 0o755)
		}
		return copyFile(p, t)
	})
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	os.MkdirAll(filepath.Dir(dst), 0o755)
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	return err
}

func findIn(dir, name string) string {
	found := ""
	filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil || found != "" {
			return filepath.SkipDir
		}
		if rel, _ := filepath.Rel(dir, p); strings.Count(rel, string(os.PathSeparator)) > 4 {
			return filepath.SkipDir
		}
		if !d.IsDir() && strings.EqualFold(d.Name(), name) {
			found = p
		}
		return nil
	})
	return found
}

func contains(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}

func exists(p string) bool {
	_, err := os.Stat(p)
	return err == nil
}

func readJSON(p string, v any) error {
	b, err := os.ReadFile(p)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

func writeJSON(p string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, b, 0o644)
}

func verNums(v string) [3]int {
	var out [3]int
	for i, p := range strings.SplitN(strings.TrimPrefix(strings.TrimSpace(v), "v"), ".", 3) {
		n := 0
		for _, r := range p {
			if r < '0' || r > '9' {
				break
			}
			n = n*10 + int(r-'0')
		}
		out[i] = n
	}
	return out
}

func newer(a, b string) bool {
	x, y := verNums(a), verNums(b)
	for i := 0; i < 3; i++ {
		if x[i] != y[i] {
			return x[i] > y[i]
		}
	}
	return false
}
