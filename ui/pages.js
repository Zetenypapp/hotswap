// The Maps, Settings and game pages, and render(), which draws whichever page is open.

/* ---------- Maps ---------- */
// Steam app IDs with an interactive map (opened in its own window by the backend).
const MAP_GAMES = ['526870', '264710', '361420'];
// Astroneer's map is a globe (astromap.js), not the flat LocalMap.
const ASTRO = '361420';
// Shown on the Maps page but not ready yet.
const SOON_MAPS = ['387990'];
const MAP_NAMES = { 526870: 'Satisfactory', 264710: 'Subnautica', 361420: 'Astroneer', 387990: 'Scrap Mechanic' };
// Games that also have Satisfactory Calculator's web map.
const WEB_MAPS = ['526870'];

let mapOpen = null, mapShown = false; // app ID of the map being shown on the Maps page
let mapMode = 'local'; // 'local' = HotSwap's own map, 'web' = Satisfactory Calculator

// Minecraft isn't a store game: its map comes from the HotSwap Link mod (mcmap.js).
const MC_MAP = { appId: 'minecraft', name: 'Minecraft' };

function renderMaps() {
  if (typeof LocalMap === 'undefined') return lazyPage('mapsBody', 'map.js');
  if (mapOpen === 'minecraft' && typeof McMap === 'undefined') return lazyPage('mapsBody', 'mcmap.js');
  if (mapOpen === ASTRO && typeof AstroMap === 'undefined') return lazyPage('mapsBody', 'astromap.js');
  setAmbient(null);
  const list = MAP_GAMES.map(id => LIB.find(g => String(g.appId) === id) || buildGame({ appId: +id, name: MAP_NAMES[id] }));
  const mc = Object.assign(buildGame({ appId: 0, name: 'Minecraft' }), MC_MAP);
  const open = mapOpen === 'minecraft' ? mc : list.find(g => String(g.appId) === mapOpen);
  // Re-renders happen on every app event; leave a live map alone instead of rebuilding it.
  const key = open ? `${open.appId}:${mapMode}` : '';
  if (key && $('mapsBody').dataset.key === key) return;
  $('mapsBody').dataset.key = key;
  const astro = open && String(open.appId) === ASTRO;
  if (!open || mapMode !== 'local' || open === mc || astro) LocalMap.unmount();
  if (open !== mc && typeof McMap !== 'undefined') McMap.unmount();
  if (!astro && typeof AstroMap !== 'undefined') AstroMap.unmount();
  $('mapsBody').innerHTML = open ? `
    <div class="lib-head map-head"><button class="chip" data-mapback>‹ All maps</button><h1>${esc(open.name)}</h1>
      ${WEB_MAPS.includes(String(open.appId)) ? `<div class="seg-tabs"><button class="chip${mapMode === 'local' ? ' on' : ''}" data-mapmode="local">HotSwap map</button><button class="chip${mapMode === 'web' ? ' on' : ''}" data-mapmode="web">Detailed map</button></div>` : ''}
      <span class="meta">${open === mc ? 'Fills in as you explore, through the HotSwap Link mod. Right-click to pin.' : astro ? 'Live from your game: the planet you’re on, you and your beacons.' : mapMode === 'web' ? 'By Satisfactory Calculator (their site, their ads).' : WEB_MAPS.includes(String(open.appId)) ? 'Live from your game. Right-click to teleport or pin.' : 'Made from your game\'s terrain files. Right-click to drop a pin.'}</span></div>
    <div id="mapHost" class="map-host">${mapMode === 'web' ? '<span>Loading map…</span>' : ''}</div>` : `
    <div class="lib-head"><h1>Maps</h1><span class="meta">Resources, collectibles and your factory, live. Pin spots and teleport.</span></div>
    <div class="lib-grid">${list.map(g => `<button class="lib-item" data-map="${g.appId}"><span class="art">${capsule(g)}</span>
      <span class="nm">${esc(g.name)}</span><span class="sub">Interactive map${RUNNING === g.id ? ' · live' : ''}</span></button>`).join('')}
      <button class="lib-item" data-map="minecraft"><span class="art">${capsule(mc)}</span>
      <span class="nm">Minecraft</span><span class="sub">Java Edition · with HotSwap Link</span></button>
      ${SOON_MAPS.map(id => LIB.find(g => String(g.appId) === id) || buildGame({ appId: +id, name: MAP_NAMES[id] })).map(g => `<button class="lib-item soon-item" disabled><span class="art">${capsule(g)}</span>
      <span class="nm">${esc(g.name)}</span><span class="sub">Coming soon</span></button>`).join('')}</div>
    <p class="meta" style="margin-top:22px">The HotSwap map is drawn from your running game. The detailed map is <a href="https://satisfactory-calculator.com" ${ext}>Satisfactory Calculator</a>, shown as-is.</p>`;
  if (open && mapMode === 'local') {
    const host = $('mapHost');
    host.style.height = Math.max(300, innerHeight - host.getBoundingClientRect().top - 16) + 'px';
    if (open === mc) McMap.mount(host);
    else if (astro) AstroMap.mount(host);
    else LocalMap.mount(host, String(open.appId));
  }
}

// The map is a separate web view laid over #mapHost, so keep it matched to that box and hide it
// whenever the page (or the palette, which it would cover) says so.
function syncMap() {
  if (state.view !== 'maps' && $('mapsBody').dataset.key && typeof LocalMap !== 'undefined') { LocalMap.unmount(); if (typeof McMap !== 'undefined') McMap.unmount(); if (typeof AstroMap !== 'undefined') AstroMap.unmount(); $('mapsBody').dataset.key = ''; }
  if (!invoke) return;
  const host = $('mapHost');
  if (state.view !== 'maps' || !mapOpen || mapMode !== 'web' || !host || pal) {
    if (mapShown) { mapShown = false; invoke('map_hide'); }
    return;
  }
  host.style.height = Math.max(200, innerHeight - host.getBoundingClientRect().top - 16) + 'px';
  const r = host.getBoundingClientRect();
  mapShown = true;
  invoke('map_show', { game: mapOpen, x: r.left, y: r.top, w: r.width, h: r.height }).catch(e => { mapShown = false; toast(String(e)); });
}
addEventListener('resize', () => {
  const host = $('mapHost');
  if (host && mapMode === 'local') host.style.height = Math.max(300, innerHeight - host.getBoundingClientRect().top - 16) + 'px';
  syncMap();
});

