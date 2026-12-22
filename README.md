# LaTeX for Vienna

A [Vienna](https://grahamlk.me/Vienna/) plugin for writing about an
Aufbau project in LaTeX: documents compiled in the browser after edits
(XeTeX, BibTeX and xdvipdfmx, by [GlyphTeX](https://www.npmjs.com/package/glyphtex-engine),
a WebAssembly build of Tectonic), TeX's errors and warnings on the
files, a preview of the PDF that goes to the source line double-clicked
(SyncTeX), PDF export, and the editor's features for `.tex` and `.bib`
files, which are [TexLab](https://github.com/latex-lsp/texlab)'s, built
for the browser (`texlab/`): outline, labels and citations (go to, find,
rename, complete, hover), commands and environments to complete (with
those of the packages a file uses), links to the files it reads,
folding, names across the files, formatting (`.tex` by
[tex-fmt](https://github.com/WGUNDERWOOD/tex-fmt), compiled in), highlighting,
and what's wrong before TeX runs (a reference to no label, a citation of
no entry). A file that names its document in a `% !TeX root` comment is
read as part of it.

## Using it

Name it in the repository's `vienna.toml`:

```toml
[plugins.latex]
url = "https://grahamlk.me/vienna-latex/"
```

Vienna asks before running it, saying what it downloads (the engine and
its TeX bundle, and TexLab: about 40 MB, kept in the browser), what it
reaches
(TeXlyre's TeX Live 2026 server, for files the bundle lacks, each fetched
once and kept in Vienna's cache) and what it may do (keep that cache).

## Citing the project

A document that loads the package `vienna` can cite the project's
theorems, and the lines of their proofs, as they stand. The plugin makes
the package; it isn't a file of the repository.

```latex
\usepackage{vienna}

\vtheorem{add_comm}        % stated: its name, comment and statement
\vthm{add_comm}            % named in the text
\vstep{add_comm}{l3}       % a line of its proof, by its label
\vstep[so far]{add_comm}{l3}    % the same, in those words
\vstepshown{add_comm}{l3}  % the line's label and formula
\vtheoremlayout{list}      % from here: rule (the default), list, inline
\vtheorem[inline]{add_comm}     % for one
\vstatusmarks{off}         % no marks from here (a final copy)
```

(With a `v`, since `\theorem` and `\thm` are often `\newtheorem`'s.) Each
is a link, which a click in the preview follows, and has a mark for how
it stands: green if proved, only outlined if it rests on something that
isn't, amber if open, red if failing, grey and
outlined if there's no proof. A name that repeats is written with its
file: `\vthm{nat.mm0#add_comm}`. Names, labels and layouts complete, and
ones there are none of are errors in the editor.

Statements are shown as their theories display them. A symbol LaTeX has no
command for is taken from the text font, and if that hasn't it, shown as
its code (`[U+A66E]`).

To compile elsewhere, the document needs a `vienna.sty` there; the plugin
doesn't export its own yet.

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
bun scripts/texlab.ts  # TexLab's build (nix build .#texlab) into
                       # texlab/: its glue and notices, plugin.json's pin
```

TexLab is its release `flake.nix` pins, with `texlab/web.patch` (see
`texlab/default.nix`); its WebAssembly isn't committed, but pinned by its
hash, and written by `bun scripts/texlab.ts`, which CI runs with
`--check`. To change the patch, apply it to a checkout of the release,
change that, and write the patch again (`git diff`).

To work on Vienna and the plugin together, name a checkout of Vienna:
`VIENNA=../Vienna bun install` (and `bun run e2e`); `.vienna` is then a
link to it. For Nix, `--override-input vienna git+file:///…/Vienna`
(its committed files).

When `bun.lock` changes, update `depsHash` in `flake.nix`; after a
dependency change, `bun scripts/notices.ts` (a test checks it's current).

## Licence

GPL-3.0 (`LICENSE`, `NOTICE`), as TexLab is, which it compiles in. The
packages it bundles keep their own licences, listed in
`THIRD-PARTY-NOTICES.md`. The site serves `SOURCE` beside them: the
commit it was built from, its source (the deploy writes it).
