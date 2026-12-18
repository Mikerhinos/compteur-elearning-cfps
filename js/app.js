/**
 * Point d'entrée principal — Orchestration UI, Split-Flap, Audio, Célébrations & Sync
 */

import { CounterStore } from './store.js';
import { SplitFlapCounter } from './flipCounter.js';
import { AudioEngine } from './audioEngine.js';
import { CelebrationEngine } from './celebrations.js';

const TRASH_SVG = `
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="3 6 5 6 21 6"></polyline>
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
    <path d="M10 11v6"></path>
    <path d="M14 11v6"></path>
    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
  </svg>
`;

const dom = {
  boardShell: document.getElementById('board-shell'),
  flipCounter: document.getElementById('flip-counter'),
  campaignTitle: document.getElementById('campaign-title'),
  goalTargetValue: document.getElementById('goal-target-value'),
  goalPercent: document.getElementById('goal-percent'),
  goalRemaining: document.getElementById('goal-remaining'),
  goalProgressbar: document.getElementById('goal-progressbar'),
  progressFill: document.getElementById('progress-fill'),
  btnEditGoalInline: document.getElementById('btn-edit-goal-inline'),

  syncBadge: document.getElementById('sync-badge'),
  syncLabel: document.getElementById('sync-label'),
  btnAudio: document.getElementById('btn-audio'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnSettings: document.getElementById('btn-settings'),
  btnKiosk: document.getElementById('btn-kiosk'),

  saleForm: document.getElementById('sale-form'),
  qtyInput: document.getElementById('qty-input'),
  noteInput: document.getElementById('note-input'),
  btnSubmit: document.getElementById('btn-submit'),
  btnStepMinus: document.getElementById('btn-step-minus'),
  btnStepPlus: document.getElementById('btn-step-plus'),
  quickButtons: document.querySelectorAll('.quick-btn'),

  kpiToday: document.getElementById('kpi-today'),
  kpiMonth: document.getElementById('kpi-month'),
  kpiCount: document.getElementById('kpi-count'),
  kpiRecord: document.getElementById('kpi-record'),

  historyEmpty: document.getElementById('history-empty'),
  historyList: document.getElementById('history-list'),
  btnExportCsv: document.getElementById('btn-export-csv'),

  settingsModal: document.getElementById('settings-modal'),
  settingsForm: document.getElementById('settings-form'),
  settingCampaign: document.getElementById('setting-campaign'),
  settingGoal: document.getElementById('setting-goal'),
  settingVolume: document.getElementById('setting-volume'),
  volumeLabel: document.getElementById('volume-label'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  btnCancelModal: document.getElementById('btn-cancel-modal'),
  btnExportJson: document.getElementById('btn-export-json'),
  inputImportJson: document.getElementById('input-import-json'),

  undoToast: document.getElementById('undo-toast'),
  undoMessage: document.getElementById('undo-message'),
  btnUndoDelete: document.getElementById('btn-undo-delete'),

  canvas: document.getElementById('celebration-canvas'),
  reactionBanner: {
    root: document.getElementById('reaction-banner'),
    emojiEl: document.getElementById('reaction-emoji'),
    titleEl: document.getElementById('reaction-title'),
    subtitleEl: document.getElementById('reaction-subtitle'),
  },
};

const store = new CounterStore();
const audio = new AudioEngine();
const counter = new SplitFlapCounter(dom.flipCounter, {
  minDigits: 4,
  onFlapClick: () => audio.playFlapClick(),
});
const celebrations = new CelebrationEngine(dom.canvas, dom.boardShell, dom.reactionBanner);

let isFirstRender = true;
let lastDeletedOp = null;
let undoTimer = null;

/* ==========================================================================
   Rendu UI
   ========================================================================== */

function formatSigned(n) {
  return n > 0 ? `+${n}` : String(n);
}

function formatDateTime(iso) {
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';

  const now = new Date();
  const isToday =
    dt.getDate() === now.getDate() &&
    dt.getMonth() === now.getMonth() &&
    dt.getFullYear() === now.getFullYear();

  const time = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (isToday) return `Aujourd'hui à ${time}`;

  const date = dt.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: dt.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
  return `${date} à ${time}`;
}

function updateSyncBadge(mode) {
  dom.syncBadge.classList.remove('sync-live', 'sync-local', 'sync-offline');
  if (mode === 'live') {
    dom.syncBadge.classList.add('sync-live');
    dom.syncLabel.textContent = 'Temps réel';
    dom.syncBadge.title = 'Synchronisé en temps réel via Firebase Cloud Firestore';
  } else if (mode === 'offline') {
    dom.syncBadge.classList.add('sync-offline');
    dom.syncLabel.textContent = 'Hors-ligne';
    dom.syncBadge.title = 'Connexion temporairement perdue — sauvegarde locale active';
  } else {
    dom.syncBadge.classList.add('sync-local');
    dom.syncLabel.textContent = 'Mode local';
    dom.syncBadge.title = 'Données enregistrées dans ce navigateur (hors connexion temps réel)';
  }
}

function updateAudioButton() {
  const muted = audio.muted;
  dom.btnAudio.classList.toggle('muted', muted);
  dom.btnAudio.setAttribute('aria-pressed', String(!muted));
  dom.iconSoundOn.hidden = muted;
  dom.iconSoundOff.hidden = !muted;
}

function renderGoal(total, goal, campaignTitle) {
  dom.campaignTitle.textContent = campaignTitle;
  dom.goalTargetValue.textContent = goal.toLocaleString('fr-FR');

  const rawPct = goal > 0 ? (total / goal) * 100 : 0;
  const clampedPct = Math.max(0, Math.min(100, rawPct));
  const displayPct = Math.max(0, Math.round(rawPct * 10) / 10);

  dom.goalPercent.textContent = `${displayPct}%`;
  dom.progressFill.style.width = `${clampedPct}%`;
  dom.progressFill.classList.toggle('goal-reached', total >= goal);
  dom.goalProgressbar.setAttribute('aria-valuenow', String(Math.round(clampedPct)));

  const diff = goal - total;
  if (diff > 0) {
    dom.goalRemaining.textContent = `${diff.toLocaleString('fr-FR')} restante${diff > 1 ? 's' : ''}`;
  } else if (diff === 0) {
    dom.goalRemaining.textContent = 'Objectif atteint !';
  } else {
    dom.goalRemaining.textContent = `+${Math.abs(diff).toLocaleString('fr-FR')} au-delà de l'objectif !`;
  }
}

function renderKPIs(kpis) {
  dom.kpiToday.textContent = formatSigned(kpis.today);
  dom.kpiMonth.textContent = formatSigned(kpis.month);
  dom.kpiCount.textContent = String(kpis.count);
  dom.kpiRecord.textContent = kpis.record > 0 ? `+${kpis.record}` : '—';
}

function renderHistory(operations) {
  dom.historyEmpty.hidden = operations.length > 0;
  dom.historyList.innerHTML = '';

  if (operations.length === 0) return;

  // Calcul du cumul après chaque opération (ordre chronologique croissant puis inversion)
  const asc = [...operations].reverse();
  let running = 0;
  const withRunning = asc.map((op) => {
    running += Number(op.delta || 0);
    return { op, running };
  });
  withRunning.reverse();

  const frag = document.createDocumentFragment();
  for (const { op, running: cumul } of withRunning) {
    const li = document.createElement('li');
    li.className = 'history-item';

    const deltaClass =
      op.delta >= 10 ? 'delta-euphoric' : op.delta > 0 ? 'delta-pos' : 'delta-neg';

    const badge = document.createElement('span');
    badge.className = `delta-badge ${deltaClass}`;
    badge.textContent = formatSigned(op.delta);

    const info = document.createElement('div');
    info.className = 'history-info';

    const noteEl = document.createElement('span');
    const hasNote = Boolean(op.note && op.note.trim());
    noteEl.className = `history-note${hasNote ? '' : ' is-default'}`;
    noteEl.textContent = hasNote
      ? op.note
      : op.delta > 0
        ? 'Vente de licences e-learning'
        : 'Correction / Annulation';

    const dateEl = document.createElement('span');
    dateEl.className = 'history-date';
    dateEl.textContent = formatDateTime(op.timestamp);
    dateEl.title = new Date(op.timestamp).toLocaleString('fr-FR');

    info.append(noteEl, dateEl);

    const cumulEl = document.createElement('span');
    cumulEl.className = 'history-running';
    cumulEl.textContent = `Total : ${cumul.toLocaleString('fr-FR')}`;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-delete';
    delBtn.title = 'Annuler cette opération';
    delBtn.setAttribute('aria-label', `Annuler l'opération ${formatSigned(op.delta)}`);
    delBtn.innerHTML = TRASH_SVG;
    delBtn.addEventListener('click', () => handleDeleteOperation(op.id));

    li.append(badge, info, cumulEl, delBtn);
    frag.appendChild(li);
  }

  dom.historyList.appendChild(frag);
}

function renderAll(state, mode) {
  const kpis = store.getKPIs();
  updateSyncBadge(mode);
  counter.setValue(kpis.total, { animate: !isFirstRender });
  renderGoal(kpis.total, state.goal, state.campaignTitle);
  renderKPIs(kpis);
  renderHistory(state.operations);
  isFirstRender = false;
}

/* ==========================================================================
   Actions Utilisateur
   ========================================================================== */

async function recordDelta(delta, note = '') {
  const cleanDelta = Math.trunc(Number(delta));
  if (!Number.isFinite(cleanDelta) || cleanDelta === 0) {
    dom.qtyInput.focus();
    return;
  }

  const prevTotal = store.getTotal();
  const goal = store.state.goal;

  await store.addOperation(cleanDelta, note);

  const nextTotal = store.getTotal();
  const goalReached = prevTotal < goal && nextTotal >= goal;

  audio.playReaction(cleanDelta, { goalReached });
  celebrations.trigger(cleanDelta, { goalReached });
}

async function handleDeleteOperation(id) {
  const deleted = await store.deleteOperation(id);
  if (!deleted) return;

  lastDeletedOp = deleted;
  dom.undoMessage.textContent = `Opération ${formatSigned(deleted.delta)} annulée`;
  dom.undoToast.hidden = false;

  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    dom.undoToast.hidden = true;
    lastDeletedOp = null;
  }, 6000);
}

