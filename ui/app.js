// HotSwap UI. Runs inside the Tauri window; also opens in a plain browser with demo data for quick styling work.

const tauri = window.__TAURI__;
const rawInvoke = tauri?.core?.invoke;
// The log (hotswap.log, see logs.rs): interface errors and every failed engine command go there.
// The same line is written at most once a minute, so a repeating failure can't flood it.
const logSeen = new Map();
function logUi(msg) {
  if (!rawInvoke) return;
  const now = Date.now();
  if (now - (logSeen.get(msg) || 0) < 60000) return;
  logSeen.set(msg, now);
  rawInvoke('log_ui', { msg: String(msg) }).catch(() => {});
}
const invoke = rawInvoke && ((cmd, args) => rawInvoke(cmd, args).catch(e => { if (cmd !== 'log_ui') logUi(`${cmd} failed: ${e}`); throw e; }));
addEventListener('error', e => logUi(`error ${(e.filename || '').split('/').pop()}:${e.lineno} ${e.message}`));
addEventListener('unhandledrejection', e => logUi(`unhandled: ${e.reason?.message || e.reason}`));
const listen = tauri?.event?.listen;
const fileSrc = p => (p && tauri?.core?.convertFileSrc ? tauri.core.convertFileSrc(p) : null);
const appWin = tauri?.window?.getCurrentWindow?.();

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const initials = n => n.replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const hue = id => `hsl(${([...String(id)].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) * 47 >>> 0) % 360} 55% 55%)`;
const steamCdn = (app, file) => `https://cdn.akamai.steamstatic.com/steam/apps/${app}/${file}`;
const img = (src, cls = '') => src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" data-drop>` : '';
// Images that fail to load disappear (no inline handlers: the content security policy forbids them).
document.addEventListener('error', e => { if (e.target instanceof HTMLImageElement && e.target.hasAttribute('data-drop')) e.target.remove(); }, true);
const ext = 'target="_blank" rel="noopener"';
const money = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: n >= 1000 ? 0 : 2, maximumFractionDigits: 2 });
const shortDate = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const gb = bytes => bytes ? (bytes / 1073741824).toFixed(bytes > 10737418240 ? 0 : 1) + ' GB' : '';
const clock = () => new Date().toTimeString().slice(0, 5);

