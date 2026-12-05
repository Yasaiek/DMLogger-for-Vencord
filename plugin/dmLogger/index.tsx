/*
 * DMLogger for Vencord (by Sówka) — https://github.com/Yasaiek/DMLogger-for-Vencord
 *
 *  - Na czacie (własny kod, bez MessageLogger):
 *      usunięte wiadomości zostają widoczne z czerwoną plakietką "usunięto",
 *      edytowane dostają pod spodem starą treść. Działa tylko w bieżącej sesji
 *      — po restarcie Discord ściąga czat od nowa z serwera, gdzie usuniętych
 *      już nie ma (tego nie da się obejść żadnym pluginem).
 *  - Na dysku (trwałe): domyślnie %APPDATA%\Vencord\dmLogger\dm-log.txt (+ .jsonl),
 *      folder można zmienić w ustawieniach pluginu.
 *  - Aktualizacje: plugin sam sprawdza GitHub Releases i pyta w Discordzie, czy pobrać.
 *  - Panel: ikonka w prawym górnym rogu (Vencord Toolbox) + przycisk przy polu
 *      pisania → lista ostatnich usuniętych/edytowanych (czytana z pliku,
 *      więc przeżywa restart): co, gdzie (DM/serwer/kanał), kto, kiedy.
 *
 *  Co jest logowane / pokazywane:
 *    - wszystkie prywatne DM-y: zawsze
 *    - grupy DM: opcjonalnie (przełącznik)
 *    - serwery: tylko zaznaczone (prawoklik na serwer → "Loguj ten serwer")
 */

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { findGroupChildrenByChildId, NavContextMenuPatchCallback } from "@api/ContextMenu";
import * as DataStore from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { Text } from "@components/Text";
import { ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalRoot, ModalSize, openModal } from "@utils/modal";
import { relaunch } from "@utils/native";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import {
    ChannelStore, FluxDispatcher, GuildStore, Menu, MessageStore, NavigationRouter,
    Parser, TextInput, UserStore, useEffect, useState
} from "@webpack/common";

// Vencord usunął typ ModalProps z @utils/modal — wystarczy nam to, co modal dostaje od openModal
type ModalProps = { transitionState: any; onClose: () => void; };

const Native = VencordNative.pluginHelpers.DMLogger as PluginNative<typeof import("./native")>;

/** Wersja pluginu — wydanie na GitHubie powstaje, gdy ta liczba wzrośnie. */
export const PLUGIN_VERSION = "1.0.0";
const REPO_URL = "https://github.com/Yasaiek/DMLogger-for-Vencord";

type Kind = "USUNIĘTO" | "EDYTOWANO";

interface CachedMsg {
    content: string;
    authorId: string;
    authorName: string;
    attachments: string[];
    timestamp: string;
}

interface LogEntry {
    at: string;
    kind: Kind;
    channelId: string;
    guildId: string | null;
    where: string;
    messageId: string;
    authorId: string | null;
    author: string | null;
    sentAt: string | null;
    content: string | null;
    newContent: string | null;
    attachments: string[];
}

// Discord NIE wysyła treści przy usunięciu — dlatego trzymamy w pamięci
// wszystko co przeszło przez klienta w tej sesji, żeby wiedzieć co usunięto.
const cache = new Map<string, CachedMsg>();
const MAX_CACHE = 30000;

// Stan dla podglądu w chacie:
const deletedIds = new Set<string>();              // wiadomości oznaczone jako usunięte
// id -> wszystkie poprzednie wersje wiadomości (od najstarszej), aktualna treść to sama wiadomość
interface EditVersion { content: string; at: number; }
const editHistory = new Map<string, EditVersion[]>();

// ---------- "widma": usunięte wiadomości trzymane między restartami ----------
//
// Discord po restarcie ściąga wiadomości od nowa z serwera, więc usuniętych już tam
// nie ma. Dlatego przy usunięciu robimy pełny zrzut wiadomości (w formacie surowego
// API Discorda) do IndexedDB Vencorda, a potem przy LOAD_MESSAGES_SUCCESS wstrzykujemy
// je z powrotem do listy – Discord renderuje je jak zwykłe wiadomości, a nasza
// plakietka oznacza je jako usunięte.

interface Ghost {
    raw: any;        // surowa wiadomość w formacie API (id, content, author, attachments…)
    deletedAt: number;
}

const GHOSTS_KEY = "DMLogger_ghosts";
const EDITS_KEY = "DMLogger_edits";
const HIDDEN_KEY = "DMLogger_hidden";
const MAX_GHOSTS_PER_CHANNEL = 300;
const MAX_EDITS = 3000;

// channelId -> messageId -> Ghost
let ghosts: Record<string, Record<string, Ghost>> = {};
// messageId -> { channelId, at (ostatnia edycja), history: poprzednie wersje od najstarszej }
interface EditRecord { channelId: string; at: number; history: EditVersion[]; before?: string; }
let edits: Record<string, EditRecord> = {};
const MAX_VERSIONS = 50; // max zapamiętanych wersji jednej wiadomości
// id wiadomości, które użytkownik ręcznie ukrył — import z pliku ich nie przywraca
let hidden: string[] = [];
const hiddenSet = new Set<string>();

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
        saveTimer = undefined;
        try {
            await DataStore.set(GHOSTS_KEY, ghosts);
            await DataStore.set(EDITS_KEY, edits);
            await DataStore.set(HIDDEN_KEY, hidden);
        } catch (e) {
            console.error("[DMLogger] Nie udało się zapisać widm:", e);
        }
    }, 400);
}

async function loadPersisted() {
    try {
        ghosts = (await DataStore.get(GHOSTS_KEY)) ?? {};
        edits = (await DataStore.get(EDITS_KEY)) ?? {};
        hidden = (await DataStore.get(HIDDEN_KEY)) ?? [];
    } catch (e) {
        console.error("[DMLogger] Nie udało się wczytać widm:", e);
        ghosts = {};
        edits = {};
        hidden = [];
    }
    hiddenSet.clear();
    for (const id of hidden) hiddenSet.add(id);

    // migracja edycji ze starego formatu (jedno pole "before") na listę wersji
    for (const e of Object.values(edits)) {
        if (!Array.isArray(e.history)) {
            e.history = [{ content: e.before ?? "", at: e.at }];
            delete e.before;
        }
    }

    // dołóż to, co jest w pliku logu, a czego nie ma jeszcze w bazie widm
    // (wiadomości usunięte zanim ta funkcja istniała)
    await importFromLog();

    // wyrzuć stare (ustawienie ghostDays), zbuduj stan w pamięci
    const maxAge = Math.max(0, settings.store.ghostDays) * 86_400_000;
    const cutoff = maxAge > 0 ? Date.now() - maxAge : 0;
    let changed = false;

    for (const chId of Object.keys(ghosts)) {
        for (const [id, g] of Object.entries(ghosts[chId])) {
            if (cutoff && g.deletedAt < cutoff) { delete ghosts[chId][id]; changed = true; continue; }
            deletedIds.add(id);
        }
        if (Object.keys(ghosts[chId]).length === 0) { delete ghosts[chId]; changed = true; }
    }
    for (const [id, e] of Object.entries(edits)) {
        if (cutoff && e.at < cutoff) { delete edits[id]; changed = true; continue; }
        editHistory.set(id, e.history);
    }
    if (changed) scheduleSave();
}

