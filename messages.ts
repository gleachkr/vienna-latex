// Between the LaTeX plugin's worker and its Preview view.

export type ToView =
  /** The document's PDF, as base64. */
  | { kind: "pdf"; base64: string; document: string }
  /** The document no longer compiles: what's drawn is from before. */
  | { kind: "stale"; document: string }
  /** Nothing drawn yet: why. */
  | { kind: "waiting"; message: string }
  /**
   * Where the caret's line went (SyncTeX): a box on a page, from 1, in PDF
   * points from its top-left corner.
   */
  | {
      kind: "mark";
      page: number;
      x: number;
      y: number;
      width: number;
      height: number;
    };

export type FromView =
  /**
   * A place double-clicked on a page, as a mark is given: its source
   * wanted. With the document drawn, which may not be the one the worker
   * shows now.
   */
  | { sync: { document: string; page: number; x: number; y: number } }
  /**
   * A cited theorem clicked: show it, by id; or the line of its proof
   * cited, by label.
   */
  | { show: string; step?: string };