function syncInputTone() {
  const val = Number(dom.qtyInput.value);
  const isNeg = Number.isFinite(val) && val < 0;
  dom.qtyInput.classList.toggle('is-negative', isNeg);
  dom.btnSubmit.classList.toggle('is-negative', isNeg);
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ==========================================================================
   Écouteurs d'événements
   ========================================================================== */

dom.saleForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const val = Math.trunc(Number(dom.qtyInput.value));
  if (!Number.isFinite(val) || val === 0) {
    dom.qtyInput.focus();
    return;
  }
  const note = dom.noteInput.value.trim();
  dom.qtyInput.value = '';
  dom.noteInput.value = '';
  syncInputTone();

  await recordDelta(val, note);
  dom.qtyInput.focus();
});

dom.qtyInput.addEventListener('input', () => {
  // N'autorise que les entiers signés (+ / - suivi de chiffres)
  const cleaned = dom.qtyInput.value.replace(/(?!^)[+-]|[^0-9+-]/g, '');
  if (cleaned !== dom.qtyInput.value) {
    dom.qtyInput.value = cleaned;
  }
  syncInputTone();
});

// Empêcher la molette de la souris de modifier le champ numérique d'objectif
dom.settingGoal.addEventListener('wheel', () => {
  dom.settingGoal.blur();
}, { passive: true });

