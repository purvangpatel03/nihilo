import { buildWeb } from './web.js';
import { buildMerger } from './merger.js';
import { toHalfArray } from '../lib/half.js';

// Runs both simulations off the main thread while the doorway is on screen.
export function simulate({ stars, grid = 64 }) {
  const web = buildWeb({ n: grid }), merger = buildMerger({ stars });
  web.psiHalf = toHalfArray(web.psi); web.densityHalf = toHalfArray(web.density);
  merger.half = toHalfArray(merger.data);
  delete web.psi; delete web.density; delete merger.data;
  return { web, merger };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data }) => {
    const { web, merger } = simulate(data);
    self.postMessage({ web, merger }, [web.psiHalf.buffer, web.densityHalf.buffer, merger.half.buffer]);
  };
}
