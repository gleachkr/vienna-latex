/* tslint:disable */
/* eslint-disable */

export class TexLab {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * The diagnostics now, as `PublishDiagnosticsParams`, by file: an
     * empty list for one with none (or left out, if it had none before).
     */
    diagnostics(): string;
    /**
     * `initialize`'s result: what TexLab answers here.
     */
    static initialized(): string;
    /**
     * From `initialize`'s params: the client's capabilities, and TexLab's
     * options (`initializationOptions`, as its settings have them).
     */
    constructor(initialize: string);
    /**
     * A notification: a file given, changed, closed or gone; settings.
     */
    notify(method: string, params: string): void;
    /**
     * A request's result, as JSON (`null` for none).
     */
    request(method: string, params: string): string;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_texlab_free: (a: number, b: number) => void;
    readonly texlab_diagnostics: (a: number) => [number, number, number, number];
    readonly texlab_initialized: () => [number, number, number, number];
    readonly texlab_new: (a: number, b: number) => [number, number, number];
    readonly texlab_notify: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly texlab_request: (a: number, b: number, c: number, d: number, e: number) => [number, number, number, number];
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
