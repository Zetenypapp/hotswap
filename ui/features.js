// Features on and off (Settings): whole parts of HotSwap that can be switched off so they don't
// load or run at all. feat() in app.js says whether one is on; each part checks it.

// key, name, what it does, what turning it off saves. Keys starting with "set" are existing
// switches (their own state and click handler in events.js); the rest live in state.off.
const FEATURES = [
  ['library', 'Library', 'Every game and app you have, with filters and art.', 'The Library page is gone from the sidebar.'],
  ['game', 'Games and mods', 'Your games in the sidebar and their mod pages.', 'The sidebar shows only pages. Mods you had on and their hotkeys still work.'],
  ['boost', 'Boost', 'The Boost page and Boost in the overlay.', 'Nothing about your PC changes when a game starts.'],
  ['feed', 'Home feed', 'News from your games, deals, store charts and your own sources on Home.', 'No downloads from Steam, CheapShark or your sources. Home keeps Jump back in.'],
  ['maps', 'Maps', 'Interactive maps for supported games.', 'The Maps page and its code never load.'],
  ['mods', 'Mods page', 'Installing mods from Thunderstore, Nexus and SpaceDock.', 'The Mods page and its mod lists never load.'],
  ['discord', 'Discord', 'Who’s talking, Discord popups and the Discord tab in the overlay.', 'No connection to the Discord app for voice. Your Discord status has its own switch below.'],
  ['clips', 'FTHR Clips', 'The Clips tab in the overlay: save clips, record and take screenshots with FTHR Clips.', 'No Clips tab, and HotSwap never connects to FTHR.'],
  ['stats', 'System stats', 'Graphs of your PC in the overlay, the stats widget and stats on the HUD.', 'No hardware readings at all.'],
  ['setOverlay', 'In-game overlay', 'Popups, the HUD, the cheat sheet and the overlay menu over your game.', 'The overlay window never opens.'],
  ['setSounds', 'Sounds', 'A short chime when a mod turns on or off.', ''],
  ['setAutoUpdate', 'Update checks', 'Looks for a new HotSwap on GitHub at start and every 30 minutes. Updates are signed, and nothing installs without your click.', 'You can still check by hand under About.'],
];
const FEATURE_STATE = { setOverlay: 'overlay', setSounds: 'sounds', setAutoUpdate: 'autoUpdate' };
const featOn = k => FEATURE_STATE[k] ? !!state[FEATURE_STATE[k]] : feat(k);

// Modes: one click sets which features are on. Each lists the features it turns off; the
// overlay is on in all of them but Boost only.
const MODES = [
  ['all', 'Everything', 'All of HotSwap.', []],
  ['boost', 'Boost only', 'Home and Boost. Nothing else loads.', ['library', 'game', 'maps', 'mods', 'discord', 'stats', 'clips']],
  ['overlay', 'Overlay only', 'Home and the in-game overlay with Discord, stats and Boost.', ['library', 'game', 'maps', 'mods']],
];
const OWN_FEATURES = FEATURES.map(f => f[0]).filter(k => !FEATURE_STATE[k]);
// The mode that matches what's on right now, if any.
function currentMode() {
  const m = MODES.find(([k, , , off]) => OWN_FEATURES.every(f => feat(f) === !off.includes(f)) && !!state.overlay === (k !== 'boost'));
  return m ? m[0] : null;
}

