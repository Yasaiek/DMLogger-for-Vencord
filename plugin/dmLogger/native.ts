/*
 * DMLogger for Vencord — część natywna (proces główny Electrona).
 * Tylko tutaj jest dostęp do dysku, do sieci bez CSP Discorda i do uruchamiania programów:
 *   - zapis/odczyt logu (w folderze z ustawień pluginu albo w domyślnym),
 *   - aktualizacje: pobranie nowych plików pluginu z GitHub Releases, sprawdzenie SHA-256,
 *     podmiana TYLKO folderu src/userplugins/dmLogger i przebudowanie Vencorda.
 */

import { spawn } from "child_process";
import { createHash } from "crypto";
import { app, dialog, IpcMainInvokeEvent, shell } from "electron";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { appendFile, copyFile, mkdir, readFile, writeFile } from "fs/promises";
import { dirname, join } from "path";

const REPO = "Yasaiek/DMLogger-for-Vencord";
const FILES = ["index.tsx", "native.ts"];

// ---------- folder logu ----------

/** Domyślny folder: ten sam, którego używa Vencord na swoje dane (%APPDATA%\Vencord\dmLogger). */
function defaultDir(): string {
    const base = process.env.VENCORD_USER_DATA_DIR ?? join(app.getPath("userData"), "..", "Vencord");
    return join(base, "dmLogger");
}

function logDir(custom?: string): string {
    return custom && custom.trim() ? custom.trim() : defaultDir();
}

async function ensureDir(custom?: string): Promise<string> {
    const dir = logDir(custom);
    await mkdir(dir, { recursive: true });
    return dir;
}

export function getDefaultDir(_: IpcMainInvokeEvent): string {
    return defaultDir();
}

/** Dopisuje wpis do dm-log.txt (czytelny) i dm-log.jsonl (po jednym JSON-ie na linię). */
export async function appendLog(_: IpcMainInvokeEvent, dir: string, text: string, json: string): Promise<void> {
    const d = await ensureDir(dir);
    await Promise.all([
        appendFile(join(d, "dm-log.txt"), text, "utf8"),
        appendFile(join(d, "dm-log.jsonl"), json, "utf8")
    ]);
}

/** Zwraca ostatnie `limit` wpisów z pliku, od najnowszego. */
export async function readRecent(_: IpcMainInvokeEvent, dir: string, limit: number): Promise<any[]> {
    let raw = "";
    try {
        raw = await readFile(join(logDir(dir), "dm-log.jsonl"), "utf8");
    } catch {
        return [];
    }
    const out: any[] = [];
    for (const line of raw.split("\n").filter(Boolean).slice(-limit).reverse()) {
        try { out.push(JSON.parse(line)); } catch { /* uszkodzona linia – pomiń */ }
    }
    return out;
}

/** Czyści oba pliki logu. */
export async function clearLog(_: IpcMainInvokeEvent, dir: string): Promise<void> {
    const d = await ensureDir(dir);
    await Promise.all([
        writeFile(join(d, "dm-log.txt"), "", "utf8"),
        writeFile(join(d, "dm-log.jsonl"), "", "utf8")
    ]);
}

/** Otwiera folder z logiem w eksploratorze. */
export async function openFolder(_: IpcMainInvokeEvent, dir: string): Promise<void> {
    await shell.openPath(await ensureDir(dir));
}

/** Kopiuje dm-log.* ze starego folderu do nowego, jeśli w nowym ich jeszcze nie ma. */
export async function moveLogs(_: IpcMainInvokeEvent, fromDir: string, toDir: string): Promise<void> {
    const from = logDir(fromDir), to = logDir(toDir);
    if (from.toLowerCase() === to.toLowerCase()) return;
    await mkdir(to, { recursive: true });
    for (const n of ["dm-log.txt", "dm-log.jsonl"]) {
        const src = join(from, n), dst = join(to, n);
        if (existsSync(src) && !existsSync(dst)) await copyFile(src, dst);
    }
}

/**
 * Okno „wybierz folder”. Zwraca wybraną ścieżkę albo "" (anulowano).
 * Jeśli w nowym folderze nie ma jeszcze logu, a w starym jest, kopiuje go do nowego.
 */
export async function pickFolder(e: IpcMainInvokeEvent, current: string): Promise<string> {
    const r = await dialog.showOpenDialog({
        title: "DMLogger",
        defaultPath: logDir(current),
        properties: ["openDirectory", "createDirectory"]
    });
    if (r.canceled || !r.filePaths[0]) return "";
    await moveLogs(e, current, r.filePaths[0]);
    return r.filePaths[0];
}

// ---------- aktualizacje ----------

interface VersionInfo {
    version: string;
    notes?: string;
    notesI18n?: Record<string, string>; // opis zmian w innych językach (pl, de, …)
    files: Record<string, string>; // nazwa pliku -> sha256
}

interface UpdState {
    running: boolean;
    done: boolean;
    error: string;
    lines: string[];
}

const upd: UpdState = { running: false, done: false, error: "", lines: [] };