const ACCENTS = [
  { name: 'Amber', c: '#f3b73f', ink: '#1d1404' },
  { name: 'Mint', c: '#3fd49a', ink: '#05170f' },
  { name: 'Sky', c: '#5cb8ff', ink: '#04121d' },
  { name: 'Deep blue', c: '#3a5bd0', ink: '#ffffff' },
  { name: 'Rose', c: '#ff7a93', ink: '#1f060b' },
  { name: 'Violet', c: '#a493ff', ink: '#0f0a24' },
  { name: 'Red', c: '#ff4545', ink: '#1f0404' },
];
// A color and the text color that reads on it (a dark shade of it, or white on dark colors).
function accentOf(c) {
  const a = ACCENTS.find(x => x.c === c);
  if (a) return a;
  if (!/^#[0-9a-f]{6}$/i.test(c || '')) return ACCENTS[0];
  const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5;
  return { c, ink: light ? '#' + [r, g, b].map(v => Math.round(v * .12).toString(16).padStart(2, '0')).join('') : '#ffffff' };
}

/* ---------- Hotkey combos ----------
   A combo is modifiers then a KeyboardEvent.code, joined by "+": "F1", "Shift+F9", "Ctrl+Alt+KeyK".
   Toggles and actions have one key ("up"); sliders also have a "down" key. */
const KEY_POOL = ['F1', 'F2', 'F3', 'F4', 'F6', 'F7', 'F8', 'F9', 'F10', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9'];
const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;
const keyName = code => code
  .replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ')
  .replace(/^Arrow(\w+)/, '$1 arrow').replace('Backquote', '`').replace('Minus', '-').replace('Equal', '=');
const comboLabel = c => c ? c.split('+').map(keyName).join(' ') : 'Unbound';
function comboFromEvent(e) {
  if (MODIFIER_CODES.test(e.code)) return null;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.code].filter(Boolean).join('+');
}

const DEFAULTS = {
  view: 'home', game: null, playing: null, fav: {}, closed: {}, notes: {}, log: [],
  cat: 'all', libFilter: 'all', sortAZ: false, panel: true, accent: '#f3b73f', showCounts: true, hotkeys: true,
  showSoftware: true, softOpen: false, closeToTray: true, autoUpdate: true, sounds: true, overlay: true, paused: {},
  boostLevel: 0, boostClose: [], boostFreeze: [], boostReopen: true, boostAdv: null, boostGames: {}, boostGears: {}, boostEdit: 1, boostBattery: true, boostEcoApps: [], boostProtect: true, boostSugHidden: {},
  binds: {}, panicKey: 'Ctrl+Numpad0', profiles: {}, activeProfile: {}, sessions: [],
  pinned: {}, off: {}, pageColors: {}, navOrder: null, navHidden: {}, sidePins: {}, sideInfo: null, catOrder: {}, hiddenMods: {}, modNames: {}, rowSize: 'comfortable', sheetKey: 'Ctrl+F1', menuKey: 'Insert', menuFocus: false, padMenu: true, dcOverlay: true, dcTalk: true, dcNotes: true, dcPrivacy: 0, dcJoins: true, dcPopups: 'always', fgFriendly: false, hud: false, hudCorner: 'top-left', hudStats: true, discord: true, overlayCorner: 'top', radarCorner: 'top-right', mini: false, lastVersion: '', pendingNotes: null,
};
const CORNERS = [['top-left', 'Top left'], ['top', 'Top'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']];
const SHEET = '__sheet'; // capture.mid while rebinding the cheat sheet key
const MENU = '__menu'; // ... and the overlay menu key
const REPO_URL = 'https://github.com/Zetenypapp/hotswap';
let state = { ...DEFAULTS };
let LIB = [];
let STEAM = { root: null, libraries: [] };
let RUNNING = null;          // game ID reported by the watcher (desktop app only)
let sessionStart = null;     // when HotSwap was injected into the running game (the session)
// The running game HotSwap is injected into: right away when started with HotSwap's Play button,
// otherwise once the user presses Inject on its page. Until then the game only shows on Discord,
// with no mods and no timer.
let INJECTED = null;
let launching = null;        // { id, timer } while waiting for a launched game to appear
let capture = null;          // { gid, mid, dir } while rebinding a key; mid is null for the panic key
let stopArmed = false;       // stop button clicked once; a second click closes the game
let VERSION = '', UPDATE = null, UPDATE_MSG = ''; // app version and a newer release, if any
let AUTOSTART = false;      // read from Windows at boot; the setting lives there, not in state
let profileMenu = false;     // profile popover open
let newProfile = false;      // profile popover showing the name field
let importProfile = false;   // profile popover showing the share code field

/* ---------- Persistence ---------- */
async function loadState() {
  try {
    const raw = invoke ? await invoke('load_data', { name: 'state' }) : localStorage.getItem('hotswap');
    if (raw) state = { ...DEFAULTS, ...JSON.parse(raw.replace(/^﻿/, '')) };
    // The welcome (features.js) shows on a first start only, never to people who already use HotSwap.
    state.welcomed ??= !!raw;
  } catch { /* first launch or unreadable file: keep defaults */ }
  // Log lines saved while app.js was briefly mis-encoded have a mangled arrow.
  state.log.forEach(l => { l.msg = l.msg.replace(/â†’/g, '→'); });
  // Older saves kept mod values per game; they now live in the game's Default profile.
  if (state.values) {
    for (const [gid, v] of Object.entries(state.values)) state.profiles[gid] ||= [{ name: 'Default', values: v }];
    delete state.values;
  }
}
let saveTimer;
function saveNow() {
  clearTimeout(saveTimer);
  const data = JSON.stringify(state);
  return invoke ? invoke('save_data', { name: 'state', data }).catch(console.error) : Promise.resolve();
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const data = JSON.stringify(state);
    if (invoke) invoke('save_data', { name: 'state', data }).catch(err => console.error('save failed', err));
    else try { localStorage.setItem('hotswap', data); } catch { }
  }, 250);
}

/* ---------- Library ---------- */
const SOURCES = { steam: 'Steam', epic: 'Epic Games', gog: 'GOG', other: 'Own launcher', custom: 'Added by you' };

function buildGame(raw) {
  const appId = raw.appId || 0;
  // No list of its own: a single-player game of a known engine gets that engine's mods.
  const ec = ENGINE_CATS[raw.engine];
  const c = (appId ? CATALOG[appId] : null) || (ec && raw.singlePlayer && raw.kind !== 'software' ? { genre: `${ENGINE_NAMES[raw.engine]} game`, experimental: true, cats: structuredClone(ec) } : null);
  const art = raw.art || {};
  const g = {
    id: raw.id || String(appId), appId, source: raw.source || 'steam', name: raw.name,
    lastPlayed: raw.lastPlayed || 0, size: raw.sizeOnDisk || 0, playtime: raw.playtime || 0,
    software: raw.kind === 'software', build: raw.build || '', steamType: raw.steamType || null, engine: raw.engine || null,
    // Games whose anti-cheat only runs online can have singleplayer-only mods (`offline` in the catalog).
    anticheat: c?.offline ? [] : raw.anticheat || [], offline: c?.offline ? c.offline : null, onlineAnticheat: c?.offline ? raw.anticheat || [] : [],
    offlineNote: c?.offlineNote || null, hostOnly: !!c?.hostOnly, setup: c?.setup || null,
    genre: c?.genre || '', solo: !!c?.solo, experimental: !!c?.experimental, color: hue(raw.id || appId),
    // Anti-cheat games never get mods, even if the catalog has some.
    cats: raw.anticheat?.length && !c?.offline ? [] : c?.cats || [],
    art: {
      icon: fileSrc(art.icon), logo: fileSrc(art.logo), hero: fileSrc(art.hero), heroBlur: fileSrc(art.heroBlur),
      capsule: fileSrc(art.capsule) || (!invoke && appId ? steamCdn(appId, 'library_600x900.jpg') : null),
      header: fileSrc(art.header) || (appId ? steamCdn(appId, 'header.jpg') : null),
    },
  };
  if (!invoke) { g.art.hero = steamCdn(appId, 'library_hero.jpg'); g.art.logo = steamCdn(appId, 'logo.png'); }
  let i = 0;
  g.cats.forEach(cat => cat.mods.forEach(m => {
    m.id = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    m.key = KEY_POOL[i++ % KEY_POOL.length];
    m.live = !!LIVE[appId]?.includes(m.id) || (!!m.spec && SPEC_ENGINES.includes(raw.engine));
  }));
  return g;
}

// Mod lists published between releases (catalog.rs): signed with HotSwap's update key, data only.
// They add games and replace a game's list; `live` marks more mods as working.
let REMOTE_VER = 0, LAST_SCAN = null;
function applyRemote(r) {
  if (!r || (r.version || 0) <= REMOTE_VER) return false;
  REMOTE_VER = r.version || 0;
  for (const [id, g] of Object.entries(r.games || {})) CATALOG[id] = g;
  for (const [id, ids] of Object.entries(r.live || {})) LIVE[id] = [...new Set([...(LIVE[id] || []), ...ids])];
  for (const [e, cats] of Object.entries(r.engines || {})) ENGINE_CATS[e] = cats;
  return true;
}
// The saved list, before the library is built (no network).
async function loadRemoteCatalog() {
  if (invoke) applyRemote(await invoke('catalog_remote', { refresh: false }).catch(() => null));
}
// The newest list online; rebuilds the library if it changed.
async function refreshRemoteCatalog() {
  if (!invoke || !applyRemote(await invoke('catalog_remote', { refresh: true }).catch(() => null)) || !LAST_SCAN) return;
  LIB = LAST_SCAN.games.map(buildGame);
  render();
}

async function scanLibrary() {
  if (invoke) {
    try {
      const scan = await invoke('scan_library');
      STEAM = { root: scan.root, libraries: scan.libraries };
      LAST_SCAN = scan;
      LIB = scan.games.map(buildGame);
      return;
    } catch (err) { console.error('Steam scan failed', err); }
  }
  LIB = DEMO_LIBRARY.map(buildGame);
}

const modsOf = g => g.cats.flatMap(c => c.mods);
// Has mods that work now (not only ones marked Soon), and no anti-cheat.
const hasLiveMods = g => !g.anticheat.length && modsOf(g).some(m => m.live);
const gamesOnly = () => LIB.filter(g => !g.software);
const softwareOnly = () => LIB.filter(g => g.software);
const findGame = id => LIB.find(g => g.id === String(id));
const game = () => findGame(state.game) || LIB[0];
// In the desktop app "running" comes from the watcher; in a browser preview Play simulates it.
const runningId = () => invoke ? (RUNNING && INJECTED === RUNNING ? RUNNING : null) : state.playing;
const hours = min => min >= 60 ? `${Math.round(min / 60).toLocaleString()} h` : `${min} min`;
const duration = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const ago = sec => {
  const m = Math.round((Date.now() / 1000 - sec) / 60);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const isLive = g => !!g && runningId() === g.id;

/* ---------- Profiles: each game has named sets of mod values ---------- */
function profilesOf(g) {
  return (state.profiles[g.id] ||= [{ name: 'Default', values: {} }]);
}
function activeProf(g) {
  const list = profilesOf(g);
  return list.find(p => p.name === state.activeProfile[g.id]) || list[0];
}
const vals = g => (activeProf(g).values ||= {});
const valueOf = (g, m) => vals(g)[m.id] ?? (m.type === 'slider' ? m.def : false);
const isActive = (g, m) => m.type === 'toggle' ? valueOf(g, m) === true : m.type === 'slider' ? valueOf(g, m) !== m.def : false;
const fmt = (m, v) => Number.isInteger(m.step) ? String(v) : v.toFixed(1);
const pct = (m, v) => ((v - m.min) / (m.max - m.min) * 100).toFixed(1) + '%';
const activeCount = g => modsOf(g).filter(m => isActive(g, m)).length;
const query = () => $('search').value.trim().toLowerCase();
// Whether a feature is on (see features.js).
const feat = k => !state.off?.[k];
// Whether a page shows: the Overlay page goes with the overlay, the others with their feature.
const navOn = v => v === 'overlay' ? !!state.overlay : feat(v);
// A mod's short name if the user gave it one (see gamelook.js).
const modName = (g, m) => state.modNames[g.id]?.[m.id] || m.name;
// A game's categories in the user's order (new ones from an update go last).
function catsOf(g) {
  const order = state.catOrder[g.id];
  if (!order) return g.cats;
  const at = c => { const i = order.indexOf(c.name); return i < 0 ? 1e9 : i; };
  return [...g.cats].sort((a, b) => at(a) - at(b));
}

/* ---------- Key bindings ---------- */
function keysOf(g, m) {
  const custom = state.binds[g.id]?.[m.id] || {};
  return {
    up: 'up' in custom ? custom.up : m.key,
    down: m.type !== 'slider' ? null : 'down' in custom ? custom.down : 'Shift+' + m.key,
  };
}
// Combos used more than once in a game (the panic key counts too).
function clashes(g) {
  const seen = new Map([[state.panicKey, 1]]);
  if (state.sheetKey) seen.set(state.sheetKey, (seen.get(state.sheetKey) || 0) + 1);
  if (state.menuKey) seen.set(state.menuKey, (seen.get(state.menuKey) || 0) + 1);
  for (const m of modsOf(g)) for (const k of Object.values(keysOf(g, m))) if (k) seen.set(k, (seen.get(k) || 0) + 1);
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
}
function whoUses(g, combo, except) {
  if (combo === state.panicKey && except !== 'panic') return 'the panic key';
  if (combo === state.sheetKey && except !== 'sheet') return 'the cheat sheet key';
  if (combo === state.menuKey && except !== 'menu') return 'the overlay menu key';
  for (const m of modsOf(g)) {
    for (const [dir, k] of Object.entries(keysOf(g, m))) if (k === combo && `${m.id}/${dir}` !== except) return m.name;
  }
  return null;
}

let lastHotkeys = '';
function syncHotkeys() {
  if (!invoke) return;
  const g = findGame(runningId());
  let keys = !capture && state.hotkeys && g && modsOf(g).length
    ? state.paused[g.id] ? [state.panicKey]
      : [...new Set([state.panicKey, state.overlay && state.sheetKey, state.overlay && state.menuKey, ...modsOf(g).filter(m => m.live).flatMap(m => Object.values(keysOf(g, m)))].filter(Boolean))]
    : [];
  // The Discord overlay opens with the same key in any game (or none).
  if (!capture && state.overlay && state.dcOverlay && state.menuKey && !keys.includes(state.menuKey)) keys = [...keys, state.menuKey];
  const sig = keys.join('|');
  if (sig === lastHotkeys) return;
  lastHotkeys = sig;
  invoke('set_hotkeys', { keys }).then(failed => {
    if (failed.length) toast(`Couldn't use ${failed.map(comboLabel).join(', ')}`, 'another app has it');
  }).catch(console.error);
}

// Game Boost (boost.rs): the settings go to the backend, which applies them when a game starts.
let BOOST_APPS = null; // running apps to pick from, while the picker is open
let BOOST_PICK = 'close'; // what the picker adds to: 'close', 'freeze' or 'eco'
async function boostClean() {
  if (!invoke) return;
  toast('Quick clean', 'asking background apps for memory…');
  const r = await invoke('boost_clean').catch(e => ({ error: String(e) }));
  if (r.error) toast('Quick clean failed', r.error);
  else {
    toast('Quick clean', r.freed_mb > 0 ? `${r.freed_mb.toLocaleString()} MB freed from ${r.apps} apps` : 'Nothing to free right now');
    BOOST_LAST_CLEAN = { mb: r.freed_mb, apps: r.apps, at: Date.now() };
    if (state.view === 'boost') render();
  }
}
function syncBoost() {
  // Each gear's settings, with "your own apps" filled in from the one shared list.
  const gears = [0, 1, 2, 3, 4, 5].map(n => { const g = boostGearCfg(n); return { ...g, eco_apps: g.eco_mine ? state.boostEcoApps || [] : [] }; });
  const on = feat('boost');
  invoke?.('boost_set', { cfg: { level: on ? state.boostLevel || 0 : 0, close: state.boostClose || [], freeze: state.boostFreeze || [], reopen: !!state.boostReopen, gears, per_game: on ? state.boostGames || {} : {}, battery_eco: state.boostBattery !== false, protect_recorders: state.boostProtect !== false, keep_playing: state.boostPlaying !== false } }).catch(console.error);
}
// A gear's settings: its preset, with the user's changes on top (Custom starts from the old
// single Advanced set, if there was one).
const boostGearCfg = n => ({ ...BOOST_BASE, ...(BOOST_PRESETS[n] || {}), ...(n === 5 && !state.boostGears?.[5] ? state.boostAdv || {} : {}), ...(state.boostGears?.[n] || {}) });
// A setting of the gear being edited (or `gear`): a switch flips, a choice takes `value`.
function setBoostAdv(key, value, gear) {
  const n = gear || state.boostEdit || 1;
  const cur = boostGearCfg(n);
  state.boostGears = { ...state.boostGears, [n]: { ...(state.boostGears?.[n] || {}), [key]: value ?? !cur[key] } };
  save(); syncBoost(); render();
  if (typeof pushMenu === 'function') pushMenu();
}
function resetBoostGear(n) {
  const { [n]: _, ...rest } = state.boostGears || {};
  state.boostGears = rest;
  save(); syncBoost(); render();
  if (typeof pushMenu === 'function') pushMenu();
}
let BOOST_STATUS = []; // what the running boost does right now (boost.rs status lines)
// The gear for the running game: its own one if remembered, else the default.
const boostGear = () => { const g = runningId(); return g && state.boostGames?.[g] != null ? state.boostGames[g] : state.boostLevel; };
// `forGame`: from the overlay while a game runs, the gear is remembered for that game.
function setBoostLevel(n, forGame) {
  n = Math.max(0, Math.min(5, n | 0));
  const g = forGame && runningId();
  if (g) state.boostGames = { ...state.boostGames, [g]: n };
  else state.boostLevel = n;
  save(); syncBoost(); render();
  if (typeof pushMenu === 'function') pushMenu();
}

// A mod's spec(s) in the shape the trainer takes: { at, op, v, def, mul, ty, from }.
const SPEC_OPS = ['set', 'min', 'max', 'freeze', 'best', 'fill', 'scale', 'value', 'add', 'put', 'js', 'native'];
function specList(m) {
  return [].concat(m.spec).map(s => {
    const op = SPEC_OPS.find(o => o in s);
    // js: code to run (when on, or once for actions); `off`: code to run when turned off.
    if (op === 'js') return { at: s.js, op, v: 0, def: 0, mul: 1, ty: null, from: s.off ?? null, act: m.type === 'action' };
    // native: a key the game's plugin knows (GTA V).
    if (op === 'native') return { at: s.native, op, v: 0, def: 0, mul: 1, ty: null, from: null, act: m.type === 'action' };
    return { at: s.at, op, v: typeof s[op] === 'number' ? s[op] : 0, def: m.def ?? 0, mul: s.mul ?? 1, ty: s.ty ?? null, from: op === 'fill' ? s.fill : null, act: m.type === 'action' };
  });
}

// Astroneer: the map's latest data, and where you've walked on each planet (astromap.js draws it).
// Recorded here so the trail grows while the map is closed too. A point every 8 m.
// shortcut: one trail per planet, not per save; add the save's name to the key if people play several saves.
let ASTRO_LAST = null;
const astroTrails = {};
function astroTrail(planet) {
  const key = `hs-astro-trail-${planet ?? 0}`;
  if (!astroTrails[key]) { try { astroTrails[key] = JSON.parse(localStorage.getItem(key) || '[]'); } catch { astroTrails[key] = []; } astroTrails[key].unsaved = 0; }
  return astroTrails[key];
}
function astroTrailSave(planet) {
  const key = `hs-astro-trail-${planet ?? 0}`, t = astroTrail(planet);
  try { localStorage.setItem(key, JSON.stringify(t)); t.unsaved = 0; } catch { t.splice(0, t.length >> 1); }
}
function astroSeen(d) {
  ASTRO_LAST = d;
  if (d?.me) {
    const t = astroTrail(d.planet), last = t[t.length - 1];
    if (!last || Math.hypot(d.me[0] - last[0], d.me[1] - last[1], d.me[2] - last[2]) >= 800) {
      t.push(d.me.map(Math.round));
      if (t.length > 40000) t.splice(0, 5000);
      if (++t.unsaved >= 10) astroTrailSave(d.planet);
    }
  }
  if (typeof AstroMap !== 'undefined') AstroMap.feed(d);
}

// Tells the trainer which values the running game should have.
let radarOpen = false;
let lastTrainer = '';
let TRAINER = { connected: false, message: '' };
function syncTrainer() {
  if (!invoke) return;
  const g = findGame(runningId());
  const values = {};
  if (g) for (const m of modsOf(g)) if (m.live && m.type !== 'action') values[m.id] = m.type === 'toggle' ? (valueOf(g, m) ? 1 : 0) : valueOf(g, m);
  const args = { game: g?.id ?? null, paused: !!(g && state.paused[g.id]), values, engine: null, specs: null, guard: null };
  // Mods described as data go to the engine reader with what they change.
  const specs = g ? Object.fromEntries(modsOf(g).filter(m => m.live && m.spec).map(m => [m.id, specList(m)])) : {};
  if (Object.keys(specs).length) {
    args.engine = g.engine; args.specs = specs;
    // Singleplayer-only games: what must hold for the mods to run.
    if (Array.isArray(g.offline)) args.guard = g.offline.map(o => ({ at: o.at, op: 'is', v: o.is, def: 0, mul: 1, ty: null, from: null, act: false, any: !!o.any, note: g.hostOnly ? 'Host only: mods are off while you’re in someone else’s game.' : null }));
  }
  const sig = JSON.stringify(args);
  if (sig === lastTrainer) return;
  lastTrainer = sig;
  invoke('trainer_set', args).catch(console.error);
  // The radar window lives while a game with the radar mod has it on.
  const radar = !!values['enemy-radar'] && !args.paused;
  if (radar !== radarOpen) { radarOpen = radar; invoke('radar_show', { show: radar, corner: state.radarCorner }).catch(console.error); }
}

/* ---------- Tiles ---------- */
function tile(g, cls = '', withRun = true) {
  const run = withRun && isLive(g) ? ' run' : '';
  return g.art.icon
    ? `<span class="tile ${cls}${run}">${img(g.art.icon)}</span>`
    : `<span class="tile ${cls}${run}" style="background:${g.color}">${initials(g.name)}</span>`;
}
const capsule = g => g.art.capsule
  ? `<span class="fallback">${esc(g.name)}</span>${img(g.art.capsule)}`
  : `<span class="fallback" style="background:linear-gradient(160deg, ${g.color}, #1a1d22)">${esc(g.name)}</span>`;

/* ---------- Navigation ---------- */
const nav = { stack: [], i: -1 };
function go(view, gameId, push = true) {
  state.view = view;
  if (gameId != null) state.game = String(gameId);
  profileMenu = newProfile = importProfile = false;
  if (push) {
    nav.stack = nav.stack.slice(0, nav.i + 1);
    nav.stack.push({ view, game: state.game });
    nav.i = nav.stack.length - 1;
  }
  save();
  render();
  document.querySelectorAll('.scroll, .mods').forEach(el => el.scrollTop = 0);
}
function step(d) {
  const t = nav.stack[nav.i + d];
  if (!t) return;
  nav.i += d;
  go(t.view, t.game, false);
}

/* ---------- Render ---------- */
function setAmbient(art) {
  $('ambArt').classList.toggle('show', !!art);
  if (art) $('ambArt').style.backgroundImage = `url("${art}")`;
  $('ambGlow').classList.toggle('show', !art);
}

function renderSide() {
  renderNav();
  // The sidebar glow shows the running game's art; with nothing running it follows the accent color.
  const run = findGame(runningId());
  const artSrc = run && (run.art.heroBlur || run.art.hero);
  $('sideArt').classList.toggle('accent', !artSrc);
  $('sideArt').style.backgroundImage = artSrc ? `url("${artSrc}")` : '';
  const paused = run && state.paused[run.id];
  $('nowCard').innerHTML = run
    ? `<div class="now${stopArmed ? ' armed' : ''}"><button class="now-open" data-game="${run.id}" title="Open ${esc(run.name)}">${tile(run, 'md', false)}<span class="name">${stopArmed ? 'Click ■ again to close' : esc(run.name)}</span></button>
        ${modsOf(run).length ? `<button class="circle power${paused ? ' off' : ''}" id="powerBtn" aria-pressed="${!paused}" title="${paused ? 'Mods are paused. Click to turn them back on' : 'Pause all mods'}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0"/></svg></button>` : ''}
        <button class="circle stop" id="stopBtn" title="Close ${esc(run.name)}"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="18" height="18" rx="4"/></svg></button></div>`
    : `<div class="now idle">No game running</div>`;

  const q = query();
  const pick = src => {
    let list = src.filter(x => !q || x.name.toLowerCase().includes(q) || modsOf(x).some(m => modName(x, m).toLowerCase().includes(q) || m.name.toLowerCase().includes(q)));
    return state.sortAZ ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list;
  };
  const row = (x, plain) => sideEdit ? sideEditRow(x, plain)
    : `<button class="gamebtn${plain ? ' plain' : ''}${x.id === state.game && state.view === 'game' ? ' on' : ''}" data-game="${x.id}">${tile(x)}<span class="name">${esc(x.name)}</span>${sideBadge(x)}</button>`;
  const all = pick(gamesOnly()), soft = pick(softwareOnly());
  // Pinned games first, then games HotSwap can mod in their own section, then everything else under a divider.
  const pins = state.sidePins || {}, pinned = all.filter(g => pins[g.id]), games = all.filter(g => !pins[g.id]);
  const modded = games.filter(hasLiveMods), other = games.filter(g => !hasLiveMods(g));
  $('gameCount').textContent = gamesOnly().length;
  // Game pages switched off (Boost only or Overlay only): the sidebar is just the pages.
  document.querySelector('.side-label').hidden = !feat('game');
  if (!feat('game')) { $('games').innerHTML = ''; finishSide(); return; }
  let html = (sideEdit ? sideEditBar() : '') + (!all.length ? '<p class="empty" style="padding:6px 10px">No games match.</p>'
    : (pinned.length ? `<div class="side-sec">Pinned <span class="n">${pinned.length}</span></div>${pinned.map(g => row(g, !hasLiveMods(g))).join('')}` : '')
      + (modded.length ? `<div class="side-sec${pinned.length ? ' other' : ''}">With mods <span class="n">${modded.length}</span></div>${modded.map(g => row(g)).join('')}` : '')
      + (other.length ? `<div class="side-sec other">Other games <span class="n">${other.length}</span></div>${other.map(g => row(g, true)).join('')}` : ''));
  if (state.showSoftware && soft.length) {
    const open = state.softOpen || !!q;
    html += `<button class="soft-head" id="softToggle" aria-expanded="${open}">Software <span class="n">${soft.length}</span>
      <svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
      ${open ? soft.map(g => row(g, true)).join('') : ''}`;
  }
  $('games').innerHTML = html;

  finishSide();
}
function finishSide() {
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === state.view));
  $('backBtn').disabled = nav.i <= 0;
  $('fwdBtn').disabled = nav.i >= nav.stack.length - 1;
}

