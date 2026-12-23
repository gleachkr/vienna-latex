// The LaTeX plugin's worker: a language server for .tex files that compiles
// each document (a .tex file with a \documentclass, project.ts) after
// edits, reports TeX's errors and warnings on the files, and draws the one
// reaching the caret's file in the Preview view. The editor's requests are
// TexLab's (texlab.ts), which reads the files as they're typed: outline,
// labels, citations, completion, highlighting, and what's wrong before TeX
// runs, reported with TeX's own.
//
// A document that loads the package `vienna` is given it (cite.ts), with
// the project's theorems and the lines of their proofs it cites, as they
// stand by Aufbau's reports, which Vienna passes on; it's compiled again
// when they change. A citation clicked in the preview is shown in the
// editor.
//
// The engine is GlyphTeX (glyphtex-engine): Tectonic, so XeTeX, xdvipdfmx
// and BibTeX, compiled to WebAssembly, with its TeX bundle and package
// sets pinned in plugin.json. A file the engine misses is looked for, in
// turn: in a package set; among the project's files (an image, say, read
// from Vienna, `vienna/readFile`); in Vienna's cache for this plugin
// (`vienna/cache/get`); and else at TeXlyre's TeX Live 2026 server, one
// file at a time, kept in that cache (found or not), so it's fetched once.
// Then the document is compiled again. The engine runs in a worker of its
// own (engine.ts), so the features answer while it works, and a compile
// that seems never to end (a macro calling itself) is stopped: by ending
// that worker, after a while, or sooner when an edit comes.

import type { WorkerVienna } from "@aufbau/vienna-plugin";
import { CitedProject } from "@aufbau/vienna-project/cited";
import type * as lsp from "vscode-languageserver-protocol";
import {
  citationProblems,
  citesProject,
  commandsAt,
  completionsAt,
  STYLE,
  styleFor,
} from "./cite";
import type { Compiled, EngineReply, EngineRequest } from "./engine";
import engineSource from "./engine.ts?worker";
import { LATEX } from "./math";
import type { FromView, ToView } from "./messages";
import {
  diagnosticsOf,
  documentFor,
  documentsOf,
  engineName,
  folderOf,
  isTex,
  isTexInput,
  neededOf,
  pathOf,
  projectPath,
  rangeIn,
  rootProblem,
  rootsOf,
  type TexDiagnostic,
  uriOf,
  wantedOf,
} from "./project";
import {
  parseSynctex,
  placeOf,
  type Synctex,
  sourceAt,
  tagsFromLog,
} from "./synctex";
import { Server, WASM } from "./texlab";

declare const vienna: WorkerVienna;

const port = self as unknown as {
  postMessage(message: string): void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};

const send = (message: object) =>
  port.postMessage(JSON.stringify({ jsonrpc: "2.0", ...message }));

/** Where files the engine doesn't have are fetched, by name. */
const TEXLIVE = "https://texlive2026.texlyre.org/26/";
/** The cache's keys for them: the server's TeX Live, and the name. */
const cacheKey = (name: string) => `texlive2026/${name}`;
/** Fetch-and-compile rounds for one compile, at most. */
const ROUNDS = 8;
/**
 * A compile stopped, in ms: after LIMIT, or four times as long as the
 * document's took before; and when an edit comes, after INTERRUPT, or
 * twice as long as it took. Not knowing how long it takes, after UNKNOWN.
 * A document only slow isn't one that never ends: stopped, it's tried
 * again once, at once, with four times as long (at most LONGEST); once it
 * compiles, how long it took sets the limit.
 */
const LIMIT = 20_000;
const INTERRUPT = 3_000;
const UNKNOWN = 30_000;
const LONGEST = 300_000;

let root = "file:///";
/** The text files, by project path. */
const files = new Map<string, { text: string; version: number }>();
/** The project's theorems and proofs, for citing (set up at `initialize`). */
let project = new CitedProject(root, LATEX);
/** They changed since what the documents cite was last checked. */
let theoriesChanged = false;
/** Each document's vienna.sty, as last given the engine; none if unused. */
const styles = new Map<string, string>();
/** Changed since last compiled. */
const dirty = new Set<string>();
/**
 * What each document's last compile said, by file; and the versions of
 * the files it compiled, which the diagnostics are about.
 */
const reports = new Map<
  string,
  { files: Map<string, lsp.Diagnostic[]>; versions: Map<string, number> }
>();
/** Each document's last PDF. */
const pdfs = new Map<string, Uint8Array>();
/** Documents that don't compile as they are now. */
const failing = new Set<string>();
/** Files given diagnostics, to clear when they have none. */
const marked = new Set<string>();
const views = new Set<string>();
let caret: string | null = null;
/** The .tex file last edited: what "Export PDF" exports, failing a caret. */
let edited: string | null = null;
const EXPORT_PDF = "Export PDF";
/** What the view shows. */
let shown: { document: string; pdf?: Uint8Array; stale: boolean } | null =
  null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** The engine's worker (engine.ts), as this one keeps track of it. */
