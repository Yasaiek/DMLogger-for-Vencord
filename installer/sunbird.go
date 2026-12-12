package main

import (
	"embed"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
)

// DMLogger for Discord Phoenix, through Sunbird (https://github.com/sunbird-tools/sunbird).
//
// Phoenix is Discord's new app rebuilt in Rust: no Electron, so no Vencord. Sunbird loads plugins into it.
// Sunbird keeps its things in its "home": %LOCALAPPDATA%\DiscordPhoenix\sunbird (Sunbird 0.8, and Phoenix
// from Sunbird's mirror), or <Discord install>\phoenix\sunbird for the Phoenix inside the regular Discord
// install (newer Sunbird). In the home:
//   plugins\<name>.js       the plugins it starts with Discord
//   repos.json              plugin repositories added beside Sunbird's own catalog
//   plugin-sources.json     which repository each plugin came from, so its updates come from there
// The installer puts plugins\dmlogger.js into every home it finds and adds this project's GitHub releases as a
// repository, so Sunbird updates DMLogger by itself whenever a new release is out.

//go:embed sunbird
var sunbirdFS embed.FS

const sunbirdPlugin = "dmlogger"

// sunbirdIndex: the plugin list this project's latest release carries (external.json), Sunbird's address for it.
const sunbirdIndex = "https://github.com/" + repo + "/releases/latest/download/external.json"

var reHeaderVer = regexp.MustCompile(`(?m)^// @version[ \t]+([0-9.]+)`)

// sunbirdSource: the Phoenix plugin this installer carries, with its version set to the installer's plugin version.
func sunbirdSource() ([]byte, error) {
	raw, err := sunbirdFS.ReadFile("sunbird/" + sunbirdPlugin + ".js")
	if err != nil {
		return nil, err
	}
	if v := pluginVersion(); v != "" {
		raw = reHeaderVer.ReplaceAll(raw, []byte("// @version "+v))
	}
	return raw, nil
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
	for _, flavour := range []string{"Discord", "DiscordPTB", "DiscordCanary", "DiscordDevelopment"} {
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

// sunbirdHomes: the Sunbird homes on this computer. With Sunbird installed but never started yet, the one
// Sunbird 0.8 will make.
func sunbirdHomes() []string {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return nil
	}
	cands := []string{filepath.Join(local, "DiscordPhoenix", "sunbird")}
	for _, flavour := range []string{"Discord", "DiscordPTB", "DiscordCanary", "DiscordDevelopment"} {
		cands = append(cands, filepath.Join(local, flavour, "phoenix", "sunbird"))
	}
	var out []string
	for _, c := range cands {
		if exists(c) {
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
	for _, h := range in.Homes {
		if b, err := os.ReadFile(filepath.Join(h, "plugins", sunbirdPlugin+".js")); err == nil {
			if m := reHeaderVer.FindSubmatch(b); m != nil {
				in.Installed = string(m[1])
			} else {
				in.Installed = "?"
			}
			break
		}
	}
	if in.Homes == nil {
		in.Homes = []string{}
	}
	return in
}

// installSunbird: dmlogger.js into every Sunbird home, and this project's releases as a repository of it, so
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
		dst := filepath.Join(dir, sunbirdPlugin+".js")
		if err := os.WriteFile(dst+".tmp", src, 0o644); err != nil {
			return err
		}
		if err := os.Rename(dst+".tmp", dst); err != nil {
			os.Remove(dst + ".tmp")
			return err
		}
		s.line("DMLogger %s → %s", pluginVersion(), dst)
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

// uninstallSunbird: the plugin and its repository out of every home. Its log (storage\dmlogger.json) stays.
func (s *setupState) uninstallSunbird() error {
	for _, h := range sunbirdHomes() {
		p := filepath.Join(h, "plugins", sunbirdPlugin+".js")
		if exists(p) {
			s.line("removing %s", p)
			if err := os.Remove(p); err != nil {
				return err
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
