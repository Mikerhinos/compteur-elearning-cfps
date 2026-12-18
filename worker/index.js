/**
 * Cloudflare Worker minimal — Backend API uniquement (/api/state)
 * Alimente le front hébergé sur GitHub Pages avec stockage temps réel Cloudflare KV
 * et protection anti-abus (200 modifications/jour max).
 */

const STATE_KEY = 'compteur_elearning_state_v1';
const MAX_DAILY_WRITES = 200;

const ALLOWED_ORIGINS = new Set([
  'https://mikerhinos.github.io',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
]);

const DEFAULT_STATE = {
  version: 1,
  campaignTitle: 'OBJECTIF ANNUEL 2026',
  goal: 800,
  operations: [],
  dailyWrites: { date: '', count: 0 },
};

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

function corsHeaders(origin) {
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://mikerhinos.github.io';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function jsonResponse(data, origin, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      ...corsHeaders(origin),
    },
  });
}

async function readState(kv) {
  const raw = await kv.get(STATE_KEY);
  const today = todayUTC();
  if (!raw) {
    return { ...DEFAULT_STATE, operations: [], dailyWrites: { date: today, count: 0 } };
  }
  try {
    const parsed = JSON.parse(raw);
    const dw =
      parsed.dailyWrites && parsed.dailyWrites.date === today
        ? { date: today, count: Math.max(0, Math.trunc(Number(parsed.dailyWrites.count) || 0)) }
        : { date: today, count: 0 };

    return {
      version: Number(parsed.version) || 1,
      campaignTitle: String(parsed.campaignTitle || DEFAULT_STATE.campaignTitle),
      goal: Math.max(1, Math.trunc(Number(parsed.goal) || DEFAULT_STATE.goal)),
      operations: Array.isArray(parsed.operations) ? parsed.operations : [],
      dailyWrites: dw,
    };
  } catch {
    return { ...DEFAULT_STATE, operations: [], dailyWrites: { date: today, count: 0 } };
  }
}

async function writeState(kv, state) {
  const today = todayUTC();
  if (!state.dailyWrites || state.dailyWrites.date !== today) {
    state.dailyWrites = { date: today, count: 0 };
  }
  state.dailyWrites.count += 1;
  state.version = (Number(state.version) || 0) + 1;
  await kv.put(STATE_KEY, JSON.stringify(state));
  return state;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';

    // Preflight CORS
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname !== '/api/state') {
      return jsonResponse({ error: 'NOT_FOUND' }, origin, 404);
    }

    const kv = env?.COMPTEUR_KV;
    if (!kv) {
      return jsonResponse({ error: 'KV_NOT_CONFIGURED' }, origin, 503);
    }

    if (request.method === 'GET') {
      const state = await readState(kv);
      return jsonResponse(state, origin, 200);
    }

    if (request.method === 'POST') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'INVALID_JSON' }, origin, 400);
      }

      const state = await readState(kv);

      if (state.dailyWrites.count >= MAX_DAILY_WRITES) {
        return jsonResponse(
          {
            error: 'DAILY_LIMIT_REACHED',
            limit: MAX_DAILY_WRITES,
            message: `Limite quotidienne de ${MAX_DAILY_WRITES} modifications atteinte. Réessayez demain.`,
          },
          origin,
          429
        );
      }

      const action = body?.action;

      if (action === 'add') {
        const delta = Math.trunc(Number(body.delta));
        if (!Number.isFinite(delta) || delta === 0) {
          return jsonResponse({ error: 'INVALID_DELTA' }, origin, 400);
        }
        const op = {
          id: typeof body.id === 'string' && body.id ? body.id : crypto.randomUUID(),
          delta,
          note: String(body.note || '').trim().slice(0, 120),
          timestamp: body.timestamp || new Date().toISOString(),
        };
        state.operations.unshift(op);
        await writeState(kv, state);
        return jsonResponse({ state, operation: op }, origin, 200);
      }

      if (action === 'delete') {
        const id = String(body.id || '');
        const idx = state.operations.findIndex((o) => o.id === id);
        if (idx === -1) {
          return jsonResponse({ state, deleted: null }, origin, 200);
        }
        const [deleted] = state.operations.splice(idx, 1);
        await writeState(kv, state);
        return jsonResponse({ state, deleted }, origin, 200);
      }

      if (action === 'restore') {
        const op = body.operation;
        if (!op || !op.id || !Number.isFinite(Number(op.delta))) {
          return jsonResponse({ error: 'INVALID_OPERATION' }, origin, 400);
        }
        if (!state.operations.some((o) => o.id === op.id)) {
          state.operations.push({
            id: String(op.id),
            delta: Math.trunc(Number(op.delta)),
            note: String(op.note || '').trim().slice(0, 120),
            timestamp: op.timestamp || new Date().toISOString(),
          });
          state.operations.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
          await writeState(kv, state);
        }
        return jsonResponse({ state }, origin, 200);
      }

      if (action === 'settings') {
        const goal = Math.trunc(Number(body.goal));
        if (Number.isFinite(goal) && goal >= 1) {
          state.goal = goal;
        }
        if (typeof body.campaignTitle === 'string' && body.campaignTitle.trim()) {
          state.campaignTitle = body.campaignTitle.trim().slice(0, 48);
        }
        await writeState(kv, state);
        return jsonResponse({ state }, origin, 200);
      }

      if (action === 'import') {
        const imported = body.state;
        if (!imported || !Array.isArray(imported.operations)) {
          return jsonResponse({ error: 'INVALID_IMPORT' }, origin, 400);
        }
        state.campaignTitle = String(imported.campaignTitle || state.campaignTitle).slice(0, 48);
        state.goal = Math.max(1, Math.trunc(Number(imported.goal) || state.goal));
        state.operations = imported.operations
          .filter((o) => o && Number.isFinite(Number(o.delta)) && Number(o.delta) !== 0)
          .map((o) => ({
            id: String(o.id || crypto.randomUUID()),
            delta: Math.trunc(Number(o.delta)),
            note: String(o.note || '').trim().slice(0, 120),
            timestamp: o.timestamp || new Date().toISOString(),
          }))
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        await writeState(kv, state);
        return jsonResponse({ state }, origin, 200);
      }

      return jsonResponse({ error: 'UNKNOWN_ACTION' }, origin, 400);
    }

    return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, origin, 405);
  },
};
