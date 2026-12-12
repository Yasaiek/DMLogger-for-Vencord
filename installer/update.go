package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// The installer updates itself from the project's GitHub releases. Every release carries version.json:
//   { "version", "notes", "files": { "index.tsx": sha256, "native.ts": sha256 },
//     "installer": { "sha256", "size" } }
// The plugin inside Discord reads the same file for its own updates.

const selfAsset = "DMLogger-Setup-update.bin" // own copy, so updates do not count as downloads of the .exe

type relInfo struct {
	Version   string `json:"version"`
	Notes     string `json:"notes"`
	Installer struct {
		SHA256 string `json:"sha256"`
		Size   int64  `json:"size"`
	} `json:"installer"`
}

var latestRel *relInfo

func trustedHost(h string) bool {
	h = strings.ToLower(h)
	return h == "github.com" || h == "api.github.com" || strings.HasSuffix(h, ".githubusercontent.com")
}

func ghGet(u string, timeout time.Duration) (*http.Response, error) {
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", "DMLogger-Setup/"+version)
	req.Header.Set("Cache-Control", "no-cache")
	res, err := (&http.Client{Timeout: timeout}).Do(req)
	if err != nil {
		return nil, err
	}
	if !trustedHost(res.Request.URL.Hostname()) {
		res.Body.Close()
		return nil, errors.New("unexpected host " + res.Request.URL.Hostname())
	}
	if res.StatusCode != 200 {
		res.Body.Close()
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	return res, nil
}

var reTag = regexp.MustCompile(`^v?\d+(\.\d+){1,3}$`)

func latestTag() string {
	res, err := ghGet("https://api.github.com/repos/"+repo+"/releases/latest", 15*time.Second)
	if err != nil {
		return ""
	}
	defer res.Body.Close()
	var r struct {
		Tag string `json:"tag_name"`
	}
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&r) != nil || !reTag.MatchString(r.Tag) {
		return ""
	}
	return r.Tag
}

// checkSelfUpdate: { current, latest, available, notes } – "latest" empty when GitHub could not be asked.
func checkSelfUpdate() map[string]any {
	out := map[string]any{"current": version, "latest": "", "available": false}
	u := "https://github.com/" + repo + "/releases/latest/download/version.json"
	if t := latestTag(); t != "" {
		u = "https://github.com/" + repo + "/releases/download/" + t + "/version.json"
	}
	res, err := ghGet(u, 20*time.Second)
	if err != nil {
		return out
	}
	defer res.Body.Close()
	var r relInfo
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&r) != nil || r.Version == "" {
		return out
	}
	latestRel = &r
	out["latest"], out["notes"] = r.Version, r.Notes
	out["available"] = version != "dev" && newer(r.Version, version) && len(r.Installer.SHA256) == 64
	return out
}

// updateAllArg: the new installer, started by "Update everything" after updating itself, runs that at once.
const updateAllArg = "--update-all"

// updatePlaces: where DMLogger is installed now – the Vencord folder that has it (the one Discord loads first)
// and Sunbird – for "Update everything".
func updatePlaces() (string, targets, error) {
	var t targets
	dir := ""
	for _, f := range findVencords() {
		if f.Installed != "" && (dir == "" || f.Loaded) {
			dir = f.Path
		}
	}
	t.Vencord = dir != ""
	t.Sunbird = findSunbird().Installed != ""
	if !t.Vencord && !t.Sunbird {
		return "", t, errors.New("DMLogger is not installed anywhere yet: install it first")
	}
	return dir, t, nil
}

// applySelfUpdate downloads the new installer next to this one, checks its SHA-256, swaps the files
// and starts the new copy (which opens its own window, with args); this copy quits.
func applySelfUpdate(args ...string) error {
	r := latestRel
	if r == nil || len(r.Installer.SHA256) != 64 {
		return errors.New("no update")
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if p, err := filepath.EvalSymlinks(exe); err == nil {
		exe = p
	}
	res, err := ghGet("https://github.com/"+repo+"/releases/download/v"+r.Version+"/"+selfAsset, 10*time.Minute)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	tmp, old := exe+".new", exe+".old"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(f, h), io.LimitReader(res.Body, 200<<20))
	f.Close()
	if err == nil && r.Installer.Size > 0 && n != r.Installer.Size {
		err = fmt.Errorf("size %d, expected %d", n, r.Installer.Size)
	}
	if err == nil && !strings.EqualFold(hex.EncodeToString(h.Sum(nil)), r.Installer.SHA256) {
		err = errors.New("checksum mismatch")
	}
	if err != nil {
		os.Remove(tmp)
		return err
	}
	os.Remove(old)
	if err := os.Rename(exe, old); err != nil { // a running exe can be renamed, not overwritten
		os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, exe); err != nil {
		os.Rename(old, exe)
		return err
	}
	if err := exec.Command(exe, args...).Start(); err != nil {
		os.Remove(exe)
		os.Rename(old, exe)
		return err
	}
	go func() {
		time.Sleep(500 * time.Millisecond)
		os.Exit(0)
	}()
	return nil
}

func cleanupSelfUpdate() {
	exe, err := os.Executable()
	if err != nil {
		return
	}
	os.Remove(exe + ".new")
	go func() {
		for i := 0; i < 10; i++ {
			if err := os.Remove(exe + ".old"); err == nil || os.IsNotExist(err) {
				return
			}
			time.Sleep(2 * time.Second)
		}
	}()
}