/** "Nazwa (@user)" albo "@user" → { global_name, username } */
function parseAuthorName(s: string | null): { global_name: string | null; username: string; } {
    if (!s) return { global_name: null, username: "nieznany" };
    const m = /^(.*?)\s*\(@([^)]+)\)$/.exec(s);
    if (m) return { global_name: m[1] || null, username: m[2] };
    return { global_name: null, username: s.replace(/^@/, "") || "nieznany" };
}

/** Składa surową wiadomość z wpisu w dm-log.jsonl (mniej danych niż przy zrzucie na żywo, ale wystarczy). */
function rawFromLogEntry(e: LogEntry): any {
    const user = e.authorId ? UserStore.getUser(e.authorId) : null;
    const parsed = parseAuthorName(e.author);

    return {
        id: e.messageId,
        channel_id: e.channelId,
        type: 0,
        content: e.content ?? "",
        author: {
            id: e.authorId ?? "0",
            username: user?.username ?? parsed.username,
            discriminator: user?.discriminator ?? "0",
            avatar: user?.avatar ?? null,
            global_name: user?.globalName ?? parsed.global_name,
            bot: !!user?.bot,
            public_flags: 0
        },
        attachments: (e.attachments ?? []).map((url, i) => {
            let filename = "plik";
            try { filename = decodeURIComponent(new URL(url).pathname.split("/").pop() || filename); } catch { /* nie URL */ }
            return { id: String(i), filename, url, proxy_url: url, size: 0, spoiler: false };
        }),
        embeds: [],
        mentions: [],
        mention_roles: [],
        mention_everyone: false,
        pinned: false,
        tts: false,
        timestamp: e.sentAt ?? e.at,
        edited_timestamp: null,
        flags: 0,
        components: []
    };
}

/** Przywraca widma z pliku logu (wpisy USUNIĘTO/EDYTOWANO, których nie ma jeszcze w bazie). */
async function importFromLog() {
    let fromFile: LogEntry[];
    try {
        fromFile = await Native.readRecent(settings.store.logDir, 100_000) as LogEntry[];
    } catch (e) {
        console.error("[DMLogger] Nie udało się wczytać logu do importu:", e);
        return;
    }

    let changed = 0;
    const logHistory: Record<string, EditRecord> = {};
    // readRecent zwraca od najnowszego — idziemy od najstarszego, żeby wersje edycji były po kolei
    for (const e of fromFile.reverse()) {
        if (!e?.messageId || !e.channelId || !/^\d+$/.test(e.messageId)) continue;
        if (hiddenSet.has(e.messageId)) continue;

        if (e.kind === "USUNIĘTO") {
            if (ghosts[e.channelId]?.[e.messageId]) continue;
            const ch = (ghosts[e.channelId] ??= {});
            ch[e.messageId] = { raw: rawFromLogEntry(e), deletedAt: Date.parse(e.at) || Date.now() };
            changed++;
        } else if (e.kind === "EDYTOWANO") {
            // każdy wpis EDYTOWANO w logu to jedna poprzednia wersja ("Przed")
            const at = Date.parse(e.at) || Date.now();
            const list = (logHistory[e.messageId] ??= { channelId: e.channelId, at, history: [] });
            list.history.push({ content: e.content ?? "", at });
            list.at = at;
        }
    }

    // log jest pełniejszy (np. sprzed tej wersji pluginu) → bierzemy jego historię
    for (const [id, rec] of Object.entries(logHistory)) {
        const have = edits[id]?.history?.length ?? 0;
        if (rec.history.length > have) {
            rec.history = rec.history.slice(-MAX_VERSIONS);
            edits[id] = rec;
            changed++;
        }
    }

    if (changed) {
        console.log(`[DMLogger] Przywrócono z pliku logu ${changed} wpisów.`);
        scheduleSave();
    }
}

/** Składa surowy obiekt wiadomości (format API) z rekordu MessageStore albo z naszego cache. */
function toRaw(channelId: string, id: string, m: any, cached: CachedMsg | null): any {
    const authorId = m?.author?.id ?? cached?.authorId ?? "0";
    const user = m?.author ?? UserStore.getUser(authorId);

    const author = {
        id: authorId,
        username: user?.username ?? (cached?.authorName?.replace(/^.*@/, "") || "nieznany"),
        discriminator: user?.discriminator ?? "0",
        avatar: user?.avatar ?? null,
        global_name: user?.globalName ?? user?.global_name ?? null,
        bot: !!user?.bot,
        public_flags: user?.publicFlags ?? 0
    };

    const attachments = (m?.attachments ?? []).map((a: any, i: number) => ({
        id: a.id ?? String(i),
        filename: a.filename ?? "plik",
        url: a.url ?? a.proxy_url ?? "",
        proxy_url: a.proxy_url ?? a.url ?? "",
        size: a.size ?? 0,
        content_type: a.content_type ?? a.contentType ?? undefined,
        width: a.width ?? undefined,
        height: a.height ?? undefined,
        spoiler: !!a.spoiler
    }));

    const ts = m?.timestamp
        ? (typeof m.timestamp === "string" ? m.timestamp : (m.timestamp?.toISOString?.() ?? new Date(m.timestamp).toISOString()))
        : (cached?.timestamp || new Date().toISOString());

    const raw: any = {
        id,
        channel_id: channelId,
        type: 0,
        content: m?.content ?? cached?.content ?? "",
        author,
        attachments,
        embeds: [],
        mentions: [],
        mention_roles: [],
        mention_everyone: false,
        pinned: false,
        tts: false,
        timestamp: ts,
        edited_timestamp: null,
        flags: 0,
        components: []
    };
    if (m?.messageReference?.message_id) {
        raw.type = 19;
        raw.message_reference = {
            channel_id: m.messageReference.channel_id ?? channelId,
            guild_id: m.messageReference.guild_id,
            message_id: m.messageReference.message_id
        };
    }
    return raw;
}

function addGhost(channelId: string, id: string, m: any, cached: CachedMsg | null) {
    const ch = (ghosts[channelId] ??= {});
    ch[id] = { raw: toRaw(channelId, id, m, cached), deletedAt: Date.now() };

    const keys = Object.keys(ch);
    if (keys.length > MAX_GHOSTS_PER_CHANNEL) {
        keys.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
        for (const k of keys.slice(0, keys.length - MAX_GHOSTS_PER_CHANNEL)) {
            delete ch[k];
            deletedIds.delete(k);
        }
    }
    scheduleSave();
}

/** Dopisuje kolejną poprzednią wersję wiadomości do historii edycji. */
function addEdit(channelId: string, id: string, before: string) {
    const now = Date.now();
    const rec = (edits[id] ??= { channelId, at: now, history: [] });
    const last = rec.history[rec.history.length - 1];
    // nie dubluj, jeśli ta sama treść już jest ostatnią wersją
    if (!last || last.content !== before) rec.history.push({ content: before, at: now });
    if (rec.history.length > MAX_VERSIONS) rec.history.splice(0, rec.history.length - MAX_VERSIONS);
    rec.at = now;
    editHistory.set(id, rec.history);

    const keys = Object.keys(edits);
    if (keys.length > MAX_EDITS) {
        keys.sort((a, b) => edits[a].at - edits[b].at);
        for (const k of keys.slice(0, keys.length - MAX_EDITS)) {
            delete edits[k];
            editHistory.delete(k);
        }
    }
    scheduleSave();
}