/* ---------- Home data: live from Steam and CheapShark, cached on disk ---------- */
let HOME = null;
let homeLoading = false;
function snapshotHome() {
  return {
    fetchedAt: 0,
    news: NEWS.map(n => ({ app: n.app, title: n.title, text: n.text || '', src: n.src, url: `https://store.steampowered.com/news/app/${n.app}`, date: Date.parse(n.date + 'T12:00:00') / 1000 })),
    deals: DEALS, top: TOP, newReleases: NEW_RELEASES,
  };
}
async function loadHome() {
  try {
    const raw = invoke && await invoke('load_data', { name: 'home' });
    HOME = raw ? JSON.parse(raw) : snapshotHome();
  } catch { HOME = snapshotHome(); }
  if (invoke && Date.now() / 1000 - (HOME.fetchedAt || 0) > 3600) refreshHome(false);
}
async function refreshHome(manual) {
  if (!invoke || homeLoading || !feat('feed')) return;
  homeLoading = true;
  if (state.view === 'home') renderHome();
  const appIds = gamesOnly().filter(g => g.appId).sort((a, b) => b.lastPlayed - a.lastPlayed).slice(0, 8).map(g => g.appId);
  try {
    const fresh = await invoke('fetch_home', { appIds });
    if (fresh.failed.length === 3) {
      if (manual) toast("Couldn't reach Steam or CheapShark", 'check your connection');
    } else {
      // Keep the previous data for any source that failed this time.
      const next = { ...fresh };
      if (fresh.failed.includes('news')) next.news = HOME.news;
      if (fresh.failed.includes('deals')) next.deals = HOME.deals;
      if (fresh.failed.includes('store')) { next.top = HOME.top; next.newReleases = HOME.newReleases; }
      HOME = next;
      invoke('save_data', { name: 'home', data: JSON.stringify(HOME) }).catch(console.error);
      if (manual) toast('Home', 'updated');
    }
  } catch (err) { console.error('Home refresh failed', err); }
  homeLoading = false;
  if (state.view === 'home') renderHome();
}

