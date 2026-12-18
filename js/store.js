/**
 * Gestion d'état & Persistance Hybride
 * - Mode Temps Réel (Cloudflare Pages Functions + KV) dès que /api/state est disponible
 * - Fallback automatique en Mode Local (localStorage) hors-ligne ou en prévisualisation statique
 */

const LOCAL_STORAGE_KEY = 'cfps_compteur_elearning_v1';
const POLL_INTERVAL_MS = 4000;

const DEFAULT_STATE = {
  version: 1,
  campaignTitle: 'OBJECTIF ANNUEL 2026',
  goal: 800,
  operations: [],
};

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export class CounterStore {
  constructor() {
    this.state = { ...DEFAULT_STATE, operations: [] };
    this.mode = 'local'; // 'live' | 'local' | 'offline'
    this.pollTimer = null;
    this.listeners = new Set();
    this.remoteChangeHandlers = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onRemoteChange(fn) {
    this.remoteChangeHandlers.add(fn);
    return () => this.remoteChangeHandlers.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) {
      fn(this.state, this.mode);
    }
  }

  loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE, operations: [] };
      const parsed = JSON.parse(raw);
      return {
        version: Number(parsed.version) || 1,
        campaignTitle: String(parsed.campaignTitle || DEFAULT_STATE.campaignTitle),
        goal: Math.max(1, Math.trunc(Number(parsed.goal) || DEFAULT_STATE.goal)),
        operations: Array.isArray(parsed.operations) ? parsed.operations : [],
      };
    } catch {
      return { ...DEFAULT_STATE, operations: [] };
    }
  }

  saveLocal() {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignorer les erreurs de quota éventuelles
    }
  }

  /**
   * Initialise le store : tente de se connecter à /api/state (Cloudflare Pages),
   * sinon fonctionne en Mode Local (localStorage) — ex. GitHub Pages ou local.
   */
  async init() {
    this.state = this.loadLocal();

    const isStaticHost =
      typeof window !== 'undefined' &&
      (window.location.hostname.endsWith('.github.io') || window.location.protocol === 'file:');

    if (!isStaticHost) {
      try {
        const res = await fetch('/api/state', { method: 'GET', cache: 'no-store' });
        if (res.ok) {
          const remote = await res.json();
          if (remote && Array.isArray(remote.operations)) {
            this.state = remote;
            this.mode = 'live';
            this.saveLocal();
            this.startPolling();
            this.notify();
            return;
          }
        }
      } catch {
        // Pas d'API backend active -> mode local
      }
    }

    this.mode = 'local';
    this.notify();
  }

  startPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => this.pollRemote(), POLL_INTERVAL_MS);
  }

  async pollRemote() {
    if (this.mode === 'local' || document.hidden) return;
    try {
      const res = await fetch('/api/state', { method: 'GET', cache: 'no-store' });
      if (!res.ok) throw new Error('API unavailable');
      const remote = await res.json();

      if (this.mode === 'offline') {
        this.mode = 'live';
        this.notify();
      }

      if (remote.version > this.state.version) {
        const prevTotal = this.getTotal();
        this.state = remote;
        this.saveLocal();
        const nextTotal = this.getTotal();
        const remoteDelta = nextTotal - prevTotal;

        this.notify();
        for (const fn of this.remoteChangeHandlers) {
          fn(this.state, remoteDelta);
        }
      }
    } catch {
      if (this.mode === 'live') {
        this.mode = 'offline';
        this.notify();
      }
    }
  }

  async postAction(payload) {
    if (this.mode !== 'live') return null;
    try {
      const res = await fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 429) {
        const err = await res.json().catch(() => ({}));
        alert(err.message || 'Limite quotidienne de 200 modifications atteinte.');
        await this.pollRemote();
        return null;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch {
      this.mode = 'offline';
      this.notify();
      return null;
    }
  }

  async addOperation(delta, note = '') {
    const cleanDelta = Math.trunc(Number(delta));
    if (!Number.isFinite(cleanDelta) || cleanDelta === 0) return null;

    const op = {
      id: generateId(),
      delta: cleanDelta,
      note: String(note || '').trim().slice(0, 120),
      timestamp: new Date().toISOString(),
    };

    // Mise à jour optimiste immédiate
    this.state.operations.unshift(op);
    this.state.version += 1;
    this.saveLocal();
    this.notify();

    const remote = await this.postAction({
      action: 'add',
      id: op.id,
      delta: op.delta,
      note: op.note,
      timestamp: op.timestamp,
    });
    if (remote?.state) {
      this.state = remote.state;
      this.saveLocal();
      this.notify();
    }
    return op;
  }

  async deleteOperation(id) {
    const idx = this.state.operations.findIndex((o) => o.id === id);
    if (idx === -1) return null;

    const [deleted] = this.state.operations.splice(idx, 1);
    this.state.version += 1;
    this.saveLocal();
    this.notify();

    const remote = await this.postAction({ action: 'delete', id });
    if (remote?.state) {
      this.state = remote.state;
      this.saveLocal();
      this.notify();
    }
    return deleted;
  }

  async restoreOperation(op) {
    if (!op) return;
    if (!this.state.operations.some((o) => o.id === op.id)) {
      this.state.operations.push(op);
      this.state.operations.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      this.state.version += 1;
      this.saveLocal();
      this.notify();
    }

    const remote = await this.postAction({ action: 'restore', operation: op });
    if (remote?.state) {
      this.state = remote.state;
      this.saveLocal();
      this.notify();
    }
  }

  async updateSettings({ goal, campaignTitle }) {
    const cleanGoal = Math.max(1, Math.trunc(Number(goal) || this.state.goal));
    const cleanTitle = String(campaignTitle || this.state.campaignTitle).trim().slice(0, 48);

    this.state.goal = cleanGoal;
    this.state.campaignTitle = cleanTitle;
    this.state.version += 1;
    this.saveLocal();
    this.notify();

    const remote = await this.postAction({
      action: 'settings',
      goal: cleanGoal,
      campaignTitle: cleanTitle,
    });
    if (remote?.state) {
      this.state = remote.state;
      this.saveLocal();
      this.notify();
    }
  }

  async importState(data) {
    if (!data || !Array.isArray(data.operations)) {
      throw new Error('Fichier JSON invalide.');
    }
    this.state = {
      version: this.state.version + 1,
      campaignTitle: String(data.campaignTitle || this.state.campaignTitle).slice(0, 48),
      goal: Math.max(1, Math.trunc(Number(data.goal) || this.state.goal)),
      operations: data.operations
        .filter((o) => o && Number.isFinite(Number(o.delta)) && Number(o.delta) !== 0)
        .map((o) => ({
          id: String(o.id || generateId()),
          delta: Math.trunc(Number(o.delta)),
          note: String(o.note || '').trim().slice(0, 120),
          timestamp: o.timestamp || new Date().toISOString(),
        }))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)),
    };
    this.saveLocal();
    this.notify();

    const remote = await this.postAction({ action: 'import', state: this.state });
    if (remote?.state) {
      this.state = remote.state;
      this.saveLocal();
      this.notify();
    }
  }

  getTotal() {
    return this.state.operations.reduce((sum, op) => sum + Number(op.delta || 0), 0);
  }

  getKPIs() {
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const monthKey = now.toISOString().slice(0, 7);

    let today = 0;
    let month = 0;
    let record = 0;

    for (const op of this.state.operations) {
      const ts = String(op.timestamp || '');
      const d = Number(op.delta || 0);
      if (ts.startsWith(todayKey)) today += d;
      if (ts.startsWith(monthKey)) month += d;
      if (d > record) record = d;
    }

    return {
      total: this.getTotal(),
      today,
      month,
      count: this.state.operations.length,
      record,
    };
  }

  exportCSV() {
    const BOM = '\uFEFF';
    const header = ['Date', 'Heure', 'Variation', 'Note / Organisme', 'Cumul après opération'];
    const asc = [...this.state.operations].reverse();
    let running = 0;
    const rows = asc.map((op) => {
      running += Number(op.delta || 0);
      const dt = new Date(op.timestamp);
      const dateStr = dt.toLocaleDateString('fr-FR');
      const timeStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const safeNote = `"${String(op.note || '').replace(/"/g, '""')}"`;
      return [dateStr, timeStr, op.delta, safeNote, running].join(';');
    });

    return BOM + [header.join(';'), ...rows.reverse()].join('\r\n');
  }

  exportJSON() {
    return JSON.stringify(this.state, null, 2);
  }
}
