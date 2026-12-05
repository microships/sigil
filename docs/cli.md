# CLI reference and authoring guide

This guide describes the installed `sigil` command. From the source repository,
replace `sigil` with `node bin/sigil.js` or `npm run sigil --`.

## Install and discover

Requires Node.js 22.12 or newer.

```sh
npm install --global @microships/sigil
sigil --version
sigil --help
sigil dist --help
```

Without a global installation:

```sh
npm exec --package=@microships/sigil -- sigil --help
```

| Global option | Meaning |
|---|---|
| `-C, --directory <path>` | Project/input directory; defaults to the working directory |
| `-V, --version` | Print the package version |
| `-h, --help` | Show help; also available on subcommands |

Project commands search the selected directory and its ancestors for
`.sigil/config.toml`. Failed commands exit with a nonzero status and an error.

## Authoring an existing project

If a paper is already initialized, **do not run `sigil init` again**.

1. Read its instructions, `.sigil/config.toml`, current index, Markdown and
   assets. Preserve the author's title, ordering, settings and licenses.
2. Write or edit Markdown directly in `sigil/`, or nested chapter directories.
   Place resources in `sigil/assets/`, using URLs relative to their source files.
3. Register new, existing chapters with `sigil index add`; paths are relative to
   `sigil/` and positions start at 1.
4. Run `sigil dist`. Resolve configuration, math, resource and cross-chapter link
   errors. Source Markdown is not modified by rendering.
5. Open the HTML in a full browser and exercise its controls. Seeing an SVG or
   its source does not verify its interactivity.
6. Export PDF when requested and when a compatible browser is available.

```sh
sigil -C /papers/quantum index list
sigil -C /papers/quantum config show
# Author /papers/quantum/sigil/experiment.md and its assets first.
sigil -C /papers/quantum index add experiment.md
sigil -C /papers/quantum dist
sigil -C /papers/quantum dist reader.html --theme-selector true
sigil -C /papers/quantum pdf sigil/dist/reader.html --hide-ui
```

### Markdown content recipe

````md
# A useful observation

Inline mathematics: $E = mc^2$.

$$
P(n,k) = \frac{n!}{(n-k)!}
$$

```js
const kineticEnergy = (mass, speed) => 0.5 * mass * speed ** 2;
```

![A static figure](assets/figure.png)
![A live diagram](assets/interactive.svg)

<details>
<summary>Additional context</summary>
<p>Raw HTML is preserved.</p>
</details>
````

Mathematical LaTeX uses `$...$`, `$$...$$`, `\(...\)` or `\[...\]` and must be
supported by KaTeX. Full TeX documents are outside Sigil's scope. Ordinary code
fences display source; an `html` fence does not execute HTML. Raw HTML outside a
fence renders. An `svg` fence renders SVG; an `xml` fence displays SVG source.

### Interactive SVG

Use a local image reference such as `![Diagram](assets/interactive.svg)`.
Sigil inlines it, retaining scripts and event handlers. Native HTML controls can
live inside SVG `foreignObject` with the XHTML namespace:

```xml
<foreignObject x="0" y="0" width="300" height="60">
  <div xmlns="http://www.w3.org/1999/xhtml">
    <label for="demo-amount">Amount</label>
    <input id="demo-amount" type="range" min="1" max="5" value="3" />
  </div>
</foreignObject>
```

Author the JavaScript that listens for `input`/`change` and redraws the SVG.
Keep IDs unique across the paper, scope queries and CSS to the component, and
avoid remote dependencies when output must work offline. Sigil does not rewrite
arbitrary JavaScript imports, fetch calls or constructed resource paths.

Initialize components synchronously, or expose `window.sigilReady` as a Promise
for asynchronous initialization that PDF must await. Give components a stable
initial state and accessible names.

Complete examples:

- [Clickable particle](../examples/paper/sigil/assets/interactive.svg)
- [Sliders, permutations, combinations and a DAG](../examples/combinatorics/sigil/assets/permutation-tree.svg)

Some chat/file previews disable scripts. The combinatorics example reports
**Interactivity active** when its controls have initialized in a full browser.

## init

```sh
sigil init [directory] [--name <name>]
```

Creates `.sigil/config.toml`, editable themes, a fonts directory, `sigil/intro.md`,
an illustration, `sigil/assets/` and `sigil/dist/`. The default name is the selected
directory's basename. An optional directory argument is relative to `-C`.

Refuses an existing `.sigil/` or `sigil/`; it does not adopt or reset existing
papers. Initial TOML exactly matches code defaults, with appearance selectors off.

## config

```sh
sigil config show [--defaults]
sigil config get <key>
sigil config set <key> <value>
sigil config reset [key]
```

`show` prints effective settings; `show --defaults` works without a project.
`get` reads a property or table. `set` persists a validated leaf property.
`reset` restores one property or all settings to code defaults, retaining the
project name and index. Keys may optionally begin with `config.`.

