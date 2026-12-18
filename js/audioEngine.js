/**
 * Moteur Audio Procédural (Web Audio API) — Zéro dépendance externe, latence nulle.
 * Synthétise :
 * - Clapet mécanique Solari (Split-Flap)
 * - Applaudissements & encouragements de foule gradués selon la quantité
 * - Fanfare & feux d'artifice en mode euphorique (+10 et plus / objectif atteint)
 * - Huées de foule + trombone déçu en négatif
 */

const AUDIO_PREFS_KEY = 'cfps_compteur_audio_prefs_v1';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;

    const saved = this.loadPrefs();
    this.muted = saved.muted;
    this.volume = saved.volume; // 0.0 à 1.0
  }

  loadPrefs() {
    try {
      const raw = localStorage.getItem(AUDIO_PREFS_KEY);
      if (!raw) return { muted: false, volume: 0.8 };
      const parsed = JSON.parse(raw);
      return {
        muted: Boolean(parsed.muted),
        volume: Math.min(1, Math.max(0, Number(parsed.volume ?? 0.8))),
      };
    } catch {
      return { muted: false, volume: 0.8 };
    }
  }

  savePrefs() {
    try {
      localStorage.setItem(
        AUDIO_PREFS_KEY,
        JSON.stringify({ muted: this.muted, volume: this.volume })
      );
    } catch {
      // ignore
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.updateMasterGain();
    this.savePrefs();
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setVolume(vol) {
    this.volume = Math.min(1, Math.max(0, Number(vol)));
    this.updateMasterGain();
    this.savePrefs();
  }

  ensureContext() {
    if (this.muted || this.volume <= 0) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.5);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  updateMasterGain() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  createNoiseBuffer(ctx, durationSec) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Clapet mécanique court d'affichage d'aéroport Solari
   */
  playFlapClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Claquement sec (bruit filtré passe-bande)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750 + Math.random() * 450, now);
    filter.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now, Math.random() * 1.5, 0.04);

    // Petit corps plastique/mécanique grave
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.025);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.08, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /**
   * Joue la réaction appropriée selon la variation et l'atteinte de l'objectif
   */
  playReaction(delta, { goalReached = false } = {}) {
    if (goalReached) {
      this.playEuphoric(true);
      return;
    }
    if (delta >= 10) {
      this.playEuphoric(false);
    } else if (delta >= 3) {
      this.playMediumCheer();
    } else if (delta > 0) {
      this.playSmallApplause();
    } else if (delta <= -5) {
      this.playHeavyBoo();
    } else if (delta < 0) {
      this.playMildBoo();
    }
  }

  /**
   * +1 à +2 : Applaudissements chaleureux + accord positif
   */
  playSmallApplause() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.triggerClaps(ctx, now + 0.04, 18, 1.35, 0.16);
    this.playChime(ctx, now, [523.25, 659.25, 783.99], 0.09, 0.13);
  }

  /**
   * +3 à +9 : Acclamations de foule + applaudissements nourris
   */
  playMediumCheer() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.triggerClaps(ctx, now + 0.02, 42, 2.2, 0.22);
    this.triggerCrowdCheer(ctx, now + 0.08, 2.0, 0.2);
    this.playChime(ctx, now, [523.25, 659.25, 783.99, 1046.5], 0.08, 0.16);
  }

  /**
   * +10 et plus (ou objectif atteint) : Ovation de stade + fanfare + feux d'artifice
   */
  playEuphoric(isGoal) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const duration = isGoal ? 4.4 : 3.4;
    this.triggerClaps(ctx, now, isGoal ? 95 : 70, duration, 0.28);
    this.triggerCrowdCheer(ctx, now + 0.05, duration - 0.2, 0.28);
    this.playFanfare(ctx, now, isGoal);

    // Salves de feux d'artifice sonores
    const burstTimes = isGoal ? [0.35, 0.95, 1.6, 2.35, 3.05] : [0.35, 1.05, 1.85];
    burstTimes.forEach((offset) => {
      this.triggerFireworkSound(ctx, now + offset);
    });
  }

  /**
   * -1 à -4 : Petites huées + trombone déçu
   */
  playMildBoo() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.triggerCrowdBoo(ctx, now + 0.04, 1.45, 3, 0.16);
    this.playSadTrombone(ctx, now, false);
  }

  /**
   * -5 et moins : Grosses huées de foule + descente dramatique
   */
  playHeavyBoo() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.triggerCrowdBoo(ctx, now, 2.4, 6, 0.26);
    this.playSadTrombone(ctx, now + 0.05, true);
  }

  /**
   * Génère une nuée de claquements de mains naturels
   */
  triggerClaps(ctx, startTime, count, durationSec, peakGain) {
    for (let i = 0; i < count; i++) {
      const progress = i / count;
      const t = startTime + Math.random() * durationSec * 0.85 + progress * 0.15;

      // Enveloppe globale (montée rapide, décroissance naturelle)
      const env = Math.sin(Math.min(1, progress) * Math.PI);
      const amp = peakGain * (0.35 + 0.65 * env) * (0.65 + Math.random() * 0.45);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 950 + Math.random() * 1450;
      bp.Q.value = 1.6 + Math.random() * 1.4;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075 + Math.random() * 0.04);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);

      src.start(t, Math.random() * 1.2, 0.13);
    }
  }

  /**
   * Synthétise une clameur enthousiaste de foule ("Wooo / Ouais !")
   */
  triggerCrowdCheer(ctx, startTime, durationSec, peakGain) {
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(620, startTime);
    f1.frequency.linearRampToValueAtTime(1180, startTime + durationSec * 0.35);
    f1.frequency.linearRampToValueAtTime(840, startTime + durationSec);
    f1.Q.value = 2.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.25);
    gain.gain.setValueAtTime(peakGain * 0.85, startTime + durationSec * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationSec);

    src.connect(f1);
    f1.connect(gain);
    gain.connect(this.masterGain);

    src.start(startTime);
    src.stop(startTime + durationSec + 0.05);
  }

  /**
   * Synthétise des huées vocales ("Bouuuuh !") par formants "ou" descendants
   */
  triggerCrowdBoo(ctx, startTime, durationSec, voiceCount, peakGain) {
    const baseFreqs = [138, 152, 168, 185, 205, 228];

    for (let i = 0; i < voiceCount; i++) {
      const t0 = startTime + Math.random() * 0.18;
      const dur = durationSec * (0.78 + Math.random() * 0.25);
      const fStart = baseFreqs[i % baseFreqs.length] * (0.96 + Math.random() * 0.08);

      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fStart * 0.78, t0 + dur);

      // Formant vocal "ou" (~380 Hz)
      const formant = ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(420 + Math.random() * 140, t0);
      formant.frequency.linearRampToValueAtTime(310, t0 + dur);
      formant.Q.value = 3.2;

      const gain = ctx.createGain();
      const voiceAmp = peakGain / Math.sqrt(voiceCount);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(voiceAmp, t0 + 0.18);
      gain.gain.setValueAtTime(voiceAmp * 0.85, t0 + dur * 0.68);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      osc.connect(formant);
      formant.connect(gain);
      gain.connect(this.masterGain);

      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }
  }

  /**
   * Carillon ascendant positif
   */
  playChime(ctx, startTime, notes, stepSec, peakGain) {
    notes.forEach((freq, idx) => {
      const t = startTime + idx * stepSec;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peakGain, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }

  /**
   * Fanfare triomphale (cuivres synthétiques)
   */
  playFanfare(ctx, startTime, isGoal) {
    const melody = isGoal
      ? [
          { f: 523.25, t: 0.0, d: 0.16 },
          { f: 659.25, t: 0.16, d: 0.16 },
          { f: 783.99, t: 0.32, d: 0.18 },
          { f: 1046.5, t: 0.52, d: 0.55 },
          { f: 987.77, t: 1.08, d: 0.16 },
          { f: 1046.5, t: 1.26, d: 0.85 },
        ]
      : [
          { f: 523.25, t: 0.0, d: 0.14 },
          { f: 659.25, t: 0.14, d: 0.14 },
          { f: 783.99, t: 0.28, d: 0.16 },
          { f: 1046.5, t: 0.46, d: 0.65 },
        ];

    melody.forEach(({ f, t, d }) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, startTime + t);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, startTime + t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime + t);
      gain.gain.linearRampToValueAtTime(0.11, startTime + t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + t + d);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime + t);
      osc.stop(startTime + t + d + 0.04);
    });
  }

  /**
   * Trombone triste ("Wah-wah-waaaah") pour les corrections négatives
   */
  playSadTrombone(ctx, startTime, heavy) {
    const notes = heavy
      ? [
          { f: 311.13, t: 0.0, d: 0.26 },
          { f: 293.66, t: 0.28, d: 0.26 },
          { f: 277.18, t: 0.56, d: 0.26 },
          { f: 261.63, t: 0.84, d: 0.85, slideTo: 233.08 },
        ]
      : [
          { f: 329.63, t: 0.0, d: 0.24 },
          { f: 293.66, t: 0.26, d: 0.55, slideTo: 261.63 },
        ];

    notes.forEach(({ f, t, d, slideTo }) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, startTime + t);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, startTime + t + d);
      }

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(920, startTime + t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime + t);
      gain.gain.linearRampToValueAtTime(0.11, startTime + t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + t + d);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime + t);
      osc.stop(startTime + t + d + 0.05);
    });
  }

  /**
   * Détonation + crépitement de feu d'artifice
   */
  triggerFireworkSound(ctx, startTime) {
    // Boum sourd
    const boomOsc = ctx.createOscillator();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(135, startTime);
    boomOsc.frequency.exponentialRampToValueAtTime(34, startTime + 0.28);

    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.28, startTime);
    boomGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.34);

    boomOsc.connect(boomGain);
    boomGain.connect(this.masterGain);
    boomOsc.start(startTime);
    boomOsc.stop(startTime + 0.36);

    // Crépitement scintillant
    const crackle = ctx.createBufferSource();
    crackle.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;

    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.001, startTime);
    cGain.gain.linearRampToValueAtTime(0.18, startTime + 0.02);
    cGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.55);

    crackle.connect(hp);
    hp.connect(cGain);
    cGain.connect(this.masterGain);
    crackle.start(startTime, Math.random() * 1.2, 0.58);
  }
}
