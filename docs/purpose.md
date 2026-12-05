# Purpose and scope

Sigil turns authored Markdown into a complete HTML document that readers can
open, move and share. It targets papers, essays, technical notes, tutorials and
small books that combine prose with mathematics, source code and illustrations.

The source stays readable Markdown. The publication adds typography, themes,
embedded resources and any interactivity the author supplied. A browser can then
print the HTML to a static PDF.

## What this repository owns

This is the independent `microships/studio-sigil` repository. It owns the Node
package `@microships/sigil`, the `sigil` CLI, its library API, bundled themes,
examples and documentation. Sigil runs independently of Microships sites,
publication catalogs, and other Studio tools.

The tool repository is separate from a paper project. Install Sigil once; use it
in any paper directory containing `.sigil/config.toml` and `sigil/`.

## What authors can produce

| Authored input | HTML result |
|---|---|
| Markdown prose, lists, tables and links | A flowing, styled document |
| `$...$`, `$$...$$`, `\(...\)` and `\[...\]` | Mathematical notation typeset through KaTeX |
| Ordinary fenced code blocks | Escaped code with syntax highlighting when the language is recognized |
| Raw HTML | Preserved HTML elements, controls and authored scripts |
| Local PNG, JPEG, GIF, WebP or AVIF | Embedded images |
| Local SVG image references | Inline SVG, retaining authored interactions |
| An `svg` fence | A rendered SVG fragment |
| Multiple indexed Markdown files | One document in index order |
| Project themes and fonts | Embedded presentation resources |

Examples include a static chart, a diagram with clickable states, or sliders that
rebuild a combinatorial tree. Sigil preserves and packages those components; the
author supplies their behavior. It does not invent a simulation from an SVG
drawing or from a code block.

## The two outputs

**HTML** is the primary publication. Local resources supported by the asset
resolver are embedded, including the math fonts. It needs no conversion server
or math runtime after generation. Explicit remote resources still need their
remote hosts; arbitrary JavaScript imports and dynamically constructed URLs are
not rewritten by Sigil.

**PDF** is a static export of HTML opened in a fresh browser context. The chosen
theme, configured controls and initialized diagrams are printed. A reader's
earlier clicks are not carried into a new export. Sigil waits for fonts, images
and an optional author readiness Promise; it cannot infer the internal state of
an arbitrary simulation.

## Design commitments

- Keep Markdown and authored resources intact while generating output.
- Make configuration predictable: CLI flags override TOML, which overrides code
  defaults, independently per property.
- Start without reader appearance selectors; enable theme, font size, font type,
  or width controls explicitly when desired.
- Keep HTML conversion independent of Chromium, Python and TeX executables.
- Keep themes in editable files and accept author-supplied fonts.
- Preserve deliberate HTML/SVG interactivity in author-controlled documents.
- Report missing resources, invalid configuration and invalid mathematics rather
  than quietly publishing incomplete output.

## Boundaries

Sigil handles mathematical LaTeX, not complete LaTeX documents. It assembles
documents, not a website or a graph navigation application. It does not host,
upload, sell, commit or push a paper.

Raw HTML and scripts are intentional features. Sigil is not an untrusted HTML
sanitizer. It does confine local resource reads to the selected project, including
after resolving symlinks.

HTML generation is designed to work in Termux with Node alone. The automated
suite does not certify Android/Termux or every platform/browser combination.
PDF availability depends on a compatible browser or an existing CDP renderer.

Continue with [how Sigil works](how-it-works.md) or the
[CLI and authoring guide](cli.md).
