import test from 'node:test';
import assert from 'node:assert/strict';
import { texPlain } from '../../relink-onepager/neurips-site/worker.js';

// 11-29 walk 6.9: paper titles showed raw LaTeX ("$\alpha$Depth", "$\mathbf{D^{3}S^{2}}$")
test('paper titles lose their LaTeX, plain text stays as it is', () => {
  assert.equal(texPlain('$\\alpha$Depth: Learning'), 'αDepth: Learning');
  assert.equal(texPlain('$\\mathbf{D^{3}S^{2}}$: Diffusion-Guided'), 'D³S²: Diffusion-Guided');
  assert.equal(texPlain('Cost $O(n^2)$ and $\\ell_1$ norms'), 'Cost O(n²) and ℓ₁ norms');
  assert.equal(texPlain('$\\mathcal{O}(\\sqrt{T})$ regret'), 'O(√T) regret');
  assert.equal(texPlain('$\\text{SE}(3)$-equivariant'), 'SE(3)-equivariant');
  assert.equal(texPlain('A plain title, no maths'), 'A plain title, no maths');
  assert.equal(texPlain('only $5 here'), 'only $5 here');
});
