# Sigil

Write Markdown papers with mathematics, code, images, HTML and interactive SVG.
Publish them as portable HTML, with optional PDF export.

Sigil is a fork of [Glyph](https://github.com/cohesian-tools/glyph).

## Documentation

| Read | Question it answers |
|---|---|
| [Purpose and scope](docs/purpose.md) | Why does this repository exist, and what can Sigil produce? |
| [How Sigil works](docs/how-it-works.md) | How do sources, configuration, assets and rendering fit together? |
| [CLI reference and authoring guide](docs/cli.md) | What commands are available, and how do I use them to write and publish a paper? |
| [Agent instructions](AGENTS.md) | How should an agent work on an existing paper or maintain this tool? |

All documentation and examples are in English. Start with the authoring workflow
in [the CLI guide](docs/cli.md#authoring-an-existing-project) when your paper is
already initialized.

## Install

Requires **Node.js 22.12 or newer**.

```sh
npm install --global @microships/sigil
sigil --help
```

Or run without a global installation:

```sh
npm exec --package=@microships/sigil -- sigil --help
```

HTML conversion needs no browser, server, Python or TeX installation.
PDF export additionally needs an installed Chrome/Chromium or an existing CDP
renderer. Sigil never downloads browsers automatically.

## First paper

From a new, empty paper directory:

```sh
sigil init --name "Quantum mechanics"
# Edit sigil/intro.md; place illustrations in sigil/assets/.
sigil dist
# Open sigil/dist/index.html in a browser.
sigil pdf
```

The project stores settings in `.sigil/config.toml`, themes in `.sigil/themes/`,
fonts in `.sigil/fonts/`, Markdown directly in `sigil/`, resources in `sigil/assets/`,
and generated files in `sigil/dist/`.

Configuration precedence is **explicit CLI flags > project TOML > code defaults**.
New projects use the same defaults as the code, with appearance selectors disabled.

## Copper themes

Use the Microships site's cream and copper palette with `copper-light` or its
graphite and copper palette with `copper-dark`.

```sh
sigil dist --theme copper-light
sigil dist --theme copper-dark --theme-selector true
```

## From source

```sh
npm ci
npm test
npm run example
npm run example:combinatorics
node bin/sigil.js --help
```

The [paper example](examples/paper/sigil/intro.md) contains math, code and a live SVG.
The [combinatorics example](examples/combinatorics/sigil/intro.md) contains native
sliders, permutations/combinations, a prefix tree and a state DAG. Open generated
HTML in a full browser; some file previews disable scripts.

MIT licensed. Embedded KaTeX font notices and licenses travel with the HTML.