document.addEventListener('click', e => {
  const m = e.target.closest('[data-map]');
  if (m) { mapOpen = m.dataset.map; if (!WEB_MAPS.includes(mapOpen)) mapMode = 'local'; renderMaps(); syncMap(); }
  if (e.target.closest('[data-mapback]')) { mapOpen = null; renderMaps(); syncMap(); }
  const om = e.target.closest('[data-openmap]');
  if (om) { mapOpen = om.dataset.openmap; if (!WEB_MAPS.includes(mapOpen)) mapMode = 'local'; go('maps'); syncMap(); }
  const mm = e.target.closest('[data-mapmode]');
  if (mm) { mapMode = mm.dataset.mapmode; renderMaps(); syncMap(); }
});

// Settings is split into tabs along the top.
const SET_TABS = [
  ['features', 'Features', '<path d="M4 6h10M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>', 'Pick a mode, or switch parts of HotSwap on and off.'],
  ['appearance', 'Appearance', '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5S14 15 15 15h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>', 'Colors and the sidebar.'],
  ['controls', 'Hotkeys and overlay', '<rect x="2" y="6" width="20" height="12" rx="3"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>', 'Your keys, and what shows over your game.'],
  ['app', 'App', '<rect x="3" y="4" width="18" height="14" rx="3"/><path d="M8 21h8M12 18v3"/>', 'Startup, Discord status, your library and data.'],
  ['about', 'About', '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>', 'Version, updates, logs and bug reports.'],
];
document.addEventListener('click', e => {
  const t = e.target.closest('[data-settab]');
  if (!t) return;
  state.setTab = t.dataset.settab; save(); renderSettings();
  document.querySelector('#setView .scroll').scrollTop = 0;
});

