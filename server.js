// server.js — EZZ Steel Weekly Dashboard, shared backend.
// Single-file Node.js + Express server with atomic JSON persistence.
//
//   GET  /api/data     → { reportData, reportOverrides, version }
//   GET  /api/version  → { version }            (cheap poll endpoint)
//   POST /api/data     → save shared state; returns { ok: true, version }
//
// Storage: data.json (atomic write via tmp + rename), data.bak.json (last good copy).
// Concurrency: in-memory promise chain serializes writes (last-write-wins).

const express = require('express');
const fs      = require('fs');
const fsp     = require('fs/promises');
const path    = require('path');

const PORT      = process.env.PORT || 3000;
const ROOT      = __dirname;
const DATA_FILE = path.join(ROOT, 'data.json');
const BAK_FILE  = path.join(ROOT, 'data.bak.json');
const TMP_FILE  = path.join(ROOT, 'data.tmp.json');

const EMPTY_STATE = { reportData: null, reportOverrides: {}, version: 0 };

let state = { ...EMPTY_STATE };
let writeChain = Promise.resolve();   // serialize writes

// ----- load on boot --------------------------------------------------------
function loadFromDisk() {
  for (const file of [DATA_FILE, BAK_FILE]) {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state = {
          reportData:      parsed.reportData      ?? null,
          reportOverrides: parsed.reportOverrides ?? {},
          version:         Number.isFinite(parsed.version) ? parsed.version : 0,
        };
        console.log(`[boot] loaded state from ${path.basename(file)} (v${state.version})`);
        return;
      }
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn(`[boot] could not read ${file}: ${err.message}`);
      }
    }
  }
  console.log('[boot] no existing data file — starting empty (clients will seed from DEFAULT_DATA)');
}
loadFromDisk();

// ----- atomic write --------------------------------------------------------
async function persistState(newState) {
  // Promote previous to backup if it exists.
  try { await fsp.copyFile(DATA_FILE, BAK_FILE); } catch (e) { /* no prior file, ignore */ }

  const payload = JSON.stringify(newState, null, 2);
  await fsp.writeFile(TMP_FILE, payload, 'utf8');
  await fsp.rename(TMP_FILE, DATA_FILE);   // atomic on POSIX
}

function schedulePersist(newState) {
  writeChain = writeChain.then(() => persistState(newState).catch(err => {
    console.error('[write] persist failed:', err.message);
  }));
  return writeChain;
}

// ----- app -----------------------------------------------------------------
const app = express();
app.use(express.json({ limit: '5mb' }));   // reportData can be substantial

// API: full snapshot
app.get('/api/data', (_req, res) => {
  res.json(state);
});

// API: cheap version probe for polling
app.get('/api/version', (_req, res) => {
  res.json({ version: state.version });
});

// API: save shared state
app.post('/api/data', async (req, res) => {
  const body = req.body || {};
  if (typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'body must be an object' });
  }
  if (!('reportData' in body) && !('reportOverrides' in body)) {
    return res.status(400).json({ ok: false, error: 'missing reportData / reportOverrides' });
  }

  state = {
    reportData:      body.reportData      ?? state.reportData,
    reportOverrides: body.reportOverrides ?? state.reportOverrides,
    version:         state.version + 1,
  };

  try {
    await schedulePersist(state);
    res.json({ ok: true, version: state.version });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Static: serve the dashboard.
// index.html is served at "/" by default thanks to express.static.
app.use(express.static(ROOT, { extensions: ['html'] }));

app.listen(PORT, () => {
  console.log(`[boot] EZZ dashboard server listening on http://localhost:${PORT}`);
});
