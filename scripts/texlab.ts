// Our TexLab build (texlab/, `nix build .#texlab`) into the plugin,
// in texlab/: wasm-bindgen's glue (committed, bundled into the worker),
// the crates' notices (committed, in THIRD-PARTY-NOTICES.md), and the
// WebAssembly (not committed: plugin.json pins it by its hash and size,
// and the builder copies it beside plugin.json).
//
//   bun scripts/texlab.ts           build, and write what changed
//   bun scripts/texlab.ts --check   build, and fail if anything would
//                                   change (CI: what's committed is the
//                                   build's)

import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const URL = "texlab/texlab_bg.wasm";
const COMMITTED = ["texlab.js", "texlab.d.ts", "NOTICES.md"];
const check = process.argv.includes("--check");

const built = Bun.spawnSync(
  ["nix", "build", ".#texlab", "--no-link", "--print-out-paths"],
  { cwd: ROOT, stdout: "pipe", stderr: "inherit" },
);
if (built.exitCode !== 0) process.exit(built.exitCode ?? 1);
const out = built.stdout.toString().trim();

const stale: string[] = [];

for (const name of COMMITTED) {
  const fresh = await Bun.file(join(out, name)).text();
  const path = join(ROOT, "texlab", name);
  const file = Bun.file(path);
  if ((await file.exists()) && (await file.text()) === fresh) continue;
  stale.push(`texlab/${name}`);
  if (!check) await Bun.write(path, fresh);
}

const wasm = new Uint8Array(
  await Bun.file(join(out, "texlab_bg.wasm")).arrayBuffer(),
);
const sha256 = createHash("sha256").update(wasm).digest("hex");
const descriptorPath = join(ROOT, "plugin.json");
const descriptor = await Bun.file(descriptorPath).json();
const resources: Array<{ url: string; sha256: string; size?: number }> =
  descriptor.resources;
const pin = { url: URL, sha256, size: wasm.length };
const at = resources.findIndex((r) => r.url.endsWith("texlab_bg.wasm"));
const was = resources[at];
if (
  !was ||
  was.url !== pin.url ||
  was.sha256 !== pin.sha256 ||
  was.size !== pin.size
) {
  stale.push("plugin.json");
  if (at < 0) resources.push(pin);
  else resources[at] = pin;
  if (!check) {
    // Expanded, as Biome keeps what it's given expanded.
    await Bun.write(descriptorPath, JSON.stringify(descriptor, null, 2));
    Bun.spawnSync(
      [
        join(ROOT, "node_modules/.bin/biome"),
        "format",
        "--write",
        "plugin.json",
      ],
      {
        cwd: ROOT,
      },
    );
  }
}

// Not committed; written either way, for the builder and the scenarios.
if (!check || !stale.length) await Bun.write(join(ROOT, URL), wasm);

if (check && stale.length) {
  console.error(
    `Not the build's: ${stale.join(", ")}. Run bun scripts/texlab.ts.`,
  );
  process.exit(1);
}
console.log(
  stale.length ? `Wrote ${stale.join(", ")}.` : "TexLab is up to date.",
);
