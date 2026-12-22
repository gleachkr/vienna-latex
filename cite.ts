// Citing the project's theorems from LaTeX: the package `vienna`
// (vienna.sty), which the plugin gives the engine (it's no repository
// file), with the theorems and proof lines the document cites as they
// stand, as @aufbau/vienna-project's CitedProject reads them.
//
//   \usepackage{vienna}
//   \vtheorem{add_comm}       a block: kind, name (a link), its `--|` text,
//                             a mark for how it stands, the statement
//   \vthm{add_comm}           inline: the name, a link, and the mark
//   \vstep{add_comm}{l3}      inline: a line of its proof, by its label, a
//                             link to it, and the mark for how it stands;
//   \vstep[so far]{add_comm}{l3}  the same, those words instead
//   \vstepshown{add_comm}{l3} a block: the label and the formula
//   \vstatusmarks{off}        no marks from here (a final copy); {on}
//   \vtheoremlayout{list}     how theorems are laid out from here: rule
//                             (premises over a line over the conclusion,
//                             the default), list or inline;
//   \vtheorem[list]{add_comm} for one
//
// The names have a `v`: `\theorem` and `\thm` are environments' in many
// documents (`\newtheorem{thm}`). A theorem's name is its own, or
// `file.mm0#name` where names repeat. Statements are shown as their
// theories display them, in LaTeX's math (math.ts).

import {
  type CitedProject,
  type CitedStep,
  type CitedTheorem,
  idsOf,
  type Named,
} from "@aufbau/vienna-project/cited";
import type * as lsp from "vscode-languageserver-protocol";
import { latexText } from "./math";

/** The package's file, beside the document. */
export const STYLE = "vienna.sty";

