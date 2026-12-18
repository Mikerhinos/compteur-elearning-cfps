/**
 * Moteur d'Effets Visuels Gradués sur Canvas (Feux d'artifice, Confettis, Étincelles, Huées)
 * + Bannière de réaction dynamique et animation du boîtier compteur.
 */

const CFPS_PALETTE = [
  '#1B2B65', // Bleu CHU
  '#23A9C8', // Cyan CFPS
  '#9CC33A', // Vert Citron
  '#E65A3D', // Corail
  '#8B1254', // Prune
  '#F5D042', // Or festif
];

const BOO_PALETTE = ['#E65A3D', '#C74126', '#7F1D1D', '#64748B'];

export class CelebrationEngine {
  constructor(canvas, boardShell, bannerEls) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.boardShell = boardShell;
    this.banner = bannerEls;

    this.particles = [];
    this.rockets = [];
    this.rafId = null;
    this.bannerTimer = null;
    this.boardEffectTimer = null;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Déclenche la réaction visuelle appropriée selon la variation et l'objectif
   */
  trigger(delta, { goalReached = false, isRemote = false } = {}) {
    if (!delta && !goalReached) return;

    const abs = Math.abs(delta);
    const unit = abs > 1 ? 'licences' : 'licence';
    const prefix = isRemote ? 'Mise à jour équipe • ' : '';

    if (goalReached) {
      this.flashBoard('glow-euphoric', 2600);
      this.showBanner(
        '🏆',
        'OBJECTIF ANNUEL ATTEINT !',
        `${prefix}Félicitations à toute l'équipe du CFPS !`,
        'tier-goal',
        5200
      );
      this.launchFireworksWave(9, 260);
      this.spawnConfetti(180, CFPS_PALETTE);
      return;
    }

    if (delta >= 10) {
      this.flashBoard('glow-euphoric', 2200);
      this.showBanner(
        '🎆',
        `EUPHORIE ! +${delta} ${unit} d'un coup !`,
        `${prefix}Ovation générale et feux d'artifice !`,
        'tier-euphoric',
        4200
      );
      this.launchFireworksWave(6, 280);
      this.spawnConfetti(140, CFPS_PALETTE);
    } else if (delta >= 3) {
      this.flashBoard('glow-positive', 1500);
      this.showBanner(
        '🎉',
        `Superbe vente ! +${delta} ${unit}`,
        `${prefix}La foule applaudit et encourage l'équipe !`,
        'tier-pos',
        3200
      );
      this.spawnSideCannons(75);
    } else if (delta > 0) {
      this.flashBoard('glow-positive', 1100);
      this.showBanner(
        '👏',
        `Bravo ! +${delta} ${unit}`,
        `${prefix}Chaque licence nous rapproche de l'objectif.`,
        'tier-pos',
        2500
      );
      this.spawnTopBurst(32);
    } else if (delta <= -5) {
      this.flashBoard('shake-strong', 900);
      this.showBanner(
        '👎',
        `Huées dans les tribunes ! ${delta} ${unit}`,
        `${prefix}Grosse correction enregistrée.`,
        'tier-neg',
        3400
      );
      this.spawnBooParticles(48);
    } else if (delta < 0) {
      this.flashBoard('shake-mild', 700);
      this.showBanner(
        '😬',
        `Oups… ${delta} ${unit}`,
        `${prefix}Petites huées — on se rattrape vite !`,
        'tier-neg',
        2600
      );
      this.spawnBooParticles(18);
    }
  }

  flashBoard(className, durationMs) {
    if (!this.boardShell) return;
    this.boardShell.classList.remove('shake-mild', 'shake-strong', 'glow-positive', 'glow-euphoric');
    // Forcer le reflow pour relancer l'animation CSS même en cas de clics rapides
    void this.boardShell.offsetWidth;
    this.boardShell.classList.add(className);

    clearTimeout(this.boardEffectTimer);
    this.boardEffectTimer = setTimeout(() => {
      this.boardShell.classList.remove(className);
    }, durationMs);
  }

