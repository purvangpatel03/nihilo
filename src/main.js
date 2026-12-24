import './style.css';
import Film from './core/Film.js';

const root = document.documentElement;

// Back to the illustrated essay: same words, same order, no graphics.
function goStatic(reason) {
  if (reason) console.info('Ex Nihilo: showing the still version.', reason);
  root.className = '';
  scrollTo(0, 0);
}

if (root.classList.contains('live')) {
  try { window.__exnihilo = new Film({ onFail: goStatic }); } catch (error) { goStatic(error); }
}