const PACKAGE = String.raw`% vienna: the project's theorems, for LaTeX documents. Vienna's LaTeX
% plugin makes this file, with the theorems and proof lines the document
% cites as they stand; it isn't a file of the repository.
\NeedsTeXFormat{LaTeX2e}
\ProvidesPackage{vienna}[2026/12/22 The project's theorems]
% What it needs, once the document has loaded its own packages, with the
% options and fonts it wants.
\AddToHook{begindocument/before}{%
  \RequirePackage{amsmath}%
  \ifcsname blacksquare\endcsname\else\RequirePackage{amssymb}\fi
  \RequirePackage{graphics}}
\AtBeginDocument{%
  \ifcsname pdfstringdefDisableCommands\endcsname
    \pdfstringdefDisableCommands{%
      \def\vthm#1{#1}%
      \let\vstep\vienna@bookmark}%
  \fi}
\NewExpandableDocumentCommand\vienna@bookmark{omm}{\IfNoValueTF{#1}{#3}{#1}}

% A character there's no command for: as the font has it, else its code.
\DeclareRobustCommand\viennachar[1]{%
  \ifmmode\textnormal{\vienna@char{#1}}\else\vienna@char{#1}\fi}
\def\vienna@char#1{%
  \iffontchar\font"#1 \char"#1 \else{\ttfamily\scriptsize[U+#1]}\fi}

% The theorems and lines, each by its name: what \vienna@theorem and
% \vienna@line say below.
\def\vienna@key#1{vienna@@\detokenize{#1}}
\def\vienna@theorem#1#2{\@namedef{\vienna@key{#1}}{#2}}
\def\vienna@name#1#2{%
  \expandafter\let\csname\vienna@key{#1}\expandafter\endcsname
    \csname\vienna@key{#2}\endcsname}
\def\vienna@line#1#2#3{\@namedef{\vienna@key{#1}/\detokenize{#2}}{#3}}
\def\vienna@with#1#2#3{%
  \ifcsname#1\endcsname
    \expandafter\let\expandafter\vienna@data\csname#1\endcsname
    \expandafter#3\expandafter{\vienna@data}%
  \else\vienna@unknown{#2}\fi}
\def\vienna@unknown#1{\vienna@color{0.70 0.25 0.18}%
  \texttt{\detokenize{#1}?}\vienna@uncolor}

% Marks, links and colours by the engine's own means, so as to bring in no
% package a document may want otherwise.
\newif\ifvienna@marks \vienna@markstrue
\def\vienna@color#1{\special{color push rgb #1}}
\def\vienna@uncolor{\special{color pop}}
\def\vienna@link#1#2{%
  \leavevmode
  \special{pdf:bann<</Type/Annot/Subtype/Link/Border[0 0 0]/A<</S/URI/URI(#1)>>>>}%
  #2\special{pdf:eann}}
\def\vienna@proved{\vienna@dot{0.18 0.48 0.29}{B}}
\def\vienna@rests{\vienna@dot{0.18 0.48 0.29}{S}}
\def\vienna@open{\vienna@dot{0.63 0.48 0.08}{B}}
\def\vienna@failing{\vienna@dot{0.70 0.25 0.18}{B}}
\def\vienna@missing{\vienna@dot{0.55 0.55 0.55}{S}}
\def\vienna@unsaid{}
\def\vienna@dot#1#2{%
  \ifvienna@marks
    \nobreak\hskip0.3em\relax
    \hbox to 0.5em{\hss\raise0.34em\hbox to\z@{%
      \special{pdf:content 0.7 w #1 rg #1 RG
        2.2 0 m 2.2 1.21 1.21 2.2 0 2.2 c -1.21 2.2 -2.2 1.21 -2.2 0 c
        -2.2 -1.21 -1.21 -2.2 0 -2.2 c 1.21 -2.2 2.2 -1.21 2.2 0 c h #2}%
      \hss}\hss}%
  \fi}
\DeclareRobustCommand\vstatusmarks[1]{%
  \edef\vienna@asked{\detokenize{#1}}\edef\vienna@off{\detokenize{off}}%
  \ifx\vienna@asked\vienna@off\vienna@marksfalse\else\vienna@markstrue\fi}

% How theorems are laid out: each takes the premises (\vienna@p{…} each)
% and the conclusion, math.
\def\vienna@layout{rule}
% (One there's none of is let be: Vienna says so, on the document.)
\DeclareRobustCommand\vtheoremlayout[1]{%
  \ifcsname vienna@lay@#1\endcsname\edef\vienna@layout{#1}\fi}
\newbox\vienna@box
\newbox\vienna@item
\newdimen\vienna@width
\newdimen\vienna@row
\newtoks\vienna@rows
\def\vienna@math#1{$\m@th\displaystyle#1$}

% Scaled down to fit the width if it's wider, but no further than 60%,
% below which it couldn't be read: a wider one runs over, on the right.
\def\vienna@fit{%
  \ifdim\wd\vienna@box>\vienna@width
    \begingroup
      \dimen@=\vienna@width \dimen@ii=\wd\vienna@box
      \divide\dimen@ii by 1024 \divide\dimen@ by\dimen@ii
      \ifnum\dimen@<614 \dimen@=614sp \fi
      \dimen@=64\dimen@
      \edef\vienna@scale{\strip@pt\dimen@}%
      \scalebox{\vienna@scale}{\box\vienna@box}%
    \endgroup
  \else\box\vienna@box\fi}

% Premises over a line over the conclusion, as an inference rule: the
% premises in as many rows as the width needs.
\@namedef{vienna@lay@rule}#1#2{%
  \vienna@width\linewidth
  \vienna@rows{}\vienna@row\z@
  \def\vienna@p##1{%
    \setbox\vienna@item\hbox{\vienna@math{##1}}%
    \ifdim\vienna@row=\z@
      \vienna@row\wd\vienna@item
      \vienna@rows\expandafter{\the\vienna@rows\vienna@math{##1}}%
    \else
      \advance\vienna@row\wd\vienna@item \advance\vienna@row 2em
      \ifdim\vienna@row>\vienna@width
        \vienna@row\wd\vienna@item
        \vienna@rows\expandafter{\the\vienna@rows
          \cr\noalign{\vskip0.5em}\vienna@math{##1}}%
      \else
        \vienna@rows\expandafter{\the\vienna@rows
          \hskip2em\relax\vienna@math{##1}}%
      \fi
    \fi}%
  #1%
  \setbox\vienna@box\vbox{\offinterlineskip
    \expandafter\vienna@align\expandafter{\the\vienna@rows}{#2}}%
  \par\noindent\hbox to\linewidth{\hfil\vienna@fit\hss}\par}
\def\vienna@align#1#2{%
  \halign{\hfil##\hfil\cr
    \ifdim\vienna@row=\z@\else
      #1\cr\noalign{\vskip0.45em \hrule height0.4pt \vskip0.45em}%
    \fi
    \vienna@math{#2}\cr}}

% The premises numbered, then the conclusion.
\@namedef{vienna@lay@list}#1#2{%
  \ifx\relax#1\relax\else
    \par\noindent Given:
    \begin{enumerate}\def\vienna@p##1{\item\vienna@math{##1}}#1\end{enumerate}%
    \par\noindent Then:%
  \fi
  \vienna@centred{#2}}
\def\vienna@centred#1{%
  \vienna@width\linewidth
  \setbox\vienna@box\hbox{\vienna@math{#1}}%
  \par\noindent\hbox to\linewidth{\hfil\vienna@fit\hss}\par}

% The premises in a paragraph, then the conclusion after an arrow.
\@namedef{vienna@lay@inline}#1#2{%
  \par{\centering
    \let\vienna@comma\@empty
    \def\vienna@p##1{\vienna@comma\vienna@math{##1}\def\vienna@comma{, }}#1%
    \ifx\vienna@comma\@empty\else\ $\Longrightarrow$ \fi
    \vienna@math{#2}\par}}

% \vienna@theorem's: link, kind, name, status, description, premises,
% conclusion.
\DeclareRobustCommand\vtheorem[2][]{%
  \begingroup
  \if\relax\detokenize{#1}\relax\else\vtheoremlayout{#1}\fi
  \vienna@with{\vienna@key{#2}}{#2}\vienna@block
  \endgroup}
\def\vienna@block#1{\vienna@@block#1}
\def\vienna@@block#1#2#3#4#5#6#7{%
  \par\addvspace{\bigskipamount}\noindent
  \begin{minipage}[t]{\linewidth}\normalfont
    \textbf{#2} (\vienna@link{#1}{\texttt{#3}}).%
    \if\relax\detokenize{#5}\relax\else\ \emph{#5}\fi
    \csname vienna@#4\endcsname
    \par\vskip0.6em
    \csname vienna@lay@\vienna@layout\endcsname{#6}{#7}%
  \end{minipage}%
  \par\addvspace{\bigskipamount}}
\DeclareRobustCommand\vthm[1]{%
  \vienna@with{\vienna@key{#1}}{#1}\vienna@named}
\def\vienna@named#1{\vienna@@named#1}
\def\vienna@@named#1#2#3#4#5#6#7{%
  \vienna@link{#1}{\texttt{#3}}\csname vienna@#4\endcsname}

% \vienna@line's: link, label, status, formula.
\DeclareRobustCommand\vstep[3][]{%
  \def\vienna@words{#1}%
  \vienna@with{\vienna@key{#2}/\detokenize{#3}}{#2 #3}\vienna@step}
\def\vienna@step#1{\vienna@@step#1}
\def\vienna@@step#1#2#3#4{%
  \vienna@link{#1}{\ifx\vienna@words\@empty\texttt{#2}\else\vienna@words\fi}%
  \csname vienna@#3\endcsname}
\DeclareRobustCommand\vstepshown[2]{%
  \vienna@with{\vienna@key{#1}/\detokenize{#2}}{#1 #2}\vienna@shown}
\def\vienna@shown#1{\vienna@@shown#1}
\def\vienna@@shown#1#2#3#4{%
  \par\addvspace{\medskipamount}\begingroup
  \setbox\vienna@item\hbox{\normalfont
    \vienna@link{#1}{\texttt{#2}}\csname vienna@#3\endcsname\hskip1em}%
  \vienna@width\linewidth \advance\vienna@width-\wd\vienna@item
  \setbox\vienna@box\hbox{\vienna@math{#4}}%
  \noindent\hbox to\linewidth{\copy\vienna@item
    \hbox to\vienna@width{\hfil\vienna@fit\hss}}%
  \endgroup\par\addvspace{\medskipamount}}
`;

