/* Data Center Tycoon: HotSwap only reads this game (never writes). The mod engine sends the open
   repair jobs once a second ("dctfaults": EDCTRepairJob number and how many machines need it), and
   the game page shows each one with the fix from the DataCenter Tycoon Wiki's Codex pages. */
const DCT_ID = '5458740';
const DCT_WIKI = 'https://datacenter-tycoon.fandom.com/wiki/';
// The steps every repair shares (Codex: Repairs).
const DCT_STEPS = [
  'Go to the machine or rack that reports the fault.',
  'The next part is outlined green; the prompt says what to do.',
  '<kbd>E</kbd> works doors and parts; hold it for valves and levers.',
  'With a new part in hand, the old and new swap in one go.',
];
// EDCTRepairJob: what it is, the Codex's fix, the in-game tutorial, and the Codex pages.
const DCT_JOBS = {
  1: { name: 'Generator needs a service', fix: ['Service it at its service kit before it breaks down.'], tut: 'Generator service', pages: ['Gas generator', 'Diesel generator'] },
  2: { name: 'Generator broke down', fix: ['A blown fuse or clogged fuel filter stops it: swap the part.'], tut: 'Generator breakdown', pages: ['Diesel generator', 'Gas generator'] },
  3: { name: 'Coolant unit needs a service', fix: ['Low on refrigerant: refill it at its valves.'], tut: 'Refrigerant change', pages: ['Coolant distribution unit', 'Air handler - chiller'] },
  4: { name: 'Coolant unit broke down', fix: ['Fix it by hand at its service kit; the racks behind it cool less until then.'], pages: ['Coolant distribution unit'] },
  5: { name: 'Rack lost its network', fix: ['Reset the rack’s network at the rack.', 'A bot station’s drone resets networks nearby.'], tut: 'Network outage', pages: ['Server racks', 'Bot station'] },
  6: { name: 'Breaker tripped', fix: ['Reset the breaker at the machine (hold <kbd>E</kbd> on the lever).', 'The less load a machine carries, the less often it fails.'], tut: 'Generator breakdown', pages: ['Gas turbine', 'Gas generator', 'Transformer'] },
  off: { name: 'Switched off by hand', fix: ['Not a fault: flip its breaker back on when you want it running.'], pages: [] },
  7: { name: 'Coolant unit needs a reset', fix: ['Reset it at its service kit.'], pages: ['Coolant distribution unit'] },
  8: { name: 'Clogged air filter', fix: ['A clogged air filter slows the rack: swap it at the front.', 'A bot station with spare filters changes them for you.'], pages: ['Racks T1-T3', 'Bot station'] },
  9: { name: 'Generator part swap (automatic)', fix: ['Your bot station handles this one.'], pages: ['Bot station'] },
  10: { name: 'Generator reset (automatic)', fix: ['Your bot station handles this one.'], pages: ['Bot station'] },
  11: { name: 'Coolant flush (automatic)', fix: ['Your bot station handles this one.'], pages: ['Bot station'] },
  12: { name: 'Reactor needs resin', fix: ['Refill the reactor’s resin at its service kit.'], pages: ['Micro reactor'] },
  13: { name: 'Failed drive', fix: ['A failed drive shows orange: swap it with <kbd>E</kbd>.'], tut: 'Drive failure', pages: ['Drives', 'Storage racks'] },
  14: { name: 'Faulty server blade', fix: ['A faulty blade still delivers 75% of its output.', 'Hot swap: hold <kbd>E</kbd> to pull it, slide a spare in, then repair it at the workbench.'], tut: 'Blade hot swap', pages: ['Server blades', 'Server Workbench'] },
};
let DCT_LAST = null, DCT_AT = 0;

function dctSeen(d) {
  const before = JSON.stringify(DCT_LAST?.jobs || []);
  DCT_LAST = d; DCT_AT = Date.now();
  if (state.view === 'game' && game()?.id === DCT_ID && JSON.stringify(d.jobs || []) !== before) renderMods();
}

// A breaker switched off by hand reads as a trip with no steps left: shown on its own.
const dctGroups = jobs => {
  const out = jobs.map(({ job, machines = [] }) => ({ job, machines: machines.filter(m => !m.manual).map(m => m.name) })).filter(g => g.machines.length);
  const off = jobs.flatMap(({ machines = [] }) => machines.filter(m => m.manual).map(m => m.name));
  return off.length ? [...out, { job: 'off', machines: off }] : out;
};

const dctPage = p => `<a href="${esc(DCT_WIKI + encodeURIComponent(p.replace(/ /g, '_')))}" ${ext}>${esc(p)}</a>`;

function dctCard(g) {
  const live = isLive(g) && Date.now() - DCT_AT < 5000;
  const jobs = live ? DCT_LAST.jobs || [] : [];
  const body = !isLive(g)
    ? `<p class="dct-note">Start ${esc(g.name)} and open repairs show up here by themselves, with how to fix them.</p>`
    : !live
      ? `<p class="dct-note">${esc(TRAINER.message || 'Connecting to the game…')}</p>`
      : !jobs.length
        ? '<p class="dct-ok">Nothing needs a repair right now.</p>'
        : dctGroups(jobs).map(({ job, machines }) => {
          const j = DCT_JOBS[job] || { name: `Repair job ${job}`, fix: [], pages: ['Repairs'] };
          return `<div class="dct-job"><div class="dct-head"><b>${esc(j.name)}</b><span class="dct-n">${machines.map(esc).join(' � ')}</span></div>
            <ul>${j.fix.map(f => `<li>${f}</li>`).join('')}</ul>
            <p class="dct-links">${j.tut ? `In the game’s Codex: <em>Your company › ${esc(j.tut)}</em> · ` : ''}Wiki: ${[...j.pages, 'Repairs'].map(dctPage).join(', ')}</p></div>`;
        }).join('') + `<details class="dct-steps"><summary>How every repair works</summary><ol>${DCT_STEPS.map(s => `<li>${s}</li>`).join('')}</ol></details>`;
  return `<section class="dct"><div class="dct-title">${icon('repair', 16)}<b>Repairs</b><span>Read from the game, never changed · fixes from the <a href="${DCT_WIKI}DataCenter_Tycoon_Wiki" ${ext}>DataCenter Tycoon Wiki</a></span></div>${body}</section>`;
}
