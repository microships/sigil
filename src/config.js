import fs from 'node:fs/promises';
import path from 'node:path';
import { parse, stringify } from 'smol-toml';
import { atomicWrite, exists, confinedFile } from './util.js';

/** These exact defaults also seed every new project's config.toml. */
export const defaults = Object.freeze({
  theme: 'paper',
  margin: '0 auto',
  padding: '2rem',
  spacing: 1.65,
  width: '76ch',
  font: Object.freeze({ type: 'Georgia, "Times New Roman", serif', size: '18px', file: '' }),
  ui: Object.freeze({ 'theme-selector': false, 'font-size-selector': false, 'font-type-selector': false, 'width-selector': false }),
  pdf: Object.freeze({ size: 'A4', margin: '18mm' }),
});

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function mergeConfig(...layers) {
  const result = {};
  for (const layer of layers) for (const [key, value] of Object.entries(layer ?? {})) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error(`Invalid configuration key: ${key}`);
    if (value !== undefined) result[key] = plain(value) ? mergeConfig(plain(result[key]) ? result[key] : {}, value) : value;
  }
  return result;
}

const length = /^(?:0|(?:\d+(?:\.\d+)?|\.\d+)(?:px|pt|pc|mm|cm|in|em|rem|ch|ex|vw|vh|%))$/;
function lengths(value, key, { auto = false, count = 1 } = {}) {
  if (typeof value !== 'string' || !value.trim() || value.trim().split(/\s+/).length > count || !value.trim().split(/\s+/).every(part => length.test(part) || (auto && part === 'auto'))) {
    throw new Error(`${key} must contain ${count > 1 ? 'up to four CSS lengths' : 'a CSS length'} with units`);
  }
}
export function validateConfig(input) {
  function keys(value, shape, prefix = '') {
    if (!plain(value)) throw new Error(`${prefix || 'config'} must be a table`);
    for (const key of Object.keys(value)) {
      const name = prefix ? `${prefix}.${key}` : key;
      if (!Object.hasOwn(shape, key)) throw new Error(`Unknown configuration key: ${name}`);
      if (plain(shape[key])) keys(value[key], shape[key], name);
    }
  }
  keys(input, defaults);
  const c = mergeConfig(defaults, input);
  if (typeof c.theme !== 'string' || !/^[a-z][a-z0-9-]*$/.test(c.theme)) throw new Error('theme must be a lowercase theme name');
  lengths(c.margin, 'margin', { auto: true, count: 4 });
  lengths(c.padding, 'padding', { count: 4 });
  lengths(c.width, 'width'); lengths(c.font.size, 'font.size');
  if (typeof c.spacing !== 'number' || !Number.isFinite(c.spacing) || c.spacing < 1 || c.spacing > 4) throw new Error('spacing must be a number between 1 and 4');
  if (typeof c.font.type !== 'string' || !c.font.type.trim() || /[;{}<>\r\n\\]/.test(c.font.type)) throw new Error('font.type must be a CSS font family list');
  if (typeof c.font.file !== 'string') throw new Error('font.file must be a path relative to .sigil/fonts/');
  for (const key of ['theme-selector', 'font-size-selector', 'font-type-selector', 'width-selector']) {
    if (typeof c.ui[key] !== 'boolean') throw new Error(`ui.${key} must be true or false`);
  }
  if (!['A4', 'Letter', 'Legal', 'A3', 'A5'].includes(c.pdf.size)) throw new Error('pdf.size must be A3, A4, A5, Letter, or Legal');
  lengths(c.pdf.margin, 'pdf.margin', { count: 4 });
  if (c.pdf.margin.split(/\s+/).some(part => /(?:ch|ex|vw|vh|%)$/.test(part))) throw new Error('pdf.margin needs absolute, em, or rem units');
  return c;
}

export async function findProject(start = process.cwd()) {
  let directory = path.resolve(start);
  while (true) {
    if (await exists(path.join(directory, '.sigil/config.toml'))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error('No .sigil/config.toml found; run sigil init or use dist --input FILE.md');
    directory = parent;
  }
}

export async function loadProject(directory) {
  const root = await findProject(directory);
  const filename = await confinedFile(root, '.sigil/config.toml');
  const document = parse(await fs.readFile(filename, 'utf8'));
  if (document.version !== 1) throw new Error(`Unsupported Sigil config version: ${document.version}`);
  if (typeof document.project !== 'string' || !document.project.trim()) throw new Error('project must be a nonempty name');
  for (const key of Object.keys(document)) if (!['version', 'project', 'config', 'index'].includes(key)) throw new Error(`Unknown project key: ${key}`);
  if (!plain(document.index) || Object.keys(document.index).some(key => key !== 'files') || !Array.isArray(document.index.files) || !document.index.files.every(file => typeof file === 'string' && file.length && file.endsWith('.md'))) throw new Error('index.files must be an array of Markdown paths relative to sigil/');
  const normalized = document.index.files.map(file => path.normalize(file));
  if (new Set(normalized).size !== normalized.length) throw new Error('index.files contains duplicate files');
  for (const file of document.index.files) if (path.isAbsolute(file) || !path.resolve(root, 'sigil', file).startsWith(path.join(root, 'sigil') + path.sep) || /^(?:dist|assets)(?:[\\/]|$)/.test(path.normalize(file))) throw new Error(`Invalid indexed Markdown path: ${file}`);
  return { root, filename, document, config: validateConfig(document.config ?? {}), files: document.index.files };
}

export async function saveProject(project) {
  validateConfig(project.document.config ?? {});
  await atomicWrite(project.filename, stringify(project.document));
}

export function setConfig(document, key, rawValue, reset = false) {
  const parts = key.replace(/^config\./, '').split('.');
  let shape = defaults;
  for (const part of parts) {
    if (!plain(shape) || !Object.hasOwn(shape, part)) throw new Error(`Unknown configuration key: ${key}`);
    shape = shape[part];
  }
  if (plain(shape)) throw new Error(`Set a specific property under ${key}`);
  let value = rawValue;
  if (reset) value = shape;
  else if (typeof shape === 'boolean') {
    if (!['true', 'false'].includes(rawValue)) throw new Error(`${key} must be true or false`);
    value = rawValue === 'true';
  } else if (typeof shape === 'number') {
    if (!rawValue.trim()) throw new Error(`${key} must be a number`);
    value = Number(rawValue);
  }
  const next = mergeConfig(document.config ?? {});
  let target = next;
  for (const part of parts.slice(0, -1)) target = target[part] ??= {};
  target[parts.at(-1)] = value;
  validateConfig(next);
  document.config = next;
}
