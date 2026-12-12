package main

// DMLogger for Vencord – the installer.
//
// A small program: a local web server on 127.0.0.1 plus a compact app window of Edge/Chrome that shows
// ui/index.html. It does one job – put the DMLogger plugin into a Vencord source folder, build Vencord and
// hook it into Discord – and quits when its window is closed. It has no settings of its own: everything about
// the plugin (where messages are saved, update checks) is set in the plugin's settings inside Discord.

import (
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"time"
)

// version is the version of the whole project (installer and plugin share it). The release workflow
// reads PLUGIN_VERSION from plugin/dmLogger/index.tsx and passes it here with -ldflags.
var version = "dev"

const appName = "DMLogger for Vencord"

//go:embed ui
var uiFS embed.FS

type server struct {
	key        string
	lastPing   atomic.Int64
	setup      *setupState
	autoUpdate atomic.Bool // started by "Update everything" after the installer updated itself: the window runs it at once
}

func randHex(n int) string {
	b := make([]byte, n/2)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func main() {
	loadDicts()
	if os.Getenv("DMLOGGER_VERSION") != "" {
		version = os.Getenv("DMLOGGER_VERSION")
	}
	cleanupSelfUpdate()

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fmt.Fprintln(os.Stderr, "cannot open a local port:", err)
		os.Exit(1)
	}
	s := &server{key: randHex(32), setup: &setupState{}}
	s.lastPing.Store(time.Now().Unix())
	s.autoUpdate.Store(contains(os.Args[1:], updateAllArg))
	url := fmt.Sprintf("http://127.0.0.1:%d/?k=%s", ln.Addr().(*net.TCPAddr).Port, s.key)
	go http.Serve(ln, s.routes())

	if os.Getenv("DMLOGGER_NO_WINDOW") != "" { // development: open the address yourself
		fmt.Println(url)
		select {}
	}
	if win := openWindow(url); win != nil {
		// the installer lives as long as its window
		win.Wait()
		if !s.setup.busy() {
			os.Exit(0)
		}
		// closed in the middle of the work: finish it, then quit
		for s.setup.busy() {
			time.Sleep(time.Second)
		}
		os.Exit(0)
	}
	// no Edge/Chrome: the page runs in the default browser and pings; quit when it is gone
	for {
		time.Sleep(5 * time.Second)
		if time.Since(time.Unix(s.lastPing.Load(), 0)) > 30*time.Second && !s.setup.busy() {
			os.Exit(0)
		}
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	sub, _ := fs.Sub(uiFS, "ui")
	files := http.FileServer(http.FS(sub))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		files.ServeHTTP(w, r)
	})
	api := func(path string, h func(r *http.Request) (any, error)) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			// every call carries the key from the window's address: no other page can drive the installer
			if r.Header.Get("X-Key") != s.key || r.Header.Get("Origin") != "" && !strings.HasPrefix(r.Header.Get("Origin"), "http://127.0.0.1:") {
				http.Error(w, "forbidden", 403)
				return
			}
			s.lastPing.Store(time.Now().Unix())
			out, err := h(r)
			w.Header().Set("Content-Type", "application/json")
			if err != nil {
				w.WriteHeader(500)
				json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
				return
			}
			json.NewEncoder(w).Encode(out)
		})
	}
	body := func(r *http.Request, v any) error {
		return json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(v)
	}

	api("/api/info", func(r *http.Request) (any, error) {
		return map[string]any{
			"version": version, "plugin": pluginVersion(), "lang": matchLang(systemLocale()),
			"os": runtime.GOOS, "folders": findVencords(), "logDir": defaultLogDir(),
			"sunbird": findSunbird(), "sunbirdLogDir": sunbirdLogDir(),
			"autoUpdate": s.autoUpdate.Swap(false), // once: a later refresh of the window does not run it again
		}, nil
	})
	api("/api/ping", func(r *http.Request) (any, error) { return true, nil })
	api("/api/pick", func(r *http.Request) (any, error) {
		home, _ := os.UserHomeDir()
		p := pickFolder("Vencord", filepath.Join(home, "Documents"))
		if p == "" {
			return map[string]any{"path": ""}, nil
		}
		f := inspectFolder(p)
		return f, nil
	})
	api("/api/run", func(r *http.Request) (any, error) {
		var req struct {
			Action string `json:"action"` // install | repair | uninstall | update (everywhere DMLogger already is)
			Dir    string  `json:"dir"`    // "" = download a fresh Vencord
			To     targets `json:"to"`     // Vencord, Sunbird or both (none = Vencord, as before)
		}
		if err := body(r, &req); err != nil {
			return nil, err
		}
		if req.Action == "update" {
			dir, to, err := updatePlaces()
			if err != nil {
				return nil, err
			}
			req.Action, req.Dir, req.To = "install", dir, to
		}
		if !s.setup.start(req.Action, req.Dir, req.To) {
			return nil, fmt.Errorf("busy")
		}
		return true, nil
	})
	api("/api/state", func(r *http.Request) (any, error) { return s.setup.view(), nil })
	api("/api/update", func(r *http.Request) (any, error) { return checkSelfUpdate(), nil })
	api("/api/selfupdate", func(r *http.Request) (any, error) {
		if s.setup.busy() {
			return nil, fmt.Errorf("busy")
		}
		var req struct {
			Then string `json:"then"` // "update": the new installer updates DMLogger everywhere as soon as it opens
		}
		body(r, &req)
		if req.Then == "update" {
			return true, applySelfUpdate(updateAllArg)
		}
		return true, applySelfUpdate()
	})
	api("/api/open", func(r *http.Request) (any, error) {
		var req struct {
			What string `json:"what"`
		}
		body(r, &req)
		switch req.What {
		case "logs":
			os.MkdirAll(defaultLogDir(), 0o755)
			openPath(defaultLogDir())
		case "sunbirdLogs":
			if d := sunbirdLogDir(); d != "" {
				openPath(d)
			}
		case "sunbird":
			openPath("https://sunbird.tools/")
		case "repo":
			openPath("https://github.com/" + repo)
		case "site":
			openPath("https://yasaiek.github.io/DMLogger-for-Vencord/")
		case "manual":
			openPath("https://github.com/" + repo + "#manual-install")
		default:
			if strings.HasPrefix(req.What, "dir:") {
				openPath(strings.TrimPrefix(req.What, "dir:"))
			}
		}
		return true, nil
	})
	return mux
}

