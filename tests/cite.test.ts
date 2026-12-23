import { beforeAll, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import { CitedProject } from "@aufbau/vienna-project/cited";
import { translated } from "@aufbau/vienna-project/display";
import { TexEngine, unpackTarGz } from "glyphtex-engine";
import {
  bracedIn,
  citationProblems,
  citesProject,
  codeOf,
  commandsAt,
  completionsAt,
  STYLE,
  styleFor,
} from "../cite";
import { KNOWN_SYMBOLS, LATEX, latexText } from "../math";

const root = "file:///p/";
const project = new CitedProject(root, LATEX);
project.set(
  `${root}a.mm0`,
  [
    "delimiter $ ( ) $;",
    "provable sort wff;",
    "sort nat;",
    "term z: nat; prefix z: $0$ prec max;",
    "term s (a: nat): nat;",
    "term eq (a b: nat): wff; infixl eq: $=$ prec 50;",
    "axiom refl (a: nat): $ a = a $;",
    "axiom trans (a b c: nat): $ a = b $ > $ b = c $ > $ a = c $;",
    "--| 100% of {zero} & ∀ \\ꙮ.",
    "theorem refl_0: $ 0 = 0 $;",
    "theorem chain: $ 0 = s 0 $ > $ s 0 = s (s 0) $ > $ 0 = s (s 0) $;",
    "def two: nat = $ s (s 0) $;",
  ].join("\n"),
);
const proofs = [
  "chain",
  "-----",
  "l1: $ 0 = 0 $ by refl",
  "l2: $ s 0 = s 0 $ by refl",
  "l3: $ 0 = s 0 $ by trans [#1, l2]",
  "l10: $ 0 = s (s 0) $ by trans [l3, #2]",
].join("\n");
project.set(`${root}a.auf`, proofs);
project.set(
  `${root}b.mm0`,
  'import "a.mm0";\ntheorem refl_0: $ s 0 = s 0 $;',
);
// Shown as its theory displays it, in its letters.
project.set(
  `${root}l.mm0`,
  [
    "--| @syntax display drop-outer-parens",
    "--| @syntax metavariables $ 𝒜 ℬ $",
    "provable sort wff;",
    "term imp (a b: wff): wff; infixr imp: $→$ prec 25;",
    "theorem mp (a b: wff): $ a → b $ > $ a $ > $ b $;",
    `theorem long (a: wff): $ ${Array(60).fill("a").join(" → ")} $;`,
  ].join("\n"),
);
for (const file of ["a.mm0", "a.auf", "b.mm0", "l.mm0"])
  project.report(root + file, []);

const problems = (text: string) =>
  citationProblems(text, project.named(), (id) => project.labelsOf(id));

describe("statements as LaTeX math", () => {
  const notation = {
    tokens: new Set(["suc", "+", "=", "P", "⊢", "_"]),
    delimiters: "()",
  };
  const math = (text: string) => translated(text, notation, LATEX);

  test("symbols by their commands, names upright, variables italic", () => {
    expect(math("_ ⊢ suc a + b = suc (a + b)")).toBe(
      "\\vdash \\operatorname{\\textnormal{suc}} a + b = \\operatorname{\\textnormal{suc}} ( a + b )",
    );
    expect(math("P x y1 φ")).toBe("\\mathrm{P} x \\, {y}_{1} \\, \\varphi");
    expect(math("𝒜 -> ℬ != 𝓍")).toBe(
      "\\mathcal{A} \\rightarrow \\mathcal{B} \\neq \\mathsf{x}",
    );
  });

  test("LaTeX's own characters escaped; one with no command said", () => {
    expect(math("{ % }")).toBe("\\{ \\% \\}");
    expect(math("a_b")).toBe("\\mathord{\\textnormal{\\itshape a\\_b}}");
    expect(math("ꙮ")).toContain("\\viennachar{A66E}");
    expect(latexText("50% of $x_1$ \\ é ∀")).toBe(
      "50\\% of \\$x\\_1\\$ \\textbackslash{} é \\ensuremath{\\forall}",
    );
  });
});

describe("the package of the project's theorems", () => {
  test("has what the document says in braces, and no more", () => {
    const style = styleFor(project, [
      "\\newcommand\\T[1]{\\vthm{#1}} \\T{chain} \\vstep{chain}{l3} % {two}",
    ]);
    expect(style).toContain("\\vienna@theorem{a.mm0#chain}");
    expect(style).toContain("\\vienna@name{chain}{a.mm0#chain}");
    expect(style).toContain("\\vienna@line{chain}{l3}");
    expect(style).toContain("{vienna:a.mm0\\@percentchar 23chain/l3}");
    expect(style).not.toContain("vienna@line{chain}{l1}");
    expect(style).not.toContain("a.mm0#two");
    // A name of two theorems is neither's.
    const two = styleFor(project, ["\\vthm{refl_0} \\vthm{b.mm0#refl_0}"]);
    expect(two).not.toContain("\\vienna@name{refl_0}");
    expect(two).toContain("\\vienna@theorem{b.mm0#refl_0}");
    expect(two).not.toContain("a.mm0#refl_0");
  });

  test("is wanted where it's loaded", () => {
    expect(citesProject("\\usepackage{vienna}")).toBe(true);
    expect(citesProject("\\usepackage[x]{tikz, vienna}")).toBe(true);
    expect(citesProject("% \\usepackage{vienna}")).toBe(false);
    expect(citesProject("\\usepackage{vienna-old}")).toBe(false);
    expect(citesProject("vienna")).toBe(false);
  });

  test("comments and verbatim text aren't read", () => {
    const text = [
      "\\vthm{a} % \\vthm{b}",
      "50\\% \\vthm{c} \\verb|\\vthm{d}| \\vthm{e}",
      "\\begin{verbatim}",
      "\\vthm{f}",
      "\\end{verbatim}\\vthm{g}",
    ].join("\n");
    expect(codeOf(text).length).toBe(text.length);
    expect(bracedIn(text)).toEqual(["a", "c", "e", "g"]);
  });
});

describe("what's wrong with a citation", () => {
  test("no such theorem, line or layout, or more than one, at the name", () => {
    const text = [
      "\\vthm{chain} \\vtheorem[list]{chain} \\vstep[so]{chain}{l3}",
      "\\vthm{nope} \\vthm{refl_0} \\vstepshown{chain}{l9}",
      "\\vstep{a.mm0#refl_0}{l1} \\vtheorem[tree]{chain}",
      "\\vtheoremlayout{fancy} \\newcommand\\T[1]{\\vthm{#1}} \\vthm{\\x}",
    ].join("\n");
    const found = problems(text);
    expect(found.map((p) => p.message).sort()).toEqual([
      "The proof of chain has no line l9.",
      "There's no proof of a.mm0#refl_0 in the project.",
      "There's no theorem layout fancy: rule, list or inline.",
      "There's no theorem layout tree: rule, list or inline.",
      "There's no theorem nope in the project.",
      "refl_0 names 2 theorems: write one of a.mm0#refl_0, b.mm0#refl_0.",
    ]);
    const lines = text.split("\n");
    for (const [name, word] of [
      ["no line l9", "l9"],
      ["theorem nope", "nope"],
      ["layout tree", "tree"],
      ["layout fancy", "fancy"],
      ["no proof of", "l1"],
    ] as const) {
      const range = found.find((p) =>
        String(p.message).includes(name),
      )?.range;
      expect(
        lines[range?.start.line ?? -1]?.slice(
          range?.start.character,
          range?.end.character,
        ),
      ).toBe(word);
    }
  });

  test("many are placed in time", () => {
    const text = "\\vthm{nope} lorem ipsum {dolor} sit\n".repeat(20000);
    const started = performance.now();
    expect(problems(text).length).toBe(20000);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe("completing a citation", () => {
  const at = (before: string) => ({ line: 0, character: before.length });
  const labels = (before: string) =>
    completionsAt(project, before, at(before))?.map((i) => i.label) ?? null;

  test("names, a proof's labels in its order, layouts", () => {
    expect(labels("see \\vthm{ch")).toContain("chain");
    // A name had by two: each by its id.
    expect(labels("\\vtheorem[list]{")).toContain("b.mm0#refl_0");
    expect(labels("\\vstep[so far]{chain}{")).toEqual([
      "l1",
      "l2",
      "l3",
      "l10",
    ]);
    expect(labels("\\vtheorem[")).toEqual(["rule", "list", "inline"]);
    expect(labels("\\ref{")).toBeNull();
    expect(labels("\\vthm{chain} {")).toBeNull();
  });

  test("the package's commands, after a backslash", () => {
    const names = (before: string) =>
      commandsAt(before, at(before)).map((i) => i.label);
    expect(names("a \\vt")).toContain("vtheorem");
    expect(names("a vt")).toEqual([]);
    expect(names("a \\\\vt")).toEqual([]);
  });
});

// Compiled with the engine itself, the package's own copy of it.
describe("documents citing the project", () => {
  let bundle: Map<string, Uint8Array>;
  let wasm: Uint8Array;
  beforeAll(async () => {
    const at = resolve(
      import.meta.dir,
      "../node_modules/glyphtex-engine/wasm",
    );
    wasm = await Bun.file(`${at}/tectonic_wasm.wasm`).bytes();
    bundle = await unpackTarGz(
      await Bun.file(`${at}/tectonic-bundle.tar.gz`).bytes(),
    );
  }, 60_000);

  async function compiled(source: string) {
    const engine = await TexEngine.load(wasm);
    engine.addFiles(bundle);
    engine.addFile("main.tex", source);
    engine.addFile(STYLE, styleFor(project, [source]));
    const result = engine.compile({ entry: "main.tex" });
    const said = result.diagnostics.filter((d) => d.severity !== "info");
    return { status: result.status, said, log: engine.log() ?? "" };
  }

  test("compile without a word, each command in each place", async () => {
    const out = await compiled(String.raw`\documentclass{article}
\usepackage{vienna}
\usepackage[leqno]{amsmath}
\usepackage[final]{graphicx}
\usepackage{amsthm}
\usepackage{hyperref}
\newtheorem{thm}{Theorem}
\newcommand\T[1]{\vthm{#1}}
\begin{document}
\tableofcontents
\section{On \vthm{chain} by \vstep[so]{chain}{l3} and \vstep{chain}{l3}}
\begin{thm} \T{chain}, \vstep{chain}{l3} and \vthm{a.mm0#refl_0}. \end{thm}
\vtheorem{a.mm0#refl_0} \vtheorem[list]{chain} \vtheorem[inline]{chain}
\vtheorem{mp} \vtheorem{long} \vtheorem{two}
\begin{itemize} \item \vtheorem{chain} \end{itemize}
\vtheoremlayout{list} \vtheorem{two} \vtheorem[none]{chain}
\vstepshown{chain}{l10} \vstatusmarks{off}\vthm{chain}
\footnote{\vthm{nope_x} \vstep{chain}{l9}}
\end{document}`);
    expect(out.said).toEqual([]);
    expect(out.status).toBe("spotless");
    expect(out.log).not.toMatch(/Overfull|Missing character/);
  }, 60_000);

  test("every symbol known has its command there", async () => {
    const out = await compiled(
      `\\documentclass{article}\\usepackage{vienna}\\begin{document}\n${[
        ...KNOWN_SYMBOLS,
        ..."𝒜ℬ𝔹ℝ𝑥𝓍𝔄𝔞𝐱𝖠𝟙ꙮ⟿",
      ]
        .map((symbol) => `$${LATEX.symbol(symbol)}$ `)
        .join("\n")}\\end{document}`,
    );
    expect(out.said).toEqual([]);
    expect(out.log).not.toContain("Missing character");
  }, 60_000);
});