/** Usuwa widmo z bazy i – jeśli jest na czacie – z czatu (przez MESSAGE_DELETE z flagą omijającą interceptor). */
function markHidden(id: string) {
    if (hiddenSet.has(id)) return;
    hiddenSet.add(id);
    hidden.push(id);
    if (hidden.length > 20_000) {
        const dropped = hidden.splice(0, hidden.length - 20_000);
        for (const d of dropped) hiddenSet.delete(d);
    }
}

function removeGhost(channelId: string, id: string) {
    markHidden(id);
    if (ghosts[channelId]) {
        delete ghosts[channelId][id];
        if (Object.keys(ghosts[channelId]).length === 0) delete ghosts[channelId];
    }
    deletedIds.delete(id);
    scheduleSave();
    try {
        FluxDispatcher.dispatch({ type: "MESSAGE_DELETE", channelId, id, __dmlogger: true } as any);
    } catch { /* ok */ }
}

function clearGhosts() {
    for (const chId of Object.keys(ghosts)) {
        for (const id of Object.keys(ghosts[chId])) {
            deletedIds.delete(id);
            markHidden(id);
            try {
                FluxDispatcher.dispatch({ type: "MESSAGE_DELETE", channelId: chId, id, __dmlogger: true } as any);
            } catch { /* ok */ }
        }
    }
    for (const id of Object.keys(edits)) markHidden(id);
    ghosts = {};
    edits = {};
    editHistory.clear();
    scheduleSave();
}

/** Wstrzykuje widma do listy wiadomości ładowanej przez Discorda (LOAD_MESSAGES_SUCCESS). */
function injectGhosts(action: any) {
    const chGhosts = ghosts[action.channelId];
    if (!chGhosts || !Array.isArray(action.messages)) return;

    const msgs: any[] = action.messages;
    const present = new Set(msgs.map(m => m.id));

    let minId: bigint | null = null, maxId: bigint | null = null;
    for (const m of msgs) {
        const v = BigInt(m.id);
        if (minId === null || v < minId) minId = v;
        if (maxId === null || v > maxId) maxId = v;
    }
    // Discord zwraca od najnowszej do najstarszej; sprawdzamy na wypadek odwrotnej kolejności
    const descending = msgs.length < 2 || BigInt(msgs[0].id) > BigInt(msgs[1].id);

    let added = false;
    for (const [id, g] of Object.entries(chGhosts)) {
        if (present.has(id)) continue;
        const v = BigInt(id);
        const inRange =
            minId === null ||
            (v > minId && v < maxId!) ||
            (v > maxId! && !action.hasMoreAfter) ||
            (v < minId && !action.hasMoreBefore);
        if (!inRange) continue;

        msgs.push(g.raw);
        deletedIds.add(id);
        added = true;
    }
    if (!added) return;

    msgs.sort((a, b) => {
        const x = BigInt(a.id), y = BigInt(b.id);
        if (x === y) return 0;
        return (x > y) === descending ? -1 : 1;
    });
}

// Kopia ostatnich wpisów w pamięci — panel pokazuje je od razu, potem dociąga z pliku.
const recent: LogEntry[] = [];
const MAX_RECENT = 500;
const listeners = new Set<() => void>();

let active = false; // czy plugin jest włączony (do interceptora Fluxa)

const settings = definePluginSettings({
    logDeleted: {
        type: OptionType.BOOLEAN,
        description: "Zapisuj usunięte wiadomości",
        default: true
    },
    logEdited: {
        type: OptionType.BOOLEAN,
        description: "Zapisuj edytowane wiadomości",
        default: true
    },
    keepInChat: {
        type: OptionType.BOOLEAN,
        description: "Pokazuj usunięte/edytowane na czacie (zostają też po restarcie Discorda)",
        default: true
    },
    ghostDays: {
        type: OptionType.NUMBER,
        description: "Przez ile dni trzymać usunięte wiadomości na czacie (0 = bez limitu)",
        default: 0
    },
    logGroupDMs: {
        type: OptionType.BOOLEAN,
        description: "Loguj też grupy DM (zwykłe DM-y są logowane zawsze)",
        default: false
    },
    ignoreSelf: {
        type: OptionType.BOOLEAN,
        description: "Pomijaj moje własne wiadomości",
        default: false
    },
    chatBarButton: {
        type: OptionType.BOOLEAN,
        description: "Pokazuj przycisk panelu przy polu pisania wiadomości",
        default: true
    },
    guildIds: {
        type: OptionType.STRING,
        description: "ID serwerów do logowania, po przecinku (łatwiej: prawoklik na serwer → „Loguj ten serwer”)",
        default: ""
    },
    logDir: {
        type: OptionType.STRING,
        description: "Folder, w którym zapisuje się log (puste = domyślny %APPDATA%\\Vencord\\dmLogger)",
        default: ""
    },
    logDirPicker: {
        type: OptionType.COMPONENT,
        description: "Folder logu",
        component: () => <LogDirPicker />
    },
    autoCheckUpdates: {
        type: OptionType.BOOLEAN,
        description: "Sprawdzaj aktualizacje automatycznie (przy starcie Discorda i co 6 godzin)",
        default: true
    },
    updates: {
        type: OptionType.COMPONENT,
        description: "Aktualizacje",
        component: () => <UpdateSection />
    },
    panel: {
        type: OptionType.COMPONENT,
        description: "Panel",
        component: () => (
            <div style={{ display: "flex", gap: 8 }}>
                <Button onClick={openPanel}>Otwórz panel DMLogger</Button>
                <Button variant="secondary" onClick={() => Native.openFolder(settings.store.logDir)}>
                    Otwórz folder z logiem
                </Button>
            </div>
        )
    }
});

// ---------- lista serwerów ----------

function getGuildSet(): Set<string> {
    return new Set(
        (settings.store.guildIds ?? "")
            .split(/[,\s]+/)
            .map(s => s.trim())
            .filter(Boolean)
    );
}

function isGuildTracked(guildId?: string | null): boolean {
    return !!guildId && getGuildSet().has(guildId);
}

function toggleGuild(guildId: string) {
    const set = getGuildSet();
    if (set.has(guildId)) set.delete(guildId);
    else set.add(guildId);
    settings.store.guildIds = [...set].join(",");
}

const guildContextPatch: NavContextMenuPatchCallback = (children, { guild }: { guild?: any; }) => {
    if (!guild?.id) return;

    const item = (
        <Menu.MenuCheckboxItem
            id="dmlogger-toggle-guild"
            label="Loguj ten serwer (DMLogger)"
            checked={isGuildTracked(guild.id)}
            action={() => toggleGuild(guild.id)}
        />
    );

    const group = findGroupChildrenByChildId("privacy", children);
    if (group) group.push(item);
    else children.push(<Menu.MenuGroup>{item}</Menu.MenuGroup>);
};

/** Prawoklik na usuniętą wiadomość → "Ukryj usuniętą wiadomość (DMLogger)" */
const messageContextPatch: NavContextMenuPatchCallback = (children, { message }: { message?: any; }) => {
    if (!message?.id || !deletedIds.has(message.id)) return;

    const item = (
        <Menu.MenuItem
            id="dmlogger-hide-ghost"
            label="Ukryj usuniętą wiadomość (DMLogger)"
            color="danger"
            action={() => removeGhost(message.channel_id, message.id)}
        />
    );

    const group = findGroupChildrenByChildId("delete", children) ?? findGroupChildrenByChildId("copy-text", children);
    if (group) group.push(item);
    else children.push(<Menu.MenuGroup>{item}</Menu.MenuGroup>);
};

