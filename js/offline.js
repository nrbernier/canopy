// Stores the game on the device and looks for new versions. Only on its own site: elsewhere the button stays hidden.
const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search);
const able = 'serviceWorker' in navigator && (/\.github\.io$/.test(location.hostname) || location.hostname == 'localhost') && (!q.has('test') || q.has('offline'));
const wait = (ms) => new Promise(ok => setTimeout(ok, ms)), say = (t) => { $('offline').textContent = t; };

if (able) {
  $('version').hidden = false; const sw = navigator.serviceWorker, had = !!sw.controller; let reg = null;
  // resolves once a worker has finished downloading, or given up
  const settled = (w) => new Promise(ok => { const f = () => { if (['installed', 'activated', 'redundant'].includes(w.state)) ok(w.state != 'redundant'); }; w.addEventListener('statechange', f); f(); });
  const start = async () => {
    try {
      while (!window.ready && !window.failed) await wait(300);   // the forest first, its luggage after
      reg = await sw.register('sw.js', { updateViaCache: 'none' }); const w = reg.installing;
      if (!had && !reg.active) { say('Saving the game on this device…'); if (w && !await settled(w)) return say('Not saved for offline play yet. It will try again next time.'); }
      else if (w) await settled(w);
      if (had && reg.waiting && window.failed) { reg.waiting.postMessage('now'); await wait(1500); return location.reload(); }   // the stored version cannot start: move on by itself
      say(had && reg.waiting ? 'A new version is ready for next time.' : 'Plays without a connection.');
    } catch { say(had ? 'Plays without a connection.' : 'Could not save the game for offline play.'); }
  };
  start(); navigator.storage?.persist?.().catch(() => {});

  $('latest').addEventListener('click', async () => {
    const b = $('latest'); b.disabled = true; try {
      say('Looking for a new version…'); reg ||= await sw.register('sw.js', { updateViaCache: 'none' }); await reg.update();
      if (reg.installing) { say('Downloading the new version…'); if (!await settled(reg.installing)) throw 0; }
      const w = reg.waiting; if (!w) { say(sw.controller ? 'You have the latest version.' : 'Reloading…'); if (!sw.controller) location.reload(); return; }
      say('Starting the new version…'); const over = new Promise(ok => sw.addEventListener('controllerchange', ok, { once: true })); w.postMessage('now'); await Promise.race([over, wait(5000)]); location.reload();
    } catch { say(navigator.onLine ? 'That did not work. Try again in a minute.' : 'No connection right now.'); } finally { b.disabled = false; }
  });
}
