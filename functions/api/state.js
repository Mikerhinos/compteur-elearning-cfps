/**
 * Cloudflare Pages Function — API temps réel du compteur de licences
 * Stockage partagé dans Cloudflare KV (binding : COMPTEUR_KV)
 */

const STATE_KEY = 'compteur_elearning_state_v1';
const MAX_DAILY_WRITES = 200;

const DEFAULT_STATE = {
  version: 1,
  campaignTitle: 'OBJECTIF ANNUEL 2026',
  goal: 800,
  operations: [],
  dailyWrites: { date: '', count: 0 },
};

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

async function readState(kv) {
  const raw = await kv.get(STATE_KEY);
  if (!raw) {
    return { ...DEFAULT_STATE, operations: [], dailyWrites: { date: todayUTC(), count: 0 } };
  }
  try {
    const parsed = JSON.parse(raw);
    const today = todayUTC();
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
    return { ...DEFAULT_STATE, operations: [], dailyWrites: { date: todayUTC(), count: 0 } };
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

export async function onRequestGet(context) {
  const kv = context.env?.COMPTEUR_KV;
  if (!kv) {
    return jsonResponse({ error: 'KV_NOT_CONFIGURED' }, 503);
  }
  const state = await readState(kv);
  return jsonResponse(state, 200);
}

export async function onRequestPost(context) {
  const kv = context.env?.COMPTEUR_KV;
  if (!kv) {
    return jsonResponse({ error: 'KV_NOT_CONFIGURED' }, 503);
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: 'INVALID_JSON' }, 400);
  }

  const state = await readState(kv);

  // Protection anti-abus : plafonner à 200 modifications par jour (quota KV gratuit préservé)
  if (state.dailyWrites.count >= MAX_DAILY_WRITES) {
    return jsonResponse(
      {
        error: 'DAILY_LIMIT_REACHED',
        limit: MAX_DAILY_WRITES,
        message: `Limite quotidienne de ${MAX_DAILY_WRITES} modifications atteinte. Réessayez demain.`,
      },
      429
    );
  }

  const action = body?.action;

  if (action === 'add') {
    const delta = Math.trunc(Number(body.delta));
    if (!Number.isFinite(delta) || delta === 0) {
      return jsonResponse({ error: 'INVALID_DELTA' }, 400);
    }
    const op = {
      id: typeof body.id === 'string' && body.id ? body.id : crypto.randomUUID(),
      delta,
      note: String(body.note || '').trim().slice(0, 120),
      timestamp: body.timestamp || new Date().toISOString(),
    };
    state.operations.unshift(op);
    await writeState(kv, state);
    return jsonResponse({ state, operation: op }, 200);
  }

  if (action === 'delete') {
    const id = String(body.id || '');
    const idx = state.operations.findIndex((o) => o.id === id);
    if (idx === -1) {
      return jsonResponse({ state, deleted: null }, 200);
    }
    const [deleted] = state.operations.splice(idx, 1);
    await writeState(kv, state);
    return jsonResponse({ state, deleted }, 200);
  }

  if (action === 'restore') {
    const op = body.operation;
    if (!op || !op.id || !Number.isFinite(Number(op.delta))) {
      return jsonResponse({ error: 'INVALID_OPERATION' }, 400);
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
    return jsonResponse({ state }, 200);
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
    return jsonResponse({ state }, 200);
  }

  if (action === 'import') {
    const imported = body.state;
    if (!imported || !Array.isArray(imported.operations)) {
      return jsonResponse({ error: 'INVALID_IMPORT' }, 400);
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
    return jsonResponse({ state }, 200);
  }

  return jsonResponse({ error: 'UNKNOWN_ACTION' }, 400);
}