// ---------- które kanały logujemy ----------

/** typ 1 = DM, 3 = grupa DM, reszta = kanały serwerowe */
function isTracked(channelId: string): boolean {
    const ch = ChannelStore.getChannel(channelId);
    if (!ch) return false;
    if (ch.type === 1) return true;
    if (ch.type === 3) return settings.store.logGroupDMs;
    return isGuildTracked(ch.guild_id);
}

// ---------- pomocnicze ----------

function nameOf(author: any): string {
    if (!author) return "?";
    const global = author.globalName ?? author.global_name;
    const user = author.username ?? "?";
    return global ? `${global} (@${user})` : `@${user}`;
}

/** Opis miejsca: "DM z: X", "Grupa: nazwa" albo "Serwer: nazwa #kanał" */
function whereOf(channelId: string): string {
    const ch = ChannelStore.getChannel(channelId);
    if (!ch) return `kanał ${channelId}`;

    if (ch.type === 1) {
        const id = ch.recipients?.[0];
        const user = id ? UserStore.getUser(id) : null;
        return `DM z: ${user ? nameOf(user) : id ?? "?"}`;
    }
    if (ch.type === 3) {
        return `Grupa: ${ch.name || ch.recipients?.map((id: string) => nameOf(UserStore.getUser(id))).join(", ") || channelId}`;
    }
    const guild = GuildStore.getGuild(ch.guild_id);
    return `Serwer: ${guild?.name ?? ch.guild_id} #${ch.name ?? channelId}`;
}

function toCached(m: any): CachedMsg | null {
    if (!m?.id) return null;
    return {
        content: m.content ?? "",
        authorId: m.author?.id ?? "?",
        authorName: nameOf(m.author),
        attachments: (m.attachments ?? []).map((a: any) => a.url ?? a.filename ?? "?"),
        timestamp: m.timestamp ?? ""
    };
}

function remember(m: any) {
    const c = toCached(m);
    if (!c) return;
    cache.set(m.id, c);
    if (cache.size > MAX_CACHE) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
    }
}

function isSelf(authorId?: string | null) {
    return !!authorId && authorId === UserStore.getCurrentUser()?.id;
}

function pushRecent(entry: LogEntry) {
    recent.unshift(entry);
    if (recent.length > MAX_RECENT) recent.length = MAX_RECENT;
    for (const l of listeners) l();
}

async function writeEntry(kind: Kind, channelId: string, id: string, msg: CachedMsg | null, newContent?: string) {
    const now = new Date();
    const where = whereOf(channelId);
    const sent = msg?.timestamp ? new Date(msg.timestamp).toLocaleString("pl-PL") : "?";

    const lines = [
        `[${now.toLocaleString("pl-PL")}] ${kind}`,
        `  Gdzie:   ${where}`,
        `  Autor:   ${msg?.authorName ?? "? (wiadomość nie była załadowana w tej sesji)"}`,
        `  Wysłano: ${sent}   (id: ${id})`
    ];

    if (kind === "USUNIĘTO") {
        lines.push(`  Treść:   ${msg?.content || "(brak / nieznana)"}`);
    } else {
        lines.push(`  Przed:   ${msg?.content || "(nieznana)"}`);
        lines.push(`  Po:      ${newContent ?? ""}`);
    }

    if (msg?.attachments?.length) {
        lines.push(`  Załączniki: ${msg.attachments.join(", ")}`);
    }

    const text = lines.join("\n") + "\n\n";
    const ch = ChannelStore.getChannel(channelId);
    const entry: LogEntry = {
        at: now.toISOString(),
        kind,
        channelId,
        guildId: ch?.guild_id ?? null,
        where,
        messageId: id,
        authorId: msg?.authorId ?? null,
        author: msg?.authorName ?? null,
        sentAt: msg?.timestamp ?? null,
        content: msg?.content ?? null,
        newContent: newContent ?? null,
        attachments: msg?.attachments ?? []
    };

    pushRecent(entry);

    try {
        await Native.appendLog(settings.store.logDir, text, JSON.stringify(entry) + "\n");
    } catch (e) {
        console.error("[DMLogger] Nie udało się zapisać logu:", e);
    }
}

// ---------- obsługa usunięcia (wywoływana z interceptora Fluxa) ----------

function onDeleteTracked(channelId: string, id: string) {
    // już oznaczona jako usunięta (np. Discord ponownie strzela DELETE dla widma) — nic nie rób
    if (deletedIds.has(id)) return;

    const record = MessageStore.getMessage(channelId, id);
    const msg = cache.get(id) ?? toCached(record);

    if (settings.store.logDeleted && !(settings.store.ignoreSelf && isSelf(msg?.authorId))) {
        void writeEntry("USUNIĘTO", channelId, id, msg);
    }

    if (settings.store.keepInChat) {
        deletedIds.add(id);
        addGhost(channelId, id, record, msg);
        // delikatny re-render, żeby pojawiła się plakietka (poza bieżącym dispatchem)
        setTimeout(() => {
            try {
                const m = MessageStore.getMessage(channelId, id);
                if (m) FluxDispatcher.dispatch({ type: "MESSAGE_UPDATE", message: m });
            } catch { /* nieważne — wiadomość i tak zostaje na czacie */ }
        }, 0);
    }
}

/** Interceptor: łapie MESSAGE_DELETE zanim store usunie wiadomość i blokuje usunięcie. */
function fluxInterceptor(action: any): boolean | void {
    if (!active) return;
    try {
        if (action.type === "LOAD_MESSAGES_SUCCESS") {
            if (settings.store.keepInChat && isTracked(action.channelId)) injectGhosts(action);
            return;
        }
        if (action.type === "MESSAGE_DELETE") {
            if (action.__dmlogger) return; // nasze własne "ukryj widmo" — przepuść
            if (!isTracked(action.channelId)) return;
            onDeleteTracked(action.channelId, action.id);
            return settings.store.keepInChat ? true : undefined; // true = nie usuwaj z czatu
        }
        if (action.type === "MESSAGE_DELETE_BULK") {
            if (!isTracked(action.channelId) || !Array.isArray(action.ids)) return;
            for (const id of action.ids) onDeleteTracked(action.channelId, id);
            return settings.store.keepInChat ? true : undefined;
        }
    } catch (e) {
        console.error("[DMLogger] interceptor:", e);
    }
}

// ---------- plakietki pod wiadomościami (MessageAccessories) ----------

