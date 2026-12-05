import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { render } from '../src/index.js';

const example = fileURLToPath(new URL('../examples/combinatorics/', import.meta.url));
const svg = await fs.readFile(path.join(example, 'sigil/assets/permutation-tree.svg'), 'utf8');
const source = svg.match(/\/\/ MODEL-BEGIN\n([\s\S]*?)\n\s*\/\/ MODEL-END/)[1];
// Exercise the exact model embedded in the SVG, without a browser or UI mocks.
const build = vm.runInNewContext(source + '\nbuildPossibilityGraph;');
const factorial = n => n < 2 ? 1 : n * factorial(n - 1);

test('all slider values agree with permutation/combination formulas in both views', () => {
  for (let n = 2; n <= 5; n++) for (let k = 0; k <= n; k++) {
    for (const mode of ['permutations', 'combinations']) for (const view of ['tree', 'dag']) {
      const result = build(n, k, mode, view);
      const expected = factorial(n) / factorial(n - k) / (mode === 'combinations' ? factorial(k) : 1);
      assert.equal(result.paths, expected, `${mode} ${view} (${n},${k})`);
      assert.equal(new Set(result.nodes.map(node => node.key)).size, result.nodes.length);
      assert.ok(result.edges.every(edge => result.nodes[edge.to].depth === result.nodes[edge.from].depth + 1), 'every edge increases depth; graph is acyclic');
      if (view === 'tree') assert.equal(result.edges.length, result.nodes.length - 1);
    }
  }
});

test('DAG merges AB and BA, retaining six paths to three terminal states', () => {
  const tree = build(3, 2, 'permutations', 'tree');
  assert.equal(tree.nodes.length, 10);
  assert.equal(tree.edges.length, 9);
  assert.equal(tree.terminalCount, 6);
  const dag = build(3, 2, 'permutations', 'dag');
  assert.equal(dag.nodes.length, 7);
  assert.equal(dag.edges.length, 9);
  assert.equal(dag.terminalCount, 3);
  assert.equal(dag.paths, 6);
  assert.equal(dag.nodes.find(node => node.label === 'AB').ways, 2);
  assert.equal(build(3, 2, 'combinations', 'dag').paths, 3);
});

test('render preserves native controls, SVG namespaces, initialization and input events', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sigil-combinatorics-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const { html } = await render({ directory: example, output: path.join(root, 'example.html') });
  assert.ok(html.includes('role="group" aria-label="Interactive permutations'));
  assert.ok(html.includes('xmlns="http://www.w3.org/1999/xhtml"'));
  assert.ok(html.includes('id="comb-n"'));
  assert.ok(html.includes('id="comb-k"'));
  assert.ok(html.includes(".addEventListener('input', update)"));
  assert.ok(html.includes('Interactivity active'));
  assert.ok(html.includes(source));
  assert.ok(!html.includes('<img src="assets/permutation-tree.svg"'));
  // Catch syntax errors in the actual generated script, including XML CDATA.
  const script = html.match(/<script><!\[CDATA\[([\s\S]*?)\]\]><\/script>/)[1];
  assert.doesNotThrow(() => new vm.Script(script));
});