function featuresSettings() {
  const row = ([k, name, what, saves]) => {
    const on = featOn(k), id = FEATURE_STATE[k] ? ` id="${k}"` : ` data-feat="${k}"`;
    if (FEATURE_STATE[k] && !invoke && k !== 'setSounds') return '';
    return `<div class="set-row"><div class="txt"><b>${name}</b><span>${what}${saves ? ` <i>Off: ${saves}</i>` : ''}</span></div><button class="switch" role="switch"${id} aria-checked="${on}"></button></div>`;
  };
  const n = FEATURES.filter(f => !featOn(f[0])).length;
  const mode = currentMode();
  return `<div class="set-group"><div class="set-row"><div class="txt"><b>Quickstart</b><span>The first-start guide on Home: how to get going in four steps.</span></div><button class="btn" data-quickstart>Show it again</button></div></div>
    <div class="set-group"><h2>Mode</h2>
    <div class="modes">${MODES.map(([k, name, what]) => `<button class="mode${mode === k ? ' on' : ''}" data-featmode="${k}"><b>${name}</b><span>${what}</span></button>`).join('')}</div>
    <div class="set-tip">${mode ? '' : '<b>Custom:</b> your own mix of features below. '}Pick a mode for a lighter HotSwap, or switch single features below.</div>
  </div>
  ${ENGINE ? `<div class="set-group"><h2>Mods</h2>${engineRow()}${exclusionRow()}</div>` : ''}
  <div class="set-group"><h2>Features</h2>
    <div class="set-row"><div class="txt"><b>Turn off what you don’t use</b><span>Switched off features don’t load or run at all, so HotSwap uses less memory, network and CPU. ${n ? `${n} off right now.` : 'Everything is on.'}</span></div>
      <div class="btnrow"><button class="btn" data-featall="0" title="Only mods, hotkeys, the overlay and update checks">Minimal</button><button class="btn" data-featall="1">All on</button></div></div>
    ${FEATURES.map(row).join('')}
  </div>`;
}

// Starts or stops what a feature runs in the background when it's switched.
function applyFeature(k) {
  const on = feat(k);
  if (k === 'feed') { if (on) refreshHome(false); }
  if (['maps', 'mods', 'library', 'boost'].includes(k) && !on && state.view === k) { go('home'); return; }
  if (k === 'game' && !on && state.view === 'game') { go('home'); return; }
  if (k === 'boost') { syncBoost(); lastMenu = ''; pushMenu(); }
  if (k === 'discord') {
    VOICE = null; lastTalk = '';
    if (invoke && localStorage.getItem('hs.dc.voice') === '1') invoke(on ? 'voice_start' : 'voice_stop').catch(() => {});
    if (!on) { talkOn = false; overlaySend({ kind: 'talk', members: [] }); }
    lastMenu = ''; pushMenu();
  }
  if (k === 'stats') { pushStatsCfg(true); lastMenu = ''; pushMenu(); }
  if (k === 'clips') { lastMenu = ''; pushMenu(); }
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-feat],[data-featall],[data-featmode]');
  if (!t) return;
  const set = (k, on) => { const off = (state.off ||= {}); if (on) delete off[k]; else off[k] = true; };
  if (t.dataset.featmode) {
    const [k, , , off] = MODES.find(m => m[0] === t.dataset.featmode);
    for (const f of OWN_FEATURES) { const on = !off.includes(f); if (feat(f) !== on) { set(f, on); save(); applyFeature(f); } }
    state.overlay = k !== 'boost';
    if (!state.overlay) { if (menuOpen) toggleMenu(false); hudOn = false; invoke?.('overlay_close'); }
    save();
  } else if (t.dataset.feat) {
    const k = t.dataset.feat;
    set(k, !feat(k));
    save(); applyFeature(k);
  } else {
    const on = t.dataset.featall === '1';
    for (const [k] of FEATURES) {
      if (FEATURE_STATE[k]) { if (k !== 'setOverlay' && (on || k !== 'setAutoUpdate')) state[FEATURE_STATE[k]] = on; continue; }
      if (feat(k) === on) continue;
      set(k, on); save(); applyFeature(k);
    }
    // Minimal keeps the overlay (it's how mods are used in game) and update checks (fixes and
    // safety). All on turns everything back on.
    if (on && !state.overlay) state.overlay = true;
    save();
  }
  render();
});

// Shown on the Overlay page in place of a switched off feature's settings.
const featOffNote = name => `<div class="set-group"><h2>${name}</h2><div class="set-tip">${name} is turned off in Settings → Features.</div></div>`;

/* ---------- The mod engine: its own download (engine_host.rs) ---------- */
// { installed, ready, dev, version, message } from engine_state; null outside the app.
let ENGINE = null, ENGINE_BUSY = false;
const ENGINE_WHY = 'Mods for single-player games run in HotSwap’s mod engine, a separate download. It changes game memory, which Windows Security sometimes mistakes for malware: if it ever removes it, only mods stop. Boost, the overlay, Discord, maps and everything else never need it.';

async function loadEngine() {
  if (!invoke) return;
  ENGINE = await invoke('engine_state').catch(() => null);
  listen?.('engine', e => { ENGINE = e.payload; render(); });
}