function renderLibrary() {
  setAmbient(null);
  const q = query();
  const soft = softwareOnly();
  const filters = [['all', 'All games'], ['modded', 'Has mods'], ['fav', 'Favorites'], ...(soft.length ? [['software', 'Software']] : [])];
  if (state.libFilter === 'software' && !soft.length) state.libFilter = 'all';
  const list = (state.libFilter === 'software' ? soft : gamesOnly()).filter(g => (!q || g.name.toLowerCase().includes(q))
    && (state.libFilter !== 'modded' || modsOf(g).length)
    && (state.libFilter !== 'fav' || state.fav[g.id]));
  const nGames = gamesOnly().length;
  $('libBody').innerHTML = `
    <div class="lib-head"><h1>Library</h1><span class="meta">${nGames} ${nGames === 1 ? 'game' : 'games'}${soft.length ? ` + ${soft.length} software` : ''}${STEAM.libraries.length ? ` across ${STEAM.libraries.length} Steam ${STEAM.libraries.length === 1 ? 'folder' : 'folders'}` : ''}</span>
      <div class="chips">${filters.map(([k, l]) => `<button class="chip${state.libFilter === k ? ' on' : ''}" data-libfilter="${k}">${l}</button>`).join('')}${invoke ? '<button class="chip" data-addgame title="Any game from Xbox, EA, Ubisoft, Battle.net, itch.io or anywhere else: pick its .exe">+ Add a game</button>' : ''}</div></div>
    <div class="lib-grid">${list.map(g => {
      const n = activeCount(g), total = modsOf(g).length;
      return `<button class="lib-item" data-game="${g.id}"><span class="art">${capsule(g)}${n ? `<span class="modded">${n} active</span>` : ''}</span>
        <span class="nm">${esc(g.name)}</span><span class="sub">${[
          g.software ? 'Software' : g.anticheat.length ? 'Anti-cheat' : total ? `${total} mods` : 'No mods yet',
          g.playtime ? hours(g.playtime) : '', g.source !== 'steam' ? SOURCES[g.source] : '',
        ].filter(Boolean).join(' · ')}</span></button>`;
    }).join('') || '<p class="empty">Nothing here yet.</p>'}</div>`;
}