interface Engine {
  worker: Worker;
  calls: Map<
    number,
    { resolve: (result: unknown) => void; reject: (error: unknown) => void }
  >;
  next: number;
  /** The project's files given to it, by its name for them. */
  given: Map<string, string | Uint8Array>;
  /** The names of the files it has from the bundle, packs and TeX Live. */
  names: Set<string>;
  /** Why it was ended, once it is. */
  ended: Error | null;
}

/** The engine's own failure; `poisoned` if it's no use now. */
class EngineFailure extends Error {
  constructor(
    message: string,
    readonly poisoned: boolean,
  ) {
    super(message);
  }
}

/** An engine ended here: replaced, or its compile stopped. */
class Stopped extends Error {}
/** A compile stopped for taking too long. */
class TimedOut extends Stopped {}
/** A compile stopped for an edit: compiled again, as edited. */
class Interrupted extends Stopped {}

let engine: Promise<Engine> | null = null;
/**
 * Engines not started yet, held here: else only their workers' own
 * callbacks refer to them, and Firefox may collect the lot, unanswered.
 */
const starting = new Set<Engine>();
let failure: string | null = null;
/** Package sets installed besides the default ones: a new engine has them. */
const packs = new Set<string>();
/** The longest pass of each document's last compile, in ms. */
const took = new Map<string, number>();
/** The compile under way: to stop, if it seems it won't end. */
let compiling: { engine: Engine; document: string; since: number } | null =
  null;

/** Files from TeX Live, by name: their bytes, or null where there's none. */
const remote = new Map<string, Uint8Array | null>();
/** The project's other files (not text), by path: bytes, or null. */
const binaries = new Map<string, Uint8Array | null>();
/** The project's files of any type, by path, as last listed. */
let listing = new Set<string>();

let nextId = 1;
const waiting = new Map<
  string,
  { resolve: (result: unknown) => void; reject: (error: unknown) => void }
>();

