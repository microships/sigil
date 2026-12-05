import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { parse } from 'smol-toml';
import { defaults, mergeConfig, validateConfig, initProject, loadProject, setConfig, saveProject, addIndex, removeIndex, selectIndex, render } from '../src/index.js';

export async function temporary(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sigil-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('init persists exactly the code defaults and protects existing work', async t => {
  const root = await temporary(t), project = await initProject(root, 'A paper');
  assert.deepEqual(project.config, structuredClone(defaults));
  for (const file of ['.sigil/config.toml', '.sigil/themes/paper.css', '.sigil/themes/ink.css', '.sigil/fonts/README.md', 'sigil/intro.md', 'sigil/assets/illustration.svg']) await fs.access(path.join(root, file));
  assert.equal(project.config.ui['theme-selector'], false);
  assert.equal(project.config.ui['font-size-selector'], false);
  assert.equal(project.config.ui['font-type-selector'], false);
  assert.equal(project.config.ui['width-selector'], false);
  await assert.rejects(initProject(root), /already exists/);
  assert.match(await fs.readFile(path.join(root, 'sigil/intro.md'), 'utf8'), /A paper/);
});

test('config merges individual properties, including explicit false and zero', () => {
  const config = mergeConfig(defaults, { font: { size: '22px' }, ui: { 'theme-selector': true } }, { ui: { 'theme-selector': false }, font: { type: undefined }, padding: '0' });
  assert.equal(config.font.type, defaults.font.type);
  assert.equal(config.font.size, '22px');
  assert.equal(config.ui['theme-selector'], false);
  assert.equal(config.padding, '0');
  assert.equal(defaults.font.size, '18px');
});

test('config changes validate values and preserve index and unrelated properties', async t => {
  const root = await temporary(t), project = await initProject(root);
  setConfig(project.document, 'font.size', '20px');
  setConfig(project.document, 'ui.theme-selector', 'true');
  await saveProject(project);
  const saved = await loadProject(root);
  assert.equal(saved.config.font.size, '20px');
  assert.equal(saved.config.font.type, defaults.font.type);
  assert.deepEqual(saved.files, ['intro.md']);
  setConfig(saved.document, 'font.size', undefined, true);
  assert.equal(saved.document.config.font.size, '18px');
  assert.throws(() => setConfig(saved.document, 'ui.theme-selector', 'no'), /true or false/);
  assert.throws(() => setConfig(saved.document, 'spacing', 'NaN'), /spacing/);
  assert.throws(() => setConfig(saved.document, 'unknown', 'value'), /Unknown/);
});

test('invalid or unknown config does not silently become CSS', () => {
  for (const config of [{ font: { size: '18px; color:red' } }, { spacing: 0 }, { ui: { 'theme-selector': 'false' } }, { ui: { 'font-size-selector': 'true' } }, { ui: { 'font-type-selector': 1 } }, { ui: { 'width-selector': 'wide' } }, { font: { type: 'serif; color:red' } }, { theme: '../theme' }, { width: 'auto' }, { pdf: { size: 'poster' } }, { unknown: true }]) assert.throws(() => validateConfig(config));
});

test('index inserts and removes positions without deleting Markdown', async t => {
  const root = await temporary(t); await initProject(root);
  await fs.writeFile(path.join(root, 'sigil/chapter.md'), '# Chapter');
  await addIndex(root, 'chapter.md', 1);
  assert.deepEqual((await loadProject(root)).files, ['chapter.md', 'intro.md']);
  assert.equal(await removeIndex(root, 1), 'chapter.md');
  assert.deepEqual((await loadProject(root)).files, ['intro.md']);
  await fs.access(path.join(root, 'sigil/chapter.md'));
  await assert.rejects(addIndex(root, 'intro.md'), /Already indexed/);
  await assert.rejects(addIndex(root, '../outside.md'));
  await assert.rejects(removeIndex(root, 2), /Position/);
});

test('selection keeps index order and rejects ambiguous or out-of-bounds values', () => {
  assert.deepEqual(selectIndex(['a', 'b', 'c', 'd'], ['4', '1-2']).map(item => item.file), ['a', 'b', 'd']);
  for (const selection of ['0', '5', '3-1', '1,1', 'NaN', '1-10000000000']) assert.throws(() => selectIndex(['a', 'b', 'c'], [selection]));
});

test('render embeds math, PNG and live SVG while code fences remain code', async t => {
  const root = await temporary(t); await initProject(root, 'Rendering');
  await fs.writeFile(path.join(root, 'sigil/assets/chart.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect id="mark" width="100" height="40" fill="red" onclick="this.setAttribute(\'fill\',\'blue\')"/><script>window.svgLoaded = true;</script></svg>');
  await fs.writeFile(path.join(root, 'sigil/assets/pixel.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aRZsAAAAASUVORK5CYII=', 'base64'));
  const markdown = '# Rendering\n\n$\\frac{x_1}{2}$\n\n$$\nx^2 + y^2 = z^2\n$$\n\n![Live](assets/chart.svg)\n\n![Pixel](assets/pixel.png)\n\n```html\n<b>code only</b>\n```\n\n<details><summary>Raw HTML</summary>Preserved</details>\n';
  await fs.writeFile(path.join(root, 'sigil/intro.md'), markdown);
  const result = await render({ directory: root });
  assert.match(result.html, /class="katex/);
  assert.match(result.html, /data:image\/png;base64,/);
  assert.match(result.html, /onclick="this.setAttribute/);
  assert.match(result.html, /window.svgLoaded = true/);
  assert.match(result.html.replace(/<[^>]+>/g, ''), /&lt;b&gt;code only&lt;\/b&gt;/);
  assert.match(result.html, /<details>/);
  assert.doesNotMatch(result.html, /id="sigil-theme-selector"/);
  assert.doesNotMatch(result.html, /id="sigil-font-size-selector"/);
  assert.doesNotMatch(result.html, /id="sigil-font-type-selector"/);
  assert.doesNotMatch(result.html, /id="sigil-width-selector"/);
  assert.doesNotMatch(result.html, /<link[^>]+https?:|<script[^>]+src="https?:/);
  assert.equal(await fs.readFile(path.join(root, 'sigil/intro.md'), 'utf8'), markdown);
  assert.equal(result.output, path.join(root, 'sigil/dist/index.html'));
});

test('chapter-local references and headings remain independent when merged', async t => {
  const root = await temporary(t); await initProject(root);
  await fs.mkdir(path.join(root, 'sigil/part'));
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '# Shared\n\n[Next](part/chapter.md#shared)\n\n[asset]: assets/illustration.svg\n\n![First][asset]\n');
  await fs.writeFile(path.join(root, 'sigil/part/chapter.md'), '# Shared\n\n[Back](../intro.md#shared) and [here](#shared)\n\n[asset]: ../assets/illustration.svg\n\n![Second][asset]\n');
  await addIndex(root, 'part/chapter.md');
  const result = await render({ directory: root });
  assert.match(result.html, /id="sigil-1-shared"/);
  assert.match(result.html, /id="sigil-2-shared"/);
  assert.match(result.html, /href="#sigil-2-shared"/);
  assert.match(result.html, /href="#sigil-1-shared"/);
  assert.equal((result.html.match(/class="sigil-svg"/g) ?? []).length, 2);
  await assert.rejects(render({ directory: root, selections: ['1'] }), /unselected Markdown/);
});

test('CLI-style overrides do not persist and custom themes are included', async t => {
  const root = await temporary(t), project = await initProject(root);
  setConfig(project.document, 'ui.theme-selector', 'true'); await saveProject(project);
  await fs.writeFile(path.join(root, '.sigil/themes/rose.css'), ':root[data-sigil-theme="rose"] { --background: pink; --text: black; }');
  const html = (await render({ directory: root, config: { theme: 'rose', font: { size: '21px' }, ui: { 'theme-selector': false } } })).html;
  assert.match(html, /data-sigil-theme="rose"/);
  assert.match(html, /--sigil-size:21px/);
  assert.doesNotMatch(html, /id="sigil-theme-selector"/);
  assert.equal((await loadProject(root)).config.ui['theme-selector'], true);
  assert.equal((await loadProject(root)).config.theme, 'paper');
  assert.match((await render({ directory: root })).html, /id="sigil-theme-selector"/);
});

test('raw HTML and CSS assets resolve beside their source, and fonts embed', async t => {
  const root = await temporary(t), project = await initProject(root);
  await fs.writeFile(path.join(root, '.sigil/fonts/custom.woff2'), 'test-font-bytes');
  setConfig(project.document, 'font.file', 'custom.woff2'); await saveProject(project);
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '# Assets\n\n<div style="background-image:url(assets/illustration.svg)">Background</div>\n');
  const { html } = await render({ directory: root });
  assert.match(html, /data:font\/woff2;base64/);
  assert.match(html, /data:image\/svg\+xml;base64/);
});

test('style blocks embed their resources without interpreting script strings or CSS comments', async t => {
  const root = await temporary(t); await initProject(root);
  const script = 'const sample = "<style>.x{background:url(not-a-resource.png)}</style>";';
  await fs.writeFile(path.join(root, 'sigil/intro.md'), `# Styles\n\n<style>/* url(not-a-resource.png) */ .sample { background: url(assets/illustration.svg); }</style>\n<script>${script}</script>\n`);
  const { html } = await render({ directory: root });
  assert.ok(html.includes('background: url("data:image/svg+xml;base64,'));
  assert.ok(html.includes(script));
  assert.ok(html.includes('/* url(not-a-resource.png) */'));
});

test('SVG nested resources resolve beside the SVG and cycles are rejected', async t => {
  const root = await temporary(t); await initProject(root);
  await fs.mkdir(path.join(root, 'sigil/assets/nested'));
  await fs.writeFile(path.join(root, 'sigil/assets/nested/image.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 120"><image href="../illustration.svg" width="400" height="120"/></svg>');
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '![Nested](assets/nested/image.svg)');
  assert.match((await render({ directory: root })).html, /<image href="data:image\/svg\+xml;base64/);
  await fs.writeFile(path.join(root, 'sigil/assets/nested/image.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><image href="image.svg"/></svg>');
  await assert.rejects(render({ directory: root }), /Cyclic asset/);
});

test('explicit inputs still inherit discovered project config', async t => {
  const root = await temporary(t), project = await initProject(root);
  setConfig(project.document, 'theme', 'ink'); await saveProject(project);
  const { config } = await render({ directory: root, inputs: ['sigil/intro.md'] });
  assert.equal(config.theme, 'ink');
});

test('missing assets, bad formulas, and symlinks leaving the project fail before output', async t => {
  const root = await temporary(t); await initProject(root);
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '![Missing](assets/missing.png)');
  await assert.rejects(render({ directory: root }), /intro.md/);
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '$\\unknowncommand{a}$');
  await assert.rejects(render({ directory: root }), /Undefined control sequence/);
  const outside = await temporary(t); await fs.writeFile(path.join(outside, 'secret.txt'), 'do not include');
  await fs.symlink(path.join(outside, 'secret.txt'), path.join(root, 'sigil/assets/link.txt'));
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '[Secret](assets/link.txt)');
  await assert.rejects(render({ directory: root }), /Invalid asset/);
});

test('standalone conversion needs neither project scaffold nor browser', async t => {
  const root = await temporary(t); await fs.writeFile(path.join(root, 'paper.md'), '# Standalone\n\n$E=mc^2$');
  const result = await render({ directory: root, inputs: ['paper.md'] });
  assert.equal(result.output, path.join(root, 'paper.html'));
  assert.match(result.html, /Standalone/);
  await assert.rejects(fs.access(path.join(root, '.sigil')));
});

test('font size and font type selectors stay off by default and preserve configured defaults when enabled', async t => {
  const root = await temporary(t), project = await initProject(root);
  setConfig(project.document, 'ui.font-size-selector', 'true');
  setConfig(project.document, 'ui.font-type-selector', 'true');
  await saveProject(project);
  const defaultUI = (await render({ directory: root })).html;
  assert.doesNotMatch(defaultUI, /id="sigil-theme-selector"/);
  assert.match(defaultUI, /id="sigil-font-size-selector"[^>]*>.*<option value="18px" selected>18px<\/option>/);
  assert.match(defaultUI, /id="sigil-font-type-selector"[^>]*>.*<option value="serif" selected>Serif<\/option>/);
  assert.doesNotMatch(defaultUI, /<option value="default"/);

  await fs.writeFile(path.join(root, '.sigil/fonts/custom.woff2'), 'test-font-bytes');
  const customUI = (await render({
    directory: root,
    config: { font: { size: '21px', type: '"Palatino", serif', file: 'custom.woff2' }, ui: { 'theme-selector': true, 'font-size-selector': true, 'font-type-selector': true } },
  })).html;
  assert.match(customUI, /<option value="20px">20px<\/option><option value="21px" selected>21px<\/option><option value="22px">22px<\/option>/);
  assert.match(customUI, /<option value="default" selected>Default<\/option><option value="serif">Serif<\/option>/);
  assert.match(customUI, /"default":"SigilCustom, \\"Palatino\\", serif"/);

  const remUI = (await render({
    directory: root,
    config: { font: { size: '1.15rem' }, width: '90ch', ui: { 'font-size-selector': true, 'width-selector': true } },
  })).html;
  assert.match(remUI, /id="sigil-font-size-selector"><option value="1\.15rem" selected>1\.15rem<\/option><option value="14px">14px<\/option>/);
  assert.match(remUI, /id="sigil-width-selector"><option value="default" selected>Default<\/option><option value="small">Small<\/option><option value="normal">Normal<\/option><option value="wide">Wide<\/option><option value="super-wide">Super wide<\/option>/);

  const defaultWidthUI = (await render({ directory: root, config: { ui: { 'width-selector': true } } })).html;
  assert.match(defaultWidthUI, /id="sigil-width-selector"><option value="small">Small<\/option><option value="normal" selected>Normal<\/option><option value="wide">Wide<\/option><option value="super-wide">Super wide<\/option>/);
});

test('unknown versions are rejected and config lookup works in nested directories', async t => {
  const root = await temporary(t); await initProject(root);
  assert.equal((await loadProject(path.join(root, 'sigil/assets'))).root, root);
  const file = path.join(root, '.sigil/config.toml');
  const source = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, source.replace('version = 1', 'version = 99'));
  await assert.rejects(loadProject(root), /Unsupported Sigil config version/);
  assert.equal(parse(source).version, 1);
});
