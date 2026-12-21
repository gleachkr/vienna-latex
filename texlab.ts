// TexLab, LaTeX's language server, run inside the LaTeX plugin's worker:
// our build of it for the browser (texlab/), the WebAssembly pinned as a
// resource, the glue bundled. It answers the editor's requests about the
// .tex and .bib files: the outline, labels and citations (go to, find,
// rename, complete, hover), commands and environments to complete, with
// what the packages a file uses define, the files it reads (links),
// folding, names across the files, a .bib file formatted, highlighting;
// and it finds what's wrong in them before TeX runs (a reference to no
// label, a citation of no entry, a brace not closed).
//
// It's asked one message at a time, in LSP's JSON, and answers at once: it
// has no files of its own, so the worker gives it each file of the project
// it knows (every one Vienna opens, shown or not), and tells it when one
// goes. Compiling is the engine's (engine.ts), not TexLab's.

import type * as lsp from "vscode-languageserver-protocol";
import initTexLab, { TexLab } from "./texlab/texlab.js";

/** Where the WebAssembly is, in plugin.json's resources. */
export const WASM = "texlab/texlab_bg.wasm";

export class Server {
  private constructor(
    private readonly texlab: TexLab,
    /** What it answers, for `initialize`. */
    readonly capabilities: lsp.ServerCapabilities,
  ) {}

  /** TexLab, from its WebAssembly, with `initialize`'s params. */
  static async start(
    wasm: ArrayBuffer,
    initialize: lsp.InitializeParams,
  ): Promise<Server> {
    await initTexLab({ module_or_path: wasm });
    const texlab = new TexLab(JSON.stringify(initialize));
    const { capabilities } = JSON.parse(
      TexLab.initialized(),
    ) as lsp.InitializeResult;
    return new Server(texlab, capabilities);
  }

  notify(method: string, params: unknown): void {
    this.texlab.notify(method, JSON.stringify(params));
  }

  request(method: string, params: unknown): unknown {
    return JSON.parse(this.texlab.request(method, JSON.stringify(params)));
  }

  /** The diagnostics now, of each file (an empty list for one with none). */
  diagnostics(): lsp.PublishDiagnosticsParams[] {
    return JSON.parse(this.texlab.diagnostics());
  }
}