function request(method: string, params: unknown): Promise<unknown> {
  const id = `latex-${nextId++}`;
  send({ id, method, params });
  return new Promise((resolve, reject) =>
    waiting.set(id, { resolve, reject }),
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const fromBase64 = (base64: string) =>
  Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** The pinned resources, by file name (`pack-boxes.tar.gz`). */
let pinned: Promise<Map<string, Uint8Array>> | null = null;
let engineUrl: string | null = null;

function call<T>(engine: Engine, request: EngineRequest): Promise<T> {
  if (engine.ended) return Promise.reject(engine.ended);
  const id = engine.next++;
  engine.worker.postMessage({ id, ...request });
  return new Promise((resolve, reject) =>
    engine.calls.set(id, {
      resolve: resolve as (result: unknown) => void,
      reject,
    }),
  );
}

/** End an engine's worker: what was asked of it fails with `why`. */
function end(engine: Engine, why: Error): void {
  if (engine.ended) return;
  engine.ended = why;
  engine.worker.terminate();
  for (const { reject } of engine.calls.values()) reject(why);
  engine.calls.clear();
}

async function start(): Promise<Engine> {
  pinned ??= vienna.resources().then(
    (all) =>
      new Map(
        [...all]
          // TexLab's is the worker's, not the engine's.
          .filter(([url]) => url !== WASM)
          .map(([url, bytes]) => [
            url.split("/").pop() ?? url,
            new Uint8Array(bytes),
          ]),
      ),
  );
  const resources = await pinned;
  engineUrl ??= URL.createObjectURL(
    new Blob([engineSource], { type: "text/javascript" }),
  );
  const started: Engine = {
    worker: new Worker(engineUrl),
    calls: new Map(),
    next: 1,
    given: new Map(),
    names: new Set(),
    ended: null,
  };
  starting.add(started);
  started.worker.onmessage = (event: MessageEvent<EngineReply>) => {
    const reply = event.data;
    const then = started.calls.get(reply.id);
    started.calls.delete(reply.id);
    if ("error" in reply)
      then?.reject(new EngineFailure(reply.error, reply.poisoned));
    else then?.resolve(reply.result);
  };
  started.worker.onerror = (event) => {
    event.preventDefault();
    end(started, new EngineFailure(event.message || "LaTeX failed.", true));
  };
  try {
    const { names } = await call<{ names: string[] }>(started, {
      op: "start",
      resources,
      packs: [...packs],
      remote: [...remote].flatMap(([name, bytes]) =>
        bytes ? [[name, bytes] as [string, Uint8Array]] : [],
      ),
    });
    started.names = new Set(names);
    return started;
  } catch (error) {
    end(started, error instanceof Error ? error : new Error(String(error)));
    throw error;
  } finally {
    starting.delete(started);
  }
}

/** A fresh engine, in place of one that's no use. */
function renew(): Promise<Engine> {
  drop();
  engine = start();
  return engine;
}

/** No engine: a fresh one when one's next wanted. */
function drop(): void {
  void engine?.then(
    (old) => end(old, new Stopped("Replaced.")),
    () => {},
  );
  engine = null;
}

/** A file from TeX Live, from the cache or else the server; null if none. */
async function fromTexLive(name: string): Promise<Uint8Array | null> {
  const known = remote.get(name);
  if (known !== undefined) return known;
  let bytes: Uint8Array | null = null;
  const kept = (await request("vienna/cache/get", {
    key: cacheKey(name),
  }).catch(() => null)) as { base64: string } | null;
  if (kept) {
    // An empty entry: looked for before, and not there.
    const got = fromBase64(kept.base64);
    bytes = got.length ? got : null;
  } else {
    try {
      const response = await fetch(TEXLIVE + encodeURIComponent(name));
      if (response.ok) bytes = new Uint8Array(await response.arrayBuffer());
      // Not there is kept too; a server that's down isn't.
      if (response.ok || response.status === 404)
        void request("vienna/cache/put", {
          key: cacheKey(name),
          base64: bytes ? toBase64(bytes) : "",
        }).catch(() => {});
      else return null;
    } catch {
      // Offline, say: missed this time, asked again next time.
      return null;
    }
  }
  remote.set(name, bytes);
  return bytes;
}

/** A project file that isn't text, read from Vienna; null if there's none. */
async function fromProject(path: string): Promise<Uint8Array | null> {
  const known = binaries.get(path);
  if (known !== undefined) return known;
  let bytes: Uint8Array | null = null;
  try {
    const answer = (await request("vienna/readFile", {
      uri: uriOf(path, root),
    })) as { base64: string } | null;
    bytes = answer ? fromBase64(answer.base64) : null;
  } catch {
    // One Vienna won't give (too large): as if there were none.
  }
  binaries.set(path, bytes);
  return bytes;
}

async function list(): Promise<void> {
  try {
    const uris = (await request("vienna/listFiles", {})) as string[];
    listing = new Set(
      uris.flatMap((uri) => {
        const path = pathOf(uri, root);
        return path === null ? [] : [path];
      }),
    );
    // Files gone: not given to the engine as they were.
    for (const path of binaries.keys())
      if (!listing.has(path)) binaries.delete(path);
  } catch {
    // Kept as it was.
  }
}

/** A time in words: `30 s`, `5 min`. */
const duration = (ms: number) =>
  ms < 120_000
    ? `${Math.round(ms / 1000)} s`
    : `${Math.round(ms / 60_000)} min`;

/** Give the engine the project's files, named against `document`'s folder. */
async function giveFiles(engine: Engine, document: string): Promise<void> {
  const wanted = new Map<string, string | Uint8Array>();
  for (const [path, file] of files)
    wanted.set(engineName(document, path), file.text);
  // The package citing the project; a file of that name is the project's.
  const style = styles.get(document);
  if (style !== undefined && !wanted.has(STYLE)) wanted.set(STYLE, style);
  for (const [path, bytes] of binaries) {
    const name = engineName(document, path);
    if (bytes && !wanted.has(name)) wanted.set(name, bytes);
  }
  const remove: string[] = [];
  const add: Array<[string, string | Uint8Array]> = [];
  for (const name of engine.given.keys())
    if (!wanted.has(name)) {
      remove.push(name);
      engine.given.delete(name);
    }
  for (const [name, contents] of wanted)
    if (engine.given.get(name) !== contents) {
      add.push([name, contents]);
      engine.given.set(name, contents);
    }
  if (add.length || remove.length)
    await call(engine, { op: "files", add, remove });
}

/**
 * Find what a compile missed, in turn: in a package set, among the
 * project's files, and in TeX Live, for what it said it needed. True if
 * anything new was found, so compiling again may get further.
 */
async function supply(
  engine: Engine,
  document: string,
  result: Compiled,
): Promise<boolean> {
  const installed = await call<{ packs: string[]; names: string[] }>(engine, {
    op: "missing",
    files: result.missingFiles,
  });
  for (const id of installed.packs) packs.add(id);
  for (const name of installed.names) engine.names.add(name);
  if (installed.packs.length) return true;
  let found = false;
  const ours = wantedOf(result.missingFiles).flatMap((name) => {
    const path = projectPath(document, name);
    return path !== null &&
      listing.has(path) &&
      !files.has(path) &&
      !binaries.has(path)
      ? [path]
      : [];
  });
  if (ours.length) {
    for (const bytes of await Promise.all(ours.map(fromProject)))
      if (bytes) found = true;
    await giveFiles(engine, document);
    if (found) return true;
  }
  // TeX Live's files are named without folders; each is asked for once.
  const theirs = neededOf(result.diagnostics, result.log, (file) => {
    const path = projectPath(document, file);
    return path !== null && files.has(path);
  }).filter((name) => !name.includes("/") && !remote.has(name));
  const fetched = await Promise.all(theirs.map(fromTexLive));
  for (const [i, name] of theirs.entries()) {
    const bytes = fetched[i];
    if (!bytes) continue;
    await call(engine, { op: "remote", name, bytes });
    engine.names.add(name);
    found = true;
  }
  return found;
}

/** Each document's SyncTeX, from its last good compile, and its tags' files. */
const syncs = new Map<
  string,
  {
    sync: Synctex;
    files: Map<number, string>;
    tags: Map<string, Set<number>>;
  }
>();

/** Read the compile's SyncTeX, its tags named as project paths (synctex.ts). */
function readSynctex(
  engine: Engine,
  document: string,
  entry: string,
  result: Compiled,
): void {
  if (!result.synctex) {
    syncs.delete(document);
    return;
  }
  const sync = parseSynctex(result.synctex);
  const job = entry.replace(/\.tex$/, "");
  const outputs = new Set(result.outputs);
  const known = (name: string) =>
    engine.names.has(name) ||
    engine.given.has(name) ||
    outputs.has(name) ||
    name.startsWith(`${job}.`);
  const names =
    tagsFromLog(result.log, sync.inputs, entry, known) ??
    new Map([[1, entry]]);
  const files = new Map<number, string>();
  const tags = new Map<string, Set<number>>();
  for (const [tag, name] of names) {
    const path = projectPath(document, name);
    // The project's files only: packages' lines aren't the person's.
    if (path === null || !textMap.has(path)) continue;
    files.set(tag, path);
    tags.set(path, (tags.get(path) ?? new Set()).add(tag));
  }
  syncs.set(document, { sync, files, tags });
}

/**
 * Compile one document, fetching what it misses between rounds; with the
 * versions of the files it compiled.
 *
 * glyphtex-engine 0.1.7 traps (WebAssembly's `unreachable`) on the
 * compile after one that failed outright (xdvipdfmx unable to include an
 * image, say), outputs cleared or not, and a trapped engine is unusable.
 * So an engine whose compile failed is replaced before it compiles again,
 * and one that traps anyway is replaced and asked once more.
 */
async function compileOne(document: string): Promise<{
  pdf?: Uint8Array;
  diagnostics: TexDiagnostic[];
  versions: Map<string, { text: string; version: number }>;
}> {
  let current = await (engine ?? renew());
  const entry = engineName(document, document);
  const before = took.get(document);
  let limit = before === undefined ? UNKNOWN : Math.max(LIMIT, 4 * before);
  let retried = false;
  let longest = 0;
  let trapped = false;
  for (let round = 1; ; round++) {
    await giveFiles(current, document);
    const versions = new Map(files);
    const since = Date.now();
    const stopped = current;
    compiling = { engine: current, document, since };
    const timer = setTimeout(
      () =>
        end(
          stopped,
          new TimedOut(
            `LaTeX stopped after ${duration(limit)}: does a macro call itself without end?`,
          ),
        ),
      limit,
    );
    let result: Compiled;
    try {
      result = await call<Compiled>(current, {
        op: "compile",
        entry,
        document,
      });
    } catch (error) {
      if (error instanceof EngineFailure && error.poisoned && !trapped) {
        trapped = true;
        current = await renew();
        continue;
      }
      // Slow, maybe, not endless: once more, for longer.
      if (error instanceof TimedOut && !retried) {
        retried = true;
        limit = Math.min(4 * limit, LONGEST);
        current = await renew();
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      compiling = null;
    }
    longest = Math.max(longest, Date.now() - since);
    const failed = result.status === "failed";
    if (round < ROUNDS && (await supply(current, document, result))) {
      if (failed) current = await renew();
      continue;
    }
    took.set(document, longest);
    if (failed) drop();
    else readSynctex(current, document, entry, result);
    const diagnostics = [...result.diagnostics];
    if (failed && result.message)
      diagnostics.push({
        severity: "error",
        file: null,
        line: null,
        message: result.message,
        package: null,
      });
    return { pdf: result.pdf, diagnostics, versions };
  }
}

/** Stop the compile under way, for an edit, if it's taking too long. */
function interrupt(): void {
  if (!compiling) return;
  const before = took.get(compiling.document);
  const after =
    before === undefined ? UNKNOWN / 3 : Math.max(INTERRUPT, 2 * before);
  if (Date.now() - compiling.since > after)
    end(compiling.engine, new Interrupted("Edited."));
}

/** The text files' texts, by path, kept with `files`. */
const textMap = new Map<string, string>();
const texts = () => textMap;

/** TexLab, once started; null if it couldn't be. */
let texlab: Server | null = null;
/** What TexLab finds wrong in the files, by path, as of their versions. */
const lint = new Map<
  string,
  { version?: number; diagnostics: lsp.Diagnostic[] }
>();
let linting: ReturnType<typeof setTimeout> | undefined;

/**
 * TexLab, asked something; null if it isn't running. One that crashed (a
 * panic in Rust, after which every call fails) is stopped, and Vienna told
 * (`vienna/failed`), to offer a restart: TeX still compiles meanwhile. Another error is thrown on, if `rethrow`, else let
 * be, so what the worker does next (compiling) is still done.
 */
function useTexLab<T>(use: (server: Server) => T, rethrow = false): T | null {
  if (!texlab) return null;
  try {
    return use(texlab);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      error instanceof WebAssembly.RuntimeError ||
      message.includes("recursive use of an object")
    ) {
      texlab = null;
      lint.clear();
      publish();
      // Vienna offers to restart the plugin, which starts TexLab afresh.
      send({
        method: "vienna/failed",
        params: {
          message: `TexLab crashed (${message}); TeX still compiles`,
        },
      });
      return null;
    }
    if (rethrow) throw error;
    return null;
  }
}

/** TexLab's diagnostics, a moment after typing, with TeX's. */
function scheduleLint(): void {
  clearTimeout(linting);
  linting = setTimeout(() => {
    const all = useTexLab((server) => server.diagnostics());
    if (!all) return;
    for (const { uri, diagnostics } of all) {
      const path = pathOf(uri, root);
      if (path === null) continue;
      if (diagnostics.length)
        lint.set(path, { version: files.get(path)?.version, diagnostics });
      else lint.delete(path);
    }
    publish();
  }, 150);
}

/** The editor's requests TexLab answers. */
const FEATURES = new Set([
  "textDocument/documentSymbol",
  "textDocument/definition",
  "textDocument/references",
  "textDocument/prepareRename",
  "textDocument/rename",
  "textDocument/hover",
  "textDocument/completion",
  "completionItem/resolve",
  "textDocument/documentHighlight",
  "textDocument/foldingRange",
  "textDocument/documentLink",
  "textDocument/formatting",
  "textDocument/semanticTokens/full",
  "workspace/symbol",
]);

/**
 * URIs in an answer as Vienna writes them (TexLab writes its own, the
 * percent signs' letters in capitals, say), so they name its files.
 */
function ours(value: unknown): unknown {
  if (typeof value === "string")
    return value.startsWith("file:") ? oursUri(value) : value;
  if (Array.isArray(value)) return value.map(ours);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key.startsWith("file:") ? oursUri(key) : key,
        ours(v),
      ]),
    );
  return value;
}

