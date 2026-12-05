# Working with Sigil

This is the independent `microships/studio-sigil` repository. It provides the
`@microships/sigil` Node package and `sigil` CLI. A paper using Sigil is a
separate project; do not confuse this tool's source with that paper's sources.

## Read first

1. [README.md](README.md) is the index and quick start.
2. [docs/purpose.md](docs/purpose.md) explains why Sigil exists and its boundaries.
3. [docs/how-it-works.md](docs/how-it-works.md) explains sources, configuration,
   assets, active content and rendering.
4. [docs/cli.md](docs/cli.md) is the command/API reference and authoring workflow.

Keep public documentation, CLI text and supplied examples in English. A paper's
language follows its author's request and is independent of the tool's language.

## When asked to author a paper with Sigil

- Resolve the user's target paper directory. Read its instructions,
  `.sigil/config.toml`, current index, Markdown and assets before editing.
- If already initialized, do not run `sigil init` or regenerate its scaffold.
  Preserve existing author work, settings, licenses and ordering.
- Write Markdown directly in `sigil/` or its chapter subdirectories. Put resources
  in `sigil/assets/`; use URLs relative to the source that references them.
- Markdown may contain prose, tables, links, mathematical LaTeX, ordinary code
  fences, raw HTML, and SVG. See the content recipe in docs/cli.md. Mathematical
  LaTeX uses KaTeX-supported notation, not complete TeX documents.
- Ordinary code fences display source; raw HTML outside a fence renders. An
  `svg` fence renders SVG. Local SVG image references become inline SVG, retaining
  authored scripts, events and HTML controls inside `foreignObject`.
- For interactivity, author the behavior as well as the drawing. Keep IDs unique
  across the whole paper, scope DOM queries and CSS to the component, and avoid
  remote dependencies when offline output is required. Sigil does not rewrite
  URLs constructed inside JavaScript or arbitrary ES-module imports.
- Register existing Markdown files with `sigil index add FILE`; paths are
  relative to `sigil/`, and positions start at 1. Removing from the index does not
  delete the source. Do not invent a second inventory.
- Render with `sigil -C /target/paper dist`. Selection retains index order;
  Markdown links must point to chapters included in that output.
- Keep persistent configuration changes deliberate. Explicit CLI flags override
  TOML for one execution only. Appearance selectors (theme, font size, font type,
  width) are off by default.
- Open generated HTML in a full browser and exercise its controls. A file
  preview may disable scripts. Do not claim behavior was verified from source
  inspection or a static SVG alone. Use the supplied combinatorics example as
  a reference for real sliders, counts and generated graphs.
- For requested PDF output, first generate HTML, then call `sigil pdf`. Provide a
  stable initial state for active components and optionally `window.sigilReady`
  for asynchronous initialization. PDF is static. Report unavailable browser
  checks honestly.
- Do not add publication catalogs, hosting, Git changes or external uploads to a
  paper-authoring task unless the user requested them.

For a new agent working on an already initialized project, normal first steps
are `sigil -C /target/paper index list` and
`sigil -C /target/paper config show`, followed by reading the existing sources.
It can then author Markdown/assets and use `dist` without changing Sigil itself.

## When maintaining this tool

The executable is `bin/sigil.js`; public library exports are `src/index.js`.
Use `node bin/sigil.js` or `npm run sigil --` while working from this checkout.

Preserve these contracts:

- HTML conversion needs Node only, with no browser, Python or TeX executable.
  Browser access belongs only to PDF export. Never download/install a browser
  as a conversion or package-install side effect.
- Configuration merges explicit CLI > project TOML > code defaults per property,
  including explicit false and supported zero lengths. Initial TOML must contain
  exactly the code defaults, with appearance selectors disabled.
- Project layout is `.sigil/{config.toml,themes,fonts}` and
  `sigil/{Markdown sources,assets,dist}`. Render must not reset authored settings.
- HTML/SVG interactivity is intentional for author-controlled content. Do not
  silently strip scripts or put interactive SVG into an image-only data URI.
  Preserve source-relative resources and independent Markdown parse contexts.
- Generated heading IDs are chapter-namespaced. Authored IDs stay unchanged.
  Confine local resource reads after resolving symlinks.
- Embed required runtime resources and their notices. Keep generated example
  distributions, local runtime data and `node_modules/` outside source history
  and the published archive.

Run `npm test` for CLI/rendering changes. Run `npm run test:browser` for browser
or PDF changes when a compatible browser can launch. It must not silently skip
an unavailable browser. Use temporary directories and the supplied examples.
Keep dependencies locked. Run both examples and inspect `npm pack --dry-run`
before a release; verify the packed CLI separately from this source checkout.

Update the appropriate purpose/model/reference document when behavior changes,
keeping README as the index rather than duplicating the entire manual.

Publish only when the user requested a release. Review the exact package and
version, publish the verified archive publicly under `@microships/sigil`,
and verify the registry result before claiming success. Git commit, push and
version tagging require their own authorization. Do not modify sibling projects
or the Workspace index as a side effect.