const ACC_DELETED = {
    marginTop: 2,
    display: "inline-block",
    fontSize: 12,
    fontWeight: 700,
    color: "#fff",
    background: "var(--text-danger, #f23f43)",
    borderRadius: 8,
    padding: "1px 8px"
};
const ACC_HIST = {
    wrap: {
        marginTop: 4,
        padding: "6px 10px",
        borderLeft: "3px solid var(--text-warning, #f0b232)",
        borderRadius: 4,
        background: "var(--background-secondary, rgba(0,0,0,.15))",
        fontSize: 13,
        maxWidth: 720
    },
    head: { color: "var(--text-warning, #f0b232)", fontWeight: 700, fontSize: 12, marginBottom: 4 },
    ver: { marginTop: 4 },
    verLabel: { color: "var(--text-muted)", fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const },
    verText: {
        color: "var(--text-normal)",
        opacity: .8,
        whiteSpace: "pre-wrap" as const,
        wordBreak: "break-word" as const,
        lineHeight: 1.35
    },
    now: { marginTop: 6, color: "var(--text-muted)", fontSize: 11, fontStyle: "italic" as const },
    toggle: {
        marginLeft: 8,
        color: "var(--text-link)",
        cursor: "pointer",
        fontWeight: 600,
        fontSize: 11,
        textTransform: "none" as const
    },
    // usunięte: czerwone tło + przekreślenie, dodane: zielone tło
    del: {
        background: "rgba(242, 63, 67, .22)",
        color: "var(--text-danger, #f23f43)",
        textDecoration: "line-through",
        border: "1px solid rgba(242, 63, 67, .55)",
        borderRadius: 4,
        padding: "0 2px"
    },
    ins: {
        background: "rgba(35, 165, 90, .25)",
        color: "var(--text-positive, #23a55a)",
        border: "1px solid rgba(35, 165, 90, .55)",
        borderRadius: 4,
        padding: "0 2px"
    },
    same: { opacity: .8 },
    line: { marginTop: 3, lineHeight: 1.5 },
    sideLabel: {
        display: "inline-block",
        minWidth: 38,
        color: "var(--text-muted)",
        fontSize: 10,
        fontWeight: 700,
        textTransform: "uppercase" as const,
        marginRight: 6,
        opacity: .8
    }
};