function renderSettings() {
  setAmbient(null);
  const sw = (id, on) => `<button class="switch" role="switch" id="${id}" aria-checked="${on}"></button>`;
  const listeningPanic = capture && capture.mid === null;
  const tab = SET_TABS.some(t => t[0] === state.setTab) ? state.setTab : 'features';
  const pages = {
    features: () => featuresSettings(),
    appearance: () => `
    <div class="set-group"><h2>Colors</h2>
      <div class="set-row"><div class="txt"><b>Accent color</b><span>Used for active mods, buttons and highlights everywhere, unless a part has its own below.</span></div>
        ${swatchRow('', state.accent)}</div>
      <div class="set-row"><div class="txt"><b>Second color</b><span>The other side of the glow behind every page.</span></div>
        ${swatchRow('@2', state.accent2 || GLOW2)}</div>
      <details class="pc-more"${state.pageColorsOpen ? ' open' : ''}><summary id="pageColorsToggle">Colors for each part${Object.keys(state.pageColors || {}).length ? ` <span class="n">${Object.keys(state.pageColors).length} set</span>` : ''}</summary>
        ${PAGE_COLOR_PARTS.map(([k, name, what]) => `<div class="set-row"><div class="txt"><b>${name}</b><span>${what}</span></div>${swatchRow(k, state.pageColors?.[k])}</div>`).join('')}
        ${Object.keys(state.pageColors || {}).length ? '<div class="set-row"><div class="txt"><b>Same color everywhere</b><span>Every part goes back to the accent color.</span></div><button class="btn" data-pcreset>Reset</button></div>' : ''}
      </details>
    </div>
    <div class="set-group"><h2>Sidebar</h2>
      <div class="set-row"><div class="txt"><b>Next to games in the sidebar</b><span>More sidebar options under the sliders button next to My games.</span></div><div class="chips">${SIDE_INFO.map(([k, l]) => `<button class="chip${sideInfo() === k ? ' on' : ''}" data-sideinfo="${k}">${l}</button>`).join('')}</div></div>
      <div class="set-row"><div class="txt"><b>Show software in the sidebar</b><span>Tools and apps like OBS or 3DMark go in their own Software section under your games. They're always in Library under Software.</span></div>${sw('setSoftware', state.showSoftware)}</div>
    </div>
    <div class="set-group"><h2>Page buttons</h2>
      <div class="set-row"><div class="txt"><b>All page buttons</b><span>Every page in the sidebar, with its icon.</span></div>${textSwatchRow('nav', state.textColors?.nav)}</div>
      <details class="pc-more"${state.navColorsOpen ? ' open' : ''}><summary id="navColorsToggle">Each page${NAV.some(n => state.textColors?.['nav:' + n.view]) ? ` <span class="n">${NAV.filter(n => state.textColors?.['nav:' + n.view]).length} set</span>` : ''}</summary>
        ${NAV.map(n => `<div class="set-row"><div class="txt"><b>${esc(n.name)}</b><span>${state.textColors?.['nav:' + n.view] ? '' : 'Same as all page buttons.'}</span></div>${textSwatchRow('nav:' + n.view, state.textColors?.['nav:' + n.view])}</div>`).join('')}
      </details>
    </div>
    <div class="set-group"><h2>Text colors</h2>
      ${TEXT_PARTS.filter(([k]) => k !== 'nav').map(([k, name, what]) => `<div class="set-row"><div class="txt"><b>${name}</b><span>${what}</span></div>${textSwatchRow(k, state.textColors?.[k])}</div>`).join('')}
      ${Object.keys(state.textColors || {}).length ? '<div class="set-row"><div class="txt"><b>Default text colors</b><span>All text goes back to normal.</span></div><button class="btn" data-tcreset>Reset</button></div>' : ''}
    </div>
`,
    controls: () => `
    <div class="set-group"><h2>Hotkeys</h2>
      <div class="set-row"><div class="txt"><b>Enable hotkeys</b><span>While a game with mods is running, its hotkeys work everywhere, including inside the game. They're released again when the game closes.</span></div>${sw('setHotkeys', state.hotkeys)}</div>
      <div class="set-row"><div class="txt"><b>Panic key</b><span>Turns off every mod in the running game at once. Click to change it.</span></div>
        <button class="key bindable${listeningPanic ? ' listening' : ''}" id="panicBind">${listeningPanic ? 'Press a key…' : esc(comboLabel(state.panicKey))}</button></div>
      ${invoke ? `<div class="set-row"><div class="txt"><b>Cheat sheet key</b><span>Hold it in game to see every mod and its hotkey on the overlay. Click to change.</span></div>
        <button class="key bindable${capture?.mid === SHEET ? ' listening' : ''}${state.sheetKey ? '' : ' unbound'}" id="sheetBind">${capture?.mid === SHEET ? 'Press a key…' : esc(comboLabel(state.sheetKey))}</button></div>` : ''}
      ${invoke ? `<div class="set-row"><div class="txt"><b>Overlay menu key</b><span>Opens a menu over the game where you can flip mods with the mouse or arrow keys. Press it again or Esc to close.</span></div>
        <button class="btn" id="testMenu">Try it</button><button class="key bindable${capture?.mid === MENU ? ' listening' : ''}${state.menuKey ? '' : ' unbound'}" id="menuBind">${capture?.mid === MENU ? 'Press a key…' : esc(comboLabel(state.menuKey))}</button></div>` : ''}
      <div class="set-row"><div class="txt"><b>Reset all key bindings</b><span>Puts every mod back on its default hotkey.</span></div><button class="btn" id="resetBinds">Reset</button></div>
    </div>
    ${invoke ? `<div class="set-group"><h2>In-game overlay</h2>
      ${invoke ? `<div class="set-tip"><b>Overlay tip:</b> HotSwap’s overlay is its own window on top of the game, so it never touches the game itself. Set the game’s display mode to <b>Borderless</b> or <b>Windowed</b>; in <b>exclusive fullscreen</b> the game covers the overlay and it won’t show.</div>` : ''}
      ${invoke ? `<div class="set-row"><div class="txt"><b>In-game overlay</b><span>Shows mod changes from hotkeys at the top of the screen, over the game. Works with borderless and windowed games, not exclusive fullscreen. Turn it on or off under Features.</span></div><button class="btn" id="testOverlay">Test</button></div>` : ''}
      ${invoke ? `<div class="set-row"><div class="txt"><b>Overlay position</b><span>Where mod changes and the cheat sheet show up.</span></div>${cornerPicker('ocorner', state.overlayCorner)}</div>
      <div class="set-row"><div class="txt"><b>HUD</b><span>A small bar over the game with your active mods, session time and clock. It keeps the overlay on screen, which can cost a little smoothness in some games.</span></div>${sw('setHud', state.hud)}</div>
      ${state.hud ? `<div class="set-row"><div class="txt"><b>HUD position</b><span>Where the HUD sits.</span></div>${cornerPicker('hcorner', state.hudCorner)}</div>
      <div class="set-row"><div class="txt"><b>CPU and RAM on the HUD</b><span>Your PC's total use, updated every second.</span></div>${sw('setHudStats', state.hudStats)}</div>` : ''}
      <div class="set-row"><div class="txt"><b>Keep the game in front</b><span>The menu opens without taking over, so the game keeps running at full speed behind it. Clicks and the menu’s keys (arrows, Enter, Space, Tab, Esc) go to the menu. Only for games that show a mouse cursor: in shooters and other games that lock the mouse, you can’t point at the menu.</span></div>${sw('setMenuFocus', state.menuFocus)}</div>
      <div class="set-row"><div class="txt"><b>Controller</b><span>Press View and Menu together to open or close the menu. In it, the D-pad or left stick moves, A picks, B closes, LB and RB switch categories, and LT and RT switch tabs. The game may still see the presses too.</span></div>${sw('setPadMenu', state.padMenu !== false)}</div>
      <div class="set-row"><div class="txt"><b>FPS counter</b><span>${fpsRowText()}</span></div>${FPS_STATUS === 'denied' ? '<button class="btn" id="fpsAllow">Allow</button>' : ''}</div>
      <div class="set-row"><div class="txt"><b>Radar position</b><span>Where the enemy radar sits, in games that have one.</span></div>${cornerPicker('rcorner', state.radarCorner)}</div>` : ''}
    </div>` : ''}
`,
    app: () => `
    ${invoke ? `<div class="set-group"><h2>Startup and tray</h2>
      ${invoke ? `<div class="set-row"><div class="txt"><b>Low memory mode</b><span>Runs HotSwap as lean as it can: no graphics acceleration, fewer background processes, and the overlay closes soon after use. About 300 MB less memory. Animations cost a little more CPU. Takes effect after restarting HotSwap.</span></div>${sw('setLowMem', state.lowMemory)}</div>` : ''}
      <div class="set-row"><div class="txt"><b>Start with Windows</b><span>HotSwap opens quietly in the tray when you sign in, so hotkeys are ready when you start a game.</span></div>${sw('setAutostart', AUTOSTART)}</div>
      <div class="set-row"><div class="txt"><b>Close to tray</b><span>The close button hides HotSwap in the tray instead of quitting. Quit from the tray icon's menu.</span></div>${sw('setTray', state.closeToTray)}</div>
    </div>` : ''}
    ${invoke ? `<div class="set-group"><h2>Discord</h2>
      <div class="set-row"><div class="txt"><b>Show in Discord</b><span>Your Discord status shows the game you're playing with HotSwap and how many mods are on. Needs the Discord app running on this PC.${DISCORD_ERR ? ` <i>${esc(DISCORD_ERR)}.</i>` : ''}</span></div>${sw('setDiscord', state.discord)}</div>
    </div>` : ''}
    <div class="set-group"><h2>Library</h2>
      <div class="set-row"><div class="txt"><b>Steam install</b><span>${esc(STEAM.root || 'Not found.')}</span></div><button class="btn" id="rescanBtn">Rescan</button></div>
      <div class="set-row"><div class="txt"><b>Other stores</b><span>${(() => {
        const n = s => LIB.filter(g => g.source === s).length;
        return `Epic Games: ${n('epic') ? `${n('epic')} found` : 'none installed'}. GOG: ${n('gog') ? `${n('gog')} found` : 'none installed'}. Minecraft: Java Edition: ${n('other') ? 'found (Modrinth, the official launcher, Prism or CurseForge)' : 'not found'}.`;
      })()}</span></div></div>
      ${invoke ? `<div class="set-row"><div class="txt"><b>Games you added</b><span>For games from Xbox, EA, Ubisoft, Battle.net, itch.io or anywhere else: pick the game's .exe. Everything running from its folder counts as the game, so it needs a folder of its own.</span>
        ${LIB.some(g => g.source === 'custom') ? `<div class="cg-list">${LIB.filter(g => g.source === 'custom').map(g => `<span class="cg-row"><input class="cg-name" data-cgname="${esc(g.id)}" value="${esc(g.name)}" maxlength="80" aria-label="Name"><button class="btn sm" data-cgart="${esc(g.id)}">Picture</button><button class="bsug-x" data-rmgame="${esc(g.id)}" title="Remove from HotSwap" aria-label="Remove ${esc(g.name)}">×</button></span>`).join('')}</div>` : ''}</div>
        <button class="btn" data-addgame>Add a game</button></div>` : ''}
      ${STEAM.root ? `<div class="set-row"><div class="txt"><b>Games and software</b><span>${gamesOnly().length} games and ${softwareOnly().length} software, sorted using Steam's own app labels${LIB.some(g => !g.steamType) ? ', with a list of common tools as a backup' : ''}.</span></div></div>` : ''}
      ${STEAM.libraries.length ? `<div class="set-row"><div class="txt"><b>Library folders</b><span>${STEAM.libraries.map(esc).join('<br>')}</span></div></div>` : ''}
    </div>
    <div class="set-group"><h2>Data</h2>
      <div class="set-row"><div class="txt"><b>Reset all mod settings</b><span>Turns every mod off in every profile of every game. Profiles, notes and favorites stay.</span></div><button class="btn danger" id="wipeBtn">Reset</button></div>
    </div>
`,
    about: () => `
    <div class="set-group"><h2>About and updates</h2>
      <div class="set-row"><div class="txt"><b>HotSwap ${esc(VERSION || '')}</b><span>${UPDATE ? `Version ${esc(UPDATE.version)} is available.` : esc(UPDATE_MSG || 'Free, open source, no ads.')} Game art is read from your local Steam cache. Figtree font under the SIL Open Font License.</span></div>
        ${invoke ? (UPDATE ? '<button class="btn" id="updateBtn">Update now</button>' : '<button class="btn" id="checkUpdateBtn">Check now</button>') : ''}</div>
      <div class="set-row"><div class="txt"><b>What's new</b><span>The release notes for this version.</span></div><button class="btn" id="whatsNewBtn">Show</button></div>
      ${invoke ? `<div class="set-row"><div class="txt"><b>Export logs</b><span>Packs HotSwap’s log and a short system summary into a zip in your Downloads, for bug reports. <b>For Discord</b> keeps only the newest lines so it stays under 5 MB. Logs hold game names and folder paths, never your Discord login or messages.</span></div><button class="btn" data-exportlogs="small">For Discord</button><button class="btn" data-exportlogs="full">Full</button></div>` : ''}
      <div class="set-row"><div class="txt"><b>Found a bug or want a game added?</b><span>Opens a GitHub issue with your HotSwap version already filled in.</span></div>
        <div class="btnrow"><a class="btn" href="${esc(bugUrl())}" ${ext}>Report a bug</a><a class="btn" href="${esc(requestUrl())}" ${ext}>Request a game</a></div></div>
    </div>
    <div class="set-group" id="winsec"><h2>Windows Security flagged HotSwap?</h2>
      <div class="set-row"><div class="txt"><b>Why it happens</b><span>HotSwap’s mods change a running game’s memory, which is also something malware does, so Microsoft Defender’s AI can mistake HotSwap’s mod engine (hotswap-engine.exe) for malware, mostly right after an update. HotSwap is open source, and every release is scanned with Microsoft Defender before it’s published. The mod engine is a separate program on purpose: if Windows removes it, only mods stop, and the overlay, Boost and everything else keep working.</span></div></div>
      <div class="set-row"><div class="txt"><b>Allow it again</b><span>Open <b>Windows Security → Virus &amp; threat protection → Protection history</b>, pick the HotSwap entry and choose <b>Actions → Allow</b> (or Restore). If the file is gone, install HotSwap again from GitHub. HotSwap never changes Windows Security’s settings itself: that’s always your choice.</span></div><a class="btn" href="https://github.com/Zetenypapp/hotswap/releases/latest" ${ext}>Get HotSwap</a></div>
    </div>`,
  };
  $('setBody').innerHTML = `
    <div class="set-top"><h1>Settings</h1>
      <div class="set-tabs" role="tablist">${SET_TABS.map(([k, name, ic]) => `<button role="tab" aria-selected="${k === tab}" class="${k === tab ? 'on' : ''}" data-settab="${k}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ic}</svg>${name}</button>`).join('')}</div></div>
    <p class="set-sub">${SET_TABS.find(t => t[0] === tab)[3]}</p>
    ${pages[tab]()}`;
}

function profileControl(g) {
  const list = profilesOf(g), cur = activeProf(g);
  const menu = !profileMenu ? '' : `<div class="pmenu" id="pmenu">
      ${list.map(p => `<div class="pitem${p === cur ? ' on' : ''}"><button data-profile="${esc(p.name)}">${p === cur ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>' : '<span class="sp"></span>'}${esc(p.name)}</button>
        ${list.length > 1 ? `<button class="pdel" data-delprofile="${esc(p.name)}" aria-label="Delete ${esc(p.name)}" title="Delete"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</div>`).join('')}
      <div class="psep"></div>
      <button class="padd" id="copyProfile"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>Copy share code</button>
      ${importProfile
        ? `<form class="pnew" id="pimportForm"><input id="pimportCode" placeholder="Paste a share code" autocomplete="off" spellcheck="false"><button class="btn" type="submit">Add</button></form>`
        : `<button class="padd" id="importProfile"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>Add from share code</button>`}
      ${newProfile
        ? `<form class="pnew" id="pnewForm"><input id="pnewName" maxlength="24" placeholder="Profile name" autocomplete="off"><button class="btn" type="submit">Save</button></form>`
        : `<button class="padd" id="addProfile"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Save current as new profile</button>`}
    </div>`;
  return `<div class="profile"><button class="pbtn" id="profileBtn" aria-expanded="${profileMenu}" title="Mod profile">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M4 5h16v3H4zM4 10.5h16v3H4zM4 16h10v3H4z"/></svg>${esc(cur.name)}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>${menu}</div>`;
}

// The Maps page entry for a game with a map (the map's key in renderMaps), if Maps is on.
const mapKey = g => !feat('maps') ? null : g.id === 'minecraft' ? 'minecraft' : MAP_GAMES.includes(String(g.appId)) ? String(g.appId) : null;

function renderGame() {
  const g = game();
  if (!g) { go('home'); return; }
  setAmbient(g.art.heroBlur || g.art.hero);
  const live = isLive(g), fav = state.fav[g.id], total = modsOf(g).length;
  const busy = launching?.id === g.id;
  const cover = g.art.capsule ? `<span class="cover">${img(g.art.capsule)}</span>` : `<span class="cover" style="background:${g.color}">${initials(g.name)}</span>`;
  $('gamehead').innerHTML = `
    ${cover}
    <div><div class="gh-title"><h1>${esc(g.name)}</h1>
      <button class="ghost${fav ? ' on' : ''}" id="favBtn" aria-pressed="${!!fav}" aria-label="Favorite" title="Favorite"><svg width="20" height="20" viewBox="0 0 24 24" fill="${fav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg></button></div>
      <div class="gh-sub">${[
        g.software ? 'Software' : g.genre,
        g.software ? '' : g.anticheat.length ? 'Mods off' : total ? `${total} mods` : 'No mods yet',
        g.playtime ? `${hours(g.playtime)} played on Steam` : '',
        (() => { const ms = state.sessions.filter(s => s.g === g.id).reduce((t, s) => t + s.end - s.start, 0) + (live && sessionStart ? Date.now() - sessionStart : 0); return ms ? `${duration(ms)} played with HotSwap` : ''; })(),
        g.source !== 'steam' ? SOURCES[g.source] : '',
        g.solo ? 'Solo or private sessions only' : '',
      ].filter(Boolean).join(' · ')}</div>
      ${g.anticheat.length ? `<div class="ac-note"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z"/></svg>Uses ${esc(g.anticheat.join(' and '))}. Modding it can get your account banned.</div>` : ''}
      ${g.offline ? `<div class="ac-note"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z"/></svg>${g.offlineNote ? esc(g.offlineNote) : `Singleplayer only. Online servers use ${esc(g.onlineAnticheat.join(' and ') || 'anti-cheat')}: mods turn off by themselves the moment you join one.`}</div>` : ''}
      ${g.experimental && !g.anticheat.length ? `<div class="ac-note exp" title="Tell us how they work: Settings → Report a bug"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M9 2h6v2h-1v5.5l5.6 9.4A2 2 0 0 1 17.9 22H6.1a2 2 0 0 1-1.7-3.1L10 9.5V4H9z"/></svg>Experimental: these mods are new and not tested in the game yet. Tried one? Use the thumbs next to it.</div>` : ''}${buildNote(g)}</div>
    <div class="gh-actions">
      ${total ? `${profileControl(g)}
      <button class="roundbtn" id="resetBtn" aria-label="Turn off all mods" title="Turn off all mods"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg></button>` : ''}
      ${total && !g.anticheat.length ? `<button class="roundbtn${gameEditing() ? ' on' : ''}" id="gameEditBtn" aria-pressed="${gameEditing()}" aria-label="Customise this page" title="Customise this page"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 6h10M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg></button>` : ''}
      ${mapKey(g) ? `<button class="pbtn" data-openmap="${mapKey(g)}" title="Open its map"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>Open map</button>` : ''}
      ${g.source === 'custom' && invoke ? `<button class="roundbtn" data-cgart="${esc(g.id)}" aria-label="Choose a picture" title="Choose a picture"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg></button>` : ''}
      <button class="roundbtn${state.panel ? ' on' : ''}" id="panelBtn" aria-pressed="${state.panel}" aria-label="Side panel" title="Side panel"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/></svg></button>
      ${RUNNING === g.id && !live && invoke
        ? `<button class="play" id="injectBtn" title="Start HotSwap in the running game: mods, hotkeys and the session timer"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>Inject</button>`
        : live
        ? `<button class="play live" id="playBtn" title="${total ? 'Turn off all mods' : 'Running'}">Playing ${total ? '<span class="x" aria-hidden="true">✕</span>' : ''}</button>`
        : busy
          ? `<button class="play busy" disabled><span class="spin"></span>Launching</button>`
          : `<button class="play" id="playBtn"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>Play</button>`}
    </div>`;
  $('content').classList.toggle('no-panel', !state.panel);
  $('activeCard').hidden = !total;
  renderChips(); renderMods(); renderPanel();
}

function renderChips() {
  const g = game();
  if (state.cat !== 'all' && !g.cats.some(c => c.name === state.cat)) state.cat = 'all';
  const hid = state.hiddenMods[g.id] || {}, editing = gameEditing();
  const chip = (k, label, n) => `<button class="chip${state.cat === k ? ' on' : ''}" data-chip="${esc(k)}">${icon(k === 'all' ? 'all' : k.toLowerCase(), 14)}${esc(label)}${n != null ? ` <span class="n">${n}</span>` : ''}</button>`;
  $('chips').innerHTML = g.cats.length ? chip('all', 'All') + catsOf(g).map(c => chip(c.name, c.name, c.mods.filter(m => editing || !hid[m.id]).length)).join('') : '';
}

function keyChip(g, m, dir, clash) {
  const combo = keysOf(g, m)[dir];
  const listening = capture && capture.gid === g.id && capture.mid === m.id && capture.dir === dir;
  const arrow = m.type === 'slider' ? (dir === 'up' ? '↑ ' : '↓ ') : '';
  const cls = ['key', 'bindable', listening && 'listening', combo && clash.has(combo) && 'clash', !combo && 'unbound'].filter(Boolean).join(' ');
  const title = listening ? 'Press a key. Esc cancels, Backspace clears.' : combo && clash.has(combo) ? `${comboLabel(combo)} is used more than once` : 'Click to change';
  return `<button class="${cls}" data-bind="${m.id}" data-dir="${dir}" data-key="${esc(combo || '')}" title="${esc(title)}">${listening ? 'Press a key…' : arrow + esc(comboLabel(combo))}</button>`;
}

function modRow(g, m, clash, locked) {
  if (!m.live) locked = true;
  const v = valueOf(g, m), dis = locked ? ' disabled' : '';
  const info = m.info ? `<button class="info" data-tip="${esc(m.info)}" aria-label="${esc(m.info)}">i</button>` : '';
  let ctl;
  if (m.type === 'toggle') {
    ctl = `<button class="seg" role="switch" aria-checked="${!!v}" aria-label="${esc(m.name)}" data-flip="${m.id}"${dis}>
      <span class="${!v ? 'sel' : ''}">Off</span><span class="${v ? 'sel on' : ''}">On</span></button>`;
  } else if (m.type === 'slider') {
    ctl = `<div class="slider">
      <input type="number" id="n-${g.id}-${m.id}" data-num="${m.id}" min="${m.min}" max="${m.max}" step="${m.step}" value="${fmt(m, v)}" aria-label="${esc(m.name)} value"${dis}>
      <input type="range" id="r-${g.id}-${m.id}" data-range="${m.id}" title="Double-click to reset" min="${m.min}" max="${m.max}" step="${m.step}" value="${v}" style="--p:${pct(m, v)}" aria-label="${esc(m.name)}"${dis}></div>`;
  } else {
    ctl = `<button class="apply" data-act="${m.id}"${dis}>Apply</button>`;
  }
  const keys = keyChip(g, m, 'up', clash) + (m.type === 'slider' ? keyChip(g, m, 'down', clash) : '');
  const pinned = !!state.pinned[g.id]?.[m.id];
  return `<div class="row${isActive(g, m) ? ' active' : ''}${locked ? ' locked' : ''}" data-mod="${m.id}">
    <div class="label"><svg class="bolt" width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg><span class="mname"${modName(g, m) !== m.name ? ` title="${esc(m.name)}"` : ''}>${esc(modName(g, m))}</span>${info}${m.live ? '' : '<span class="soon">Soon</span>'}${modDot(g, m)}${voteBtns(g, m)}
      <button class="pin${pinned ? ' on' : ''}" data-pin="${m.id}" aria-pressed="${pinned}" aria-label="${pinned ? 'Unpin' : 'Pin to top'}" title="${pinned ? 'Unpin' : 'Pin to top'}"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M15 3l6 6-3 1-4 4 1 5-2 2-4-4-5 5H3v-1l5-5-4-4 2-2 5 1 4-4z"/></svg></button></div>
    ${ctl}<div class="keys">${keys}</div></div>`;
}

// A game's one-time setup guide (SETUPS in data.js), until the app says it's done.
const setupDone = {};
function setupCard(g) {
  const s = g.setup && SETUPS[g.setup];
  if (!s) return '';
  if (!(g.id in setupDone)) {
    setupDone[g.id] = null;
    invoke?.('setup_check', { id: g.id, kind: g.setup }).then(ok => { setupDone[g.id] = !!ok; if (game()?.id === g.id) renderMods(); }).catch(() => { });
  }
  if (setupDone[g.id]) return `<details class="setup done"><summary><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>${esc(s.done)} Show the setup steps</summary>${setupBody(s)}</details>`;
  return `<section class="setup"><h3>${esc(s.title)}</h3>${setupBody(s)}</section>`;
}
const setupBody = s => `<p>${esc(s.intro)}</p><ol>${s.steps.map(t => `<li>${t}</li>`).join('')}</ol>
  <div class="setup-actions"><a class="btn accent" href="${esc(s.link.url)}" ${ext}>${esc(s.link.label)}</a><button class="btn" data-setupcheck>Check again</button></div>`;

function renderMods() {
  const g = game(), q = query();
  if (g.anticheat.length && !g.software) {
    $('mods').innerHTML = `<div class="nomods">${img(g.art.logo, 'logo')}<h2>Mods are off for ${esc(g.name)}</h2>
      <p>This game uses ${esc(g.anticheat.join(' and '))}. Changing it while anti-cheat is running can get your account banned, so HotSwap doesn't offer mods here.</p></div>`;
    return;
  }
  // Data Center Tycoon: no mods (only read), its open repairs instead (dct.js).
  if (g.id === DCT_ID) { $('mods').innerHTML = dctCard(g); return; }
  if (!g.cats.length) {
    $('mods').innerHTML = g.software
      ? `<div class="nomods">${img(g.art.logo, 'logo')}<h2>${esc(g.name)} is software</h2>
        <p>Steam lists this as ${g.steamType ? `a${/^[aeiou]/.test(g.steamType) ? 'n' : ''} ${esc(g.steamType)}` : 'software'}, not a game, so HotSwap doesn't add mods to it.</p></div>`
      : `<div class="nomods">${img(g.art.logo, 'logo')}<h2>No mods for ${esc(g.name)} yet</h2>
        <p>Mods are added game by game. This one isn't in the catalog yet, but your notes and favorites still work.</p>
        <a class="btn accent" href="${esc(requestUrl(g))}" ${ext}>Request mods for ${esc(g.name)}</a></div>`;
    return;
  }
  const paused = isLive(g) && state.paused[g.id];
  const locked = !isLive(g) || paused, clash = clashes(g);
  const lockbar = locked ? `<div class="lockbar"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>
      <span>${paused ? 'Mods are paused. Press the power button in the sidebar to turn them back on.' : `Start ${esc(g.name)} to change mods. You can set up hotkeys and profiles any time.`}</span></div>` : '';
  // Pinned mods get their own section at the top of All (and leave their category there).
  // Customising shows every mod (no pinned section); otherwise hidden mods stay out unless searched for.
  const editing = gameEditing(), pins = editing ? {} : state.pinned[g.id] || {}, hid = state.hiddenMods[g.id] || {};
  const pinCat = state.cat === 'all' && !editing ? [{ name: 'Pinned', mods: modsOf(g).filter(m => pins[m.id] && (q || !hid[m.id])) }] : [];
  let hidden = 0;
  const cats = [...pinCat, ...catsOf(g).filter(c => state.cat === 'all' || c.name === state.cat)].map(c => {
    const mods = c.mods.filter(m => (!q || modName(g, m).toLowerCase().includes(q) || m.name.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      && (c.name === 'Pinned' || state.cat !== 'all' || !pins[m.id])
      && (editing || q || c.name === 'Pinned' || !hid[m.id] || (hidden++, false)));
    if (!mods.length) return '';
    const key = g.id + '/' + c.name, closed = state.closed[key] && !q;
    return `<section class="cat${closed ? ' closed' : ''}"><div class="cat-bar">
      <button class="cat-head" data-cat="${esc(key)}" aria-expanded="${!closed}">${icon(c.name.toLowerCase(), 16)}${esc(c.name)}
        <svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>${editing && c.name !== 'Pinned' ? gameEditMoves(g, c.name) : ''}</div>
      <div class="rows">${mods.map(m => editing ? gameEditRow(g, m) : modRow(g, m, clash, locked)).join('')}</div></section>`;
  }).join('');
  const more = hidden ? `<button class="gl-hidden" data-gledit>${hidden} hidden mod${hidden > 1 ? 's' : ''} · Customise to show</button>` : '';
  $('mods').classList.toggle('compact', state.rowSize === 'compact');
  $('mods').innerHTML = engineCard(g) + setupCard(g) + (editing ? gameEditBar(g) : lockbar) + (cats || `<p class="noresults">No mods match “${esc(q)}”.</p>`) + more;
}

function renderPanel() {
  const g = game(), live = isLive(g), act = modsOf(g).filter(m => isActive(g, m));
  $('status').className = 'status' + (live ? ' live' : '');
  $('status').innerHTML = `<span class="d"></span>${live
    ? (modsOf(g).some(m => m.live) && invoke
        ? (TRAINER.connected ? 'Connected. Mods are live in the game.' : esc(TRAINER.message || 'Connecting to the game…'))
        : state.hotkeys ? 'Running. Hotkeys work inside the game.' : 'Running. Hotkeys are off in Settings.')
    : invoke ? 'Not running. Press Play to launch it through Steam.' : 'Press Play to start a session.'}`;
  $('activeList').innerHTML = act.length
    ? act.map(m => `<li><span>${esc(modName(g, m))}</span><span>${m.type === 'toggle' ? 'On' : fmt(m, valueOf(g, m))}</span></li>`).join('')
    : `<p class="empty">Nothing on in the ${esc(activeProf(g).name)} profile.</p>`;
  const log = state.log.filter(l => l.g === g.id).slice(-6).reverse();
  $('log').innerHTML = log.length ? log.map(l => `<li><time>${l.t}</time>${esc(l.msg)}</li>`).join('') : '<p class="empty">No activity yet.</p>';

  const mine = state.sessions.filter(s => s.g === g.id);
  const total = mine.reduce((sum, s) => sum + (s.end - s.start), 0) + (live && sessionStart ? Date.now() - sessionStart : 0);
  const rows = mine.slice(-5).reverse().map(s => `<li><span>${new Date(s.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${new Date(s.start).toTimeString().slice(0, 5)}</span><span>${duration(s.end - s.start)}</span></li>`);
  if (live && sessionStart) rows.unshift(`<li class="now-row"><span>Now playing</span><span>${duration(Date.now() - sessionStart)}</span></li>`);
  $('sessionsMeta').textContent = [g.playtime ? `${hours(g.playtime)} on Steam` : '', total ? `${duration(total)} with HotSwap` : ''].filter(Boolean).join(' · ');
  $('sessions').innerHTML = rows.length ? rows.join('') : '<p class="empty">Sessions show up here after you play with HotSwap open.</p>';
  renderBackups(g);
  const ta = $('notes');
  if (document.activeElement !== ta) ta.value = state.notes[g.id] || '';
}

function applyAccent() {
  const a = accentOf(state.accent);
  document.documentElement.style.setProperty('--accent', a.c);
  document.documentElement.style.setProperty('--accent-ink', a.ink);
  document.documentElement.style.setProperty('--accent-2', state.accent2 || GLOW2);
  // Text colors: 'accent' follows the accent color of wherever the text is.
  TEXT_PARTS.forEach(([k]) => {
    const c = state.textColors?.[k], v = k === 'text' ? '--fg' : '--t-' + k;
    if (c) document.documentElement.style.setProperty(v, c === 'accent' ? 'var(--accent)' : c);
    else document.documentElement.style.removeProperty(v);
  });
  // A part with its own color: the sidebar, and the main column while its page is open.
  const pc = state.pageColors || {};
  const set = (el, c) => {
    if (c) { const x = accentOf(c); el.style.setProperty('--accent', x.c); el.style.setProperty('--accent-ink', x.ink); }
    else { el.style.removeProperty('--accent'); el.style.removeProperty('--accent-ink'); }
  };
  set(document.querySelector('.sidebar'), pc.side);
  set($('main'), pc[state.view]);
}

// Text that can have its own color (Settings → Appearance).
const TEXT_PARTS = [
  ['nav', 'Page buttons', 'Every page in the sidebar, with its icon. Give a page its own color below.'],
  ['games', 'Game names', 'Your games in the sidebar.'],
  ['labels', 'Section labels', 'My games, Pinned, With mods, Other games and Software.'],
  ['titles', 'Page titles', 'The big title at the top of each page.'],
  ['text', 'All other text', 'Everything else. Light colors read best.'],
];
function textSwatchRow(k, cur) {
  const own = cur && cur !== 'accent' && !ACCENTS.some(a => a.c === cur);
  const b = (c, cls, name, style = '') => `<button class="swatch ${cls}${(cur || '') === c ? ' on' : ''}" ${style} data-textcolor="${k}" data-c="${c}" title="${name}" aria-label="${name}"></button>`;
  return `<div class="swatches">${b('accent', 'tacc', 'Accent color')}${b('', 'tdef', 'Default')}
    ${ACCENTS.map(a => b(a.c, '', a.name, `style="--c:${a.c}"`)).join('')}
    <label class="swatch pick${own ? ' on' : ''}" style="--c:${own ? cur : 'transparent'}" title="Your own color"><input type="color" data-colorpick="t:${k}" value="${own ? cur : '#ffffff'}" aria-label="Your own color"></label></div>`;
}
// The second color of the glow behind pages (the first is the accent).
const GLOW2 = '#3a5bd0';
// The parts that can have their own color (Settings → Appearance).
const PAGE_COLOR_PARTS = [
  ['side', 'Sidebar', 'Page buttons, the running game and counts next to games.'],
  ['home', 'Home', ''], ['library', 'Library', ''], ['game', 'Game pages', 'Mods, sliders and the Play button.'],
  ['maps', 'Maps', ''], ['mods', 'Mods', ''], ['boost', 'Boost', ''],
  ['overlay', 'Overlay', 'The Overlay page and the in-game overlay.'], ['settings', 'Settings', ''],
];
// The preset colors, then your own. `k` is the part ('' = the accent color); parts also get "Same".
function swatchRow(k, cur) {
  const presets = ACCENTS;
  const own = cur && !presets.some(a => a.c === cur);
  const attr = c => k === '@2' ? `data-accent2="${c}"` : k ? `data-pagecolor="${k}" data-c="${c}"` : `data-accent="${c}"`;
  return `<div class="swatches">${k && k !== '@2' ? `<button class="swatch same${cur ? '' : ' on'}" data-pagecolor="${k}" data-c="" title="Same as the accent color" aria-label="Same as the accent color"></button>` : ''}
    ${presets.map(a => `<button class="swatch${cur === a.c ? ' on' : ''}" style="--c:${a.c}" ${attr(a.c)} aria-label="${a.name}" title="${a.name}"></button>`).join('')}
    <label class="swatch pick${own ? ' on' : ''}" style="--c:${own ? cur : 'transparent'}" title="Your own color"><input type="color" data-colorpick="${k}" value="${own ? cur : '#ffffff'}" aria-label="Your own color"></label></div>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pagecolor],[data-pcreset],[data-accent2],[data-textcolor],[data-tcreset],#pageColorsToggle,#navColorsToggle');
  if (!t) return;
  if (t.id === 'navColorsToggle') { state.navColorsOpen = !t.closest('details').open; save(); return; }
  if (t.dataset.textcolor) {
    const tc = { ...(state.textColors || {}) };
    if (t.dataset.c) tc[t.dataset.textcolor] = t.dataset.c; else delete tc[t.dataset.textcolor];
    state.textColors = tc; save(); render(); return;
  }
  if ('tcreset' in t.dataset) { state.textColors = {}; save(); render(); return; }
  if (t.dataset.accent2) { state.accent2 = t.dataset.accent2; save(); render(); return; }
  if (t.id === 'pageColorsToggle') { state.pageColorsOpen = !t.closest('details').open; save(); return; }
  const pc = { ...(state.pageColors || {}) };
  if ('pcreset' in t.dataset) state.pageColors = {};
  else { if (t.dataset.c) pc[t.dataset.pagecolor] = t.dataset.c; else delete pc[t.dataset.pagecolor]; state.pageColors = pc; }
  save(); render();
});
// Your own color: shown live while picking, kept when the picker closes.
const pickColor = (el, done) => {
  const k = el.dataset.colorpick, c = el.value;
  if (k.startsWith('t:')) state.textColors = { ...(state.textColors || {}), [k.slice(2)]: c };
  else if (k === '@2') state.accent2 = c;
  else if (k) state.pageColors = { ...(state.pageColors || {}), [k]: c }; else state.accent = c;
  applyAccent();
  el.parentElement.style.setProperty('--c', c);
  if (done) { save(); render(); }
};
document.addEventListener('input', e => { if (e.target.matches('[data-colorpick]')) pickColor(e.target, false); });
document.addEventListener('change', e => { if (e.target.matches('[data-colorpick]')) pickColor(e.target, true); });

// The Maps and Mods pages' code (map.js, mods.js) loads the first time the page opens, not at
// startup, so it takes no memory until it's used.
const lazyScripts = {};
function needScript(src) {
  return lazyScripts[src] ||= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => { delete lazyScripts[src]; fail(new Error(`Couldn't load ${src}`)); };
    document.head.append(s);
  });
}
function lazyPage(body, src) {
  $(body).innerHTML = '<p class="empty">Loading…</p>';
  $(body).dataset.view = $(body).dataset.key = '';
  needScript(src).then(render).catch(e => toast(String(e), ''));
}
var lastView = null;

function render() {
  applyAccent();
  // Leaving the Mods page frees its mod lists, here and in the app (Thunderstore's is big).
  if (lastView === 'mods' && state.view !== 'mods' && typeof Mods !== 'undefined') { Mods.release(); invoke?.('mods_release').catch(() => {}); }
  if (state.view !== 'home' && homeEdit) { homeEdit = false; homeSrcOpen = null; }
  const cb = $('customizeBtn');
  if (cb) { cb.hidden = state.view !== 'home'; cb.classList.toggle('on', homeEdit); }
  lastView = state.view;
  const views = { home: 'homeView', library: 'libView', maps: 'mapsView', mods: 'modsView', boost: 'boostView', overlay: 'ovView', settings: 'setView', game: 'gameView' };
  if (state.view === 'game' && !game()) state.view = 'home';
  if (!navOn(state.view)) state.view = 'home';
  Object.entries(views).forEach(([v, id]) => $(id).hidden = v !== state.view);
  renderSide();
  ({ home: renderHome, library: renderLibrary, maps: renderMaps, mods: () => typeof Mods === 'undefined' ? lazyPage('modsBody', 'mods.js') : Mods.render(), boost: renderBoost, overlay: renderOverlayPage, settings: renderSettings, game: renderGame })[state.view]();
  if (state.mini) renderMini();
  syncHotkeys();
  syncTrainer();
  syncMap();
  pushMenu();
  syncDiscord();
  dcOptions();
}