function oursUri(uri: string): string {
  const path = pathOf(uri, root) ?? pathOf(uri, decodeURI(root));
  return path === null ? uri : uriOf(path, root);
}

/** TexLab, from its WebAssembly; null, and said why, if it won't start. */
async function startTexLab(
  initialize: lsp.InitializeParams,
): Promise<Server | null> {
  try {
    const wasm = await vienna.resource(WASM);
    return await Server.start(wasm, {
      ...initialize,
      workspaceFolders: initialize.workspaceFolders ?? [
        { uri: root, name: "project" },
      ],
    });
  } catch (error) {
    // Said: TeX still compiles, but the editor has no LaTeX features.
    send({
      method: "window/showMessage",
      params: {
        type: 1,
        message: `TexLab didn't start: ${error instanceof Error ? error.message : error}`,
      },
    });
    return null;
  }
}

/**
 * A document's vienna.sty as it stands, if a file it may read loads it: any
 * TeX file but the other documents (it may read one by `..`).
 */
function styleOf(
  document: string,
  documents: ReadonlyMap<string, ReadonlySet<string>>,
): string | undefined {
  const reached = documents.get(document);
  const read = [...textMap].flatMap(([path, text]) =>
    /\.(tex|sty|cls)$/.test(path) &&
    (reached?.has(path) || !documents.has(path))
      ? [text]
      : [],
  );
  return read.some(citesProject) ? styleFor(project, read) : undefined;
}

