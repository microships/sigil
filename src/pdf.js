import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { exists, inside, atomicWrite } from './util.js';
import { validateConfig } from './config.js';

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };

export async function browserPath(explicit) {
  if (explicit) {
    if (!(await exists(explicit))) throw new Error(`Browser not found: ${explicit}`);
    return path.resolve(explicit);
  }
  const candidates = [
    process.env.SIGIL_BROWSER,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap(key => process.env[key] ? [path.join(process.env[key], 'Google/Chrome/Application/chrome.exe'), path.join(process.env[key], 'Microsoft/Edge/Application/msedge.exe')] : []),
    ...(process.env.PATH ?? '').split(path.delimiter).flatMap(directory => ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome'].map(name => path.join(directory, name))),
  ];
  for (const candidate of candidates.filter(Boolean)) if (await exists(candidate)) return candidate;
  // Reuse an already-installed Playwright browser; never download one.
  const { chromium } = await import('playwright-core');
  if (await exists(chromium.executablePath())) return chromium.executablePath();
  throw new Error('PDF needs Chrome/Chromium. Use --browser PATH or --browser-url CDP_URL. HTML generation needs neither.');
}

/** Serve only the selected HTML directory, on an ephemeral loopback port. */
export async function serveDirectory(directory) {
  const root = await fs.realpath(directory);
  const server = http.createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = await fs.realpath(path.resolve(root, '.' + pathname));
      if (!inside(root, file) || !(await fs.stat(file)).isFile()) { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'Content-Type': types[path.extname(file).toLowerCase()] ?? 'application/octet-stream' });
      response.end(request.method === 'HEAD' ? undefined : await fs.readFile(file));
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())) };
}

export async function waitForDocument(page, timeout = 30000) {
  // A document may expose this Promise to finish author-defined initialization.
  // Racing the actual browser-side work prevents an unresolved hook hanging PDF.
  await page.evaluate(async duration => {
    let timer;
    try {
      await Promise.race([
        (async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map(async image => {
            if (!image.complete) await new Promise((resolve, reject) => { image.addEventListener('load', resolve, { once: true }); image.addEventListener('error', () => reject(new Error(`Image failed: ${image.src.slice(0, 120)}`)), { once: true }); });
            if (!image.naturalWidth) throw new Error(`Image failed: ${image.src.slice(0, 120)}`);
          }));
          await window.sigilReady;
        })(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Timed out waiting for fonts, images, or window.sigilReady')), duration); }),
      ]);
    } finally { clearTimeout(timer); }
  }, timeout);
}

export async function toPDF(input, { output, browser: executable, browserURL, timeout = 30000, hideUI = false, size, margin } = {}) {
  if (!Number.isFinite(timeout) || timeout < 1) throw new Error('timeout must be a positive number of milliseconds');
  const source = await fs.realpath(input);
  if (!/\.html?$/i.test(source)) throw new Error('PDF input must be an HTML file');
  const destination = path.resolve(output ?? source.replace(/\.html?$/i, '.pdf'));
  if (!destination.endsWith('.pdf')) throw new Error('PDF output must end in .pdf');
  if (size !== undefined || margin !== undefined) validateConfig({ pdf: { ...(size !== undefined ? { size } : {}), ...(margin !== undefined ? { margin } : {}) } });
  const { chromium } = await import('playwright-core');
  const browser = browserURL ? await chromium.connectOverCDP(browserURL, { timeout }) : await chromium.launch({ executablePath: await browserPath(executable), headless: true, timeout });
  let context, server;
  try {
    context = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    if (browserURL) {
      // Sigil's generated files are self-contained. Send the HTML over CDP so
      // a remote renderer does not need to connect to the author's computer.
      await page.setContent(await fs.readFile(source, 'utf8'), { waitUntil: 'load', timeout });
    } else {
      server = await serveDirectory(path.dirname(source));
      await page.goto(`${server.url}/${encodeURIComponent(path.basename(source))}`, { waitUntil: 'load', timeout });
    }
    await waitForDocument(page, timeout);
    if (errors.length) throw new Error(`Document script failed: ${errors.join('; ')}`);
    await page.emulateMedia({ media: 'print', reducedMotion: 'reduce' });
    if (size !== undefined || margin !== undefined) await page.addStyleTag({ content: `@page{${size !== undefined ? `size:${size};` : ''}${margin !== undefined ? `margin:${margin};` : ''}}` });
    await page.evaluate(hide => {
      if (hide) { document.documentElement.setAttribute('data-sigil-hide-ui', ''); document.querySelectorAll('.sigil-ui').forEach(element => { element.style.display = 'none'; }); }
      for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = 0; }
      for (const svg of document.querySelectorAll('svg')) { svg.pauseAnimations?.(); svg.setCurrentTime?.(0); }
    }, hideUI);
    const bytes = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true, timeout });
    await atomicWrite(destination, bytes);
    return { output: destination, bytes: bytes.length };
  } finally {
    try { await context?.close(); }
    finally { try { await browser.close(); } finally { await server?.close(); } }
  }
}