  showBanner(emoji, title, subtitle, tierClass, durationMs) {
    const { root, emojiEl, titleEl, subtitleEl } = this.banner;
    if (!root) return;

    emojiEl.textContent = emoji;
    titleEl.textContent = title;
    subtitleEl.textContent = subtitle;

    root.className = `reaction-banner ${tierClass}`;
    root.hidden = false;
    requestAnimationFrame(() => {
      root.classList.add('visible');
    });

    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      root.classList.remove('visible');
      setTimeout(() => {
        if (!root.classList.contains('visible')) {
          root.hidden = true;
        }
      }, 320);
    }, durationMs);
  }

  /* ========================================================================
     Générateurs de particules
     ======================================================================== */

  spawnTopBurst(count) {
    const cx = this.width / 2;
    const cy = Math.min(260, this.height * 0.3);
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI + Math.random() * Math.PI;
      const speed = 3 + Math.random() * 6;
      this.particles.push({
        type: 'confetti',
        x: cx + (Math.random() - 0.5) * 260,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        w: 7 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        color: CFPS_PALETTE[Math.floor(Math.random() * CFPS_PALETTE.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        gravity: 0.16,
        drag: 0.985,
        life: 1,
        decay: 0.011 + Math.random() * 0.008,
      });
    }
    this.ensureLoop();
  }

  spawnSideCannons(count) {
    const half = Math.floor(count / 2);
    for (let side = 0; side < 2; side++) {
      const originX = side === 0 ? 10 : this.width - 10;
      const originY = this.height * 0.72;
      for (let i = 0; i < half; i++) {
        const baseAngle = side === 0 ? -Math.PI / 3.4 : -Math.PI + Math.PI / 3.4;
        const spread = (Math.random() - 0.5) * 0.75;
        const speed = 10 + Math.random() * 9;
        this.particles.push({
          type: 'confetti',
          x: originX,
          y: originY,
          vx: Math.cos(baseAngle + spread) * speed,
          vy: Math.sin(baseAngle + spread) * speed,
          w: 8 + Math.random() * 6,
          h: 5 + Math.random() * 4,
          color: CFPS_PALETTE[Math.floor(Math.random() * CFPS_PALETTE.length)],
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.28,
          gravity: 0.22,
          drag: 0.982,
          life: 1,
          decay: 0.007 + Math.random() * 0.006,
        });
      }
    }
    this.ensureLoop();
  }

  spawnConfetti(count, palette) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        type: 'confetti',
        x: Math.random() * this.width,
        y: -20 - Math.random() * 180,
        vx: (Math.random() - 0.5) * 4,
        vy: 2.5 + Math.random() * 4.5,
        w: 8 + Math.random() * 7,
        h: 5 + Math.random() * 5,
        color: palette[Math.floor(Math.random() * palette.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        gravity: 0.08,
        drag: 0.992,
        life: 1,
        decay: 0.0055 + Math.random() * 0.004,
      });
    }
    this.ensureLoop();
  }

  launchFireworksWave(count, intervalMs) {
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const startX = this.width * (0.18 + Math.random() * 0.64);
        const targetY = this.height * (0.14 + Math.random() * 0.28);
        const color = CFPS_PALETTE[Math.floor(Math.random() * CFPS_PALETTE.length)];
        this.rockets.push({
          x: startX,
          y: this.height + 10,
          vx: (Math.random() - 0.5) * 2.2,
          vy: -(11 + Math.random() * 4.5),
          targetY,
          color,
        });
        this.ensureLoop();
      }, i * intervalMs);
    }
  }

  explodeFirework(x, y, baseColor) {
    const sparkCount = 62;
    const altColor = CFPS_PALETTE[Math.floor(Math.random() * CFPS_PALETTE.length)];
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.14;
      const speed = 2.2 + Math.random() * 7.2;
      this.particles.push({
        type: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2.2 + Math.random() * 2.6,
        color: i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? baseColor : altColor,
        gravity: 0.11,
        drag: 0.96,
        life: 1,
        decay: 0.014 + Math.random() * 0.01,
      });
    }
  }

  spawnBooParticles(count) {
    const cx = this.width / 2;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        type: 'boo',
        x: cx + (Math.random() - 0.5) * Math.min(620, this.width * 0.8),
        y: 120 + Math.random() * 80,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 1.5 + Math.random() * 3.5,
        radius: 4 + Math.random() * 5,
        color: BOO_PALETTE[Math.floor(Math.random() * BOO_PALETTE.length)],
        gravity: 0.12,
        drag: 0.99,
        life: 1,
        decay: 0.015 + Math.random() * 0.01,
      });
    }
    this.ensureLoop();
  }

  /* ========================================================================
     Boucle de rendu Canvas
     ======================================================================== */

  ensureLoop() {
    if (this.rafId === null) {
      this.rafId = requestAnimationFrame(() => this.tick());
    }
  }

  tick() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Mise à jour des fusées de feux d'artifice
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.x += r.vx;
      r.y += r.vy;
      r.vy += 0.14;

      // Traînée lumineuse
      ctx.save();
      ctx.beginPath();
      ctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.restore();

      if (r.y <= r.targetY || r.vy >= -1.2) {
        this.explodeFirework(r.x, r.y, r.color);
        this.rockets.splice(i, 1);
      }
    }

    // Mise à jour des particules
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;

      if (p.life <= 0 || p.y > this.height + 60) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);

      if (p.type === 'confetti') {
        p.rot += p.vRot;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      } else if (p.type === 'spark') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * p.life, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }

      ctx.restore();
    }

    if (this.particles.length > 0 || this.rockets.length > 0) {
      this.rafId = requestAnimationFrame(() => this.tick());
    } else {
      ctx.clearRect(0, 0, this.width, this.height);
      this.rafId = null;
    }
  }
}
