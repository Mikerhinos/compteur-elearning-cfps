/**
 * Gestion d'état & Synchronisation Temps Réel (Firebase Cloud Firestore)
 * - Synchronisation push instantanée multi-postes via onSnapshot() + runTransaction()
 * - Limite anti-abus de 200 modifications/jour vérifiée côté client ET par firestore.rules
 * - Fallback automatique en Mode Local (localStorage) hors-ligne
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  runTransaction,
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const LOCAL_STORAGE_KEY = 'cfps_compteur_elearning_v1';
const MAX_DAILY_WRITES = 200;

const FIREBASE_CONFIG = {
  projectId: 'compteur-elearning-cfps',
  appId: '1:848720711126:web:745bd6e0541e82dca02877',
  storageBucket: 'compteur-elearning-cfps.firebasestorage.app',
  apiKey: 'AIzaSyAHp_ccb1oBTwHFV0eq9gT2g3SY44rXNBs',
  authDomain: 'compteur-elearning-cfps.firebaseapp.com',
  messagingSenderId: '848720711126',
};

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

const DEFAULT_STATE = {
  version: 1,
  campaignTitle: 'OBJECTIF ANNUEL 2027',
  goal: 800,
  operations: [],
  dailyWrites: { date: todayUTC(), count: 0 },
};

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeState(raw) {
  const today = todayUTC();
  const dw =
    raw?.dailyWrites && typeof raw.dailyWrites.date === 'string' && raw.dailyWrites.date.length === 10
      ? {
          date: raw.dailyWrites.date,
          count: Math.max(0, Math.trunc(Number(raw.dailyWrites.count) || 0)),
        }
      : { date: today, count: 0 };

  return {
    version: Math.max(1, Math.trunc(Number(raw?.version) || 1)),
    campaignTitle: String(raw?.campaignTitle || DEFAULT_STATE.campaignTitle).trim().slice(0, 48) || DEFAULT_STATE.campaignTitle,
    goal: Math.min(999999, Math.max(1, Math.trunc(Number(raw?.goal) || DEFAULT_STATE.goal))),
    operations: Array.isArray(raw?.operations) ? raw.operations : [],
    dailyWrites: dw,
  };
}

function nextDailyWrites(prevDw) {
  const today = todayUTC();
  const prevDate = prevDw?.date || '';
  const prevCount = Math.max(0, Math.trunc(Number(prevDw?.count) || 0));

  if (!prevDate || today > prevDate) {
    return { date: today, count: 1 };
  }
  // Conserve la date la plus récente si l'horloge locale retarde légèrement
  if (prevCount >= MAX_DAILY_WRITES) {
    const err = new Error(`Limite quotidienne de ${MAX_DAILY_WRITES} modifications atteinte. Réessayez demain.`);
    err.code = 'DAILY_LIMIT_REACHED';
    throw err;
  }
  return { date: prevDate, count: prevCount + 1 };
}

export class CounterStore {
  constructor() {
    this.state = normalizeState(DEFAULT_STATE);
    this.mode = 'local'; // 'live' | 'local' | 'offline'
    this.db = null;
    this.docRef = null;
    this.unsubscribeSnap = null;
    this.hasReceivedFirstSnapshot = false;
    this.pendingLocalVersions = new Set();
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
      if (!raw) return normalizeState(DEFAULT_STATE);
      return normalizeState(JSON.parse(raw));
    } catch {
      return normalizeState(DEFAULT_STATE);
    }
  }

  saveLocal() {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore quota errors
    }
  }

  /**
   * Initialise Firestore en temps réel (onSnapshot), avec fallback localStorage si indisponible
   */
  async init() {
    this.state = this.loadLocal();
    this.notify();

    try {
      const app = initializeApp(FIREBASE_CONFIG);
      this.db = getFirestore(app);
      this.docRef = doc(this.db, 'counters', 'main');

      this.unsubscribeSnap = onSnapshot(
        this.docRef,
        async (snap) => {
          if (!snap.exists()) {
            const initial = normalizeState({
              ...DEFAULT_STATE,
              dailyWrites: { date: todayUTC(), count: 0 },
            });
            try {
              await setDoc(this.docRef, initial);
            } catch {
              // Un autre client vient peut-être de le créer en même temps
            }
            return;
          }

          const remote = normalizeState(snap.data());
          const prevTotal = this.getTotal();
          const prevVersion = this.state.version;
          const isOwnWrite = this.pendingLocalVersions.has(remote.version);
          if (isOwnWrite) {
            this.pendingLocalVersions.delete(remote.version);
          }

          this.state = remote;
          this.mode = 'live';
          this.saveLocal();
          this.notify();

          if (this.hasReceivedFirstSnapshot && remote.version > prevVersion && !isOwnWrite) {
            const nextTotal = this.getTotal();
            const remoteDelta = nextTotal - prevTotal;
            for (const fn of this.remoteChangeHandlers) {
              fn(this.state, remoteDelta);
            }
          }

          this.hasReceivedFirstSnapshot = true;
        },
        () => {
          this.mode = this.mode === 'live' ? 'offline' : 'local';
          this.notify();
        }
      );
    } catch {
      this.mode = 'local';
      this.notify();
    }
  }

  /**
   * Exécute une mutation atomique sur Firestore (ou en localStorage si hors-ligne)
   */
  async mutate(mutator) {
    if (this.db && this.docRef && this.mode === 'live') {
      try {
        const nextState = await runTransaction(this.db, async (tx) => {
          const snap = await tx.get(this.docRef);
          const current = snap.exists()
            ? normalizeState(snap.data())
            : normalizeState({ ...DEFAULT_STATE, dailyWrites: { date: todayUTC(), count: 0 } });

          const updated = mutator(structuredClone(current));
          if (!updated) return null;

          updated.version = current.version + 1;
          updated.dailyWrites = nextDailyWrites(current.dailyWrites);

          this.pendingLocalVersions.add(updated.version);
          tx.set(this.docRef, updated);
          return updated;
        });

        if (nextState) {
          this.state = nextState;
          this.saveLocal();
          this.notify();
        }
        return nextState;
      } catch (err) {
        if (err?.code === 'DAILY_LIMIT_REACHED') {
          alert(err.message);
          return null;
        }
        if (err?.code === 'permission-denied') {
          alert('Modification refusée (limite quotidienne de 200 modifications ou données invalides).');
          return null;
        }
        this.mode = 'offline';
        this.notify();
      }
    }

    // Fallback local
    const updated = mutator(structuredClone(this.state));
    if (!updated) return null;
    updated.version = this.state.version + 1;
    this.state = updated;
    this.saveLocal();
    this.notify();
    return updated;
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

    const res = await this.mutate((st) => {
      st.operations.unshift(op);
      if (st.operations.length > 2000) {
        st.operations = st.operations.slice(0, 2000);
      }
      return st;
    });

    return res ? op : null;
  }

  async deleteOperation(id) {
    let removed = null;
    const res = await this.mutate((st) => {
      const idx = st.operations.findIndex((o) => o.id === id);
      if (idx === -1) return null;
      [removed] = st.operations.splice(idx, 1);
      return st;
    });
    return res ? removed : null;
  }

  async restoreOperation(op) {
    if (!op) return;
    await this.mutate((st) => {
      if (st.operations.some((o) => o.id === op.id)) return null;
      st.operations.push({
        id: String(op.id),
        delta: Math.trunc(Number(op.delta)),
        note: String(op.note || '').trim().slice(0, 120),
        timestamp: op.timestamp || new Date().toISOString(),
      });
      st.operations.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      return st;
    });
  }

  async updateSettings({ goal, campaignTitle }) {
    const cleanGoal = Math.min(999999, Math.max(1, Math.trunc(Number(goal) || this.state.goal)));
    const cleanTitle = String(campaignTitle || this.state.campaignTitle).trim().slice(0, 48);

    await this.mutate((st) => {
      st.goal = cleanGoal;
      if (cleanTitle) st.campaignTitle = cleanTitle;
      return st;
    });
  }

  async importState(data) {
    if (!data || !Array.isArray(data.operations)) {
      throw new Error('Fichier JSON invalide.');
    }
    const cleanOps = data.operations
      .filter((o) => o && Number.isFinite(Number(o.delta)) && Number(o.delta) !== 0)
      .map((o) => ({
        id: String(o.id || generateId()),
        delta: Math.trunc(Number(o.delta)),
        note: String(o.note || '').trim().slice(0, 120),
        timestamp: o.timestamp || new Date().toISOString(),
      }))
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 2000);

    await this.mutate((st) => {
      st.campaignTitle = String(data.campaignTitle || st.campaignTitle).trim().slice(0, 48) || st.campaignTitle;
      st.goal = Math.min(999999, Math.max(1, Math.trunc(Number(data.goal) || st.goal)));
      st.operations = cleanOps;
      return st;
    });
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