/** A name \vtheorem can be given: none with a comment or a brace in it. */
const citable = (name: string) => !/[%{}\\\s]/.test(name);

/** What a link's URI is as a PDF string, in a \special. */
const pdfString = (link: string) =>
  link
    .replace(/[()\\]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)
    .replace(/%/g, "\\@percentchar ");

const theoremBody = (t: CitedTheorem) =>
  [
    pdfString(t.link),
    t.kind,
    latexText(t.name),
    t.status ?? "unsaid",
    latexText(t.doc ?? ""),
    t.premises.map((p) => `\\vienna@p{${p}}`).join(""),
    t.conclusion ?? "",
  ]
    .map((part) => `{${part}}`)
    .join("%\n  ");

const lineBody = (s: CitedStep) =>
  [pdfString(s.link), latexText(s.label), s.status ?? "unsaid", s.formula]
    .map((part) => `{${part}}`)
    .join("%\n  ");

/**
 * vienna.sty, with what `texts` may cite: the theorems and lines whose names
 * and labels they have in braces. (Any braces, not the commands' alone: a
 * document may have `\newcommand\T[1]{\vthm{#1}}`, and `\T{chain}`.)
 */
export function styleFor(
  project: CitedProject,
  texts: Iterable<string>,
): string {
  const said = new Set<string>();
  for (const text of texts) for (const one of bracedIn(text)) said.add(one);
  const named = project.named();
  const out = [PACKAGE];
  const written = new Set<string>();
  const write = (id: string) => {
    if (written.has(id) || !citable(id)) return;
    written.add(id);
    const theorem = project.theorem(id);
    if (theorem)
      out.push(`\\vienna@theorem{${id}}{%\n  ${theoremBody(theorem)}}`);
  };
  const steps = project.steps(said);
  for (const name of [...said].sort()) {
    if (!citable(name)) continue;
    const [id, another] = idsOf(named, name);
    if (id === undefined || another !== undefined) continue;
    write(id);
    if (name !== id && citable(id)) out.push(`\\vienna@name{${name}}{${id}}`);
    for (const step of Object.values(steps[id] ?? {}))
      if (citable(step.label))
        out.push(
          `\\vienna@line{${name}}{${step.label}}{%\n  ${lineBody(step)}}`,
        );
  }
  return `${out.join("\n")}\n\\endinput\n`;
}

