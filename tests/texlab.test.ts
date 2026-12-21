// TexLab, as the worker runs it (texlab.ts): our build's WebAssembly
// (scripts/texlab.ts writes it), given a small paper, asked what the
// editor asks.

import { beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type * as lsp from "vscode-languageserver-protocol";
import { Server, WASM } from "../texlab";

const MAIN = String.raw`\documentclass{article}
\usepackage{amsthm}
\newtheorem{lemma}{Lemma}
\newcommand{\nat}{\mathbb{N}}
\begin{document}
\section{Intro}\label{sec:intro}
See Lemma~\ref{lem:chain} and \cite[p.~2]{leibniz, frege}. % a comment
\input{sections/two}
\section*{Close, with $x$ and \emph{emphasis}}
\begin{lemma}[Chains]\label{lem:chain}
$\nat$ is closed, unlike \ref{lem:none}.
\end{lemma}
\bibliography{refs}
\end{document}
`;
const NOTES = String.raw`% !TeX root = main.tex
Notes on Lemma~\ref{lem:chain}.
`;
const TWO = String.raw`\subsection{Two}
As in Section~\ref{sec:intro}, and \cref{lem:chain,sec:intro}.
`;
const BIB = `@book{leibniz,
  author = {Gottfried Wilhelm Leibniz},
  title = "Discourse on {M}etaphysics",
  year = 1686,
}
@article{frege, author = {Gottlob Frege}, title={Begriffsschrift}, year={1879}}
`;

const root = "file:///r/";
const files: Record<string, string> = {
  "paper/main.tex": MAIN,
  "paper/sections/two.tex": TWO,
  "paper/notes.tex": NOTES,
  "paper/refs.bib": BIB,
};
const uri = (path: string) => root + path;
let server: Server;

/** The position of the `n`th `needle` in a file, `offset` into it. */
function where(path: string, needle: string, offset = 0, n = 0) {
  const text = files[path] as string;
  let at = -1;
  for (let k = 0; k <= n; k++) at = text.indexOf(needle, at + 1);
  if (at < 0) throw new Error(`no ${needle} in ${path}`);
  const before = text.slice(0, at + offset).split("\n");
  return { line: before.length - 1, character: (before.at(-1) ?? "").length };
}

const at = (path: string, needle: string, offset = 0) => ({
  textDocument: { uri: uri(path) },
  position: where(path, needle, offset),
});

beforeAll(async () => {
  const wasm = await Bun.file(
    join(import.meta.dir, "..", WASM),
  ).arrayBuffer();
  server = await Server.start(wasm, {
    processId: null,
    rootUri: root,
    workspaceFolders: [{ uri: root, name: "r" }],
    capabilities: {
      textDocument: {
        documentSymbol: { hierarchicalDocumentSymbolSupport: true },
        hover: { contentFormat: ["markdown", "plaintext"] },
      },
    },
  });
  for (const [path, text] of Object.entries(files))
    server.notify("textDocument/didOpen", {
      textDocument: {
        uri: uri(path),
        languageId: path.endsWith(".bib") ? "bibtex" : "latex",
        version: 1,
        text,
      },
    });
});

describe("TexLab, in the browser's build", () => {
  test("offers what the worker passes on", () => {
    const c = server.capabilities;
    expect(c.documentSymbolProvider).toBeTruthy();
    expect(c.renameProvider).toEqual({ prepareProvider: true });
    expect(c.completionProvider?.triggerCharacters).toContain("\\");
    expect(
      (c.semanticTokensProvider as lsp.SemanticTokensOptions).legend
        .tokenTypes,
    ).toContain("heading");
  });

  test("the outline: sections, the lemma", () => {
    const symbols = server.request("textDocument/documentSymbol", {
      textDocument: { uri: uri("paper/main.tex") },
    }) as lsp.DocumentSymbol[];
    const names = (list: lsp.DocumentSymbol[]): string[] =>
      list.flatMap((s) => [s.name, ...names(s.children ?? [])]);
    expect(names(symbols)).toEqual(
      expect.arrayContaining([
        "Intro",
        "Close, with $x$ and \\emph{emphasis}",
      ]),
    );
    expect(names(symbols).some((n) => n.includes("Chains"))).toBe(true);
  });

  test("a reference, in another file, goes to its label", () => {
    const found = server.request(
      "textDocument/definition",
      at("paper/sections/two.tex", "sec:intro", 1),
    ) as lsp.Location[];
    expect(found.map((l) => l.uri)).toEqual([uri("paper/main.tex")]);
  });

  test("a label's references, across the files", () => {
    const found = server.request("textDocument/references", {
      ...at("paper/main.tex", "lem:chain}", 1),
      context: { includeDeclaration: false },
    }) as lsp.Location[];
    expect(found.map((l) => l.uri).sort()).toEqual([
      uri("paper/main.tex"),
      uri("paper/notes.tex"),
      uri("paper/sections/two.tex"),
    ]);
  });

  test("renaming a label renames its references", () => {
    const edit = server.request("textDocument/rename", {
      ...at("paper/main.tex", "sec:intro", 1),
      newName: "sec:start",
    }) as lsp.WorkspaceEdit;
    const changes = edit.changes ?? {};
    expect(changes[uri("paper/main.tex")]?.length).toBe(1);
    expect(changes[uri("paper/sections/two.tex")]?.length).toBe(2);
  });

  test("a file naming its document in a root comment is part of it", () => {
    const found = server.request(
      "textDocument/definition",
      at("paper/notes.tex", "lem:chain", 1),
    ) as lsp.Location[];
    expect(found.map((l) => l.uri)).toEqual([uri("paper/main.tex")]);
  });

  test("a citation's entry, on hover", () => {
    const hover = server.request(
      "textDocument/hover",
      at("paper/main.tex", "frege", 1),
    ) as lsp.Hover;
    expect(JSON.stringify(hover.contents)).toContain("Begriffsschrift");
  });

  test("completion: labels in \\ref, entries in \\cite, commands", () => {
    const labels = (
      server.request(
        "textDocument/completion",
        at("paper/main.tex", "lem:chain", 0),
      ) as lsp.CompletionList
    ).items.map((i) => i.label);
    expect(labels).toContain("lem:chain");
    const entries = (
      server.request(
        "textDocument/completion",
        at("paper/main.tex", "leibniz", 0),
      ) as lsp.CompletionList
    ).items.map((i) => i.label);
    expect(entries).toContain("leibniz");
    // Its entry, written out, when it's resolved.
    const item = (
      server.request(
        "textDocument/completion",
        at("paper/main.tex", "leibniz", 0),
      ) as lsp.CompletionList
    ).items.find((i) => i.label === "leibniz");
    const resolved = server.request(
      "completionItem/resolve",
      item,
    ) as lsp.CompletionItem;
    expect(JSON.stringify(resolved.documentation)).toContain(
      "Discourse on Metaphysics",
    );
    const commands = (
      server.request(
        "textDocument/completion",
        at("paper/main.tex", "\\nat$", 2),
      ) as lsp.CompletionList
    ).items.map((i) => i.label);
    expect(commands).toContain("nat");
  });

  test("what's wrong before TeX runs: a reference to no label", () => {
    const all = server.diagnostics();
    const main = all.find((p) => p.uri === uri("paper/main.tex"));
    expect(main?.diagnostics.map((d) => d.message)).toContain(
      "Undefined reference",
    );
    // Asked again: each file's, as it is now.
    expect(server.diagnostics()).toEqual(all);
  });

  test("the files a file reads are links", () => {
    const links = server.request("textDocument/documentLink", {
      textDocument: { uri: uri("paper/main.tex") },
    }) as lsp.DocumentLink[];
    expect(links.map((l) => l.target)).toEqual([
      uri("paper/sections/two.tex"),
      uri("paper/refs.bib"),
    ]);
  });

  test("highlighting, from the syntax tree", () => {
    const legend = (
      server.capabilities.semanticTokensProvider as lsp.SemanticTokensOptions
    ).legend.tokenTypes;
    const marked = (path: string) => {
      const { data } = server.request("textDocument/semanticTokens/full", {
        textDocument: { uri: uri(path) },
      }) as { data: number[] };
      const lines = (files[path] as string).split("\n");
      const out: Array<[string, string]> = [];
      let line = 0;
      let start = 0;
      for (let i = 0; i < data.length; i += 5) {
        const [dl, ds, length, type] = data.slice(i, i + 4) as number[];
        line += dl as number;
        start = dl ? (ds as number) : start + (ds as number);
        out.push([
          legend[type as number] as string,
          (lines[line] ?? "").slice(start, start + (length as number)),
        ]);
      }
      return out;
    };
    const tex = marked("paper/main.tex");
    expect(tex).toEqual(
      expect.arrayContaining([
        ["macro", "\\section"],
        ["heading", "Intro"],
        ["label", "sec:intro"],
        ["ref", "lem:chain"],
        ["ref", "frege"],
        ["comment", "% a comment"],
        ["keyword", "lemma"],
        ["delim", "$"],
        ["emph", "emphasis"],
        ["string", "sections/two"],
      ]),
    );
    // A group's closing brace isn't its text, even with a line break after.
    for (const [type, text] of tex)
      if (type === "heading" || type === "emph")
        expect([type, /.\}\s*$/.test(text)]).toEqual([type, false]);
    const bib = marked("paper/refs.bib");
    expect(bib).toEqual(
      expect.arrayContaining([
        ["keyword", "@book"],
        ["label", "leibniz"],
        ["macro", "author"],
        ["string", "{Gottfried Wilhelm Leibniz}"],
      ]),
    );
  });

  test("a .bib file, formatted", () => {
    const edits = server.request("textDocument/formatting", {
      textDocument: { uri: uri("paper/refs.bib") },
      options: { tabSize: 2, insertSpaces: true },
    }) as lsp.TextEdit[];
    expect(edits[0]?.newText).toContain(
      "@article{frege,\n  author = {Gottlob Frege},",
    );
  });

  test("a .tex file, formatted by tex-fmt", () => {
    const messy = String.raw`\begin{itemize}
\item One
     \item Two
\end{itemize}
`;
    server.notify("textDocument/didOpen", {
      textDocument: {
        uri: uri("paper/messy.tex"),
        languageId: "latex",
        version: 1,
        text: messy,
      },
    });
    const edits = server.request("textDocument/formatting", {
      textDocument: { uri: uri("paper/messy.tex") },
      options: { tabSize: 2, insertSpaces: true },
    }) as lsp.TextEdit[];
    expect(edits[0]?.newText).toBe(String.raw`\begin{itemize}
  \item One
  \item Two
\end{itemize}
`);
    // Over the whole text: its last line break too, not kept as well.
    expect(edits[0]?.range).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 4, character: 0 },
    });
  });

  test("files that aren't TeX's aren't read as LaTeX", () => {
    const readme = "See \\ref{nowhere}.\n\\section{Not a section}\n";
    server.notify("textDocument/didOpen", {
      textDocument: {
        uri: uri("paper/README.md"),
        languageId: "plaintext",
        version: 1,
        text: readme,
      },
    });
    const all = server.diagnostics();
    expect(all.map((p) => p.uri)).not.toContain(uri("paper/README.md"));
    const symbols = server.request("workspace/symbol", {
      query: "Not a section",
    }) as lsp.SymbolInformation[];
    expect(symbols.map((s) => s.location.uri)).not.toContain(
      uri("paper/README.md"),
    );
  });

  test("a file whose name a URI encodes is the one \\input names", () => {
    server.notify("textDocument/didOpen", {
      textDocument: {
        uri: uri("paper/amp.tex"),
        languageId: "latex",
        version: 1,
        text: "\\input{Q&A}\nSee \\ref{qa}.\n",
      },
    });
    server.notify("textDocument/didOpen", {
      textDocument: {
        uri: uri("paper/Q%26A.tex"),
        languageId: "latex",
        version: 1,
        text: "\\section{Q}\\label{qa}\n",
      },
    });
    const found = server.request("textDocument/definition", {
      textDocument: { uri: uri("paper/amp.tex") },
      position: { line: 1, character: 10 },
    }) as lsp.Location[];
    expect(found.length).toBe(1);
    const amp = server
      .diagnostics()
      .find((p) => p.uri === uri("paper/amp.tex"));
    expect(amp?.diagnostics ?? []).toEqual([]);
  });

  test("an edit is read, and a file gone is forgotten", () => {
    server.notify("textDocument/didChange", {
      textDocument: { uri: uri("paper/sections/two.tex"), version: 2 },
      contentChanges: [{ text: "\\subsection{Two}\\label{sec:two}\n" }],
    });
    const symbols = server.request("workspace/symbol", {
      query: "two",
    }) as lsp.SymbolInformation[];
    expect(symbols.map((s) => s.location.uri)).toContain(
      uri("paper/sections/two.tex"),
    );
    server.notify("workspace/didDeleteFiles", {
      files: [{ uri: uri("paper/sections/two.tex") }],
    });
    const after = server.request("workspace/symbol", {
      query: "two",
    }) as lsp.SymbolInformation[];
    expect(after).toEqual([]);
  });
});