function engineRow() {
  const e = ENGINE;
  if (!e) return '';
  let status, btn = '';
  if (ENGINE_BUSY) { status = 'Downloading and checking its signature…'; btn = '<span class="spin"></span>'; }
  else if (e.dev) status = 'Dev build: uses the engine cargo builds.';
  else if (e.ready) { status = `Installed${e.version ? ` (${esc(e.version)})` : ''}.`; btn = '<button class="btn" data-engine="remove">Remove</button>'; }
  else if (e.installed) { status = esc(e.message || 'Needs an update.'); btn = '<button class="btn accent" data-engine="install">Download again</button>'; }
  else { status = 'Not installed.'; btn = '<button class="btn accent" data-engine="install">Get the mod engine</button>'; }
  return `<div class="set-row"><div class="txt"><b>Mod engine: ${status}</b><span>${ENGINE_WHY}</span></div>${btn}</div>`;
}

// Windows Security keeps removing the engine: the user adds the exclusion themselves (an app excluding itself
// is what malware does, so HotSwap only opens the page and copies the folder).
function exclusionRow() {
  if (!ENGINE?.dir) return '';
  return `<div class="set-row"><div class="txt"><b>Windows Security removes the engine?</b><span>Open Virus &amp; threat protection settings, then Exclusions → Add or remove exclusions → Add an exclusion → Folder, and paste the engine folder: ${esc(ENGINE.dir)}</span></div>
    <div class="bk-btns"><button class="btn" data-engine="copydir">Copy folder</button><button class="btn" data-engine="defender">Open Windows Security</button></div></div>`;
}

// On a game page with mods, until the engine is there.
function engineCard(g) {
  if (!ENGINE || ENGINE.ready || ENGINE.dev || !hasLiveMods(g)) return '';
  return `<section class="bcard engine-card"><h2>Mods need the mod engine</h2>${engineRow()}</section>`;
}

// First start: pick what you want.
function welcomeCard() {
  if (state.welcomed !== false) return '';
  const mode = currentMode();
  return `<section class="bcard welcome"><h2>Welcome to HotSwap</h2>
    <p class="dim">Pick what you want. Switched off parts don’t load at all, and you can change it any time in Settings → Features.</p>
    <div class="modes">${MODES.map(([k, name, what]) => `<button class="mode${mode === k ? ' on' : ''}" data-featmode="${k}"><b>${name}</b><span>${what}</span></button>`).join('')}</div>
    ${feat('game') ? engineRow() : ''}
    <h3>Quickstart</h3>
    <ol class="quick">
      <li><b>Start a game.</b> HotSwap spots it and opens its page by itself, or pick it in your Library.</li>
      <li><b>Switch mods on</b> on the game’s page. They work right away, in single-player only.</li>
      <li><b>In the game, press <kbd>${esc(state.menuKey || 'Insert')}</kbd></b> for the overlay: mods, stats, Boost, Discord and clips without leaving the game.</li>
      <li><b>Something off?</b> <kbd>${esc(state.panicKey)}</kbd> turns every mod off at once. Keys are in Settings → Hotkeys and overlay.</li>
    </ol>
    <p class="dim">Satisfactory, Subnautica and Astroneer also get a live map on the Maps page.</p>
    <div class="bk-btns"><button class="btn accent" data-welcomed>Done</button></div></section>`;
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-engine],[data-welcomed],[data-quickstart]');
  if (!t) return;
  if ('quickstart' in t.dataset) { state.welcomed = false; save(); go('home'); return; }
  if ('welcomed' in t.dataset) { state.welcomed = true; save(); render(); return; }
  const how = t.dataset.engine;
  if (how === 'copydir') { copyText(ENGINE.dir).then(ok => toast('Engine folder', ok ? 'copied' : ENGINE.dir)); return; }
  if (how === 'defender') { invoke('plugin:opener|open_url', { url: 'windowsdefender://threatsettings' }).catch(err => toast('Windows Security', String(err))); return; }
  if (ENGINE_BUSY) return;
  ENGINE_BUSY = true; render();
  invoke(how === 'install' ? 'engine_install' : 'engine_remove')
    .then(s => { ENGINE = s; toast('Mod engine', how === 'install' ? 'installed' : 'removed'); })
    .catch(err => toast(how === 'install' ? 'Couldn’t get the mod engine' : 'Couldn’t remove it', String(err)))
    .finally(() => { ENGINE_BUSY = false; render(); });
});
