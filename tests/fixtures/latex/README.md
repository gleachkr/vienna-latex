# LaTeX fixture

A paper in LaTeX beside a small theory, for the LaTeX plugin's e2e
scenarios: a document in a folder of its own, a section it inputs, macros
from a folder beside it (`shared/`, read by `..`), a figure, a
bibliography, the theory's theorem and lines of its proof cited (the
package `vienna`, the plugin's), and notes input by nothing that name the paper as their
document in a `% !TeX root` comment. Only packages the engine's bundle
has, so the scenarios need no network. tests/e2e/suite.ts adds the plugin,
built, with its pinned resources served from here, and the vienna.toml
naming it.
