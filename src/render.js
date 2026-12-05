import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import MarkdownIt from 'markdown-it';
import texmath from 'markdown-it-texmath';
import katex from 'katex';
import hljs from 'highlight.js';
import { Assets } from './assets.js';
import { defaults, loadProject, mergeConfig, validateConfig } from './config.js';
import { listThemes, selectIndex, themeDirectory } from './project.js';
import { atomicWrite, confinedFile, escapeHTML } from './util.js';

const require = createRequire(import.meta.url);
const katexDirectory = path.dirname(require.resolve('katex/package.json'));
const slug = text => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-') || 'section';
const styleText = value => value.replace(/<\/style/gi, '<\\/style');
const fontSizePresets = ['14px', '16px', '18px', '20px', '22px', '24px'];
const fontTypePresets = [
  { id: 'serif', label: 'Serif', family: defaults.font.type },
  { id: 'sans-serif', label: 'Sans-serif', family: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: 'monospace', label: 'Monospace', family: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace' },
];
const widthPresets = [
  { id: 'small', label: 'Small', width: '60ch' },
  { id: 'normal', label: 'Normal', width: defaults.width },
  { id: 'wide', label: 'Wide', width: '104ch' },
  { id: 'super-wide', label: 'Super wide', width: '100%' },
];

function fontSizeOptions(configured) {
  if (fontSizePresets.includes(configured)) return fontSizePresets;
  if (/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(configured)) return [...fontSizePresets, configured].sort((a, b) => Number.parseFloat(a) - Number.parseFloat(b));
  return [configured, ...fontSizePresets];
}

function buildAppearanceUI(config, themes, fontFamily) {
  const controls = [], handlers = [];
  if (config.ui['theme-selector']) {
    controls.push(`<span class="sigil-ui-control"><label for="sigil-theme-selector">Theme</label><select id="sigil-theme-selector">${[...themes.keys()].map(name => `<option value="${name}"${name === config.theme ? ' selected' : ''}>${name}</option>`).join('')}</select></span>`);
    handlers.push(`document.getElementById('sigil-theme-selector').addEventListener('change',event=>{document.documentElement.dataset.sigilTheme=event.target.value;});`);
  }
  if (config.ui['font-type-selector']) {
    const matched = fontTypePresets.find(option => option.family === fontFamily);
    const options = matched ? fontTypePresets : [{ id: 'default', label: 'Default', family: fontFamily }, ...fontTypePresets];
    const selected = matched ? matched.id : 'default';
    const fontMap = Object.fromEntries(options.map(option => [option.id, option.family]));
    controls.push(`<span class="sigil-ui-control"><label for="sigil-font-type-selector">Font</label><select id="sigil-font-type-selector">${options.map(option => `<option value="${option.id}"${option.id === selected ? ' selected' : ''}>${escapeHTML(option.label)}</option>`).join('')}</select></span>`);
    handlers.push(`const fonts=${JSON.stringify(fontMap).replaceAll('<', '\\u003c')};document.getElementById('sigil-font-type-selector').addEventListener('change',event=>{document.documentElement.style.setProperty('--sigil-font',fonts[event.target.value]);});`);
  }
  if (config.ui['font-size-selector']) {
    const sizes = fontSizeOptions(config.font.size);
    controls.push(`<span class="sigil-ui-control"><label for="sigil-font-size-selector">Size</label><select id="sigil-font-size-selector">${sizes.map(size => `<option value="${escapeHTML(size)}"${size === config.font.size ? ' selected' : ''}>${escapeHTML(size)}</option>`).join('')}</select></span>`);
    handlers.push(`document.getElementById('sigil-font-size-selector').addEventListener('change',event=>{document.documentElement.style.setProperty('--sigil-size',event.target.value);});`);
  }
  if (config.ui['width-selector']) {
    const matched = widthPresets.find(option => option.width === config.width);
    const options = matched ? widthPresets : [{ id: 'default', label: 'Default', width: config.width }, ...widthPresets];
    const selected = matched ? matched.id : 'default';
    const widthMap = Object.fromEntries(options.map(option => [option.id, option.width]));
    controls.push(`<span class="sigil-ui-control"><label for="sigil-width-selector">Width</label><select id="sigil-width-selector">${options.map(option => `<option value="${option.id}"${option.id === selected ? ' selected' : ''}>${escapeHTML(option.label)}</option>`).join('')}</select></span>`);
    handlers.push(`const widths=${JSON.stringify(widthMap).replaceAll('<', '\\u003c')};document.getElementById('sigil-width-selector').addEventListener('change',event=>{document.documentElement.style.setProperty('--sigil-width',widths[event.target.value]);});`);
  }
  return {
    ui: controls.length ? `<nav class="sigil-ui" aria-label="Document appearance">${controls.join('')}</nav>` : '',
    script: handlers.length ? `<script>(()=>{${handlers.join('')}})();</script>` : '',
  };
}

/** Convert sources independently, then assemble one document without editing MD. */
export async function render({ directory = process.cwd(), inputs = [], selections = [], output, config: overrides = {}, title } = {}) {
  let project;
  try { project = await loadProject(directory); }
  catch (error) { if (!inputs.length || !error.message.startsWith('No .sigil/')) throw error; }
  const root = project?.root ?? path.resolve(directory);
  const config = validateConfig(mergeConfig(defaults, project?.document.config, overrides));
  const selected = inputs.length ? inputs.map((file, i) => ({ file, position: i + 1 })) : selectIndex(project.files, selections);
  if (inputs.length && selections.length) throw new Error('--input cannot be combined with index selections');
  if (!selected.length) throw new Error('No Markdown files selected');
  const sourceRoot = inputs.length ? path.resolve(directory) : path.join(root, 'sigil');
  const documents = new Map();
  const md = new MarkdownIt({ html: true, highlight: (code, language) => language && hljs.getLanguage(language) ? hljs.highlight(code, { language }).value : escapeHTML(code) })
    .use(texmath, { engine: katex, delimiters: ['dollars', 'brackets'], katexOptions: { throwOnError: true, trust: false, strict: 'error', maxExpand: 1000 } });
  // texmath normally prints errors into the page; publishing a malformed formula
  // should fail with the source path instead.
  for (const name of [...texmath.inlineRuleNames, ...texmath.blockRuleNames]) md.renderer.rules[name] = (tokens, i) => katex.renderToString(tokens[i].content, { displayMode: name !== 'math_inline', throwOnError: true, trust: false, strict: 'error', maxExpand: 1000 });
  let hasMath = false;
  for (const item of selected) {
    const file = await confinedFile(sourceRoot, item.file);
    if (documents.has(file)) throw new Error(`Duplicate input: ${item.file}`);
    const content = await fs.readFile(file, 'utf8');
    const document = { file, id: `sigil-${item.position}`, headings: new Set(), tokens: md.parse(content, {}), source: item.file };
    for (let i = 0; i < document.tokens.length; i++) {
      const token = document.tokens[i];
      if (token.type === 'heading_open') {
        const base = slug(document.tokens[i + 1]?.content ?? '');
        let id = base, count = 1;
        while (document.headings.has(id)) id = `${base}-${count++}`;
        document.headings.add(id); token.attrSet('id', `${document.id}-${id}`);
      }
      if (token.type.startsWith('math') || token.children?.some(child => child.type.startsWith('math'))) hasMath = true;
    }
    documents.set(file, document);
  }
  const assets = new Assets(root, documents);
  const defaultFence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, i, options, env, self) => {
    if (tokens[i].info.trim() !== 'svg') return defaultFence(tokens, i, options, env, self);
    if (!/^\s*<svg[\s>]/i.test(tokens[i].content)) throw new Error('An svg fence must contain an SVG root element');
    return tokens[i].content;
  };
  const bodies = [];
  for (const document of documents.values()) {
    try {
      const raw = md.renderer.render(document.tokens, md.options, {});
      bodies.push(`<section class="sigil-chapter" id="${document.id}" data-source="${escapeHTML(document.source)}">\n${assets.html(raw, path.dirname(document.file), { document })}\n</section>`);
    } catch (error) { throw new Error(`${document.source}: ${error.message}`, { cause: error }); }
  }
  const themes = await listThemes(project?.root);
  if (!themes.has(config.theme)) throw new Error(`Unknown theme: ${config.theme}; available: ${[...themes.keys()].join(', ')}`);
  const themeStyles = [];
  for (const [name, css] of themes) {
    // Local files override their bundled names. Relative CSS resources resolve
    // next to that theme, not relative to a chapter or output destination.
    let base = themeDirectory;
    if (project) {
      try { await fs.access(path.join(root, '.sigil/themes', `${name}.css`)); base = path.join(root, '.sigil/themes'); } catch {}
    }
    themeStyles.push((base === themeDirectory ? new Assets(themeDirectory) : assets).css(css, base));
  }
  let fontFace = '', fontFamily = config.font.type;
  if (config.font.file) {
    if (!project) throw new Error('font.file requires a Sigil project');
    const file = await confinedFile(path.join(root, '.sigil/fonts'), config.font.file);
    if (!/\.(woff2?|ttf|otf)$/i.test(file)) throw new Error('font.file must be WOFF2, WOFF, TTF, or OTF');
    fontFace = `@font-face{font-family:SigilCustom;src:url("${assets.data(file)}");font-display:swap;}\n`;
    fontFamily = `SigilCustom, ${fontFamily}`;
  }
  const css = await fs.readFile(new URL('./style.css', import.meta.url), 'utf8');
  // Modern browsers use WOFF2; omit duplicate WOFF/TTF copies from portable HTML.
  const katexCSS = hasMath ? (await fs.readFile(path.join(katexDirectory, 'dist/katex.min.css'), 'utf8')).replace(/src:(url\([^)]*\.woff2\) format\("woff2"\))[^;}]*([;}])/g, 'src:$1$2') : '';
  const mathCSS = hasMath ? new Assets(katexDirectory).css(katexCSS, path.join(katexDirectory, 'dist')) : '';
  const variables = `:root{--sigil-font:${fontFamily};--sigil-size:${config.font.size};--sigil-margin:${config.margin};--sigil-padding:${config.padding};--sigil-spacing:${config.spacing};--sigil-width:${config.width};}\n@page{size:${config.pdf.size};margin:${config.pdf.margin};}`;
  const { ui, script } = buildAppearanceUI(config, themes, fontFamily);
  const notices = { sigil: await fs.readFile(new URL('../LICENSE', import.meta.url), 'utf8'), ...(hasMath ? { katex: await fs.readFile(path.join(katexDirectory, 'LICENSE'), 'utf8'), fonts: await fs.readFile(new URL('./notices/OFL.txt', import.meta.url), 'utf8'), fontNotice: await fs.readFile(new URL('./notices/KaTeX-fonts-NOTICE.txt', import.meta.url), 'utf8') } : {}) };
  const html = `<!doctype html>\n<html lang="en" data-sigil-theme="${config.theme}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<meta name="generator" content="Sigil 0.2.1">\n<title>${escapeHTML(title ?? project?.document.project ?? path.basename(selected[0].file, '.md'))}</title>\n<style>${styleText(themeStyles.join('\n') + '\n' + fontFace + variables + css + mathCSS)}</style>\n</head>\n<body>\n${ui}\n<main>${bodies.join('\n')}</main>\n${script}\n<script type="application/json" id="sigil-notices">${JSON.stringify(notices).replaceAll('<', '\\u003c')}</script>\n</body>\n</html>\n`;
  const destination = path.resolve(root, output ?? (project ? 'sigil/dist/index.html' : path.basename(selected[0].file, '.md') + '.html'));
  if (!/\.html?$/i.test(destination)) throw new Error('HTML output must end in .html or .htm');
  if ([...documents.keys()].includes(destination) || destination === project?.filename) throw new Error('Output must not overwrite a source file');
  await atomicWrite(destination, html);
  return { output: destination, html, config, sources: [...documents.keys()] };
}
