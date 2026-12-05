import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'smol-toml';
import { defaults, loadProject, saveProject } from './config.js';
import { atomicWrite, exists, confinedFile, inside } from './util.js';

export const themeDirectory = fileURLToPath(new URL('./themes/', import.meta.url));

export async function initProject(directory, name = path.basename(path.resolve(directory))) {
  const root = path.resolve(directory);
  if (await exists(path.join(root, '.sigil'))) throw new Error('.sigil already exists; init never overwrites it');
  if (await exists(path.join(root, 'sigil'))) throw new Error('sigil already exists; init never overwrites existing sources');
  if (!name.trim()) throw new Error('Project name must not be empty');
  await fs.mkdir(root, { recursive: true });
  await fs.mkdir(path.join(root, '.sigil/fonts'), { recursive: true });
  await fs.cp(themeDirectory, path.join(root, '.sigil/themes'), { recursive: true, force: false, errorOnExist: true });
  await fs.mkdir(path.join(root, 'sigil/assets'), { recursive: true });
  await fs.mkdir(path.join(root, 'sigil/dist'), { recursive: true });
  await fs.writeFile(path.join(root, '.sigil/fonts/README.md'), 'Place optional .woff2, .woff, .ttf, or .otf files here.\nSet config.font.file to the filename and config.font.type to its family name.\nThe default font uses system serif fonts and requires no download.\nKeep each font license alongside its file.\n');
  await fs.writeFile(path.join(root, 'sigil/intro.md'), `# ${name.replace(/[\r\n]/g, ' ')}\n\nWrite your paper here. Inline mathematics: $E = mc^2$.\n\n![An illustration](assets/illustration.svg)\n`);
  await fs.writeFile(path.join(root, 'sigil/assets/illustration.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120" viewBox="0 0 400 120" role="img" aria-label="Sigil illustration"><rect width="400" height="120" rx="12" fill="#e9eee9"/><circle cx="70" cy="60" r="28" fill="#25645f"/><text x="120" y="69" font-family="Georgia, serif" font-size="28" fill="#282725">Ideas into pages.</text></svg>\n');
  const document = { version: 1, project: name, config: structuredClone(defaults), index: { files: ['intro.md'] } };
  // Write the discovery marker last, after the scaffold is complete.
  await atomicWrite(path.join(root, '.sigil/config.toml'), stringify(document));
  return loadProject(root);
}

export async function addIndex(directory, filename, position) {
  const project = await loadProject(directory), sourceRoot = path.join(project.root, 'sigil');
  // CLI paths are relative to sigil/, including nested chapters; never create files.
  const source = await confinedFile(sourceRoot, filename);
  const relative = path.relative(sourceRoot, source).split(path.sep).join('/');
  if (!relative.endsWith('.md') || !inside(sourceRoot, source) || /^(?:assets|dist)\//.test(relative) || !(await fs.stat(source)).isFile()) throw new Error('Index entries must be Markdown files under sigil/');
  if (project.files.includes(relative)) throw new Error(`Already indexed: ${relative}`);
  const at = position ?? project.files.length + 1;
  if (!Number.isInteger(at) || at < 1 || at > project.files.length + 1) throw new Error(`Position must be between 1 and ${project.files.length + 1}`);
  project.files.splice(at - 1, 0, relative);
  await saveProject(project);
  return project;
}

export async function removeIndex(directory, position) {
  const project = await loadProject(directory);
  if (!Number.isInteger(position) || position < 1 || position > project.files.length) throw new Error(`Position must be between 1 and ${project.files.length}`);
  const [removed] = project.files.splice(position - 1, 1);
  await saveProject(project);
  return removed;
}

/** Selections always retain index order; duplicates and invalid ranges are errors. */
export function selectIndex(files, selections = []) {
  if (!selections.length) return files.map((file, i) => ({ file, position: i + 1 }));
  const selected = new Set();
  for (const selection of selections.flatMap(value => String(value).split(','))) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(selection);
    if (!match) throw new Error(`Invalid index selection: ${selection}`);
    const first = Number(match[1]), last = Number(match[2] ?? match[1]);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last > files.length) throw new Error(`Selection outside index: ${selection}`);
    for (let i = first; i <= last; i++) {
      if (selected.has(i)) throw new Error(`Duplicate index selection: ${i}`);
      selected.add(i);
    }
  }
  return files.flatMap((file, i) => selected.has(i + 1) ? [{ file, position: i + 1 }] : []);
}

export async function listThemes(root) {
  const themes = new Map();
  for (const directory of [themeDirectory, ...(root ? [path.join(root, '.sigil/themes')] : [])]) {
    if (!(await exists(directory))) continue;
    for (const entry of (await fs.readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isFile() || !/^[a-z][a-z0-9-]*\.css$/.test(entry.name)) continue;
      themes.set(entry.name.slice(0, -4), await fs.readFile(await confinedFile(directory, entry.name), 'utf8'));
    }
  }
  return themes;
}
