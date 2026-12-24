import { ACTS, clockFor, actAt } from '../core/Timeline.js';

const $ = (id) => document.getElementById(id);
const show = ({ value, power, unit }) => (value === '?' ? 'before time' : `${value}${power === undefined ? '' : `<sup>${String(power).replace('-', '\u2212')}</sup>`} ${unit}`);

// The story and the chapter map: native modal dialogs, so focus is trapped,
// Escape works and focus returns to the button that opened them.
export default class Sheets {
  constructor({ onOpen, onClose, onChapter, progress }) {
    this.sheets = [$('about'), $('chapters')]; this.onOpen = onOpen;
    const reel = $('reel');
    reel.innerHTML = ACTS.map((a, i) => `<li><button type="button" data-i="${i}" style="--reel-tone:${a.tone}"><img class="reel__still" src="/plates/small/${i + 1}.webp" width="400" height="215" loading="lazy" decoding="async" alt=""><span class="reel__no">${a.numeral}</span><span class="reel__name">${a.name}</span><span class="reel__age">${show(clockFor(a.still).age)}</span></button></li>`).join('');
    reel.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('chapters').close(); onChapter(ACTS[b.dataset.i]); });
    $('logo').addEventListener('click', () => this.open('about'));
    $('open-chapters').addEventListener('click', () => {
      const now = actAt(progress()).id;
      reel.querySelectorAll('button').forEach((b, i) => { if (ACTS[i].id === now) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      this.open('chapters'); const cur = reel.querySelector('[aria-current]'); cur?.scrollIntoView({ block: 'nearest' }); cur?.focus({ preventScroll: true });
    });
    for (const d of this.sheets) {
      d.querySelector('.close').addEventListener('click', () => d.close());
      d.addEventListener('close', () => { if (!this.isOpen) onClose(); this.from?.focus({ preventScroll: true }); });
    }
  }
  get isOpen() { return this.sheets.some((d) => d.open); }
  // Safari does not focus a clicked button, so it has nothing to return to: the
  // opener is remembered here and always gets the focus back.
  open(id) { this.onOpen(); this.from = $(id === 'about' ? 'logo' : 'open-chapters'); const d = $(id); d.showModal(); d.scrollTop = 0; }
}
