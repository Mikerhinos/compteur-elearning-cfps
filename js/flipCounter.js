/**
 * Composant Compteur Mécanique Split-Flap 3D (style affichage d'aéroport Solari)
 * Gère un nombre dynamique de volets (minimum 4 chiffres + signe négatif éventuel)
 * avec basculement séquentiel réaliste et callback sonore de clapet mécanique.
 */

const FLAP_STEP_MS = 115; // Cadence rapide entre deux volets sur un même tambour
const MAX_INTERMEDIATE_FLIPS = 6; // Plafond pour garder les grands sauts fluides

export class SplitFlapCounter {
  /**
   * @param {HTMLElement} container
   * @param {{ minDigits?: number, onFlapClick?: () => void }} [options]
   */
  constructor(container, options = {}) {
    this.container = container;
    this.minDigits = options.minDigits ?? 4;
    this.onFlapClick = options.onFlapClick ?? (() => {});
    this.currentValue = null;
    this.cells = []; // [{ el, topGlyph, bottomGlyph, char, isSign, timerId }]
  }

  /**
   * Formate un entier en tableau de caractères (ex: 42 -> ['0','0','4','2'], -5 -> ['-','0','0','0','5'])
   */
  formatChars(value) {
    const isNegative = value < 0;
    const absStr = String(Math.abs(Math.trunc(value))).padStart(this.minDigits, '0');
    const chars = absStr.split('');
    if (isNegative) {
      chars.unshift('−');
    }
    return chars;
  }

  /**
   * Crée un élément DOM de cellule Split-Flap
   */
  createCell(initialChar, isSign = false) {
    const unit = document.createElement('div');
    unit.className = `flip-unit${isSign ? ' is-sign' : ''}`;
    unit.setAttribute('aria-hidden', 'true');

    const staticTop = document.createElement('div');
    staticTop.className = 'flap-half flap-top';
    const topGlyph = document.createElement('span');
    topGlyph.className = 'flap-glyph';
    topGlyph.textContent = initialChar;
    staticTop.appendChild(topGlyph);

    const staticBottom = document.createElement('div');
    staticBottom.className = 'flap-half flap-bottom';
    const bottomGlyph = document.createElement('span');
    bottomGlyph.className = 'flap-glyph';
    bottomGlyph.textContent = initialChar;
    staticBottom.appendChild(bottomGlyph);

    const hinge = document.createElement('div');
    hinge.className = 'flip-hinge';

    unit.append(staticTop, staticBottom, hinge);

    return {
      el: unit,
      topGlyph,
      bottomGlyph,
      char: initialChar,
      isSign,
      timers: [],
    };
  }

  /**
   * Met à jour le compteur vers une nouvelle valeur
   * @param {number} targetValue
   * @param {{ animate?: boolean }} [opts]
   */
  setValue(targetValue, opts = {}) {
    const animate = opts.animate ?? true;
    const cleanTarget = Math.trunc(Number(targetValue) || 0);
    const targetChars = this.formatChars(cleanTarget);
    const prevValue = this.currentValue;
    this.currentValue = cleanTarget;

    // Accessibilité : lecteur d'écran
    this.container.setAttribute('aria-label', `${cleanTarget} licences vendues`);

    const structureChanged =
      this.cells.length !== targetChars.length ||
      this.cells.some((c, idx) => c.isSign !== (targetChars[idx] === '−'));

    if (prevValue === null || !animate) {
      this.rebuildCells(targetChars);
      return;
    }

    if (structureChanged) {
      // Conserver les chiffres existants alignés à droite avant d'animer
      const oldDigits = this.cells.filter((c) => !c.isSign).map((c) => c.char);
      const startChars = targetChars.map((ch, idx) => {
        if (ch === '−') return '−';
        const fromRight = targetChars.length - 1 - idx;
        const oldIdx = oldDigits.length - 1 - fromRight;
        return oldIdx >= 0 ? oldDigits[oldIdx] : '0';
      });
      this.rebuildCells(startChars);
    }

    const direction = cleanTarget >= prevValue ? 1 : -1;

    targetChars.forEach((nextChar, idx) => {
      const cell = this.cells[idx];
      if (!cell || cell.char === nextChar) return;

      const sequence = this.buildDrumSequence(cell.char, nextChar, direction);
      const staggerDelay = (targetChars.length - 1 - idx) * 45;
      this.animateCellSequence(cell, sequence, staggerDelay);
    });
  }