/* ---------- Actions ---------- */
let toastTimer;
function toast(name, val) {
  $('toast').innerHTML = `${esc(name)}${val ? ` <b>${esc(val)}</b>` : ''}`;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1800);
}
function logLine(g, msg) {
  logUi(`${g.name}: ${msg}`);
  state.log.push({ g: g.id, t: clock(), msg });
  state.log = state.log.slice(-150);
}

function setMod(g, m, v, how) {
  // A rejected change must also snap the control back, or it shows a value that was never saved.
  const reject = (a, b) => { toast(a, b); if (state.view === 'game') renderGame(); };
  if (!m.live) return reject(modName(g, m), 'coming soon');
  if (!isLive(g)) return reject(`Start ${g.name} first`, '');
  if (state.paused[g.id]) return reject('Mods are paused', 'press ⏻ to resume');
  let shown;
  if (m.type === 'slider') {
    v = Math.min(m.max, Math.max(m.min, Math.round(v / m.step) * m.step));
    if (v === valueOf(g, m)) { renderGame(); return; }
    vals(g)[m.id] = v; shown = fmt(m, v);
  } else if (m.type === 'toggle') {
    if (v === valueOf(g, m)) return;
    vals(g)[m.id] = v; shown = v ? 'On' : 'Off';
  } else { shown = 'applied'; invoke?.('trainer_action', { id: m.id }); }
  logLine(g, `${modName(g, m)} → ${shown}${how ? ' (' + how + ')' : ''}`);
  save();
  syncTrainer();
  toast(modName(g, m), shown);
  feedback(g, modName(g, m), shown, m.type === 'toggle' ? !!v : true, !!how, m.type === 'slider' ? (v - m.min) / (m.max - m.min) * 100 : null);
  renderSide();
  if (state.view === 'game' && state.game === g.id) renderGame();
  if (state.mini) renderMini();
}

// Panic key, the Playing pill's ✕ and the sidebar stop button: every mod off in the running game.
function panic(how) {
  const g = findGame(runningId()) || game();
  if (!g || !modsOf(g).length) return;
  activeProf(g).values = {};
  logLine(g, `All mods → Off${how ? ' (' + how + ')' : ''}`);
  save();
  toast('All mods', 'off');
  feedback(g, 'All mods', 'Off', false, true);
  render();
}