let busy: Promise<void> | null = null;
let again = false;

function schedule(delay = 300): void {
  clearTimeout(timer);
  timer = setTimeout(() => void update(), delay);
}

/** Compile what changed, one update at a time. */
async function update(): Promise<void> {
  if (busy) {
    again = true;
    return busy;
  }
  busy = (async () => {
    try {
      do {
        again = false;
        await compile();
      } while (again);
    } finally {
      busy = null;
    }
  })();
  return busy;
}

async function compile(): Promise<void> {
  const documents = documentsOf(texts());
  // What's kept of documents gone.
  for (const document of new Set([...reports.keys(), ...pdfs.keys()]))
    if (!documents.has(document)) {
      reports.delete(document);
      pdfs.delete(document);
      failing.delete(document);
      syncs.delete(document);
      took.delete(document);
      styles.delete(document);
    }
  if (!documents.size || failure) {
    publish();
    if (views.size) show();
    return;
  }
  engine ??= start();
  try {
    await engine;
  } catch (error) {
    engine = null;
    failure = `LaTeX didn't start: ${error instanceof Error ? error.message : error}`;
    if (views.size) show();
    return;
  }
  const changed = new Set(dirty);
  dirty.clear();
  if (theoriesChanged) {
    theoriesChanged = false;
    publish();
  }
  await list();
  // The document shown first, so the preview waits least.
  const first = documentFor(documents, caret ?? edited, rootsOf(texts()));
  const order = [...documents.keys()].sort(
    (a, b) => Number(b === first) - Number(a === first),
  );
  for (const document of order) {
    // A file it may read: one it reaches, one it read last time, one in
    // its folder, or a TeX file anywhere (a .bib, a .sty, read by `..`).
    const folder = folderOf(document);
    const reached = documents.get(document) ?? new Set();
    const read = syncs.get(document)?.tags;
    const style = styleOf(document, documents);
    const cited = style !== styles.get(document);
    if (style === undefined) styles.delete(document);
    else styles.set(document, style);
    if (
      reports.has(document) &&
      !cited &&
      ![...changed].some(
        (p) =>
          reached.has(p) ||
          read?.has(p) ||
          p.startsWith(folder) ||
          isTexInput(p),
      )
    )
      continue;
    let out: Awaited<ReturnType<typeof compileOne>>;
    try {
      out = await compileOne(document);
    } catch (error) {
      if (error instanceof Interrupted) {
        // Edited while it compiled: compiled again, as it is now.
        drop();
        dirty.add(document);
        again = true;
        return;
      }
      if (
        error instanceof Stopped ||
        (error instanceof EngineFailure && error.poisoned)
      )
        drop();
      out = {
        diagnostics: [
          {
            severity: "error",
            file: null,
            line: null,
            message: String(error instanceof Error ? error.message : error),
            package: null,
          },
        ],
        versions: new Map(files),
      };
    }
    const errors = out.diagnostics.some((d) => d.severity === "error");
    if (out.pdf) pdfs.set(document, out.pdf);
    if (errors || !out.pdf) failing.add(document);
    else failing.delete(document);
    // About the texts compiled: if they've changed since, the host drops
    // them, and the compile that follows says again.
    reports.set(document, {
      files: diagnosticsOf(
        out.diagnostics,
        document,
        (p) => out.versions.get(p)?.text,
      ),
      versions: new Map(
        [...out.versions].map(([path, file]) => [path, file.version]),
      ),
    });
    publish();
    if (views.size) show();
  }
}

