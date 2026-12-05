import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { initProject, render, toPDF } from '../src/index.js';
import { browserPath, serveDirectory, waitForDocument } from '../src/pdf.js';

// Explicit integration command: fail clearly when no browser is installed.
test('offline HTML: live SVG, theme switching, fonts, and PDF with/without UI', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sigil-browser-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject(root, 'Browser verification');
  await fs.writeFile(path.join(root, 'sigil/assets/live.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect id="live-target" width="300" height="100" fill="#25645f" role="button" tabindex="0" onclick="this.setAttribute(\'fill\',\'#be3455\')"/><text x="20" y="60" fill="white">Interactive SVG</text><script>document.documentElement.dataset.svgInitialized="yes";</script></svg>');
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '# Browser verification\n\n$\\int_0^1 x^2\\,dx = \\frac{1}{3}$\n\n![Static SVG](assets/illustration.svg)\n\n![Live SVG](assets/live.svg)\n\n```js\nconst answer = 42;\n```\n');
  const plain = await render({ directory: root });
  const enabled = await render({ directory: root, output: 'sigil/dist/ui.html', config: { ui: { 'theme-selector': true } } });
  const executablePath = await browserPath(process.env.SIGIL_BROWSER);
  const browser = await chromium.launch({ executablePath, headless: true });
  const server = await serveDirectory(path.join(root, 'sigil/dist'));
  try {
    const page = await browser.newPage();
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (!request.url().startsWith(server.url) && !request.url().startsWith('data:')) requests.push(request.url()); });
    await page.goto(server.url + '/ui.html', { waitUntil: 'load' });
    await waitForDocument(page);
    assert.equal(await page.locator('.sigil-svg svg').count(), 2);
    assert.equal(await page.locator('.katex').count(), 1);
    assert.equal(await page.locator('html').getAttribute('data-svg-initialized'), 'yes');
    assert.equal(await page.locator('#live-target').getAttribute('fill'), '#25645f');
    await page.locator('#live-target').click({ position: { x: 250, y: 80 } });
    assert.equal(await page.locator('#live-target').getAttribute('fill'), '#be3455');
    await page.selectOption('#sigil-theme-selector', 'ink');
    assert.equal(await page.locator('html').getAttribute('data-sigil-theme'), 'ink');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(23, 25, 28)');
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `no horizontal overflow at ${width}px`);
    }
    await page.goto(server.url + '/index.html');
    assert.equal(await page.locator('#sigil-theme-selector').count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  } finally { await browser.close(); await server.close(); }
  const kept = await toPDF(enabled.output, { browser: executablePath });
  const hidden = await toPDF(enabled.output, { browser: executablePath, hideUI: true, output: path.join(root, 'hidden.pdf') });
  for (const file of [kept.output, hidden.output]) {
    const bytes = await fs.readFile(file);
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.ok(bytes.length > 10000);
  }
  assert.ok(kept.bytes !== hidden.bytes, 'print UI option changes the output');
  assert.match(await fs.readFile(enabled.output, 'utf8'), /id="sigil-theme-selector"/);
  assert.doesNotMatch(plain.html, /id="sigil-theme-selector"/);
});

