# LaTeX for Vienna

A [Vienna](https://grahamlk.me/Vienna/) plugin for writing about an
Aufbau project in LaTeX: documents compiled in the browser after edits
(XeTeX, BibTeX and xdvipdfmx, by [GlyphTeX](https://www.npmjs.com/package/glyphtex-engine),
a WebAssembly build of Tectonic), TeX's errors and warnings on the
files, a preview of the PDF that goes to the source line double-clicked
(SyncTeX), PDF export, and the editor's features for `.tex` and `.bib`
files: outline, labels and citations (go to, find, rename, complete),
highlighting. A file that names its document in a `% !TeX root` comment
is read as part of it.

## Using it

Name it in the repository's `vienna.toml`:

```toml
[plugins.latex]
url = "https://grahamlk.me/vienna-latex/"
```

Vienna asks before running it, saying what it downloads (the engine and
its TeX bundle: about 29 MB, kept in the browser), what it reaches
(TeXlyre's TeX Live 2026 server, for files the bundle lacks, each fetched
once and kept in Vienna's cache) and what it may do (keep that cache).

## Working on it

It's built on Vienna's plugin contract (`@aufbau/vienna-plugin`), which
isn't on npm, so it comes from the commit of Vienna `flake.lock` pins
(`nix flake update vienna` moves it).

```sh
nix develop          # Bun and the rest, as Vienna has them
bun install          # also checks out that Vienna into .vienna/ and
                     # copies its packages in (scripts/vienna.ts)
bun run validate     # types, unit tests, lint
bun run e2e          # its scenario, run by Vienna's runner in Chromium
                     # and Firefox (--site: against Vienna's built site)
nix build            # the plugin, as served: result/
bun run build        # the same, into dist/
```

To work on Vienna and the plugin together, name a checkout of Vienna:
`VIENNA=../Vienna bun install` (and `bun run e2e`); `.vienna` is then a
link to it. For Nix, `--override-input vienna git+file:///…/Vienna`
(its committed files).

When `bun.lock` changes, update `depsHash` in `flake.nix`; after a
dependency change, `bun scripts/notices.ts` (a test checks it's current).

## Licence

Apache 2.0 (`LICENSE`, `NOTICE`). The packages it bundles keep their own
licences, listed in `THIRD-PARTY-NOTICES.md`.