dom.btnStepMinus.addEventListener('click', () => {
  const cur = Math.trunc(Number(dom.qtyInput.value) || 0);
  const next = cur - 1 === 0 ? -1 : cur - 1;
  dom.qtyInput.value = String(next);
  syncInputTone();
  dom.qtyInput.focus();
});

dom.btnStepPlus.addEventListener('click', () => {
  const cur = Math.trunc(Number(dom.qtyInput.value) || 0);
  const next = cur + 1 === 0 ? 1 : cur + 1;
  dom.qtyInput.value = String(next);
  syncInputTone();
  dom.qtyInput.focus();
});

dom.quickButtons.forEach((btn) => {
  btn.addEventListener('click', async () => {
    const delta = Number(btn.dataset.delta);
    const note = dom.noteInput.value.trim();
    dom.noteInput.value = '';
    await recordDelta(delta, note);
  });
});

dom.btnAudio.addEventListener('click', () => {
  audio.toggleMuted();
  updateAudioButton();
});

// Modale Objectif & Paramètres
function openSettingsModal() {
  dom.settingCampaign.value = store.state.campaignTitle;
  dom.settingGoal.value = String(store.state.goal);
  const volPct = Math.round(audio.volume * 100);
  dom.settingVolume.value = String(volPct);
  dom.volumeLabel.textContent = `${volPct}%`;
  dom.settingsModal.showModal();
}