function publish(): void {
  // By file: the newest version any report is about, and what those say.
  const all = new Map<
    string,
    { version: number | undefined; diagnostics: lsp.Diagnostic[] }
  >();
  const add = (
    path: string,
    version: number | undefined,
    list: lsp.Diagnostic[],
  ) => {
    const had = all.get(path);
    if (!had || (version ?? -1) > (had.version ?? -1))
      all.set(path, { version, diagnostics: [...list] });
    else if (version === had.version) had.diagnostics.push(...list);
  };
  for (const report of reports.values())
    for (const [path, list] of report.files)
      add(path, report.versions.get(path), list);
  for (const [path, { version, diagnostics }] of lint)
    add(path, version, diagnostics);
  // Root comments naming no document.
  for (const [path, text] of textMap) {
    if (!isTex(path)) continue;
    const problem = rootProblem(path, text, textMap);
    if (!problem) continue;
    add(path, files.get(path)?.version, [
      {
        range: rangeIn(text, problem.from, problem.to),
        severity: 2,
        source: "LaTeX",
        message: problem.message,
      },
    ]);
  }
  // What's cited that the project hasn't.
  if ([...textMap.values()].some(citesProject))
    for (const [path, text] of textMap)
      if (isTex(path)) {
        const problems = citationProblems(text, project.named(), (theorem) =>
          project.labelsOf(theorem),
        );
        if (problems.length) add(path, files.get(path)?.version, problems);
      }
  for (const path of new Set([...marked, ...all.keys()])) {
    const found = all.get(path);
    const diagnostics = found?.diagnostics ?? [];
    send({
      method: "textDocument/publishDiagnostics",
      params: {
        uri: uriOf(path, root),
        version: found ? found.version : files.get(path)?.version,
        diagnostics,
      },
    });
    if (diagnostics.length) marked.add(path);
    else marked.delete(path);
  }
}