| Key | Default | Meaning |
|---|---|---|
| `theme` | `paper` | Bundled or project theme name |
| `margin` | `0 auto` | Body margin |
| `padding` | `2rem` | Body padding |
| `spacing` | `1.65` | Unitless line height, from 1 to 4 |
| `width` | `76ch` | Maximum body width |
| `font.type` | `Georgia, "Times New Roman", serif` | CSS font-family list |
| `font.size` | `18px` | Body font size |
| `font.file` | Empty | Optional path under `.sigil/fonts/` |
| `ui.theme-selector` | `false` | Reader theme controls |
| `ui.font-size-selector` | `false` | Reader font size controls |
| `ui.font-type-selector` | `false` | Reader font type controls |
| `ui.width-selector` | `false` | Reader page width controls |
| `pdf.size` | `A4` | `A3`, `A4`, `A5`, `Letter` or `Legal` |
| `pdf.margin` | `18mm` | Print-page margin |

Booleans are exactly `true` or `false`. Quote multiword values. Config/index
rewrites normalize TOML and do not retain comments. See
[configuration semantics](how-it-works.md#configuration-and-precedence).

```sh
sigil config set theme ink
sigil config set font.size 20px
sigil config set font.type '"My Font", serif'
sigil config set font.file MyFont.woff2
sigil config set padding '2rem 1rem'
sigil config set ui.theme-selector true
sigil config set ui.font-size-selector true
sigil config set ui.font-type-selector true
sigil config set ui.width-selector true
sigil config reset font.size
```

## index

```sh
sigil index list
sigil index add <file> [-p, --position <number>]
sigil index remove <position>
```

Positions start at **1**. Files must already exist under `sigil/`, outside
`assets/` and `dist/`. `add` appends by default; `--position` inserts before that
position. Removing unregisters and renumbers entries without deleting files.
Duplicates and invalid positions fail.

```sh
sigil index add chapter-two.md
sigil index add preface.md --position 1
sigil index add chapters/experiment.md
sigil index remove 2
```

## themes

```sh
sigil themes
```

Lists bundled and available project themes. Light themes are `paper`, `snow`,
and `copper-light`. Dark themes are `ink`, `nord`, and `copper-dark`.
Custom files live in `.sigil/themes/`; their filename
is their name. See [themes and fonts](how-it-works.md#themes-and-fonts).

## dist

```sh
sigil dist [output] [positions...] [options]
```

Renders all index entries into one HTML file by default. Selections support
individual positions, comma-separated lists and ranges, always retaining index
order. Repeated positions, invalid ranges and empty selections fail.
Cross-chapter Markdown links must target chapters included in the selection.

| Option | Meaning |
|---|---|
| `-o, --output <file>` | Explicit output path |
| `-s, --select <positions>` | Index positions, for example `1,3-5` |
| `-i, --input <file...>` | Explicit Markdown inputs instead of the index |
| `--theme <name>` | Theme override |
| `--font-type <family>` | Font family override |
| `--font-size <size>` | Font size override |
| `--font-file <file>` | Font file under `.sigil/fonts/`; requires a project |
| `--margin <lengths>` | Body margin override |
| `--padding <lengths>` | Body padding override |
| `--spacing <number>` | Line-height override |
| `--width <length>` | Maximum body width override |
| `--title <title>` | HTML title override |
| `--ui <boolean>` | Include/exclude all appearance selectors with `true` or `false` |
| `--theme-selector <boolean>` | Include/exclude theme UI with `true` or `false` |
| `--font-size-selector <boolean>` | Include/exclude font size UI with `true` or `false` |
| `--font-type-selector <boolean>` | Include/exclude font type UI with `true` or `false` |
| `--width-selector <boolean>` | Include/exclude width UI with `true` or `false` |

A project defaults to `sigil/dist/index.html`. A bare positional output filename
goes in `sigil/dist/`. Positional paths containing directories and `--output`
paths are relative to the project root; absolute paths are accepted. Choose
positional output or `--output`, not both. Output must end in `.html` or `.htm`.
Existing output is replaced atomically.

`--input` paths are relative to `-C` or the working directory; input order is
preserved. A discovered project still supplies configuration. Without a project,
Sigil uses code defaults/bundled themes, and defaults output to the first input's
basename with `.html`. Inputs cannot be combined with index selections. Local
resources must stay within the project, or selected standalone input directory.

```sh
sigil dist
sigil dist paper.html
sigil dist selected.html 1 3 5
sigil dist --select 1,3-5 --output sigil/dist/selected.html
sigil dist reader.html --theme-selector true
sigil dist reader-all.html --ui true
sigil dist print.html --theme ink --font-size 20px --ui false
sigil dist --input paper.md --output paper.html
sigil dist --input intro.md chapter.md --output combined.html
```

Rendering flags affect that execution only. `dist` does not persist overrides or
rewrite source Markdown.

## pdf

```sh
sigil pdf [input] [options]
```

Prints existing HTML. With no input, it selects the project's
`sigil/dist/index.html`; it does not first render Markdown. An explicit input is
relative to `-C`. Default output replaces the HTML extension with `.pdf`;
explicit output is relative to `-C` and must end in `.pdf`.

| Option | Meaning |
|---|---|
| `-o, --output <file>` | Output PDF |
| `--browser <path>` | Chrome/Chromium executable |
| `--browser-url <url>` | Existing Chromium CDP endpoint |
| `--timeout <milliseconds>` | Navigation/readiness timeout; default `30000` |
| `--hide-ui` | Hide Sigil controls in PDF; keep them otherwise |
| `--size <size>` | Page size override |
| `--margin <lengths>` | Print margin override |

`SIGIL_BROWSER` can select the executable. Discovery also checks common
macOS/Windows locations, PATH and an existing Playwright browser. Sigil never
downloads or installs a browser as a side effect.

The HTML's CSS controls page appearance. PDF CLI overrides do not change that
HTML. Fresh-page initialization is printed, without earlier reader interactions.
See [the PDF lifecycle](how-it-works.md#pdf-lifecycle) for readiness and animation
behavior. Existing appearance controls remain visible unless `--hide-ui` is used.

```sh
sigil pdf
sigil pdf sigil/dist/reader.html --output sigil/dist/reader.pdf
sigil pdf sigil/dist/reader.html --hide-ui --output sigil/dist/print.pdf
sigil pdf sigil/dist/index.html --size Letter --margin 20mm
sigil pdf sigil/dist/index.html --browser /path/to/chromium
sigil pdf sigil/dist/index.html --browser-url http://renderer:9222
```

For remote CDP, Sigil sends the HTML directly. Arbitrary HTML supplied to this
mode must embed its relative resources too.

## Termux

```sh
pkg install nodejs
npm install --global @microships/sigil
sigil -C /path/to/paper dist
```

Keep projects and checkouts in Termux's home storage. HTML conversion needs Node
only. PDF needs a compatible browser or existing CDP renderer. If unavailable,
export HTML on the phone and PDF on another machine, or use a browser's print
feature. Termux is not part of the automated desktop suite.

## JavaScript API

The package is ESM and exposes the engine used by the CLI:

```js
import { render, toPDF } from '@microships/sigil';

const publication = await render({
  directory: '/papers/quantum',
  output: 'sigil/dist/reader.html',
  selections: ['1-2'],
  config: { theme: 'ink', ui: { 'theme-selector': true } },
});
console.log(publication.output);
await toPDF(publication.output, { hideUI: true });
```

| Export | Contract |
|---|---|
| `render(options)` | Writes HTML; returns `{ output, html, config, sources }` |
| `toPDF(input, options)` | Writes PDF; returns `{ output, bytes }` |
| `initProject(directory, name?)` | Creates a scaffold and returns its loaded project |
| `loadProject(directory)` | Discovers and loads settings and index |
| `saveProject(project)` | Atomically persists the loaded project's `document` |
| `setConfig(document, key, value, reset?)` | Changes in-memory settings; save separately |
| `addIndex(directory, file, position?)` | Registers and persists an existing file |
| `removeIndex(directory, position)` | Unregisters and returns its path |
| `selectIndex(files, selections?)` | Returns ordered `{ file, position }` entries |
| `listThemes(root?)` | Returns a Map of theme names to CSS |
| `mergeConfig(...layers)` | Merges defined properties without mutating inputs |
| `validateConfig(input)` | Validates and returns complete effective settings |
| `defaults` | Frozen code defaults |

`render` accepts `directory`, `inputs`, `selections`, `output`, `config`, `title`.
It writes HTML even when returning the `html` field. Library output paths are
relative to the resolved project/input root. The CLI additionally expands a bare
positional filename to `sigil/dist/`.

`toPDF` accepts `output`, `browser`, `browserURL`, `timeout`, `hideUI`, `size`,
`margin`. An explicit library output is relative to the process working directory;
the CLI resolves `-C` before calling it. Errors reject the Promise.

## Development and release

```sh
npm ci
npm test
npm run example
npm run example:combinatorics
npm run test:browser
npm pack --dry-run
```

The normal suite needs no browser. `test:browser` needs a browser that can
actually launch and tests controls and PDF. A connected desktop browser can also
verify controls; this does not itself verify CLI PDF export. Report unavailable
checks explicitly.

For an authorized release, review the package name/version and file inventory,
pack the final source, verify that archive separately from the source checkout,
and publish that exact archive. Include docs, agent instructions, runtime
resources and example sources. Exclude generated example outputs, dependencies,
credentials and local runtime state.

```sh
mkdir -p /tmp/sigil-release
npm pack --pack-destination /tmp/sigil-release
npm whoami --registry https://registry.npmjs.org/
npm publish /tmp/sigil-release/microships-sigil-0.2.1.tgz --access public
npm view @microships/sigil version dist-tags --json
```

Use the actual release version in the filename. Publishing requires npm access
to the `microships` scope and any authentication npm requests. Never put
tokens in repository files. Registry publication and Git commit/push/tagging are
separate operations; perform only those authorized by the user.
