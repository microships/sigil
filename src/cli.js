import path from 'node:path';
import { Command, Option } from 'commander';
import { stringify } from 'smol-toml';
import { defaults, loadProject, mergeConfig, saveProject, setConfig } from './config.js';
import { initProject, addIndex, removeIndex, listThemes } from './project.js';
import { render } from './render.js';
import { toPDF } from './pdf.js';

const integer = value => { if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error(`Expected an integer: ${value}`); return Number(value); };
export function createCLI() {
  const program = new Command().name('sigil').description('Markdown papers to portable HTML and PDF').version('0.2.1').option('-C, --directory <path>', 'project or input directory', '.').showHelpAfterError();
  const directory = () => path.resolve(program.opts().directory);
  program.command('init [directory]').description('create .sigil/ and sigil/ without overwriting existing work').option('--name <name>', 'project title').action(async (target, options) => {
    const project = await initProject(path.resolve(directory(), target ?? '.'), options.name);
    console.log(`Initialized ${project.root}\nEdit sigil/intro.md, then run sigil dist`);
  });
  const config = program.command('config').description('inspect or persist project configuration');
  config.command('show').description('show effective project configuration').option('--defaults', 'show code defaults without loading a project').action(async options => {
    console.log(stringify(options.defaults ? defaults : (await loadProject(directory())).config).trimEnd());
  });
  config.command('get <key>').description('show an effective property, e.g. font.size').action(async key => {
    let value = (await loadProject(directory())).config;
    for (const part of key.replace(/^config\./, '').split('.')) {
      if (!value || !Object.hasOwn(value, part)) throw new Error(`Unknown configuration key: ${key}`);
      value = value[part];
    }
    console.log(typeof value === 'object' ? stringify(value).trimEnd() : value);
  });
  config.command('set <key> <value>').description('persist a property in .sigil/config.toml').action(async (key, value) => {
    const project = await loadProject(directory()); setConfig(project.document, key, value); await saveProject(project); console.log(`Set ${key}`);
  });
  config.command('reset [key]').description('restore one property or all properties to code defaults').action(async key => {
    const project = await loadProject(directory());
    if (key) setConfig(project.document, key, undefined, true); else project.document.config = structuredClone(defaults);
    await saveProject(project); console.log(`Reset ${key ?? 'configuration'}`);
  });
  const index = program.command('index').description('manage the ordered Markdown index; positions start at 1');
  index.command('list').description('list indexed paths relative to sigil/').action(async () => {
    const project = await loadProject(directory()); console.log(project.files.map((file, i) => `${i + 1}\t${file}`).join('\n') || '(empty index)');
  });
  index.command('add <file>').description('register an existing path relative to sigil/').option('-p, --position <number>', 'insert before this position; append by default', integer).action(async (file, options) => {
    const project = await addIndex(directory(), file, options.position); console.log(`Indexed ${file} (${project.files.length} entries)`);
  });
  index.command('remove <position>').description('unregister a position and renumber; keep the source file').action(async position => console.log(`Unregistered ${await removeIndex(directory(), integer(position))}`));
  program.command('themes').description('list bundled and project themes').action(async () => {
    let root;
    try { root = (await loadProject(directory())).root; } catch (error) { if (!error.message.startsWith('No .sigil/')) throw error; }
    console.log([...(await listThemes(root)).keys()].join('\n'));
  });
  program.command('dist [output] [positions...]').description('render index entries into one portable HTML file')
    .option('-o, --output <file>', 'output HTML path (project default: sigil/dist/index.html)')
    .option('-s, --select <positions>', 'comma-separated positions or ranges, e.g. 1,3-5')
    .option('-i, --input <file...>', 'convert standalone Markdown paths instead of the index')
    .option('--theme <name>', 'override the selected theme')
    .option('--font-type <family>', 'override CSS font family')
    .option('--font-size <size>', 'override CSS font size, e.g. 20px')
    .option('--font-file <file>', 'override font file under .sigil/fonts/')
    .option('--margin <lengths>', 'override document margin')
    .option('--padding <lengths>', 'override document padding')
    .option('--spacing <number>', 'override line height', Number)
    .option('--width <length>', 'override document width')
    .option('--title <title>', 'override HTML title')
    .addOption(new Option('--ui <boolean>', 'include all appearance selectors (true or false)').choices(['true', 'false']))
    .addOption(new Option('--theme-selector <boolean>', 'include the theme selector (true or false)').choices(['true', 'false']))
    .addOption(new Option('--font-size-selector <boolean>', 'include the font size selector (true or false)').choices(['true', 'false']))
    .addOption(new Option('--font-type-selector <boolean>', 'include the font type selector (true or false)').choices(['true', 'false']))
    .addOption(new Option('--width-selector <boolean>', 'include the width selector (true or false)').choices(['true', 'false']))
    .action(async (positionalOutput, positions, options) => {
      if (positionalOutput && options.output) throw new Error('Choose positional output or --output, not both');
      const parseBool = value => value === undefined ? undefined : value === 'true';
      const uiAll = parseBool(options.ui);
      const font = { type: options.fontType, size: options.fontSize, file: options.fontFile };
      const ui = {
        'theme-selector': parseBool(options.themeSelector) ?? uiAll,
        'font-size-selector': parseBool(options.fontSizeSelector) ?? uiAll,
        'font-type-selector': parseBool(options.fontTypeSelector) ?? uiAll,
        'width-selector': parseBool(options.widthSelector) ?? uiAll,
      };
      const overrides = mergeConfig({ theme: options.theme, margin: options.margin, padding: options.padding, spacing: options.spacing, width: options.width, font, ui });
      // A bare positional filename belongs to sigil/dist; explicit -o paths and
      // positional paths with directories are relative to the project root.
      let output = options.output ?? positionalOutput;
      if (positionalOutput && path.basename(positionalOutput) === positionalOutput && !options.input) output = `sigil/dist/${positionalOutput}`;
      const result = await render({ directory: directory(), inputs: options.input, selections: [...positions, ...(options.select ? [options.select] : [])], output, config: overrides, title: options.title });
      console.log(result.output);
    });
  program.command('pdf [input]').description('print HTML with an optional locally installed browser')
    .option('-o, --output <file>', 'output PDF path')
    .option('--browser <path>', 'Chrome/Chromium executable')
    .option('--browser-url <url>', 'connect to an existing Chromium CDP endpoint')
    .option('--timeout <milliseconds>', 'maximum navigation/readiness time', integer, 30000)
    .option('--hide-ui', 'omit Sigil appearance controls from PDF; keep them by default')
    .option('--size <size>', 'override page size')
    .option('--margin <lengths>', 'override print margin')
    .action(async (input, options) => {
      let source;
      if (input) source = path.resolve(directory(), input);
      else source = path.join((await loadProject(directory())).root, 'sigil/dist/index.html');
      const result = await toPDF(source, { ...options, browserURL: options.browserUrl, output: options.output && path.resolve(directory(), options.output) });
      console.log(result.output);
    });
  return program;
}

export async function run(argv = process.argv) {
  try { await createCLI().parseAsync(argv); }
  catch (error) { console.error(`sigil: ${error.message}`); process.exitCode = 1; }
}