const spaces = (text: string) => text.replace(/[^\n]/g, " ");

/**
 * A .tex file's text with what TeX doesn't read as commands blanked, in
 * place: comments, and verbatim text.
 */
export function codeOf(text: string): string {
  return text.replace(
    /\\begin\{(verbatim\*?|lstlisting|minted|comment)\}[\s\S]*?(?:\\end\{\1\}|$)|\\(?:verb\*?|lstinline)([^\sA-Za-z*{[])[^\n]*?(?:\2|(?=\n)|$)|\\[\s\S]|%[^\n]*/g,
    (m) => (/^(?:%|\\begin|\\verb|\\lstinline)/.test(m) ? spaces(m) : m),
  );
}

/** What stands in braces in a file: what may name a theorem or a line. */
export function bracedIn(text: string): string[] {
  return [...codeOf(text).matchAll(/\{([^{}\n\\]*)(?=\})/g)].map((m) =>
    (m[1] as string).trim(),
  );
}

const LOADS =
  /\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{[^{}]*?(?<![\w-])vienna(?![\w-])[^{}]*\}/;

/** Whether a file loads the package. */
export const citesProject = (text: string) =>
  text.includes("vienna") && LOADS.test(codeOf(text));

const OPTION = String.raw`(?:\[((?:[^[\]{}]|\{[^{}]*\})*)\]\s*)?`;
const CITATION = new RegExp(
  String.raw`\\(vtheorem|vthm|vstepshown|vstep)\s*${OPTION}\{([^{}\n]*)\}(?:\s*\{([^{}\n]*)\})?`,
  "g",
);
const SET_LAYOUT = /\\vtheoremlayout\s*\{([^{}\n]*)\}/g;
export const LAYOUTS = ["rule", "list", "inline"];

/** Where each line of a text starts. */
function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1))
    starts.push(i + 1);
  return starts;
}

function positionAt(starts: readonly number[], at: number): lsp.Position {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if ((starts[middle] as number) <= at) low = middle;
    else high = middle - 1;
  }
  return { line: low, character: at - (starts[low] as number) };
}

/**
 * Problems with what a .tex file cites: no such theorem, or more than one,
 * at the name; lines their proofs have none of (`labels`: those a theorem's
 * proof has, by its id, null without a proof); and layouts there are none
 * of. A macro's argument (`\vthm{#1}`) is let be.
 */