/** Show the document reaching the caret's file, if that's changed. */
function show(): void {
  if (failure) {
    shown = null;
    post({ kind: "waiting", message: failure });
    return;
  }
  const documents = documentsOf(texts());
  const document = documentFor(documents, caret ?? edited, rootsOf(texts()));
  if (!document) {
    shown = null;
    post({
      kind: "waiting",
      message: documents.size
        ? "Which document? Open one of its files."
        : "No LaTeX document (a .tex file with a \\documentclass) to show.",
    });
    return;
  }
  const pdf = pdfs.get(document);
  const stale = failing.has(document);
  const before = shown;
  shown = { document, pdf, stale };
  if (
    before?.document === document &&
    before.pdf === pdf &&
    before.stale === stale
  )
    return;
  if (!pdf) {
    post({
      kind: "waiting",
      message: reports.has(document)
        ? `${document} doesn't compile yet.`
        : `Compiling ${document}…`,
    });
    return;
  }
  if (before?.document !== document || before.pdf !== pdf) {
    post({ kind: "pdf", base64: toBase64(pdf), document });
    // A new drawing: the caret's line marked in it again.
    lastMark = null;
  }
  if (stale) post({ kind: "stale", document });
}

function post(message: ToView): void {
  for (const view of views)
    send({ method: "vienna/view/message", params: { view, message } });
}

/** The line last shown in the preview, so as not to show it again. */
let lastMark: string | null = null;

/** Show in the preview where a line of a file went (SyncTeX), if it's changed. */
function forward(path: string, line: number): void {
  const document = shown?.document;
  const synced = document ? syncs.get(document) : undefined;
  const tags = synced?.tags.get(path);
  if (!synced || !tags) return;
  const key = `${document}:${path}:${line}`;
  if (key === lastMark) return;
  lastMark = key;
  const mark = placeOf(synced.sync, tags, line);
  if (mark) post({ kind: "mark", ...mark });
}

/**
 * A click in the preview: on a cited theorem, or a line of its proof, it
 * shown in the editor; a double click elsewhere, its source.
 */
function fromView(message: FromView): void {
  if ("show" in message) {
    const place = project.placeOf(message.show, message.step);
    if (!place) return;
    const { uri, ...position } = place;
    showAt(uri, position);
    return;
  }
  const document = shown?.document;
  const synced = document ? syncs.get(document) : undefined;
  // About pages drawn from another document's PDF: not this SyncTeX's.
  if (!synced || !message?.sync || message.sync.document !== document) return;
  const { page, x, y } = message.sync;
  const found = sourceAt(synced.sync, page, x, y, (tag) =>
    synced.files.has(tag),
  );
  const path = found ? synced.files.get(found.tag) : undefined;
  if (!found || !path) return;
  lastMark = `${document}:${path}:${found.line}`;
  showAt(uriOf(path, root), {
    line: Math.max(0, found.line - 1),
    character: 0,
  });
}

/** A place in a file, shown in the editor, the caret put there. */
function showAt(uri: string, at: lsp.Position): void {
  void request("window/showDocument", {
    uri,
    selection: { start: at, end: at },
    takeFocus: true,
  }).catch(() => {});
}

/**
 * Completions: a citation's name, label or layout, where one is written;
 * else TexLab's, with the package's commands where it's used.
 */
function completions(params: lsp.CompletionParams): unknown {
  const path = pathOf(params.textDocument.uri, root);
  const text = path === null ? undefined : textMap.get(path);
  const theirs = () =>
    useTexLab(
      (server) => server.request("textDocument/completion", params),
      true,
    );
  if (
    path === null ||
    text === undefined ||
    !isTexInput(path) ||
    ![...textMap.values()].some(citesProject)
  )
    return theirs();
  const { position } = params;
  const before = (text.split("\n")[position.line] ?? "").slice(
    0,
    position.character,
  );
  const cited = completionsAt(project, before, position);
  if (cited) return cited;
  const commands = commandsAt(before, position);
  const list = theirs() as lsp.CompletionItem[] | lsp.CompletionList | null;
  if (!commands.length) return list;
  if (!list) return commands;
  return Array.isArray(list)
    ? [...list, ...commands]
    : { ...list, items: [...list.items, ...commands] };
}

/** "Export PDF": the PDF of the document reaching the caret's file. */
async function exportPdf(): Promise<void> {
  await update();
  const document = documentFor(
    documentsOf(texts()),
    caret ?? edited,
    rootsOf(texts()),
  );
  if (!document) throw new Error("There's no document to export.");
  const pdf = pdfs.get(document);
  if (!pdf || failing.has(document)) {
    const first = reports
      .get(document)
      ?.files.get(document)
      ?.find((d) => d.severity === 1);
    throw new Error(
      `${document} doesn't compile${first ? `: ${String(first.message).replace(/[.?!]$/, "")}` : ""}.`,
    );
  }
  await request("vienna/saveFile", {
    name: (document.split("/").pop() ?? "document.tex").replace(
      /\.tex$/,
      ".pdf",
    ),
    base64: toBase64(pdf),
    type: "application/pdf",
  });
}

