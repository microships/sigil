import fs from 'node:fs';
import path from 'node:path';
import { Parser } from 'htmlparser2';
import { escapeHTML, inside } from './util.js';

const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

/** Embed local resources without executing their scripts during conversion. */
export class Assets {
  constructor(root, documents = new Map()) {
    this.root = path.resolve(root);
    this.realRoot = fs.realpathSync(root);
    this.documents = documents;
    this.cache = new Map();
    this.pending = new Set();
  }
  resolve(reference, base) {
    if (!reference || reference.startsWith('#') || /^(?:https?:|data:|mailto:|tel:)/i.test(reference) || reference.startsWith('//')) return null;
    if (/^[a-z][a-z\d+.-]*:/i.test(reference)) throw new Error(`Unsupported asset URL: ${reference}`);
    const match = /^([^?#]*)(.*)$/.exec(reference);
    let decoded;
    try { decoded = decodeURIComponent(match[1]); } catch { throw new Error(`Invalid URL encoding: ${reference}`); }
    if (path.isAbsolute(decoded) || decoded.includes('\\') || /[\x00-\x1f]/.test(decoded)) throw new Error(`Expected a relative asset path: ${reference}`);
    const file = path.resolve(base, decoded);
    if (!inside(this.root, file)) throw new Error(`Asset leaves project: ${reference}`);
    const real = fs.realpathSync(file);
    if (!inside(this.realRoot, real) || !fs.statSync(real).isFile()) throw new Error(`Invalid asset: ${reference}`);
    return { file, suffix: match[2] };
  }
  data(file) {
    if (this.cache.has(file)) return this.cache.get(file);
    if (this.pending.has(file)) throw new Error(`Cyclic asset dependency: ${file}`);
    this.pending.add(file);
    try {
      const extension = path.extname(file).toLowerCase();
      let bytes = fs.readFileSync(file);
      if (extension === '.css') bytes = Buffer.from(this.css(bytes.toString('utf8'), path.dirname(file)));
      if (extension === '.svg') bytes = Buffer.from(this.svg(file));
      const uri = `data:${mime[extension] ?? 'application/octet-stream'};base64,${bytes.toString('base64')}`;
      this.cache.set(file, uri);
      return uri;
    } finally { this.pending.delete(file); }
  }
  resource(reference, base) {
    const resolved = this.resolve(reference, base);
    return resolved ? this.data(resolved.file) + resolved.suffix : reference;
  }
  css(source, base) {
    let result = source.replace(/\/\*[\s\S]*?\*\/|url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/g, (_all, _quote, quoted, bare) => {
      if (_all.startsWith('/*')) return _all;
      const value = (quoted ?? bare).trim();
      return `url("${this.resource(value, base).replaceAll('"', '%22')}")`;
    });
    result = result.replace(/\/\*[\s\S]*?\*\/|@import\s+(["'])(.*?)\1/g, (_all, _quote, value) => _all.startsWith('/*') ? _all : `@import url("${this.resource(value, base)}")`);
    return result;
  }
  svg(file) {
    let source = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/<\?xml[^>]*\?>/g, '');
    if (/<!DOCTYPE/i.test(source)) throw new Error(`SVG DOCTYPE is unsupported: ${file}`);
    if (!/^\s*(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(source) || !/<\/svg>\s*$/i.test(source)) throw new Error(`Expected an SVG document: ${file}`);
    return this.html(source, path.dirname(file), { svg: true });
  }
  link(reference, base, document) {
    if (reference.startsWith('#')) {
      let fragment;
      try { fragment = decodeURIComponent(reference.slice(1)); } catch { throw new Error(`Invalid link fragment: ${reference}`); }
      return document?.headings.has(fragment) ? `#${document.id}-${encodeURIComponent(fragment)}` : reference;
    }
    const target = this.resolve(reference, base);
    if (!target) return reference;
    if (path.extname(target.file).toLowerCase() === '.md') {
      const chapter = this.documents.get(target.file);
      if (!chapter) throw new Error(`Link targets an unselected Markdown file: ${reference}`);
      const hash = target.suffix.indexOf('#');
      if (hash < 0) return `#${chapter.id}`;
      const fragment = decodeURIComponent(target.suffix.slice(hash + 1));
      return chapter.headings.has(fragment) ? `#${chapter.id}-${encodeURIComponent(fragment)}` : `#${escapeHTML(fragment)}`;
    }
    return this.data(target.file) + target.suffix;
  }
  html(source, base, { svg = false, document } = {}) {
    const edits = [];
    let parser, inStyle = false;
    parser = new Parser({ onopentag: (name, attributes) => {
      const kind = name.toLowerCase();
      if (kind === 'style') inStyle = true;
      let changed = false;
      // Normal Markdown SVG references become live SVG, including scripts/events.
      if (kind === 'img' && attributes.src) {
        const target = this.resolve(attributes.src, base);
        if (target && path.extname(target.file).toLowerCase() === '.svg' && !target.suffix) {
          if (this.pending.has(target.file)) throw new Error(`Cyclic SVG dependency: ${target.file}`);
          this.pending.add(target.file);
          let body;
          try { body = this.svg(target.file); } finally { this.pending.delete(target.file); }
          edits.push({ start: parser.startIndex, end: parser.endIndex + 1, value: `<span class="sigil-svg" role="group" aria-label="${escapeHTML(attributes.alt ?? '')}">${body}</span>` });
          return;
        }
      }
      for (const [attribute, value] of Object.entries(attributes)) {
        const lower = attribute.toLowerCase();
        if (lower === 'style') { attributes[attribute] = this.css(value, base); changed = true; }
        else if (kind === 'a' && lower === 'href' && !svg) { attributes[attribute] = this.link(value, base, document); changed ||= attributes[attribute] !== value; }
        else if (lower === 'src' || lower === 'poster' || (kind === 'object' && lower === 'data') || (['image', 'use', 'script', 'link', 'feimage'].includes(kind) && ['href', 'xlink:href'].includes(lower))) {
          attributes[attribute] = this.resource(value, base); changed ||= attributes[attribute] !== value;
        } else if (lower === 'srcset') {
          // A data URI's commas are not srcset separators. Keep authored data
          // srcsets untouched; local candidates support standard 1x/2x/400w.
          if (!value.includes('data:')) { attributes[attribute] = value.split(',').map(candidate => {
            const match = /^\s*(\S+)(\s+\S+)?\s*$/.exec(candidate);
            if (!match) throw new Error('Invalid srcset candidate');
            return this.resource(match[1], base) + (match[2] ?? '');
          }).join(', '); changed = true; }
        }
      }
      if (changed) {
        const original = source.slice(parser.startIndex, parser.endIndex + 1);
        edits.push({ start: parser.startIndex, end: parser.endIndex + 1, value: `<${name}${Object.entries(attributes).map(([key, value]) => ` ${key}="${escapeHTML(value)}"`).join('')}${original.endsWith('/>') ? '/>' : '>'}` });
      }
    }, onclosetag: name => { if (name.toLowerCase() === 'style') inStyle = false; }, ontext: () => {
      if (!inStyle) return;
      const original = source.slice(parser.startIndex, parser.endIndex + 1);
      const value = this.css(original, base);
      if (value !== original) edits.push({ start: parser.startIndex, end: parser.endIndex + 1, value });
    } }, { decodeEntities: true, lowerCaseTags: false, lowerCaseAttributeNames: false });
    parser.end(source);
    let result = source;
    for (const edit of edits.reverse()) result = result.slice(0, edit.start) + edit.value + result.slice(edit.end);
    return result;
  }
}
