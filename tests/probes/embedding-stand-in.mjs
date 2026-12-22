// embedding-stand-in.mjs — a stand-in for the embedding model, for probes that need the knowledge index.
//
// The cloud has no Ollama. This answers Ollama's /api/embed on its own port:
// each text becomes 768 numbers, one bucket per word, so texts that share
// words are near each other. It proves plumbing (text is chunked, stored and
// found again by its words), never what his embedding model would rank first.
// One at a time: the port is Ollama's. A second probe waits for the first to
// finish; a real Ollama on the port never lets go, and the probe then says
// so and stops.
import http from 'node:http';

function standInVector(text) {
  const v = new Array(768).fill(0);
  for (const word of String(text).toLowerCase().match(/[a-z0-9.]+/g) ?? []) {
    let h = 2166136261;
    for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
    v[(h >>> 0) % 768] += 1;
  }
  const size = Math.hypot(...v) || 1;
  return v.map((x) => x / size);
}

/** Start it. Resolves { ok, embedded(), close() }; ok is false when the port is taken. */
export async function startEmbeddingStandIn() {
  let embedded = 0;
  const server = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url === '/api/embed') {
        let input = [];
        try { const parsed = JSON.parse(body).input; input = Array.isArray(parsed) ? parsed : [parsed]; } catch { /* an empty answer */ }
        embedded += input.length;
        res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ model: 'stand-in', embeddings: input.map(standInVector) }));
      } else if (req.url === '/api/tags' || req.url === '/api/ps') {
        res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ models: [] }));
      } else {
        res.writeHead(404, cors); res.end('{}');
      }
    });
  });
  // The port is one: a probe that finds it taken (another probe's stand-in) waits its turn, up to four minutes.
  const listen = () => new Promise((resolve) => { server.once('error', () => resolve(false)); server.listen(11434, '127.0.0.1', () => { server.removeAllListeners('error'); resolve(true); }); });
  let ok = await listen();
  for (let waited = 0; !ok && waited < 240_000; waited += 2000) { await new Promise((r) => setTimeout(r, 2000)); ok = await listen(); }
  return { ok, embedded: () => embedded, close: () => server.close() };
}

/** Start it or end the probe with one FAIL line the runner reads. */
export async function requireEmbeddingStandIn() {
  const standIn = await startEmbeddingStandIn();
  if (standIn.ok) return standIn;
  console.log(' FAIL port 11434 stayed taken for four minutes (a real Ollama, or a probe that hung): the stand-in for the embedding model cannot start');
  console.log('[probe] 1 problems: the stand-in could not start');
  process.exit(1);
}