port.onmessage = (event) => {
  const message = JSON.parse(event.data);
  const { id, method, params } = message;
  if (!method) {
    const then = waiting.get(id);
    waiting.delete(id);
    if (message.error) then?.reject(message.error);
    else then?.resolve(message.result);
    return;
  }
  if (FEATURES.has(method)) {
    try {
      send({
        id,
        result: ours(
          method === "textDocument/completion"
            ? completions(params)
            : // One of our own completions: it's all there.
              method === "completionItem/resolve" && params.data == null
              ? params
              : useTexLab((server) => server.request(method, params), true),
        ),
      });
    } catch (error) {
      send({
        id,
        error: {
          code: -32603,
          message: String(error instanceof Error ? error.message : error),
        },
      });
    }
    return;
  }
  switch (method) {
    case "initialized":
      return;
    case "initialize":
      if (typeof params?.rootUri === "string") root = params.rootUri;
      project = new CitedProject(root, LATEX);
      // TexLab's features with the plugin's own: whole texts synced (the
      // engine's are whole), and no inlay hints, which Vienna doesn't show.
      void startTexLab(params).then((server) => {
        texlab = server;
        const { inlayHintProvider: _, ...features } =
          server?.capabilities ?? {};
        send({
          id,
          result: {
            capabilities: {
              ...features,
              textDocumentSync: 1,
              executeCommandProvider: { commands: [EXPORT_PDF] },
              // Aufbau's reports on every file, for how theorems stand.
              experimental: { vienna: { diagnostics: "project" } },
            },
            serverInfo: { name: "latex", version: "0.1.0" },
          },
        });
      });
      return;
    case "textDocument/didOpen": {
      const { uri, text, version } = params.textDocument;
      const path = pathOf(uri, root);
      if (path === null) return;
      files.set(path, { text, version });
      textMap.set(path, text);
      if (project.set(uri, text)) theoriesChanged = true;
      useTexLab((server) => server.notify(method, params));
      scheduleLint();
      dirty.add(path);
      schedule();
      return;
    }
    case "textDocument/didChange": {
      const path = pathOf(params.textDocument.uri, root);
      const changes = params.contentChanges as Array<{ text: string }>;
      const text = changes[changes.length - 1]?.text;
      if (path === null || typeof text !== "string") return;
      files.set(path, { text, version: params.textDocument.version });
      textMap.set(path, text);
      if (project.set(params.textDocument.uri, text)) theoriesChanged = true;
      useTexLab((server) => server.notify(method, params));
      scheduleLint();
      dirty.add(path);
      if (isTex(path)) edited = path;
      interrupt();
      schedule();
      return;
    }
    case "textDocument/didClose": {
      const path = pathOf(params.textDocument.uri, root);
      if (path === null) return;
      // Gone from the project (Vienna opens every file).
      files.delete(path);
      textMap.delete(path);
      lint.delete(path);
      if (project.delete(params.textDocument.uri)) theoriesChanged = true;
      useTexLab((server) =>
        server.notify("workspace/didDeleteFiles", {
          files: [{ uri: params.textDocument.uri }],
        }),
      );
      scheduleLint();
      dirty.add(path);
      schedule();
      return;
    }
    case "vienna/diagnostics": {
      const { uri, version } = params.textDocument;
      const path = pathOf(uri, root);
      const file = path === null ? undefined : files.get(path);
      // About a text this plugin no longer has: a newer report follows.
      if (!file || version !== file.version) return;
      if (project.report(uri, params.diagnostics)) {
        theoriesChanged = true;
        schedule();
      }
      return;
    }
    case "workspace/executeCommand":
      if (params?.command !== EXPORT_PDF) {
        send({
          id,
          error: { code: -32602, message: `No ${params?.command} here.` },
        });
        return;
      }
      // Said while it runs (the document may need compiling first): the
      // answer ends it.
      if (params.workDoneToken !== undefined)
        send({
          method: "$/progress",
          params: {
            token: params.workDoneToken,
            value: { kind: "begin", title: "Exporting PDF…" },
          },
        });
      exportPdf().then(
        () => send({ id, result: null }),
        (error) =>
          send({
            id,
            error: { code: -32603, message: String(error?.message ?? error) },
          }),
      );
      return;
    case "vienna/view/didOpen":
      views.add(params.view);
      shown = null;
      lastMark = null;
      post({ kind: "waiting", message: failure ?? "Starting LaTeX…" });
      void update().then(() => show());
      return;
    case "vienna/view/message":
      fromView(params.message as FromView);
      return;
    case "vienna/view/didClose":
      views.delete(params.view);
      return;
    case "vienna/caret": {
      const path = pathOf(params.textDocument.uri, root);
      if (path === null || !isTex(path)) return;
      const line = (params.position?.line ?? 0) + 1;
      if (path !== caret) {
        caret = path;
        if (views.size) show();
      }
      if (views.size) forward(path, line);
      return;
    }
    case "shutdown":
      send({ id, result: null });
      return;
    default:
      if (id !== undefined)
        send({ id, error: { code: -32601, message: `No ${method} here.` } });
  }
};
