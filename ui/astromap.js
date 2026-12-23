/* HotSwap's Astroneer map. Two views of the planet you're on:
   - Globe: the whole planet as a ball you can spin, with you, your beacons and its landmarks.
   - Nearby: top-down around you (or wherever you drag), like a real map, with where you've been.
   Positions come from the mod engine ("astromap" event, once a second, via app.js astroSeen), in the planet's own
   coordinates: its centre is 0,0,0, Z is up, units are centimetres. The ground itself isn't drawn
   (the game only builds it near you); the trail of where you've walked fills the map in instead. */
const AstroMap = (() => {
  // Kinds (trainer.rs astro_map): name, colour, marker shape.
  const KINDS = {
    home: ['Home base', '#3fd49a', 'house'], beacon: ['Your beacons', '#4aa8ff', 'dot'], pad: ['Landing pads', '#f3b73f', 'tri'],
    shuttle: ['Shuttles', '#7dd3fc', 'tri'], vehicle: ['Vehicles', '#a3e635', 'square'], gateway: ['Gateway engines', '#e879f9', 'diamond'],
    wreck: ['Wrecks', '#94a3b8', 'square'], reward: ['Mission rewards', '#c084fc', 'dot'], natural: ['Natural landing spots', '#c9a36a', 'tri'],
    corpse: ['Where you died', '#e5484d', 'cross'], buddy: ['Friends', '#ff8fb1', 'dot'],
  };
  // The game's planet numbers (EPlanetIdentifier): name, lit side, dark side.
  const PLANETS = { 1: ['Sylva', '#4f9a5e', '#10261a'], 2: ['Desolo', '#8e939c', '#22252b'], 3: ['Vesania', '#8a5cb8', '#1e1230'],
    4: ['Novus', '#4fb0a8', '#0e2826'], 5: ['Calidor', '#cf8f45', '#33200e'], 6: ['Glacio', '#b6d3e6', '#2a3b49'], 7: ['Atrox', '#b5ae45', '#2c290c'],
    8: ['Glitch planet', '#c04fb0', '#2a0e26'], 9: ['Glitch moon', '#c04fb0', '#2a0e26'], 10: ['Orbital platform', '#8e939c', '#22252b'] };
  const DEG = Math.PI / 180, M = 100; // centimetres per metre
  let host, cv, ctx, ui = {}, unlisten = null, ro, loop = 0, dirty = true, dpr = 1;
  let data = null, at = 0, follow = true, drag = null, hits = [], mouse = null;
  let mode = localStorage.getItem('hs-astro-view') || 'near';
  // Globe: yaw/pitch of the camera and zoom. Nearby: half the view's width in metres, and how far it's dragged from you.
  const view = { yaw: 0, pitch: 0, zoom: 0.9, span: 250, off: [0, 0] };
  const show = Object.fromEntries(Object.keys(KINDS).map(k => [k, k !== 'natural']));
  let showTrail = true;
  let trail = [];

  const len = v => Math.hypot(v[0], v[1], v[2]);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const planet = () => PLANETS[data?.planet];
  const km = m => m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`;

  // The planet's radius: landing spots and the home base sit on the surface, so their middle distance.
  function radius() {
    const d = (data?.marks || []).filter(m => ['natural', 'pad', 'home'].includes(m.kind)).map(m => len(m.at)).sort((a, b) => a - b);
    if (d.length) return d[d.length >> 1];
    return Math.max(1, ...(data?.marks || []).map(m => len(m.at)), data?.me ? len(data.me) : 0);
  }
  // Walking distance along the surface between two points (metres).
  const surfDist = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot3(unit(a), unit(b))))) * radius() / M;

  /* ---------- Where you've been (recorded in app.js) ---------- */
  const trailNow = () => typeof astroTrail === 'function' ? astroTrail(data?.planet) : [];
  // Trail colour by depth below the surface: the planet's colour on top, darker blue in caves.
  function depthColour(p, r0) {
    const d = (r0 - len(p)) / M;
    if (d < 8) return 'rgba(230,240,235,.75)';
    if (d < 60) return 'rgba(120,190,255,.75)';
    if (d < 250) return 'rgba(110,120,255,.8)';
    return 'rgba(200,110,255,.85)';
  }

  /* ---------- Drawing ---------- */
  function frame(id) {
    if (id !== loop || !cv) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); dirty = true; }
    if (dirty) { dirty = false; hits = []; mode === 'globe' ? drawGlobe(w, h) : drawNear(w, h); tip(); }
    requestAnimationFrame(() => frame(id));
  }

  function marker(kind, X, Y, s, alpha = 1) {
    const [, col, shape] = KINDS[kind] || ['', '#aaa', 'dot'];
    ctx.globalAlpha = alpha; ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (shape === 'tri') { ctx.moveTo(X, Y - s * 1.2); ctx.lineTo(X + s * 1.1, Y + s * .8); ctx.lineTo(X - s * 1.1, Y + s * .8); ctx.closePath(); }
    else if (shape === 'square') ctx.rect(X - s * .85, Y - s * .85, s * 1.7, s * 1.7);
    else if (shape === 'diamond') { ctx.moveTo(X, Y - s * 1.3); ctx.lineTo(X + s, Y); ctx.lineTo(X, Y + s * 1.3); ctx.lineTo(X - s, Y); ctx.closePath(); }
    else if (shape === 'house') { ctx.moveTo(X, Y - s * 1.4); ctx.lineTo(X + s * 1.2, Y - s * .2); ctx.lineTo(X + s * 1.2, Y + s); ctx.lineTo(X - s * 1.2, Y + s); ctx.lineTo(X - s * 1.2, Y - s * .2); ctx.closePath(); }
    else if (shape === 'cross') { ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.moveTo(X - s, Y - s); ctx.lineTo(X + s, Y + s); ctx.moveTo(X + s, Y - s); ctx.lineTo(X - s, Y + s); ctx.stroke(); ctx.globalAlpha = 1; return; }
    else ctx.arc(X, Y, s, 0, 7);
    ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
  }
  function you(X, Y, accent) {
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(X, Y, 6.5, 0, 7); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X, Y, 11.5, 0, 7); ctx.stroke();
    hits.push({ X, Y, name: 'You', at: data.me });
  }

  // Globe: orthographic projection of a unit direction; x right, y up, z toward you.
  const latlon = v => { const r = len(v) || 1; return [Math.asin(v[2] / r), Math.atan2(v[1], v[0])]; };
  function project(lat, lon) {
    const x0 = Math.cos(lat) * Math.cos(lon - view.yaw), y0 = Math.cos(lat) * Math.sin(lon - view.yaw), z0 = Math.sin(lat);
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    return { x: y0, y: z0 * cp - x0 * sp, z: x0 * cp + z0 * sp };
  }
  function centerOn(v) { const [lat, lon] = latlon(v); view.yaw = lon; view.pitch = lat; view.off = [0, 0]; dirty = true; }

  function drawGlobe(w, h) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const accent = getComputedStyle(host).getPropertyValue('--accent').trim() || '#3fd49a';
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 * view.zoom;
    const g = ctx.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R);
    const [, lit, dark] = planet() || [0, '#2a3340', '#10151c'];
    g.addColorStop(0, lit); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1;
    const line = pts => { ctx.beginPath(); let up = false; for (const [la, lo] of pts) { const p = project(la, lo); if (p.z < 0) { up = false; continue; } const X = cx + p.x * R, Y = cy - p.y * R; up ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); up = true; } ctx.stroke(); };
    for (let la = -60; la <= 60; la += 30) line(Array.from({ length: 73 }, (_, i) => [la * DEG, i * 5 * DEG]));
    for (let lo = 0; lo < 360; lo += 30) line(Array.from({ length: 37 }, (_, i) => [(-90 + i * 5) * DEG, lo * DEG]));
    if (!data) return;
    const r0 = radius();
    const at = v => { const p = project(...latlon(v)); return { X: cx + p.x * R, Y: cy - p.y * R, front: p.z >= 0 }; };
    if (showTrail) {
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (const t of trail) { const p = at(t); if (p.front) ctx.fillRect(p.X - 1, p.Y - 1, 2, 2); }
    }
    for (const m of data.marks || []) {
      if (!show[m.kind]) continue;
      const p = at(m.at);
      marker(m.kind, p.X, p.Y, p.front ? (m.kind === 'home' ? 6 : 4.5) : 3, p.front ? 1 : .18);
      if (p.front) hits.push({ X: p.X, Y: p.Y, name: KINDS[m.kind][0], at: m.at, kind: m.kind });
    }
    if (data.me) {
      const p = at(data.me);
      if (p.front) you(p.X, p.Y, accent);
      const depth = 1 - len(data.me) / r0;
      if (depth > 0.02 && p.front && project(...latlon(data.me)).z > 0.6) {
        ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(cx, cy, R * (1 - depth), 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }

  // Nearby: a flat map on the ground's tangent plane at the view's centre. North is the planet's +Z.
  function frameOf(c) {
    const up = unit(c);
    let east = cross([0, 0, 1], up);
    east = len(east) < 1e-6 ? [1, 0, 0] : unit(east);
    return { up, east, north: cross(up, east) };
  }
  function nearCentre() {
    const base = data?.me || data?.marks?.find(m => m.kind === 'home')?.at;
    if (!base) return null;
    const f = frameOf(base), r = radius();
    const c = unit(base);
    // Dragging moves along the ground: offset in metres east/north.
    const p = [c[0] * r + (f.east[0] * view.off[0] + f.north[0] * view.off[1]) * M, c[1] * r + (f.east[1] * view.off[0] + f.north[1] * view.off[1]) * M, c[2] * r + (f.east[2] * view.off[0] + f.north[2] * view.off[1]) * M];
    return unit(p).map(x => x * r);
  }

  function drawNear(w, h) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [, lit, dark] = planet() || [0, '#2a3340', '#10151c'];
    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * .7);
    bg.addColorStop(0, lit + '55'); bg.addColorStop(1, dark);
    ctx.fillStyle = dark; ctx.fillRect(0, 0, w, h); // the gradient is see-through in the middle
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const accent = getComputedStyle(host).getPropertyValue('--accent').trim() || '#3fd49a';
    const c = nearCentre();
    if (!c) return;
    const f = frameOf(c), r0 = radius(), cx = w / 2, cy = h / 2;
    const ppm = Math.min(w, h) / 2 / view.span; // pixels per metre
    // A point on (or under) the planet, drawn where it is along the ground from the centre.
    const at = v => {
      const u = unit(v), cosA = dot3(u, f.up);
      if (cosA < 0.2) return null;
      const ang = Math.acos(Math.min(1, cosA)), s = ang * r0 / M; // metres along the surface
      const dir = [dot3(u, f.east), dot3(u, f.north)], dl = Math.hypot(dir[0], dir[1]) || 1;
      const X = cx + dir[0] / dl * s * ppm, Y = cy - dir[1] / dl * s * ppm;
      return X > -40 && Y > -40 && X < w + 40 && Y < h + 40 ? { X, Y } : null;
    };
    // Grid: one line per nice round distance.
    const step = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000].find(s => s * ppm > 70) || 50000;
    ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = cx % (step * ppm); x < w; x += step * ppm) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = cy % (step * ppm); y < h; y += step * ppm) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    // Where you've been: dots joined where you walked, coloured by depth.
    if (showTrail) {
      const dot = Math.max(2, Math.min(7, 8 * ppm));
      let prev = null;
      ctx.lineWidth = Math.max(2, Math.min(6, 6 * ppm)); ctx.lineCap = 'round';
      for (const t of trail) {
        const p = at(t);
        if (!p) { prev = null; continue; }
        ctx.strokeStyle = ctx.fillStyle = depthColour(t, r0);
        if (prev && Math.hypot(p.X - prev.X, p.Y - prev.Y) < 40 * ppm + 6) { ctx.beginPath(); ctx.moveTo(prev.X, prev.Y); ctx.lineTo(p.X, p.Y); ctx.stroke(); }
        else ctx.fillRect(p.X - dot / 2, p.Y - dot / 2, dot, dot);
        prev = p;
      }
    }
    for (const m of data.marks || []) {
      if (!show[m.kind]) continue;
      const p = at(m.at);
      if (!p) continue;
      marker(m.kind, p.X, p.Y, m.kind === 'home' ? 8 : 6);
      hits.push({ X: p.X, Y: p.Y, name: KINDS[m.kind][0], at: m.at, kind: m.kind });
    }
    if (data.me) { const p = at(data.me); if (p) you(p.X, p.Y, accent); }
    // North arrow and scale bar.
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.font = '600 11px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('N', w - 26, 30); ctx.beginPath(); ctx.moveTo(w - 26, 34); ctx.lineTo(w - 31, 46); ctx.lineTo(w - 21, 46); ctx.closePath(); ctx.fill();
    const bar = step * ppm, bx = 20, by = h - 58;
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by); ctx.lineTo(bx + bar, by); ctx.lineTo(bx + bar, by - 5); ctx.stroke();
    ctx.textAlign = 'left'; ctx.fillText(km(step), bx + bar + 8, by + 4);
  }

  /* ---------- Panel, hover, status ---------- */
  function tip() {
    if (!ui.tip) return;
    const hit = mouse && hits.reduce((b, x) => { const d = Math.hypot(x.X - mouse.x, x.Y - mouse.y); return d < 12 && (!b || d < b.d) ? { ...x, d } : b; }, null);
    if (!hit) { ui.tip.hidden = true; return; }
    const r0 = radius(), depth = (r0 - len(hit.at)) / M;
    const lines = [hit.name !== 'You' && data?.me ? `${km(surfDist(data.me, hit.at))} away` : '', depth > 8 ? `${km(depth)} underground` : ''].filter(Boolean);
    ui.tip.innerHTML = `<b>${hit.name}</b>${lines.map(l => `<span>${l}</span>`).join('')}`;
    ui.tip.style.left = `${hit.X + 14}px`; ui.tip.style.top = `${hit.Y - 12}px`; ui.tip.hidden = false;
  }

  function panel() {
    if (!ui.legend) return;
    const counts = {};
    for (const m of data?.marks || []) counts[m.kind] = (counts[m.kind] || 0) + 1;
    const chips = Object.entries(KINDS).filter(([k]) => counts[k]).map(([k, [name, col]]) =>
      `<button class="lm-chip${show[k] ? ' on' : ''}" data-am="kind" data-k="${k}"><i style="background:${col}"></i>${name} <em>${counts[k]}</em></button>`).join('');
    ui.legend.innerHTML = `<div class="lm-sec"><span>View</span></div><div class="lm-chips">
        <button class="lm-chip${mode === 'near' ? ' on' : ''}" data-am="mode" data-k="near">Nearby</button>
        <button class="lm-chip${mode === 'globe' ? ' on' : ''}" data-am="mode" data-k="globe">Globe</button></div>
      <div class="lm-sec"><span>Show</span></div><div class="lm-chips">${chips || '<p class="lm-note">Nothing found yet.</p>'}
        <button class="lm-chip${showTrail ? ' on' : ''}" data-am="trail"><i style="background:#e6f0eb"></i>Where you've been <em>${km(trail.length * 8)}</em></button></div>
      <p class="lm-note">The trail is coloured by depth: white on the surface, blue in caves, purple deep down. Drag to move, scroll to zoom, hover a marker for its distance.</p>
      ${trail.length ? '<button class="lm-link" data-am="clear">Forget where I’ve been on this planet</button>' : ''}`;
  }

  function status() {
    if (!ui.status) return;
    const live = data && Date.now() - at < 4000;
    ui.empty.hidden = !!live;
    ui.empty.innerHTML = '<b>Waiting for Astroneer</b><span>Start the game and open its page in HotSwap once, so the mod engine connects. The map fills in by itself.</span>';
    if (!live || !data.me) { ui.status.innerHTML = ''; return; }
    const depth = (radius() - len(data.me)) / M, [la, lo] = latlon(data.me);
    const home = data.marks?.find(m => m.kind === 'home');
    ui.status.innerHTML = `<span class="on">● Live</span>${planet() ? `<span>${planet()[0]}</span>` : ''}<span>${depth > 2 ? `${km(depth)} below the surface` : depth < -2 ? `${km(-depth)} up` : 'On the surface'}</span>
      ${home ? `<span>Home ${km(surfDist(data.me, home.at))}</span>` : ''}
      <span>${Math.abs(la / DEG).toFixed(0)}° ${la >= 0 ? 'N' : 'S'}, ${Math.abs(lo / DEG).toFixed(0)}° ${lo >= 0 ? 'E' : 'W'}</span>`;
  }

  function onData(d) {
    const first = !data, before = data?.planet;
    data = d; at = Date.now();
    trail = trailNow();
    if (data.me && (follow || first || before !== data.planet)) centerOn(data.me);
    dirty = true; panel(); status();
  }

  function onClick(e) {
    const b = e.target.closest('[data-am]');
    if (!b) return;
    const a = b.dataset.am;
    if (a === 'kind') show[b.dataset.k] = !show[b.dataset.k];
    else if (a === 'trail') showTrail = !showTrail;
    else if (a === 'mode') { mode = b.dataset.k; localStorage.setItem('hs-astro-view', mode); }
    else if (a === 'clear') { trail.length = 0; astroTrailSave(data?.planet); }
    else if (a === 'in' || a === 'out') zoom(a === 'in' ? 1.25 : .8);
    else if (a === 'find' && data?.me) centerOn(data.me);
    else if (a === 'follow') { follow = !follow; b.classList.toggle('on', follow); if (follow && data?.me) centerOn(data.me); }
    panel(); dirty = true;
  }
  function zoom(k) {
    if (mode === 'globe') view.zoom = Math.min(4, Math.max(.4, view.zoom * k));
    else view.span = Math.min(40000, Math.max(20, view.span / k));
    dirty = true;
  }
  function unfollow() { if (follow) { follow = false; host.querySelector('[data-am="follow"]')?.classList.remove('on'); } }

  function mount(el) {
    unmount();
    host = el; dpr = window.devicePixelRatio || 1;
    host.classList.add('lm');
    host.innerHTML = `
      <canvas class="lm-canvas"></canvas>
      <div class="lm-card lm-layers"><div class="lm-head"><b>Astroneer</b></div><div class="lm-body" id="amLegend"></div></div>
      <div class="lm-tools">
        <button class="lm-btn" data-am="in" title="Zoom in">+</button>
        <button class="lm-btn" data-am="out" title="Zoom out">−</button>
        <button class="lm-btn wide" data-am="find" title="Back to you">Find me</button>
        <button class="lm-btn wide${follow ? ' on' : ''}" data-am="follow" title="Keep you in the middle">Follow</button>
      </div>
      <div class="lm-status" id="amStatus"></div>
      <div class="lm-tip" id="amTip" hidden></div>
      <div class="lm-empty" id="amEmpty"></div>`;
    cv = host.querySelector('canvas'); ctx = cv.getContext('2d');
    ui = { legend: host.querySelector('#amLegend'), status: host.querySelector('#amStatus'), empty: host.querySelector('#amEmpty'), tip: host.querySelector('#amTip') };
    ro = new ResizeObserver(() => { dirty = true; }); ro.observe(host);
    cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015)); }, { passive: false });
    cv.addEventListener('mousedown', e => { if (e.button === 0) drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, off: [...view.off] }; });
    cv.addEventListener('mouseleave', () => { mouse = null; tip(); });
    host.addEventListener('click', onClick);
    const mm = e => {
      if (cv) { const b = cv.getBoundingClientRect(); mouse = { x: e.clientX - b.left, y: e.clientY - b.top }; tip(); }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) < 3) return;
      if (mode === 'globe') {
        const k = 1 / (Math.min(host.clientWidth, host.clientHeight) / 2 * view.zoom);
        view.yaw = drag.yaw - dx * k;
        view.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + dy * k));
      } else {
        const mpp = view.span / (Math.min(host.clientWidth, host.clientHeight) / 2);
        view.off = [drag.off[0] - dx * mpp, drag.off[1] + dy * mpp];
      }
      unfollow(); dirty = true;
    };
    const mu = () => { drag = null; };
    addEventListener('mousemove', mm); addEventListener('mouseup', mu);
    host._amOff = () => { removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); };
    if (typeof ASTRO_LAST !== 'undefined' && ASTRO_LAST) onData(ASTRO_LAST);
    panel(); status();
    host._amTimer = setInterval(status, 1000);
    const id = ++loop;
    requestAnimationFrame(() => frame(id));
  }

  function unmount() {
    loop++;
    if (data) astroTrailSave(data.planet);
    if (unlisten) { unlisten(); unlisten = null; }
    if (ro) ro.disconnect();
    if (host) { clearInterval(host._amTimer); host._amOff?.(); host.innerHTML = ''; host.classList.remove('lm'); }
    host = cv = ctx = null; ui = {};
  }

  // app.js passes each update on (it also records the trail).
  const feed = d => { if (host) onData(d); };

  return { mount, unmount, feed };
})();
