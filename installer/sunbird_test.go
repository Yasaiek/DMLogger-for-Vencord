package main

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// fakeLocal: an empty %LOCALAPPDATA% with Sunbird in it, its saved Discord set to discord (relative, "" = none).
func fakeLocal(t *testing.T, discord string) string {
	t.Helper()
	local := t.TempDir()
	t.Setenv("LOCALAPPDATA", local)
	put(t, filepath.Join(local, "Sunbird", "sunbird.exe"), "")
	if discord != "" {
		put(t, filepath.Join(local, "Sunbird", "discord.txt"), filepath.Join(local, discord)+"\r\n")
	}
	return local
}

func put(t *testing.T, p, s string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
		t.Fatal(err)
	}
}

func read(p string) string { b, _ := os.ReadFile(p); return string(b) }

// rel: the paths without local, with forward slashes.
func rel(local string, ps []string) []string {
	out := []string{}
	for _, p := range ps {
		r, _ := filepath.Rel(local, p)
		out = append(out, filepath.ToSlash(r))
	}
	return out
}

func TestSunbirdHomes(t *testing.T) {
	for _, c := range []struct {
		name, discord string
		files         []string
		homes, aside  []string
	}{
		{"Sunbird never started", "", nil, []string{"DiscordPhoenix/sunbird"}, nil},
		{"Sunbird's mirror", "DiscordPhoenix/app", []string{"DiscordPhoenix/app/Discord.exe"}, []string{"DiscordPhoenix/sunbird"}, nil},
		{"0.8.2, the saved build gone", "Discord/phoenix-2.0.1", []string{"Discord/Update.exe", "DiscordPhoenix/sunbird/plugins.json"},
			[]string{"Discord/phoenix/sunbird", "DiscordPhoenix/sunbird"}, nil},
		{"moved, Sunbird not started since", "Discord/phoenix-2.0.1", []string{"Discord/Update.exe", "Discord-PhoenixData/cache/x"},
			[]string{"Discord-PhoenixData/sunbird"}, nil},
		{"moved, the install itself saved", "Discord", []string{"Discord/Update.exe", "Discord-PhoenixData/sunbird/plugins.json",
			"Discord/phoenix/sunbird/plugins.json", "Discord-PhoenixData.unmerged-2/sunbird/x", "Discord-PhoenixData.unmerged-10/sunbird/x",
			"Discord-PhoenixData.unmerged-3/sunbird.restored/x", "Discord-PhoenixData.unmerged-x/sunbird/x"},
			[]string{"Discord-PhoenixData/sunbird"},
			[]string{"Discord/phoenix/sunbird", "Discord-PhoenixData.unmerged-10/sunbird", "Discord-PhoenixData.unmerged-2/sunbird"}},
		{"moved PTB beside Stable", "DiscordPTB/phoenix-2.0.1", []string{"DiscordPTB/Update.exe", "DiscordPTB-PhoenixData/sunbird/x", "Discord/phoenix/sunbird/x"},
			[]string{"DiscordPTB-PhoenixData/sunbird", "Discord/phoenix/sunbird"}, nil},
		{"an install elsewhere", "Programs/Discord/phoenix-2.0.1", []string{"Programs/Discord/Update.exe", "Programs/Discord-PhoenixData/sunbird/x", "Programs/Discord-PhoenixData.unmerged-1/sunbird/x"},
			[]string{"Programs/Discord-PhoenixData/sunbird"}, []string{"Programs/Discord-PhoenixData.unmerged-1/sunbird"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			local := fakeLocal(t, c.discord)
			for _, f := range c.files {
				put(t, filepath.Join(local, f), "{}")
			}
			if got := rel(local, sunbirdHomes()); !reflect.DeepEqual(got, c.homes) {
				t.Errorf("homes %v, want %v", got, c.homes)
			}
			if got := rel(local, sunbirdSetAside()); strings.Join(got, "|") != strings.Join(c.aside, "|") {
				t.Errorf("set aside %v, want %v", got, c.aside)
			}
		})
	}
}

func TestSetAsideSunbird(t *testing.T) {
	local := fakeLocal(t, "Discord/phoenix-2.0.1")
	live, old := filepath.Join(local, "Discord-PhoenixData", "sunbird"), filepath.Join(local, "Discord-PhoenixData.unmerged-1", "sunbird")
	put(t, filepath.Join(local, "Discord", "Update.exe"), "")
	put(t, filepath.Join(live, "plugins", "x.wasm"), "")
	put(t, filepath.Join(old, "storage", "dmlogger.json"), `{"log":[]}`)
	put(t, filepath.Join(old, "plugins", "dmlogger.wasm"), "old")
	choices := `{"enabled":["other"],"settings":{"dmlogger":{"theme":"vapor"},"other":{"a":1}}}`
	put(t, filepath.Join(old, "plugins.json"), choices)

	if from, err := carryOverSunbird(live, append(sunbirdSetAside(), sunbirdHomes()...)); err != nil || from != old {
		t.Fatalf("carried from %q, %v", from, err)
	}
	if got := read(filepath.Join(live, "storage", "dmlogger.json")); got != `{"log":[]}` {
		t.Errorf("log %q", got)
	}
	if got := read(filepath.Join(live, "plugins.json")); got != choices {
		t.Errorf("plugins.json %q", got)
	}
	if err := new(setupState).uninstallSunbird(); err != nil {
		t.Fatal(err)
	}
	if exists(filepath.Join(old, "plugins", "dmlogger.wasm")) {
		t.Error("the set-aside plugin stays, so Sunbird would bring it back")
	}
}
