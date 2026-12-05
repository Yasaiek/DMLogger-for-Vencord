package main

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Finding the Vencord source folders on this computer, so the user can pick where DMLogger goes.

type vencordFolder struct {
	Path      string `json:"path"`
	Valid     bool   `json:"valid"`     // a Vencord source folder (package.json + src/plugins)
	Loaded    bool   `json:"loaded"`    // Discord loads Vencord from here right now
	Orbek     bool   `json:"orbek"`     // Orbek's plugin lives here
	Installed string `json:"installed"` // version of DMLogger already in it, if any
	Others    int    `json:"others"`    // other folders in src/userplugins
}

func isVencordSource(d string) bool {
	return exists(filepath.Join(d, "package.json")) && exists(filepath.Join(d, "src", "plugins"))
}

func sameDir(a, b string) bool {
	ca, cb := filepath.Clean(a), filepath.Clean(b)
	if r, err := filepath.EvalSymlinks(ca); err == nil {
		ca = r
	}
	if r, err := filepath.EvalSymlinks(cb); err == nil {
		cb = r
	}
	return strings.EqualFold(ca, cb)
}

func inspectFolder(p string) vencordFolder {
	f := vencordFolder{Path: filepath.Clean(p), Valid: isVencordSource(p)}
	if l := loadedVencord(); l != "" && sameDir(l, p) {
		f.Loaded = true
	}
	up := filepath.Join(p, "src", "userplugins")
	if ents, err := os.ReadDir(up); err == nil {
		for _, e := range ents {
			if !e.IsDir() {
				continue
			}
			switch e.Name() {
			case pluginFolder:
				if b, err := os.ReadFile(filepath.Join(up, e.Name(), "index.tsx")); err == nil {
					if m := rePluginVer.FindSubmatch(b); m != nil {
						f.Installed = string(m[1])
					} else {
						f.Installed = "?" // the old version from before the updater
					}
				}
			case "orbQuests":
				f.Orbek = true
				f.Others++
			default:
				f.Others++
			}
		}
	}
	return f
}

var reRequire = regexp.MustCompile(`"((?:[^"\\]|\\.)*?patcher\.js)"`)

// loadedVencord: the folder Discord's Vencord is loaded from. The Vencord installer puts a tiny app.asar
// into Discord that requires <folder>\dist\patcher.js (or <folder>\patcher.js for the official install).
func loadedVencord() string {
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return ""
	}
	for _, flavour := range []string{"Discord", "DiscordPTB", "DiscordCanary"} {
		apps, _ := filepath.Glob(filepath.Join(local, flavour, "app-*"))
		sort.Sort(sort.Reverse(sort.StringSlice(apps))) // newest first
		for _, a := range apps {
			for _, n := range []string{"app.asar", filepath.Join("app", "index.js")} {
				b, err := os.ReadFile(filepath.Join(a, "resources", n))
				if err != nil || len(b) > 1<<20 { // the real Discord app.asar is big: not patched
					continue
				}
				if m := reRequire.FindSubmatch(b); m != nil {
					p := strings.ReplaceAll(string(m[1]), `\\`, `\`)
					d := filepath.Dir(p)
					if strings.EqualFold(filepath.Base(d), "dist") {
						d = filepath.Dir(d)
					}
					return d
				}
			}
		}
	}
	return ""
}

// orbekVencord: the folder Orbek's setup used, when Orbek is on this computer.
func orbekVencord() string {
	var set struct {
		VencordDir string `json:"vencordDir"`
	}
	if readJSON(filepath.Join(filepath.Dir(dataDir()), "Orbek", "settings.json"), &set) == nil && set.VencordDir != "" {
		return set.VencordDir
	}
	return ""
}

// findVencords lists the Vencord source folders worth offering, the most likely first.
func findVencords() []vencordFolder {
	home, _ := os.UserHomeDir()
	var cands []string
	if l := loadedVencord(); l != "" {
		cands = append(cands, l)
	}
	if o := orbekVencord(); o != "" {
		cands = append(cands, o)
	}
	var info struct {
		VencordDir string `json:"vencordDir"`
	}
	if readJSON(filepath.Join(defaultLogDir(), "install.json"), &info) == nil && info.VencordDir != "" {
		cands = append(cands, info.VencordDir)
	}
	for _, base := range []string{filepath.Join(home, "Documents"), home, filepath.Join(home, "Desktop"), filepath.Join(home, "Downloads")} {
		m, _ := filepath.Glob(filepath.Join(base, "Vencord*"))
		cands = append(cands, m...)
	}
	var out []vencordFolder
	for _, c := range cands {
		dup := false
		for _, o := range out {
			if sameDir(o.Path, c) {
				dup = true
			}
		}
		if dup || !isVencordSource(c) {
			continue
		}
		out = append(out, inspectFolder(c))
	}
	return out
}