test('combinatorics example regenerates the SVG on slider input and mode changes', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sigil-combinatorics-browser-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const example = fileURLToPath(new URL('../examples/combinatorics/', import.meta.url));
  const result = await render({ directory: example, output: path.join(root, 'index.html') });
  const browser = await chromium.launch({ executablePath: await browserPath(process.env.SIGIL_BROWSER), headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent(result.html, { waitUntil: 'load' });
    await waitForDocument(page);
    assert.match(await page.locator('[data-output="status"]').innerText(), /Interactivity active/);
    assert.equal(await page.locator('[data-output="count"]').innerText(), 'P(3, 2) = 6');
    assert.equal(await page.locator('[data-node]').count(), 10);
    await page.getByLabel('Graph', { exact: true }).selectOption('dag');
    assert.equal(await page.locator('[data-node]').count(), 7);
    assert.equal(await page.locator('[data-terminal="true"]').count(), 3);
    await page.getByLabel('Elements n').press('Home');
    await page.getByLabel('Elements n').press('ArrowRight');
    await page.getByLabel('Elements n').press('ArrowRight');
    await page.getByLabel('Choices k').press('End');
    await page.getByLabel('Choices k').press('ArrowLeft');
    assert.equal(await page.locator('[data-output="count"]').innerText(), 'P(4, 3) = 24');
    await page.getByLabel('Counting', { exact: true }).selectOption('combinations');
    assert.equal(await page.locator('[data-output="count"]').innerText(), 'C(4, 3) = 4');
    await page.getByLabel('Elements n').press('Home');
    assert.equal(await page.getByLabel('Choices k').inputValue(), '2');
    assert.equal(await page.locator('[data-output="count"]').innerText(), 'C(2, 2) = 1');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('appearance selectors switch theme, font size, and font type while conserving defaults', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sigil-ui-browser-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject(root, 'Appearance controls');
  await fs.writeFile(path.join(root, 'sigil/intro.md'), '# Appearance controls\n\nBody text for typography verification.\n');
  const plain = await render({ directory: root });
  const allUI = await render({
    directory: root,
    output: 'sigil/dist/all-ui.html',
    config: { ui: { 'theme-selector': true, 'font-size-selector': true, 'font-type-selector': true, 'width-selector': true } },
  });
  const custom = await render({
    directory: root,
    output: 'sigil/dist/custom-ui.html',
    config: { width: '90ch', font: { size: '19px', type: '"Palatino", serif' }, ui: { 'font-size-selector': true, 'font-type-selector': true, 'width-selector': true } },
  });
  const executablePath = await browserPath(process.env.SIGIL_BROWSER);
  const browser = await chromium.launch({ executablePath, headless: true });
  const server = await serveDirectory(path.join(root, 'sigil/dist'));
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    await page.goto(server.url + '/all-ui.html', { waitUntil: 'load' });
    await waitForDocument(page);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontSize), '18px');
    assert.equal(await page.locator('#sigil-font-type-selector').inputValue(), 'serif');
    await page.selectOption('#sigil-theme-selector', 'ink');
    assert.equal(await page.locator('html').getAttribute('data-sigil-theme'), 'ink');
    await page.selectOption('#sigil-font-size-selector', '22px');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontSize), '22px');
    await page.selectOption('#sigil-font-size-selector', '18px');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontSize), '18px');
    await page.selectOption('#sigil-font-type-selector', 'sans-serif');
    assert.match(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sigil-font')), /sans-serif/);
    await page.selectOption('#sigil-font-type-selector', 'monospace');
    assert.match(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sigil-font')), /monospace/);
    await page.selectOption('#sigil-font-type-selector', 'serif');
    assert.match(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sigil-font')), /Georgia/);
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.equal(await page.locator('#sigil-width-selector').inputValue(), 'normal');
    const normalWidth = await page.evaluate(() => document.body.getBoundingClientRect().width);
    await page.selectOption('#sigil-width-selector', 'small');
    const smallWidth = await page.evaluate(() => document.body.getBoundingClientRect().width);
    await page.selectOption('#sigil-width-selector', 'wide');
    const wideWidth = await page.evaluate(() => document.body.getBoundingClientRect().width);
    await page.selectOption('#sigil-width-selector', 'super-wide');
    const superWideWidth = await page.evaluate(() => document.body.getBoundingClientRect().width);
    assert.ok(smallWidth < normalWidth && normalWidth < wideWidth && wideWidth < superWideWidth, `width should increase: ${smallWidth} < ${normalWidth} < ${wideWidth} < ${superWideWidth}`);
    await page.selectOption('#sigil-width-selector', 'normal');
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `no horizontal overflow at ${width}px`);
    }

    await page.goto(server.url + '/custom-ui.html', { waitUntil: 'load' });
    await waitForDocument(page);
    assert.equal(await page.locator('#sigil-theme-selector').count(), 0);
    assert.equal(await page.locator('#sigil-font-size-selector').inputValue(), '19px');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).fontSize), '19px');
    assert.equal(await page.locator('#sigil-font-type-selector').inputValue(), 'default');
    assert.equal(await page.locator('#sigil-width-selector').inputValue(), 'default');
    await page.selectOption('#sigil-font-type-selector', 'monospace');
    await page.selectOption('#sigil-font-type-selector', 'default');
    assert.match(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sigil-font')), /Palatino/);
    await page.selectOption('#sigil-width-selector', 'super-wide');
    await page.selectOption('#sigil-width-selector', 'default');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sigil-width').trim()), '90ch');

    await page.goto(server.url + '/index.html', { waitUntil: 'load' });
    assert.equal(await page.locator('.sigil-ui').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await server.close(); }
  const kept = await toPDF(allUI.output, { browser: executablePath });
  const hidden = await toPDF(allUI.output, { browser: executablePath, hideUI: true, output: path.join(root, 'hidden.pdf') });
  assert.ok(kept.bytes !== hidden.bytes, 'hideUI omits all appearance controls in PDF');
  assert.doesNotMatch(plain.html, /class="sigil-ui"/);
  assert.match(custom.html, /id="sigil-font-size-selector"/);
});
