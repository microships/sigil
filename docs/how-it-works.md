# How Sigil works

Sigil separates authored sources, persistent project settings and generated
publications. The CLI and public library API use the same rendering engine.

## Project layout

| Path | Ownership and role |
|---|---|
| `.sigil/config.toml` | Author-owned project name, configuration and ordered index |
| `.sigil/themes/*.css` | Author-owned copies of bundled themes and custom themes |
| `.sigil/fonts/` | Optional author-supplied fonts and their licenses |
| `sigil/*.md` | Authored Markdown; nested chapter directories also work |
| `sigil/assets/` | Authored images, SVG, stylesheets, scripts and other resources |
| `sigil/dist/` | Generated HTML and PDF |

`sigil init` creates an initial paper and copies the code defaults into TOML. It
refuses an existing `.sigil/` or `sigil/`. Rendering reads these resources without
resetting settings or replacing authored files.

Project discovery searches the selected directory and its ancestors for
`.sigil/config.toml`. Config format `version = 1` is independent of the package's
semantic version.

## Configuration and precedence

The effective configuration is merged per property:

1. Code defaults establish every setting.
2. Properties present in project TOML override the corresponding defaults.
3. Explicit rendering flags override corresponding properties for that execution.

An omitted flag never overrides a TOML value. Explicit `false` and supported zero
lengths remain meaningful values. Rendering does not persist overrides;
`sigil config set` does.

The initial configuration is:

```toml
version = 1
project = "Quantum mechanics"

[config]
theme = "paper"
margin = "0 auto"
padding = "2rem"
spacing = 1.65
width = "76ch"

[config.font]
type = 'Georgia, "Times New Roman", serif'
size = "18px"
file = ""

[config.ui]
theme-selector = false
font-size-selector = false
font-type-selector = false
width-selector = false

[config.pdf]
size = "A4"
margin = "18mm"

[index]
files = ["intro.md"]
```

`spacing` is a unitless line height between 1 and 4. Layout dimensions accept
nonnegative CSS lengths with units, or `0`; margin and padding accept up to four
values. Document margin also accepts `auto`. PDF margin is separate from document
margin and excludes percentage, viewport, `ch` and `ex` units. Unknown keys and
unsupported values fail validation.

Config/index changes use an atomic TOML rewrite. Existing data is preserved,
but formatting is normalized and TOML comments are not retained.

## Index and assembly

The index is an ordered `index.files` array of Markdown paths relative to `sigil/`.
CLI positions start at **1**. Adding registers an existing file; removing only
unregisters it and closes the position gap.

Selection always retains index order. Each selected chapter is parsed separately
before its rendered section joins the output document. This preserves local
Markdown reference definitions and source-relative asset paths without editing
the Markdown on disk.

Generated heading IDs are namespaced by original index position. Links between
selected Markdown files become internal links. Links to an unselected Markdown
file are errors. Authored HTML/SVG IDs stay unchanged, so authors must keep them
unique across a combined paper or scope their component queries appropriately.

## Assets and active content

Sigil resolves local URLs next to the Markdown, SVG or stylesheet that contains
them. Paths must remain within the selected project, including after resolving
symlinks. Missing resources and cyclic resource dependencies are errors.

Local image references, HTML resource attributes, CSS `url()`/`@import`
references and selected custom fonts are embedded. Resource lookup does not
interpret URLs inside arbitrary JavaScript source. Explicit remote URLs remain
remote; relative ES-module imports or dynamically constructed URLs are the
author's responsibility.

Local SVG references without a query string or fragment become inline SVG. The
wrapper is an accessible group so native controls inside SVG `foreignObject`
remain discoverable. Authored scripts, event handlers, HTML controls and SVG
namespaces are retained. Conversion does not execute those scripts; the reader's
browser executes them when the HTML opens.

SVG used in image contexts, such as CSS backgrounds or a data-URI `<img>`, keeps
the browser's image-context restrictions. Files containing an SVG DOCTYPE must
have that declaration removed before use. Fenced `svg` blocks are rendered;
use `xml` or another fence language to display SVG source as code.

Markdown-it parses the document. KaTeX renders mathematics in Node, so output
needs neither a TeX installation nor browser-side math JavaScript. Highlight.js
styles recognized code languages. Embedded KaTeX font notices and licenses
travel in the generated HTML's `#sigil-notices` data.

## Themes and fonts

Light themes are `paper`, `snow`, and `copper-light`. Dark themes are `ink`,
`nord`, and `copper-dark`. A project theme file overrides the bundled theme of
the same name. The filename is the theme name. All available
themes are embedded, allowing an enabled selector to switch immediately without
loading new files. When `ui.font-size-selector`, `ui.font-type-selector`, or `ui.width-selector` is
enabled, the toolbar offers size presets (`14px` to `24px`), built-in system
font stacks (`Serif`, `Sans-serif`, `Monospace`), and width presets (`Small`,
`Normal`, `Wide`, `Super wide`) while keeping the configured `font.size`,
`font.type`/`font.file`, and `width` selected by default. Reopening the page
starts with the configured theme, typography, and layout width.

A custom `.sigil/themes/rose.css` can define:

```css
:root[data-sigil-theme="rose"] {
  color-scheme: light;
  --background: #fff7f8;
  --surface: #f7e8ed;
  --text: #35262d;
  --muted: #765763;
  --accent: #a43d64;
  --border: #e8cbd7;
  --code: #7b3e83;
}
```

Default body fonts are system serif fonts. `font.type` is a CSS font-family list;
`font.size` affects layout and PDF pagination. A selected `font.file` is relative
to `.sigil/fonts/` and can be WOFF2, WOFF, TTF or OTF. It is embedded as the primary
font, with `font.type` supplying fallbacks. Keep that font's redistributable
notices with the publication; Sigil does not automatically collect arbitrary
author-supplied asset licenses.

## PDF lifecycle

Only PDF operations import Playwright Core. Installation and HTML rendering do
not download or launch a browser. PDF export reuses installed Chrome/Chromium,
a browser already installed through Playwright, or an explicit CDP connection.

Local export serves only the selected HTML directory on an ephemeral loopback
port. Remote CDP export sends the self-contained HTML over the connection, so the
remote browser needs no access to the author's filesystem. Other HTML supplied
to this remote mode must also embed its relative resources.

Each export uses a fresh browser context. Sigil waits for fonts, images and the
optional `window.sigilReady` Promise, pauses Web Animations and SVG timelines at
zero, and prints with backgrounds and CSS page settings. Arbitrary JavaScript
timers and simulations must expose their own stable initial state; Sigil cannot
rewind application-specific state.

The HTML's configured theme and controls are preserved. `--hide-ui` omits Sigil
controls from that PDF without changing the HTML. The PDF is static.

## Repository modules

| Module | Responsibility |
|---|---|
| `src/config.js` | Defaults, per-property precedence, validation, TOML discovery and persistence |
| `src/project.js` | Non-overwriting scaffold, index management, selection and themes |
| `src/assets.js` | Source-relative, confined resource embedding |
| `src/render.js` | Markdown, math, highlighting, heading links and assembly |
| `src/pdf.js` | Browser discovery, readiness and PDF export |
| `src/cli.js` | CLI arguments and explicit disk operations |
| `src/index.js` | Public library exports |

See the [CLI guide](cli.md) for commands, authoring, validation and release steps.