function say(s: string) {
    upd.lines.push(s);
    if (upd.lines.length > 300) upd.lines.splice(0, upd.lines.length - 300);
}

async function get(url: string): Promise<Response> {
    const res = await fetch(url, { headers: { "User-Agent": "DMLogger-for-Vencord", "Cache-Control": "no-cache" } });
    const host = new URL(res.url).hostname;
    if (host !== "github.com" && host !== "api.github.com" && !host.endsWith(".githubusercontent.com"))
        throw new Error("nieoczekiwany serwer: " + host);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res;
}

/** Tag najnowszego wydania (API GitHuba; „latest/download” potrafi kilka minut pokazywać poprzednie). */
async function latestTag(): Promise<string> {
    try {
        const r = await (await get(`https://api.github.com/repos/${REPO}/releases/latest`)).json();
        if (typeof r.tag_name === "string" && /^v?\d+(\.\d+){1,3}$/.test(r.tag_name)) return r.tag_name;
    } catch { /* limit API – spróbujemy przez latest/download */ }
    return "";
}

async function fetchInfo(tag: string): Promise<VersionInfo> {
    const url = tag
        ? `https://github.com/${REPO}/releases/download/${tag}/version.json`
        : `https://github.com/${REPO}/releases/latest/download/version.json`;
    const info = await (await get(url)).json() as VersionInfo;
    if (!info?.version || !info.files) throw new Error("zły version.json");
    for (const f of FILES) if (!/^[0-9a-f]{64}$/i.test(info.files[f] ?? "")) throw new Error("brak sumy SHA-256 dla " + f);
    return info;
}

/** Sprawdza najnowsze wydanie. */
export async function checkUpdate(_: IpcMainInvokeEvent): Promise<{ version: string; notes: string; notesI18n: Record<string, string>; }> {
    const info = await fetchInfo(await latestTag());
    return { version: info.version, notes: info.notes ?? "", notesI18n: info.notesI18n ?? {} };
}

export function updateStatus(_: IpcMainInvokeEvent): UpdState {
    return { ...upd, lines: [...upd.lines] };
}

/** Folder źródeł Vencorda. Kod natywny siedzi zbudowany w <Vencord>/dist, więc źródła są piętro wyżej. */
function vencordDir(): string {
    for (const d of [join(__dirname, ".."), process.env.VENCORD_USER_DATA_DIR ?? ""]) {
        if (d && existsSync(join(d, "package.json")) && existsSync(join(d, "src"))) return d;
    }
    return "";
}

interface Tools { node: string; pnpm: string; }

function pnpmEntry(dir: string): string {
    const base = join(dir, "node_modules", "pnpm", "bin");
    for (const n of ["pnpm.cjs", "pnpm.mjs", "pnpm.js"]) if (existsSync(join(base, n))) return join(base, n);
    return "";
}

function findNode(dir: string, depth = 0): string {
    if (depth > 3 || !existsSync(dir)) return "";
    if (existsSync(join(dir, "node.exe"))) return join(dir, "node.exe");
    try {
        for (const e of readdirSync(dir)) {
            const p = join(dir, e);
            if (statSync(p).isDirectory()) {
                const r = findNode(p, depth + 1);
                if (r) return r;
            }
        }
    } catch { /* brak dostępu */ }
    return "";
}

/** Node i pnpm: zapisane przez instalator, z narzędzi instalatora/Orbka, albo (instalacja ręczna) z PATH. */
function findTools(): Tools | null {
    const tryDir = (tools: string): Tools | null => {
        if (!existsSync(tools)) return null;
        const node = findNode(join(tools, "node"));
        if (!node) return null;
        for (const p of readdirSync(tools).filter(n => n.startsWith("pnpm-")).sort().reverse()) {
            const e = pnpmEntry(join(tools, p));
            if (e) return { node, pnpm: e };
        }
        return null;
    };
    try {
        const cfg = JSON.parse(readFileSync(join(defaultDir(), "install.json"), "utf8"));
        if (cfg.node && cfg.pnpm && existsSync(cfg.node) && existsSync(cfg.pnpm)) return { node: cfg.node, pnpm: cfg.pnpm };
    } catch { /* bez instalatora */ }
    const local = process.env.LOCALAPPDATA ?? "";
    for (const t of [join(local, "Yasaiek", "DMLogger", "tools"), join(local, "Yasaiek", "Orbek", "tools")]) {
        const r = tryDir(t);
        if (r) return r;
    }
    return null;
}

function run(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, shellMode = false): Promise<void> {
    return new Promise((resolve, reject) => {
        const p = spawn(cmd, args, { cwd, env, windowsHide: true, shell: shellMode });
        let buf = "";
        const onData = (d: Buffer) => {
            buf += d.toString();
            const parts = buf.split(/\r?\n|\r/);
            buf = parts.pop() ?? "";
            for (const l of parts) {
                const t = l.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").trim();
                if (t) say(t);
            }
        };
        p.stdout?.on("data", onData);
        p.stderr?.on("data", onData);
        p.on("error", reject);
        p.on("close", code => code === 0 ? resolve() : reject(new Error(`${args.join(" ")}: kod ${code}`)));
    });
}