  /**
   * Reconstruit les cellules sans animation
   */
  rebuildCells(chars) {
    this.cells.forEach((cell) => {
      cell.timers.forEach((id) => clearTimeout(id));
    });
    this.container.innerHTML = '';
    this.cells = chars.map((ch) => {
      const cell = this.createCell(ch, ch === '−');
      this.container.appendChild(cell.el);
      return cell;
    });
  }

  /**
   * Calcule la séquence de caractères intermédiaires sur le tambour d'un chiffre
   */
  buildDrumSequence(fromChar, toChar, direction) {
    if (fromChar === '−' || toChar === '−' || isNaN(Number(fromChar)) || isNaN(Number(toChar))) {
      return [toChar];
    }

    const start = Number(fromChar);
    const end = Number(toChar);
    const steps = [];
    let cur = start;

    while (cur !== end) {
      cur = (cur + direction + 10) % 10;
      steps.push(String(cur));
    }

    // Si le tambour a trop de pas, on compresse pour conserver un rythme vif
    if (steps.length > MAX_INTERMEDIATE_FLIPS) {
      const sampled = [];
      for (let i = 1; i < MAX_INTERMEDIATE_FLIPS; i++) {
        const pickIdx = Math.floor((i * steps.length) / MAX_INTERMEDIATE_FLIPS);
        sampled.push(steps[pickIdx]);
      }
      sampled.push(String(end));
      return sampled;
    }

    return steps;
  }

  /**
   * Exécute une séquence de basculements sur une cellule
   */
  animateCellSequence(cell, sequence, initialDelay) {
    cell.timers.forEach((id) => clearTimeout(id));
    cell.timers = [];

    sequence.forEach((nextChar, stepIdx) => {
      const delay = initialDelay + stepIdx * FLAP_STEP_MS;
      const timerId = setTimeout(() => {
        this.flipCellOnce(cell, nextChar);
      }, delay);
      cell.timers.push(timerId);
    });
  }

  /**
   * Anime un basculement 3D unique (volet supérieur tombe -> volet inférieur se révèle)
   */
  flipCellOnce(cell, nextChar) {
    const prevChar = cell.char;
    if (prevChar === nextChar) return;
    cell.char = nextChar;

    // Nettoyer les éventuels volets animés précédents encore présents
    cell.el.querySelectorAll('.flap-flip-top, .flap-flip-bottom').forEach((n) => n.remove());

    // 1. La partie supérieure statique passe immédiatement à la nouvelle valeur (visible derrière le volet qui tombe)
    cell.topGlyph.textContent = nextChar;

    // 2. Volet supérieur mobile affichant l'ancienne valeur qui bascule vers le bas
    const flipTop = document.createElement('div');
    flipTop.className = 'flap-half flap-top flap-flip-top';
    const flipTopGlyph = document.createElement('span');
    flipTopGlyph.className = 'flap-glyph';
    flipTopGlyph.textContent = prevChar;
    flipTop.appendChild(flipTopGlyph);

    // 3. Volet inférieur mobile affichant la nouvelle valeur qui se déplie en fin de chute
    const flipBottom = document.createElement('div');
    flipBottom.className = 'flap-half flap-bottom flap-flip-bottom';
    const flipBottomGlyph = document.createElement('span');
    flipBottomGlyph.className = 'flap-glyph';
    flipBottomGlyph.textContent = nextChar;
    flipBottom.appendChild(flipBottomGlyph);

    cell.el.append(flipTop, flipBottom);

    // Son mécanique du clapet
    this.onFlapClick();

    // 4. Fin de l'animation : verrouiller la moitié inférieure statique et nettoyer le DOM
    const finishTimer = setTimeout(() => {
      cell.bottomGlyph.textContent = nextChar;
      flipTop.remove();
      flipBottom.remove();
    }, 320);

    cell.timers.push(finishTimer);
  }
}
