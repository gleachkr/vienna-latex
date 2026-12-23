// Vienna's end-to-end tests for this plugin, run by Vienna's own runner
// against the Vienna flake.lock pins (`bun run e2e`, scripts/vienna.ts):
// tests/fixtures/latex served as the repository fixture/latex, the plugin
// built into it with its pinned resources beside it (fetched once into
// Vienna's tests/e2e/.cache and checked, so later runs stay offline).

import { cp } from "node:fs/promises";
import { resolve } from "node:path";
import {
  allowPlugins,
  currentIs,
  lineWith,
  open,
  type Scenario,
  type Suite,
} from "../../.vienna/tests/e2e/helpers";
import { pluginWithResources } from "../../.vienna/tests/e2e/plugin-fixture";

const PLUGIN = resolve(import.meta.dir, "../..");
const FIXTURE = resolve(import.meta.dir, "../fixtures/latex");

let repository = "";

const scenarios: Scenario[] = [
  {
    // A repository's vienna.toml names the LaTeX plugin, its engine and TeX
    // bundle pinned on a CDN (served from the fixture here). A paper in a
    // folder of its own, inputting a section, with a figure, a TikZ
    // picture and a bibliography, is compiled and drawn in the Preview,
    // beside the editor, from the section's file; TeX's errors are shown
    // on the file they're in, and while it doesn't compile the last
    // drawing stays, dimmed. "Export PDF" downloads it.
    name: "latex",
    async run(context) {
      const { page } = context;
      await open(context, "eq.auf", "fixture/latex");
      await allowPlugins(page, [
        "tectonic_wasm.wasm",
        "23 files from",
        "(39.6 MB)",
        "texlive2026.texlyre.org",
        "May keep files in this browser between visits, shared by every repository using it.",
      ]);
      const intro = '#files [data-path="paper/sections/intro.tex"]';
      await page.waitFor(`!!document.querySelector('${intro}')`, "intro.tex");
      await page.click({ selector: intro });
      await page.waitFor(
        currentIs("paper/sections/intro.tex"),
        "intro.tex open",
      );
      for (const start = Date.now(); ; ) {
        await page.press("k", "ctrl");
        await page.waitFor(
          "!document.querySelector('#palette').hidden",
          "the palette",
        );
        await page.type("Show Preview");
        if (
          !(await page.eval<boolean>(
            "document.querySelector('#palette').textContent.includes('Nothing matches')",
          ))
        )
          break;
        if (Date.now() - start > 90_000)
          throw new Error("Timed out waiting for the Preview to be offered");
        await page.press("Escape");
        await Bun.sleep(500);
      }
      await page.press("Enter");
      await page.waitFor(
        "!document.querySelector('#plugin-view').hidden",
        "the view",
      );
      await page.click({ selector: "#plugin-view [data-action=split-view]" });
      await page.waitFor(
        "getComputedStyle(document.querySelector('.main')).display !== 'none'",
        "the editor and the preview side by side",
      );
      // Pages drawn, and how much ink is on them (the canvas is all there
      // is to read): a page with text, a figure and a bibliography.
      const preview = async () =>
        (
          await page.inFrames<{
            pages: number;
            stale: boolean;
            title: string;
            ink: number;
            note?: string;
          } | null>(() => {
            const pages = document.querySelector<HTMLElement>(".pages");
            const canvases = [...(pages?.querySelectorAll("canvas") ?? [])];
            const first = canvases[0];
            if (!pages) return null;
            if (!first)
              return {
                pages: 0,
                stale: false,
                title: pages.title,
                ink: 0,
                note: pages.textContent ?? "",
              };
            const data =
              first
                .getContext("2d")
                ?.getImageData(0, 0, first.width, first.height).data ?? [];
            let ink = 0;
            for (let i = 0; i < data.length; i += 4)
              if ((data[i] ?? 255) < 128) ink++;
            return {
              pages: canvases.length,
              stale: pages.classList.contains("stale"),
              title: pages.title,
              ink,
            };
          })
        ).find((p) => p !== null) ?? null;
      const waitForPreview = async (
        check: (
          p: NonNullable<Awaited<ReturnType<typeof preview>>>,
        ) => boolean,
        what: string,
      ) => {
        let last = null;
        for (const start = Date.now(); Date.now() - start < 90_000; ) {
          last = await preview();
          if (last && check(last)) return;
          await Bun.sleep(200);
        }
        throw new Error(
          `Timed out waiting for ${what}: ${JSON.stringify(last)}`,
        );
      };
      await waitForPreview(
        (p) =>
          p.pages === 1 &&
          !p.stale &&
          p.title === "paper/main.tex" &&
          p.ink > 800,
        "main.tex drawn, from intro.tex's caret",
      );
      await page.screenshot(
        `${import.meta.dir}/out/${context.browser}/latex.png`,
      );
      // The page loaded again: the plugin, allowed already, compiles the
      // document before the preview is first shown. Shown then, it's drawn,
      // not left saying it's starting (the view's first word came after
      // the drawing, and stopped it).
      await page.reload();
      await page.waitFor(
        currentIs("paper/sections/intro.tex"),
        "intro.tex open again",
      );
      await Bun.sleep(10_000);
      await page.press("k", "ctrl");
      await page.waitFor(
        "!document.querySelector('#palette').hidden",
        "the palette",
      );
      await page.type("Show Preview");
      await page.press("Enter");
      await waitForPreview(
        (p) => p.pages === 1 && p.title === "paper/main.tex",
        "main.tex drawn, the preview first shown after it compiled",
      );
      // An error in the section: on its line, in intro.tex; the drawing dims.
      await page.caret("everything");
      await page.type("\\nope ");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-lintRange-error')].some(e => e.textContent.includes('nope'))",
        "TeX's error on the line",
      );
      await page.hover({ text: "nope" });
      await page.waitFor(
        "(document.querySelector('.cm-tooltip-lint')?.textContent ?? '').includes('Undefined control sequence')",
        "TeX's message",
      );
      await waitForPreview((p) => p.stale, "the drawing dimmed");
      for (let i = 0; i < 6; i++) await page.press("Backspace");
      await page.waitFor(
        "!document.querySelector('.cm-lintRange-error, .cm-lintRange-warning')",
        "the error gone",
      );
      await waitForPreview((p) => !p.stale, "the drawing back");

      // SyncTeX: the caret's line marked on its page, below the one
      // before it; a place double-clicked shows its source, in its file.
      const markAt = async () =>
        (
          await page.inFrames<{ page: string; x: number; y: number } | null>(
            () => {
              const m = document.querySelector<HTMLElement>(".pages .mark");
              const holder = m?.closest<HTMLElement>(".page");
              if (!m || !holder) return null;
              const a = m.getBoundingClientRect();
              const h = holder.getBoundingClientRect();
              return {
                page: holder.dataset.page ?? "",
                x: a.left - h.left + a.width / 2,
                y: a.top - h.top + a.height / 2,
              };
            },
          )
        ).find((m) => m !== null) ?? null;
      const markMoves = async (from: number | null, what: string) => {
        for (const start = Date.now(); Date.now() - start < 20_000; ) {
          const m = await markAt();
          if (m && m.page === "1" && (from === null || m.y > from + 5))
            return m;
          await Bun.sleep(100);
        }
        throw new Error(
          `Timed out waiting for ${what}: ${JSON.stringify(await markAt())}`,
        );
      };
      await page.caret("Introduction");
      const heading = await markMoves(null, "the heading marked");
      await page.caret("everything");
      const sentence = await markMoves(
        heading.y,
        "the sentence marked, below",
      );
      await page.click({ selector: '#files [data-path="paper/main.tex"]' });
      await page.waitFor(currentIs("paper/main.tex"), "main.tex open");
      await page.inFrames((at: { x: number; y: number }) => {
        const holder = document.querySelector<HTMLElement>(
          '.page[data-page="1"]',
        );
        if (!holder) return false;
        const h = holder.getBoundingClientRect();
        holder.dispatchEvent(
          new MouseEvent("dblclick", {
            bubbles: true,
            clientX: h.left + at.x,
            clientY: h.top + at.y,
          }),
        );
        return true;
      }, sentence);
      await page.waitFor(
        currentIs("paper/sections/intro.tex"),
        "the sentence's file",
      );
      await page.waitFor(
        "document.querySelector('.cm-activeLine')?.textContent.includes('Equality is transitive')",
        "the sentence's line",
      );

      // The plugin's language features (TexLab's): the section
      // highlighted, the outline, a label in another file completed in
      // \ref, and gone to; a reference to no label, said so before TeX
      // runs; a citation's entry, on hover.
      const marked = (kind: string, text: string) =>
        `[...document.querySelectorAll('.cm-sem-${kind}')].map(e => e.textContent).join('').includes(${JSON.stringify(text)})`;
      await page.waitFor(marked("heading", "Introduction"), "the heading");
      await page.waitFor(marked("macro", "\\section"), "\\section");
      await page.waitFor(
        "!document.querySelector('#outline').hidden && document.querySelector('#outline-list').textContent.includes('Introduction')",
        "the outline",
      );
      await page.caret("here.", 5);
      await page.type(" (\\ref{th");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-tooltip-autocomplete li')].some(li => li.textContent.includes('thm:chain'))",
        "thm:chain offered",
      );
      await Bun.sleep(150);
      await page.press("Enter");
      await page.waitFor(
        lineWith("(\\ref{thm:chain"),
        "thm:chain written in",
      );
      await page.type("})");
      await page.caret("thm:chain", 2);
      await page.press("F12");
      await page.waitFor(currentIs("paper/main.tex"), "the label's file");
      await page.waitFor(
        "document.querySelector('.cm-activeLine')?.textContent.includes('\\\\label{thm:chain}')",
        "the label's line",
      );
      await page.caret("; see", 2);
      await page.type("\\ref{nowhere} ");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-lintRange-error')].some(e => e.textContent.includes('nowhere'))",
        "a reference to no label",
      );
      await page.hover({ text: "nowhere" });
      await page.waitFor(
        "(document.querySelector('.cm-tooltip-lint')?.textContent ?? '').includes('Undefined reference')",
        "TexLab's message",
      );
      for (let i = 0; i < "\\ref{nowhere} ".length; i++)
        await page.press("Backspace");
      await page.hover({ text: "leibniz" });
      await page.waitFor(
        "(document.querySelector('.cm-tooltip-hover')?.textContent ?? '').includes('Discourse on Metaphysics')",
        "the entry, on hover",
      );
      // And beside the suggestions in \cite, resolved when it's chosen.
      await page.caret("}.", 2);
      await page.type(" \\cite{lei");
      await page.waitFor(
        "(document.querySelector('.cm-completionInfo')?.textContent ?? '').includes('Discourse on Metaphysics')",
        "the entry, beside the suggestion",
      );
      await page.press("Escape");
      for (let i = 0; i < " \\cite{lei".length; i++)
        await page.press("Backspace");

      // "Export PDF", from the palette: caught here, not saved.
      await page.eval(`(() => {
        window.__saved = null;
        const click = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (!this.download) return click.call(this);
          const name = this.download;
          fetch(this.href).then((r) => r.arrayBuffer()).then((b) => {
            const head = new TextDecoder().decode(new Uint8Array(b).slice(0, 5));
            window.__saved = { name, head, size: b.byteLength };
          });
        };
      })()`);
      await page.press("k", "ctrl");
      await page.waitFor(
        "!document.querySelector('#palette').hidden",
        "the palette",
      );
      await page.type("Export PDF");
      await page.press("Enter");
      await page.waitFor(
        "window.__saved?.name === 'main.pdf' && window.__saved.head === '%PDF-' && window.__saved.size > 1000",
        "main.pdf, downloaded",
      );

      // A file outside the document's folder, which it reads by `..`:
      // changed, the document is compiled again.
      await page.click({
        selector: '#files [data-path="shared/macros.tex"]',
      });
      await page.waitFor(currentIs("shared/macros.tex"), "macros.tex open");
      await page.caret("byhand");
      await page.type("x");
      await waitForPreview((p) => p.stale, "main.tex, \\byhand undefined");
      await page.press("Backspace");
      await waitForPreview((p) => !p.stale, "main.tex, \\byhand back");

      // A file naming its document in a comment, input by nothing: the
      // document's labels complete in it; a name that's no file, warned of.
      await page.click({ selector: '#files [data-path="paper/notes.tex"]' });
      await page.waitFor(currentIs("paper/notes.tex"), "notes.tex open");
      await page.caret("}.", 2);
      await page.type(" \\ref{th");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-tooltip-autocomplete li')].some(li => li.textContent.includes('thm:chain'))",
        "the paper's label offered in notes.tex",
      );
      await page.press("Escape");
      for (let i = 0; i < 8; i++) await page.press("Backspace");
      await page.caret("main.tex");
      await page.type("x");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-lintRange-warning')].some(e => e.textContent.includes('xmain.tex'))",
        "the root comment's name, warned of",
      );
      await page.hover({ text: "xmain.tex" });
      await page.waitFor(
        "(document.querySelector('.cm-tooltip-lint')?.textContent ?? '').includes(\"There's no xmain.tex in the project.\")",
        "the warning, saying there's no such file",
      );
      await page.press("Backspace");
      await page.waitFor(
        "!document.querySelector('.cm-lintRange-error, .cm-lintRange-warning')",
        "the warning gone",
      );
      // Formatted (tex-fmt, in TexLab): a line's stray indent goes.
      await page.caret("}.", 2);
      await page.press("Enter");
      await page.type("     Indented by mistake.");
      await page.press("f", "shift", "alt");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-line')].some(l => l.textContent === 'Indented by mistake.')",
        "the file formatted",
      );

      // What it keeps in this browser, in the settings: measured, and
      // cleared. (Kept here by hand: this paper fetches nothing.)
      const descriptor = new URL(
        "/__vienna/forge/raw.githubusercontent.com/fixture/latex/main/plugin/plugin.json",
        context.base,
      ).href;
      await page.eval(`new Promise((resolve, reject) => {
        const open = indexedDB.open("vienna");
        open.onsuccess = () => {
          const tx = open.result.transaction("cache", "readwrite");
          tx.objectStore("cache").put(new Uint8Array(2500000), [${JSON.stringify(descriptor)}, "texlive2026/seeded.sty"]);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        };
      })`);
      await page.press(",", "ctrl");
      await page.waitFor(
        "document.querySelector('#settings').open",
        "the settings",
      );
      const kept = (text: string) =>
        `[...document.querySelectorAll('#settings .kept-state')].some(s => s.textContent === ${JSON.stringify(text)})`;
      // The 23 files pinned (39.6 MB: TeX's, and TexLab's), and the one
      // kept by hand.
      await page.waitFor(kept("24 files, 42.1 MB"), "what LaTeX keeps");
      await page.click({ selector: "#settings .kept button" });
      await page.waitFor(kept("Nothing"), "what it kept, cleared");
      await page.press("Escape");
    },
  },
  {
    // The project's theorems and lines of their proofs, cited (the package
    // `vienna`): drawn with how they stand, a click on one shows it in the
    // project; labels completed; one there's none of, an error; and one
    // broken in the proof, marked.
    name: "latex-cites",
    async run(context) {
      const { page } = context;
      await open(context, "eq.auf", "fixture/latex");
      await allowPlugins(page, ["tectonic_wasm.wasm"]);
      const main = '#files [data-path="paper/main.tex"]';
      await page.waitFor(`!!document.querySelector('${main}')`, "main.tex");
      await page.click({ selector: main });
      await page.waitFor(currentIs("paper/main.tex"), "main.tex open");
      await page.waitFor(
        "!!document.querySelector('.cm-sem-macro')",
        "the plugin running",
        90_000,
      );
      await page.press("k", "ctrl");
      await page.waitFor(
        "!document.querySelector('#palette').hidden",
        "the palette",
      );
      await page.type("Show Preview");
      await page.press("Enter");
      await page.waitFor(
        "!document.querySelector('#plugin-view').hidden",
        "the view",
      );
      await page.click({ selector: "#plugin-view [data-action=split-view]" });
      // What's cited on the page, and how much of it is in the marks' own
      // green and red (they're solid; text smoothed in colours, as on CI,
      // has reddish edges), and how much is reddish at all.
      interface Drawn {
        links: string[];
        green: number;
        red: number;
        reddish: number;
      }
      const drawn = async (check: (d: Drawn) => boolean, what: string) => {
        let last: Drawn | null | undefined;
        for (const start = Date.now(); Date.now() - start < 90_000; ) {
          last = (
            await page.inFrames<Drawn | null>(() => {
              const canvas = document.querySelector<HTMLCanvasElement>(
                ".pages:not(.stale) canvas",
              );
              if (!canvas) return null;
              const { data } = canvas
                .getContext("2d")
                ?.getImageData(0, 0, canvas.width, canvas.height) ?? {
                data: [],
              };
              let green = 0;
              let red = 0;
              let reddish = 0;
              const near = (a: number, b: number) => Math.abs(a - b) <= 3;
              for (let i = 0; i < data.length; i += 4) {
                const [r = 0, g = 0, b = 0] = [
                  data[i],
                  data[i + 1],
                  data[i + 2],
                ];
                if (near(r, 46) && near(g, 122) && near(b, 74)) green++;
                if (near(r, 179) && near(g, 64) && near(b, 46)) red++;
                if (r > g + 80 && r > b + 80) reddish++;
              }
              const links = [
                ...document.querySelectorAll<HTMLElement>(".pages .cited"),
              ].map((l) => l.title);
              return { links, green, red, reddish };
            })
          ).find((d) => d !== null);
          if (last && check(last)) return last;
          await Bun.sleep(150);
        }
        throw new Error(
          `Timed out waiting for ${what}: ${JSON.stringify(last)}`,
        );
      };
      const proved = await drawn(
        (d) =>
          d.links.includes("Show eq.mm0#chain") &&
          d.links.includes("Show line l3 of eq.mm0#chain") &&
          d.links.includes("Show line l4 of eq.mm0#chain") &&
          d.green > 20 &&
          d.red === 0,
        "the theorem and the steps cited, proved",
      );
      await page.screenshot(
        `${import.meta.dir}/out/${context.browser}/latex-cites.png`,
      );
      // A label, completed: the proof's, in order.
      await page.caret("Checked as");
      await page.type("\\vste");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-tooltip-autocomplete li')].some(li => li.textContent.includes('vstepshown'))",
        "the package's commands offered",
      );
      await page.press("Escape");
      await page.type("p{chain}{");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-tooltip-autocomplete li')].filter(li => /^l[1-4]/.test(li.textContent)).length === 4",
        "the proof's labels offered",
      );
      await page.press("Escape");
      await page.type("l9} ");
      await page.waitFor(
        "[...document.querySelectorAll('.cm-lintRange-error')].some(e => e.textContent === 'l9')",
        "an error on l9",
      );
      await page.hover({ text: "l9" });
      await page.waitFor(
        "(document.querySelector('.cm-tooltip-lint')?.textContent ?? '').includes('The proof of chain has no line l9.')",
        "what's wrong with l9",
      );
      const unknown = await drawn(
        (d) => d.reddish > proved.reddish + 5,
        "l9, unknown",
      );
      // Clicked: the line, in the proof. An edit drawn while the button's
      // down doesn't take the click.
      await page.inFrames(() => {
        document
          .querySelector('.pages .cited[title^="Show line l4"]')
          ?.setAttribute("data-e2e", "step");
      });
      await page.holdInFrame(
        ".plugin-panel-frame",
        "[data-e2e=step]",
        async () => {
          await page.caret("Checked as");
          await page.type("z");
          await Bun.sleep(2500); // compiled, and would be drawn
        },
      );
      await page.waitFor(currentIs("eq.auf"), "the step's file");
      await page.waitFor(
        "document.querySelector('.cm-activeLine')?.textContent.startsWith('l4:')",
        "the caret on l4",
      );
      // l3 broken: it fails, and so does the theorem.
      await page.press("ArrowUp");
      await page.press("End");
      for (const _ of " [#1, l2]") await page.press("ArrowLeft");
      await page.type("x");
      await page.press("Escape");
      await drawn(
        (d) => d.red > unknown.red + 20 && d.green < proved.green,
        "l3 marked failing, and the theorem",
      );
      await page.screenshot(
        `${import.meta.dir}/out/${context.browser}/latex-cites-failing.png`,
      );
    },
  },
];

const suite: Suite = {
  scenarios,
  async repositories(temp) {
    repository = resolve(temp, "latex");
    await cp(FIXTURE, repository, { recursive: true });
    await pluginWithResources(PLUGIN, resolve(repository, "plugin"));
    return { latex: repository };
  },
  async ready(forge) {
    await Bun.write(
      resolve(repository, "vienna.toml"),
      `[plugins.latex]\nurl = "${forge("fixture/latex/main/plugin/")}"\n`,
    );
  },
};

export default suite;