/**
 * Commit i zdalne repo czytane prosto z plików .git (bez programu git).
 * Build Vencorda pyta o nie gita, a Discord uruchomiony przez swój updater często nie ma gita w PATH.
 */
function gitInfo(vdir: string): { hash: string; remote: string; } {
    const out = { hash: "unknown", remote: "Vendicated/Vencord" };
    for (const n of [".vencord-commit", ".orbek-vencord-commit"]) { // Vencord pobrany jako zip przez instalator/Orbka
        try {
            const c = readFileSync(join(vdir, n), "utf8").trim();
            if (/^[0-9a-f]{40}$/.test(c)) { out.hash = c.slice(0, 7); break; }
        } catch { /* brak */ }
    }
    const git = join(vdir, ".git");
    try {
        const head = readFileSync(join(git, "HEAD"), "utf8").trim();
        let sha = "";
        if (head.startsWith("ref: ")) {
            const ref = head.slice(5);
            try { sha = readFileSync(join(git, ref), "utf8").trim(); } catch {
                const packed = readFileSync(join(git, "packed-refs"), "utf8");
                sha = packed.split("\n").find(l => l.endsWith(" " + ref))?.split(" ")[0] ?? "";
            }
        } else sha = head;
        if (/^[0-9a-f]{40}$/.test(sha)) out.hash = sha.slice(0, 7);
    } catch { /* nie repozytorium */ }
    try {
        const cfg = readFileSync(join(git, "config"), "utf8");
        const url = cfg.match(/\[remote "origin"\][^[]*?url\s*=\s*(\S+)/)?.[1] ?? "";
        const m = url.match(/github\.com[/:]([^/]+\/[^/.\s]+)/);
        if (m) out.remote = m[1];
    } catch { /* brak */ }
    return out;
}

async function build(vdir: string) {
    const env: NodeJS.ProcessEnv = { ...process.env, CI: "1", npm_config_update_notifier: "false" };
    const g = gitInfo(vdir);
    env.VENCORD_HASH ||= g.hash;
    env.VENCORD_REMOTE ||= g.remote;
    say(`Vencord ${g.hash} (${g.remote})`);
    const tools = findTools();
    if (tools) {
        env.PATH = dirname(tools.node) + ";" + (env.PATH ?? "");
        say("pnpm build…");
        await run(tools.node, [tools.pnpm, "build"], vdir, env);
    } else {
        say("pnpm build… (pnpm z PATH)");
        await run("pnpm", ["build"], vdir, env, true);
    }
}

/**
 * Pobiera nową wersję i przebudowuje Vencorda. Działa w tle; postęp czyta updateStatus().
 * Rusza wyłącznie src/userplugins/dmLogger — inne pluginy (np. Orbek) i ustawienia zostają.
 */
export function installUpdate(_: IpcMainInvokeEvent): boolean {
    if (upd.running) return false;
    upd.running = true; upd.done = false; upd.error = ""; upd.lines = [];
    (async () => {
        const vdir = vencordDir();
        if (!vdir) throw new Error("nie znalazłem źródeł Vencorda (folder z package.json i src)");
        const pdir = join(vdir, "src", "userplugins", "dmLogger");
        say("Vencord: " + vdir);
        say("Sprawdzam najnowsze wydanie…");
        const tag = await latestTag();
        const info = await fetchInfo(tag);
        const base = `https://github.com/${REPO}/releases/download/${tag || "v" + info.version}/`;
        // every file the release lists (newer versions may bring more than index.tsx and native.ts)
        const names = Object.keys(info.files).filter(f => /^[\w.-]+\.(tsx?|css|json)$/.test(f));
        const got: Record<string, Buffer> = {};
        for (const f of names) {
            say("Pobieram " + f + "…");
            const buf = Buffer.from(await (await get(base + f)).arrayBuffer());
            const sum = createHash("sha256").update(buf).digest("hex");
            if (sum.toLowerCase() !== info.files[f].toLowerCase()) throw new Error(f + ": zła suma SHA-256");
            got[f] = buf;
        }
        say("SHA-256 OK");
        // kopia starych plików – wracają, jeśli build się nie uda
        const old: Record<string, Buffer | null> = {};
        for (const f of names) old[f] = existsSync(join(pdir, f)) ? await readFile(join(pdir, f)) : null;
        await mkdir(pdir, { recursive: true });
        for (const f of names) await writeFile(join(pdir, f), got[f]);
        say("Pliki pluginu podmienione → " + pdir);
        try {
            await build(vdir);
        } catch (e) {
            say("Build nie wyszedł – przywracam poprzednią wersję plików.");
            for (const f of names) if (old[f]) await writeFile(join(pdir, f), old[f]!);
            throw e;
        }
        say("Gotowe: DMLogger " + info.version);
    })().then(
        () => { upd.done = true; },
        e => { upd.error = String(e?.message ?? e); say("✖ " + upd.error); }
    ).finally(() => { upd.running = false; });
    return true;
}