dom.btnSettings.addEventListener('click', openSettingsModal);
dom.btnEditGoalInline.addEventListener('click', openSettingsModal);
dom.btnCloseModal.addEventListener('click', () => dom.settingsModal.close());
dom.btnCancelModal.addEventListener('click', () => dom.settingsModal.close());

dom.settingVolume.addEventListener('input', () => {
  const pct = Number(dom.settingVolume.value);
  dom.volumeLabel.textContent = `${pct}%`;
  audio.setVolume(pct / 100);
  if (pct > 0 && audio.muted) {
    audio.setMuted(false);
    updateAudioButton();
  }
});

dom.settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const goal = Math.trunc(Number(dom.settingGoal.value));
  const campaignTitle = dom.settingCampaign.value.trim();
  if (Number.isFinite(goal) && goal >= 1) {
    await store.updateSettings({ goal, campaignTitle });
  }
  dom.settingsModal.close();
});

// Exports & Import
dom.btnExportCsv.addEventListener('click', () => {
  const csv = store.exportCSV();
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadFile(csv, `ventes-licences-cfps-${dateTag}.csv`, 'text/csv;charset=utf-8');
});

dom.btnExportJson.addEventListener('click', () => {
  const json = store.exportJSON();
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadFile(json, `sauvegarde-compteur-cfps-${dateTag}.json`, 'application/json');
});

dom.inputImportJson.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    await store.importState(parsed);
    dom.settingsModal.close();
  } catch {
    alert('Impossible de lire ce fichier de sauvegarde JSON.');
  } finally {
    dom.inputImportJson.value = '';
  }
});

// Annulation de suppression (Undo)
dom.btnUndoDelete.addEventListener('click', async () => {
  if (!lastDeletedOp) return;
  const toRestore = lastDeletedOp;
  lastDeletedOp = null;
  clearTimeout(undoTimer);
  dom.undoToast.hidden = true;
  await store.restoreOperation(toRestore);
});

// Mode Écran / Plein écran Kiosque
dom.btnKiosk.addEventListener('click', async () => {
  const entering = !document.body.classList.contains('kiosk-mode');
  document.body.classList.toggle('kiosk-mode', entering);
  if (entering && document.documentElement.requestFullscreen) {
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      // Le mode kiosque CSS reste actif même si Fullscreen API est refusé
    }
  } else if (!entering && document.fullscreenElement) {
    try {
      await document.exitFullscreen();
    } catch {
      // ignore
    }
  }
});

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && document.body.classList.contains('kiosk-mode')) {
    document.body.classList.remove('kiosk-mode');
  }
});

// Mises à jour temps réel reçues d'un autre poste
store.onRemoteChange((state, remoteDelta) => {
  if (remoteDelta !== 0) {
    const total = store.getTotal();
    const goalReached = total - remoteDelta < state.goal && total >= state.goal;
    audio.playReaction(remoteDelta, { goalReached });
    celebrations.trigger(remoteDelta, { goalReached, isRemote: true });
  }
});

// Initialisation
updateAudioButton();
store.subscribe(renderAll);
store.init();