export function citationProblems(
  text: string,
  named: Named<unknown>,
  labels: (id: string) => ReadonlySet<string> | null,
): lsp.Diagnostic[] {
  const out: lsp.Diagnostic[] = [];
  let starts: number[] | undefined;
  const say = (from: number, length: number, message: string) => {
    starts ??= lineStarts(text);
    out.push({
      range: {
        start: positionAt(starts, from),
        end: positionAt(starts, from + length),
      },
      severity: 1,
      source: "LaTeX",
      message,
    });
  };
  const layout = (written: string, from: number) => {
    const name = written.trim();
    if (!name || /[#\\]/.test(name) || LAYOUTS.includes(name)) return;
    say(
      from,
      written.length,
      `There's no theorem layout ${name}: rule, list or inline.`,
    );
  };
  const code = codeOf(text);
  for (const m of code.matchAll(SET_LAYOUT))
    layout(
      m[1] as string,
      m.index + m[0].length - (m[1] as string).length - 1,
    );
  for (const m of code.matchAll(CITATION)) {
    const [whole, command, option, name, label] = m as unknown as [
      string,
      string,
      string | undefined,
      string,
      string | undefined,
    ];
    if (command === "vtheorem" && option)
      layout(option, m.index + whole.indexOf("[") + 1);
    // `#1`, `##1`: a macro's argument.
    if (!name || /\\|#+\d/.test(name)) continue;
    const start =
      m.index +
      whole.indexOf(`{${name}`, option ? whole.indexOf("]") : 0) +
      1;
    const ids = idsOf(named, name.trim());
    const [id] = ids;
    if (id === undefined || ids.length > 1) {
      say(
        start,
        name.length,
        ids.length
          ? `${name} names ${ids.length} theorems: write one of ${ids.join(", ")}.`
          : `There's no theorem ${name} in the project.`,
      );
      continue;
    }
    if (!command.startsWith("vstep") || !label || /\\|#+\d/.test(label))
      continue;
    const known = labels(id);
    if (known?.has(label.trim())) continue;
    say(
      m.index + whole.length - label.length - 1,
      label.length,
      known
        ? `The proof of ${name} has no line ${label}.`
        : `There's no proof of ${name} in the project.`,
    );
  }
  return out;
}

const CITING =
  /\\(?:vtheorem|vthm|vstepshown|vstep)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)$/;
const CITING_STEP =
  /\\vstep(?:shown)?\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}\s*\{([^{}]*)$/;
const LAYING = /\\(?:vtheoremlayout\s*\{|vtheorem\s*\[)([^{}[\]]*)$/;
const SWITCHING = /\\vstatusmarks\s*\{([^{}]*)$/;
const COMMAND = /(?:^|[^\\])(?:\\\\)*\\([a-z]*)$/;

/** The package's commands: what each is, and what's written after it. */
const COMMANDS: Array<[string, string]> = [
  ["vtheorem", "A theorem of the project, stated"],
  ["vthm", "A theorem of the project, named in the text"],
  ["vstep", "A line of a theorem's proof, named in the text"],
  ["vstepshown", "A line of a theorem's proof, shown"],
  ["vtheoremlayout", "How theorems are laid out from here"],
  ["vstatusmarks", "Whether theorems are marked with how they stand"],
];

/**
 * Completions where a citation is written: a theorem's name, a line's
 * label, a layout; null elsewhere. `before`: the line up to the caret.
 */
export function completionsAt(
  project: CitedProject,
  before: string,
  position: lsp.Position,
): lsp.CompletionItem[] | null {
  const edit = (typed: string) => (newText: string) => ({
    range: {
      start: {
        line: position.line,
        character: position.character - typed.length,
      },
      end: position,
    },
    newText,
  });
  const among = (typed: string, words: readonly string[], detail: string) =>
    words.map((label) => ({
      label,
      kind: 12 as const,
      detail,
      textEdit: edit(typed)(label),
    }));
  const laying = LAYING.exec(before)?.[1];
  if (laying !== undefined) return among(laying, LAYOUTS, "layout");
  const switching = SWITCHING.exec(before)?.[1];
  if (switching !== undefined)
    return among(switching, ["on", "off"], "marks");
  const stepping = CITING_STEP.exec(before);
  if (stepping)
    return project.labelItems(
      (stepping[1] as string).trim(),
      edit(stepping[2] as string),
    );
  const citing = CITING.exec(before)?.[1];
  return citing === undefined ? null : project.nameItems(edit(citing));
}

/** The package's commands, where a command's name is being typed. */
export function commandsAt(
  before: string,
  position: lsp.Position,
): lsp.CompletionItem[] {
  const typed = COMMAND.exec(before)?.[1];
  if (typed === undefined) return [];
  return COMMANDS.map(([name, detail]) => ({
    label: name,
    kind: 3 as const,
    detail,
    textEdit: {
      range: {
        start: {
          line: position.line,
          character: position.character - typed.length,
        },
        end: position,
      },
      newText: name,
    },
  }));
}