function fmtShort(ts: number) {
    const d = new Date(ts);
    return isNaN(d.getTime()) ? "?" : d.toLocaleString("pl-PL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/**
 * Renderuje treść wiadomości przez parser Discorda, żeby emotki <:name:id>,
 * wzmianki i markdown wyświetlały się tak jak na czacie, a nie jako surowy tekst.
 * W razie błędu parsera spada z powrotem na zwykły tekst.
 */
function renderContent(text: string): any {
    if (!text) return text;
    try {
        return Parser.parse(text, true);
    } catch {
        return text;
    }
}

// ---------- diff słowo-po-słowie (żeby zaznaczyć co zmieniono) ----------

type DiffPart = { type: "same" | "del" | "ins"; text: string; };

/** Dzieli tekst na słowa, białe znaki i pojedyncze znaki interpunkcji.
 *  Emotki <:nazwa:id>, wzmianki i znaczniki czasu traktujemy jako JEDEN token,
 *  żeby diff nie rozbijał ich na kawałki (inaczej nie widać, która emotka się zmieniła). */
function tokenize(s: string): string[] {
    return s.match(/<a?:\w+:\d+>|<@[!&]?\d+>|<#\d+>|<t:\d+(?::[tTdDfFR])?>|\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
}

const MAX_DIFF_CELLS = 4_000_000; // zabezpieczenie dla gigantycznych wiadomości

/** Diff na najdłuższym wspólnym podciągu (LCS) tokenów. */
function diffWords(a: string, b: string): DiffPart[] {
    const A = tokenize(a), B = tokenize(b);

    // wspólny początek i koniec obcinamy od razu — mniej liczenia
    let start = 0;
    while (start < A.length && start < B.length && A[start] === B[start]) start++;
    let endA = A.length, endB = B.length;
    while (endA > start && endB > start && A[endA - 1] === B[endB - 1]) { endA--; endB--; }

    const out: DiffPart[] = [];
    const push = (type: DiffPart["type"], text: string) => {
        if (!text) return;
        const last = out[out.length - 1];
        if (last && last.type === type) last.text += text;
        else out.push({ type, text });
    };

    push("same", A.slice(0, start).join(""));

    const a2 = A.slice(start, endA), b2 = B.slice(start, endB);
    const n = a2.length, m = b2.length;

    if (n * m > MAX_DIFF_CELLS) {
        // za duże — pokaż jako "wszystko w środku podmienione"
        push("del", a2.join(""));
        push("ins", b2.join(""));
    } else {
        // dp[i][j] = długość LCS dla a2[i..], b2[j..]
        const dp: Uint32Array[] = [];
        for (let i = 0; i <= n; i++) dp.push(new Uint32Array(m + 1));
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                dp[i][j] = a2[i] === b2[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }
        let i = 0, j = 0;
        while (i < n && j < m) {
            if (a2[i] === b2[j]) { push("same", a2[i]); i++; j++; }
            else if (dp[i + 1][j] >= dp[i][j + 1]) { push("del", a2[i]); i++; }
            else { push("ins", b2[j]); j++; }
        }
        while (i < n) push("del", a2[i++]);
        while (j < m) push("ins", b2[j++]);
    }

    push("same", A.slice(endA).join(""));

    // samotna spacja "same" między dwoma zmianami wygląda brzydko — doklej ją do zmian
    for (let k = 1; k < out.length - 1; k++) {
        if (out[k].type === "same" && /^\s+$/.test(out[k].text) && out[k - 1].type !== "same" && out[k + 1].type !== "same") {
            const sp = out[k].text;
            out.splice(k, 1, { type: "del", text: sp }, { type: "ins", text: sp });
        }
    }
    // po wstawce scal sąsiadujące tego samego typu (del,ins,del,ins → del,ins)
    const merged: DiffPart[] = [];
    let dels = "", inss = "";
    const flush = () => {
        if (dels) merged.push({ type: "del", text: dels });
        if (inss) merged.push({ type: "ins", text: inss });
        dels = inss = "";
    };
    for (const p of out) {
        if (p.type === "del") dels += p.text;
        else if (p.type === "ins") inss += p.text;
        else { flush(); merged.push(p); }
    }
    flush();
    return merged;
}

function DiffText({ from, to }: { from: string; to: string; }) {
    const parts = diffWords(from, to);
    if (!parts.some(p => p.type !== "same")) {
        return <span style={ACC_HIST.same}>{to ? renderContent(to) : "(puste)"} <i style={{ color: "var(--text-muted)" }}>(bez zmian w treści)</i></span>;
    }
    return (
        <>
            {parts.map((p, i) => (
                <span key={i} style={ACC_HIST[p.type]}>{renderContent(p.text)}</span>
            ))}
        </>
    );
}

/** Pokazuje edycję jako dwie pełne linie: "przed" (z usuniętymi na czerwono)
 *  i "po" (z dodanymi na zielono) — czytelniejsze niż scalony diff, zwłaszcza dla emotek. */
function BeforeAfterDiff({ from, to }: { from: string; to: string; }) {
    const parts = diffWords(from, to);
    if (!parts.some(p => p.type !== "same")) {
        return (
            <div style={ACC_HIST.line}>
                {to ? renderContent(to) : "(puste)"} <i style={{ color: "var(--text-muted)" }}>(bez zmian w treści)</i>
            </div>
        );
    }
    const before = parts.filter(p => p.type !== "ins");
    const after = parts.filter(p => p.type !== "del");
    return (
        <>
            <div style={ACC_HIST.line}>
                <span style={ACC_HIST.sideLabel}>przed</span>
                {before.map((p, i) => (
                    <span key={i} style={p.type === "del" ? ACC_HIST.del : undefined}>{renderContent(p.text)}</span>
                ))}
            </div>
            <div style={ACC_HIST.line}>
                <span style={ACC_HIST.sideLabel}>po</span>
                {after.map((p, i) => (
                    <span key={i} style={p.type === "ins" ? ACC_HIST.ins : undefined}>{renderContent(p.text)}</span>
                ))}
            </div>
        </>
    );
}

function EditHistoryView({ history, current }: { history: EditVersion[]; current: string; }) {
    const [full, setFull] = useState(false);
    const n = history.length;

    // wersje po kolei: oryginał, ..., aktualna treść wiadomości
    const versions = [...history.map(v => v.content), current];

    return (
        <div style={ACC_HIST.wrap}>
            <div style={ACC_HIST.head}>
                ✏ Edytowano {n === 1 ? "1 raz" : `${n} razy`} (DMLogger)
                <span style={ACC_HIST.toggle} onClick={() => setFull(f => !f)}>
                    {full ? "pokaż zmiany" : "pokaż pełne wersje"}
                </span>
            </div>

            {full ? (
                <>
                    {history.map((v, i) => (
                        <div key={i} style={ACC_HIST.ver}>
                            <div style={ACC_HIST.verLabel}>
                                Wersja {i + 1}{i === 0 ? " (oryginał)" : ""} · zmieniona {fmtShort(v.at)}
                            </div>
                            <div style={ACC_HIST.verText}>
                                {v.content ? renderContent(v.content) : <i style={{ color: "var(--text-muted)" }}>(puste)</i>}
                            </div>
                        </div>
                    ))}
                    <div style={ACC_HIST.now}>Wersja {n + 1} (aktualna) — treść wiadomości powyżej</div>
                </>
            ) : (
                history.map((v, i) => (
                    <div key={i} style={ACC_HIST.ver}>
                        <div style={ACC_HIST.verLabel}>
                            Edycja {i + 1}{n > 1 && i === n - 1 ? " (ostatnia)" : ""} · {fmtShort(v.at)}
                        </div>
                        <div style={{ ...ACC_HIST.verText, opacity: 1 }}>
                            <BeforeAfterDiff from={versions[i]} to={versions[i + 1]} />
                        </div>
                    </div>
                ))
            )}
        </div>
    );
}

function MessageAccessory({ message }: { message: any; }) {
    if (!message?.id) return null;

    const deleted = deletedIds.has(message.id);
    const history = editHistory.get(message.id);
    if (!deleted && !history?.length) return null;

    return (
        <div>
            {deleted && <span style={ACC_DELETED}>🗑 usunięto (DMLogger)</span>}
            {history?.length ? <EditHistoryView history={history} current={message.content ?? ""} /> : null}
        </div>
    );
}

// ---------- panel ----------

function fmt(iso: string | null) {
    if (!iso) return "?";
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "?" : d.toLocaleString("pl-PL");
}

function jumpTo(e: LogEntry) {
    NavigationRouter.transitionTo(`/channels/${e.guildId ?? "@me"}/${e.channelId}/${e.messageId}`);
}

const DANGER = "var(--text-danger, #f23f43)";
const WARN = "var(--text-warning, #f0b232)";

const S = {
    // nieprzezroczysty kontener — żeby czat zza panelu nie prześwitywał
    sheet: {
        background: "var(--background-primary)",
        borderRadius: 8,
        padding: "12px 4px 4px"
    },
    toolbar: { display: "flex", gap: 8, alignItems: "center", marginBottom: 12, flexWrap: "wrap" as const },
    list: { display: "flex", flexDirection: "column" as const, gap: 10, paddingBottom: 16 },
    card: {
        background: "var(--background-secondary)",
        borderRadius: 8,
        padding: "12px 14px",
        borderLeft: "4px solid var(--text-muted)",
        boxShadow: "0 1px 0 rgba(0,0,0,.2)"
    },
    badge: {
        display: "inline-block",
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: .3,
        padding: "2px 8px",
        borderRadius: 10,
        color: "#fff"
    },
    where: {
        color: "var(--header-primary, #f2f3f5)",
        fontWeight: 600,
        fontSize: 15,
        cursor: "pointer"
    },
    meta: { color: "var(--text-muted)", fontSize: 12 },
    body: { color: "var(--text-normal)", whiteSpace: "pre-wrap" as const, wordBreak: "break-word" as const, fontSize: 15, lineHeight: 1.35, marginTop: 2 },
    label: { color: "var(--text-muted)", fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const, marginRight: 6 },
    att: { color: "var(--text-link)", fontSize: 12, wordBreak: "break-all" as const }
};

function EntryCard({ e }: { e: LogEntry; }) {
    const deleted = e.kind === "USUNIĘTO";
    const accent = deleted ? DANGER : WARN;
    return (
        <div style={{ ...S.card, borderLeftColor: accent }}>
            {/* górna linia: badge + data */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ ...S.badge, background: accent }}>
                    {deleted ? "USUNIĘTO" : "EDYTOWANO"}
                </span>
                <span style={S.meta}>{fmt(e.at)}</span>
            </div>

            {/* gdzie — osobna linia, klikalna */}
            <div
                style={S.where}
                onClick={() => jumpTo(e)}
                title="Kliknij, aby przejść do tego miejsca"
            >
                {e.where}
            </div>
            <div style={{ ...S.meta, margin: "2px 0 8px" }}>
                {e.author ?? "? (wiadomość nie była załadowana)"} · wysłano {fmt(e.sentAt)}
            </div>

            {deleted ? (
                <div style={S.body}>{e.content ? renderContent(e.content) : <i style={{ color: "var(--text-muted)" }}>(brak treści / nieznana)</i>}</div>
            ) : (
                <>
                    <div style={S.body}>
                        <span style={S.label}>Przed</span>
                        <span style={{ textDecoration: "line-through", opacity: .7 }}>
                            {e.content ? renderContent(e.content) : <i style={{ color: "var(--text-muted)" }}>(nieznana)</i>}
                        </span>
                    </div>
                    <div style={S.body}>
                        <span style={S.label}>Po</span>{e.newContent ? renderContent(e.newContent) : ""}
                    </div>
                </>
            )}
            {e.attachments?.length > 0 && (
                <div style={{ marginTop: 8 }}>
                    {e.attachments.map((a, i) => (
                        <div key={i} style={S.att}>
                            <a href={a} target="_blank" rel="noreferrer">{a}</a>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function Panel({ modalProps }: { modalProps: ModalProps; }) {
    const [entries, setEntries] = useState<LogEntry[]>(recent);
    const [filter, setFilter] = useState<"all" | Kind>("all");
    const [query, setQuery] = useState("");
    const [loading, setLoading] = useState(false);

    const load = async () => {
        setLoading(true);
        try {
            const fromFile = await Native.readRecent(settings.store.logDir, 400) as LogEntry[];
            // plik jest źródłem prawdy; pamięć dokłada tylko to, czego plik jeszcze nie ma
            const seen = new Set(fromFile.map(x => x.at + x.messageId + x.kind));
            const merged = [...recent.filter(x => !seen.has(x.at + x.messageId + x.kind)), ...fromFile];
            setEntries(merged);
        } catch (e) {
            console.error("[DMLogger] Nie udało się wczytać logu:", e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void load();
        const l = () => setEntries(prev => {
            const first = recent[0];
            return first && prev[0] !== first ? [first, ...prev] : prev;
        });
        listeners.add(l);
        return () => void listeners.delete(l);
    }, []);

    const q = query.trim().toLowerCase();
    const shown = entries.filter(e => {
        if (filter !== "all" && e.kind !== filter) return false;
        if (!q) return true;
        return [e.where, e.author, e.content, e.newContent].some(s => s?.toLowerCase().includes(q));
    });

    const FilterBtn = ({ v, label }: { v: "all" | Kind; label: string; }) => (
        <Button
            size="small"
            variant={filter === v ? "primary" : "secondary"}
            onClick={() => setFilter(v)}
        >
            {label}
        </Button>
    );

    return (
        <ModalRoot {...modalProps} size={ModalSize.LARGE}>
            <ModalHeader>
                <Text size="lg" weight="semibold" style={{ flexGrow: 1 }}>
                    DMLogger — ostatnie zmiany
                </Text>
                <ModalCloseButton onClick={modalProps.onClose} />
            </ModalHeader>
            <ModalContent>
              <div style={S.sheet}>
                <div style={{ ...S.toolbar, marginTop: 0 }}>
                    <FilterBtn v="all" label="Wszystko" />
                    <FilterBtn v="USUNIĘTO" label="Usunięte" />
                    <FilterBtn v="EDYTOWANO" label="Edytowane" />
                    <div style={{ flexGrow: 1, minWidth: 160 }}>
                        <TextInput value={query} onChange={setQuery} placeholder="Szukaj (osoba, miejsce, treść)…" />
                    </div>
                    <Button size="small" variant="secondary" onClick={load} disabled={loading}>
                        {loading ? "…" : "Odśwież"}
                    </Button>
                    <Button size="small" variant="secondary" onClick={() => Native.openFolder(settings.store.logDir)}>
                        Folder
                    </Button>
                    <Button
                        size="small"
                        variant="dangerPrimary"
                        onClick={async () => {
                            await Native.clearLog(settings.store.logDir);
                            recent.length = 0;
                            setEntries([]);
                        }}
                    >
                        Wyczyść
                    </Button>
                    <Button
                        size="small"
                        variant="secondary"
                        onClick={clearGhosts}
                    >
                        Ukryj z czatu
                    </Button>
                </div>
                <div style={{ ...S.meta, marginBottom: 8 }}>
                    {shown.length} z {entries.length} wpisów · log na dysku: {settings.store.logDir || "%APPDATA%\\Vencord\\dmLogger"}\dm-log.txt
                </div>
                <div style={S.list}>
                    {shown.length === 0 && (
                        <Text size="md" style={{ color: "var(--text-muted)", padding: 16, textAlign: "center" }}>
                            {entries.length === 0 ? "Na razie pusto — jak ktoś coś usunie albo zedytuje, pojawi się tutaj." : "Nic nie pasuje do filtra."}
                        </Text>
                    )}
                    {shown.map((e, i) => <EntryCard key={e.at + e.messageId + i} e={e} />)}
                </div>
              </div>
            </ModalContent>
        </ModalRoot>
    );
}

function openPanel() {
    openModal(modalProps => (
        <ErrorBoundary>
            <Panel modalProps={modalProps} />
        </ErrorBoundary>
    ));
}

// ---------- przycisk przy polu pisania ----------

const Icon = ({ width = 24, height = 24, className }: { width?: number | string; height?: number | string; className?: string; } = {}) => (
    <svg width={width} height={height} className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="9" y1="13" x2="15" y2="13" />
        <line x1="9" y1="17" x2="13" y2="17" />
    </svg>
);

const DMLoggerChatButton: ChatBarButtonFactory = ({ isMainChat }) => {
    if (!isMainChat || !settings.store.chatBarButton) return null;
    return (
        <ChatBarButton tooltip="Panel DMLogger — usunięte i edytowane" onClick={openPanel}>
            <Icon />
        </ChatBarButton>
    );
};

// ---------- folder logu (tylko w ustawieniach pluginu) ----------

function LogDirPicker() {
    const { logDir } = settings.use(["logDir"]);
    const [def, setDef] = useState("");
    useEffect(() => { Native.getDefaultDir().then(setDef).catch(() => { }); }, []);
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Text size="sm" style={{ color: "var(--text-muted)" }}>
                Teraz: <code>{logDir || def}</code>{!logDir && " (domyślny)"}
            </Text>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button onClick={async () => {
                    const p = await Native.pickFolder(settings.store.logDir);
                    if (p) settings.store.logDir = p;
                }}>Wybierz folder…</Button>
                <Button variant="secondary" disabled={!logDir} onClick={async () => {
                    await Native.moveLogs(settings.store.logDir, "");
                    settings.store.logDir = "";
                }}>Przywróć domyślny</Button>
                <Button variant="secondary" onClick={() => Native.openFolder(settings.store.logDir)}>Otwórz folder</Button>
            </div>
            <Text size="xs" style={{ color: "var(--text-muted)" }}>
                Po zmianie folderu istniejący log jest kopiowany do nowego (jeśli tam jeszcze go nie ma). Stary plik zostaje, możesz go usunąć sam.
            </Text>
        </div>
    );
}

// ---------- aktualizacje (bez odpalania instalatora) ----------

const SNOOZE_KEY = "DMLogger_updateSnooze"; // { version, until }
const SNOOZE_MS = 24 * 60 * 60 * 1000;
let updTimer: ReturnType<typeof setInterval> | undefined;
let updStartTimer: ReturnType<typeof setTimeout> | undefined;
let updModalOpen = false;

interface Latest { version: string; notes: string; }

function verNums(v: string) {
    return v.replace(/^v/, "").split(".").map(x => parseInt(x, 10) || 0);
}
function isNewer(a: string, b: string) {
    const x = verNums(a), y = verNums(b);
    for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
    return false;
}

async function autoCheck() {
    if (!settings.store.autoCheckUpdates || updModalOpen) return;
    try {
        const latest = await Native.checkUpdate();
        if (!isNewer(latest.version, PLUGIN_VERSION)) return;
        const snooze = await DataStore.get(SNOOZE_KEY) as { version: string; until: number; } | undefined;
        if (snooze && snooze.version === latest.version && snooze.until > Date.now()) return;
        openUpdateModal(latest);
    } catch (e) {
        console.warn("[DMLogger] Sprawdzanie aktualizacji nie wyszło:", e);
    }
}

function openUpdateModal(latest: Latest) {
    updModalOpen = true;
    openModal(props => (
        <ErrorBoundary>
            <UpdateModal modalProps={props} latest={latest} />
        </ErrorBoundary>
    ), { onCloseCallback: () => { updModalOpen = false; } });
}

function UpdateProgress({ onDone }: { onDone?: (ok: boolean) => void; }) {
    const [st, setSt] = useState<{ running: boolean; done: boolean; error: string; lines: string[]; } | null>(null);
    useEffect(() => {
        let alive = true;
        const tick = async () => {
            const s = await Native.updateStatus();
            if (!alive) return;
            setSt(s);
            if (s.running) setTimeout(tick, 500);
            else onDone?.(s.done && !s.error);
        };
        tick();
        return () => { alive = false; };
    }, []);
    if (!st) return null;
    return (
        <pre style={{
            maxHeight: 180, overflow: "auto", fontSize: 12, margin: "8px 0 0", padding: 8, borderRadius: 6,
            background: "var(--background-secondary)", color: "var(--text-normal)", whiteSpace: "pre-wrap"
        }}>
            {st.lines.slice(-40).join("\n") || "…"}
        </pre>
    );
}

function UpdateModal({ modalProps, latest }: { modalProps: ModalProps; latest: Latest; }) {
    const [phase, setPhase] = useState<"ask" | "work" | "ok" | "fail">("ask");
    const later = async () => {
        await DataStore.set(SNOOZE_KEY, { version: latest.version, until: Date.now() + SNOOZE_MS });
        modalProps.onClose();
    };
    return (
        <ModalRoot {...modalProps} size={ModalSize.SMALL}>
            <ModalHeader>
                <Text size="lg" weight="semibold" style={{ flexGrow: 1 }}>DMLogger {latest.version} jest dostępny</Text>
                {phase !== "work" && <ModalCloseButton onClick={modalProps.onClose} />}
            </ModalHeader>
            <ModalContent>
                <div style={{ padding: "12px 0", display: "flex", flexDirection: "column", gap: 8 }}>
                    <Text size="sm">Masz wersję {PLUGIN_VERSION}.</Text>
                    {latest.notes && (
                        <Text size="sm" style={{ whiteSpace: "pre-wrap", color: "var(--text-muted)" }}>{latest.notes}</Text>
                    )}
                    {phase === "ask" && (
                        <Text size="xs" style={{ color: "var(--text-muted)" }}>
                            Pobierane są tylko pliki DMLoggera (sprawdzane SHA-256), potem Vencord buduje się od nowa i Discord uruchamia się ponownie.
                            Inne pluginy i ustawienia zostają bez zmian.
                        </Text>
                    )}
                    {phase !== "ask" && <UpdateProgress onDone={ok => setPhase(ok ? "ok" : "fail")} />}
                    {phase === "ok" && <Text size="sm">Gotowe. Uruchom Discorda ponownie, żeby wczytać nową wersję.</Text>}
                    {phase === "fail" && <Text size="sm" style={{ color: "var(--text-danger)" }}>Nie udało się. Stara wersja została. Możesz spróbować później albo użyć instalatora.</Text>}
                </div>
            </ModalContent>
            <ModalFooter>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", width: "100%" }}>
                    {phase === "ask" && <>
                        <Button variant="secondary" onClick={later}>Później</Button>
                        <Button onClick={async () => { await Native.installUpdate(); setPhase("work"); }}>
                            Pobierz i uruchom ponownie
                        </Button>
                    </>}
                    {phase === "work" && <Button disabled>Aktualizuję…</Button>}
                    {phase === "ok" && <>
                        <Button variant="secondary" onClick={modalProps.onClose}>Później</Button>
                        <Button onClick={relaunch}>Uruchom ponownie Discorda</Button>
                    </>}
                    {phase === "fail" && <Button variant="secondary" onClick={modalProps.onClose}>Zamknij</Button>}
                </div>
            </ModalFooter>
        </ModalRoot>
    );
}

function UpdateSection() {
    const [state, setState] = useState<"" | "checking" | "current" | "failed">("");
    const [latest, setLatest] = useState<Latest | null>(null);
    const check = async () => {
        setState("checking");
        try {
            const l = await Native.checkUpdate();
            if (isNewer(l.version, PLUGIN_VERSION)) {
                setLatest(l);
                setState("");
                openUpdateModal(l);
            } else {
                setLatest(null);
                setState("current");
            }
        } catch {
            setState("failed");
        }
    };
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Text size="sm">Zainstalowana wersja: <b>{PLUGIN_VERSION}</b></Text>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Button onClick={check} disabled={state === "checking"}>
                    {state === "checking" ? "Sprawdzam…" : "Sprawdź aktualizacje"}
                </Button>
                {latest && <Button variant="secondary" onClick={() => openUpdateModal(latest)}>Zainstaluj {latest.version}</Button>}
                <Button variant="link" onClick={() => VencordNative.native.openExternal(REPO_URL + "/blob/main/CHANGELOG.md")}>Lista zmian</Button>
                {state === "current" && <Text size="sm" style={{ color: "var(--text-positive)" }}>Masz najnowszą wersję.</Text>}
                {state === "failed" && <Text size="sm" style={{ color: "var(--text-danger)" }}>Nie udało się połączyć z GitHubem.</Text>}
            </div>
        </div>
    );
}

// ---------- plugin ----------

export default definePlugin({
    name: "DMLogger",
    description: "Zapisuje usunięte/edytowane wiadomości z DM-ów i wybranych serwerów do pliku + pokazuje je na czacie i w panelu. Aktualizuje się sam z GitHuba (by Sówka)",
    authors: [{ name: "Sówka", id: 0n }],
    // VencordToolbox daje ikonkę w prawym górnym rogu. Podgląd na czacie robimy sami.
    dependencies: ["VencordToolbox"],
    settings,

    toolboxActions: {
        "Panel DMLogger": openPanel
    },

    // Nowe API Vencorda: przycisk przy polu pisania to obiekt { render, icon }
    chatBarButton: {
        render: DMLoggerChatButton,
        icon: Icon
    },

    // Nowe API Vencorda: akcesorium wiadomości rejestruje się deklaratywnie
    renderMessageAccessory: (props: any) => <MessageAccessory message={props.message} />,

    contextMenus: {
        "guild-context": guildContextPatch,
        "message": messageContextPatch
    },

    async start() {
        active = true;
        try {
            FluxDispatcher.addInterceptor(fluxInterceptor);
        } catch (e) {
            console.error("[DMLogger] Nie udało się dodać interceptora:", e);
        }
        // wczytaj widma zapisane w poprzednich sesjach — od teraz wstrzykujemy je przy ładowaniu kanałów
        await loadPersisted();
        // aktualizacje: chwilę po starcie, potem co 6 godzin
        updStartTimer = setTimeout(autoCheck, 20_000);
        updTimer = setInterval(autoCheck, 6 * 60 * 60 * 1000);
    },

    flux: {
        MESSAGE_CREATE({ message, optimistic }: any) {
            if (optimistic || !message || !isTracked(message.channel_id)) return;
            remember(message);
        },

        LOAD_MESSAGES_SUCCESS({ channelId, messages }: any) {
            if (!isTracked(channelId) || !Array.isArray(messages)) return;
            for (const m of messages) remember(m);
        },

        MESSAGE_UPDATE({ message }: any) {
            if (!message?.id || !isTracked(message.channel_id)) return;
            if (deletedIds.has(message.id)) return; // nasz własny re-render usuniętej — ignoruj

            // częściowy update bez treści (np. dociągnięty embed/podgląd linku) — to nie edycja
            if (typeof message.content !== "string") return;

            const old = cache.get(message.id);
            const newContent = message.content;

            // Discord strzela MESSAGE_UPDATE też przy embedach/linkach — reagujemy
            // tylko gdy treść faktycznie się zmieniła.
            if (old && old.content === newContent) return;

            if (!(settings.store.ignoreSelf && isSelf(message.author?.id))) {
                if (old && settings.store.keepInChat) {
                    addEdit(message.channel_id, message.id, old.content);
                }
                if (settings.store.logEdited) {
                    void writeEntry("EDYTOWANO", message.channel_id, message.id, old ?? null, newContent);
                }
            }

            remember(message);
        }

        // MESSAGE_DELETE / _BULK obsługujemy w interceptorze (żeby zablokować usunięcie z czatu)
    },

    stop() {
        active = false;
        clearTimeout(updStartTimer);
        clearInterval(updTimer);
        cache.clear();
        deletedIds.clear();
        editHistory.clear();
    }
});