// ---- the window ----

func findBrowser() string {
	if p := os.Getenv("DMLOGGER_BROWSER"); p != "" {
		return p
	}
	if runtime.GOOS != "windows" {
		for _, n := range []string{"microsoft-edge", "google-chrome", "chromium"} {
			if p, err := exec.LookPath(n); err == nil {
				return p
			}
		}
		return ""
	}
	for _, rel := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`, `BraveSoftware\Brave-Browser\Application\brave.exe`} {
		for _, root := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")} {
			if root == "" {
				continue
			}
			if st, err := os.Stat(filepath.Join(root, rel)); err == nil && !st.IsDir() {
				return filepath.Join(root, rel)
			}
		}
	}
	return ""
}

// openWindow shows the installer as a small chromeless app window with its own short-lived profile.
// It returns the window's process, or nil when the page went to the default browser instead.
func openWindow(url string) *os.Process {
	exe := findBrowser()
	if exe != "" {
		prof := filepath.Join(os.TempDir(), "dmlogger-setup-"+randHex(8))
		cmd := exec.Command(exe, "--app="+url, "--user-data-dir="+prof, "--window-size=440,640",
			"--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-extensions",
			"--disable-background-networking", "--install-autogenerated-theme=88,101,242")
		if err := cmd.Start(); err == nil {
			go func() {
				cmd.Wait()
				os.RemoveAll(prof)
			}()
			return cmd.Process
		}
	}
	openPath(url)
	return nil
}
