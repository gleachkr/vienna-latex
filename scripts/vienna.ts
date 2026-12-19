// Vienna, for this plugin. Its packages, which aren't on npm:
// @aufbau/vienna-plugin (the plugin contract, and the builder) and
// @aufbau/vienna-project (reading an Aufbau project). And, for the
// end-to-end tests, Vienna itself, whose runner drives them
// (tests/e2e/suite.ts).
//
// Which Vienna: the commit flake.lock pins (`nix flake update vienna` to
// move it), checked out into .vienna/; or, with VIENNA naming a checkout
// of it (working on both at once), that one, .vienna/ a link to it.
//
//   bun scripts/vienna.ts packages      its packages into node_modules/
//                                       (`bun install` does this)
//   bun scripts/vienna.ts e2e [args]    the end-to-end tests, args as
//                                       Vienna's runner takes them
//                                       (--site, --browser, names)

import { cp, lstat, mkdir, readlink, rm, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const CHECKOUT = join(ROOT, ".vienna");
const REPOSITORY = "https://github.com/gleachkr/Vienna.git";
const PACKAGES = { plugin: "vienna-plugin", project: "vienna-project" };

function run(command: string[], cwd: string): string {
  const done = Bun.spawnSync(command, { cwd, stderr: "inherit" });
  if (done.exitCode !== 0)
    throw new Error(`${command.join(" ")} failed (in ${cwd}).`);
  return done.stdout.toString().trim();
}

/** The commit flake.lock pins. */
async function pinned(): Promise<string> {
  const lock = await Bun.file(join(ROOT, "flake.lock")).json();
  const rev = lock.nodes?.vienna?.locked?.rev;
  if (typeof rev !== "string")
    throw new Error("flake.lock pins no Vienna: run `nix flake lock`.");
  return rev;
}

/** What .vienna/ is now: a link (to where), a folder, or nothing. */
async function present(): Promise<
  { link: string } | { folder: true } | null
> {
  const stat = await lstat(CHECKOUT).catch(() => null);
  if (!stat) return null;
  if (stat.isSymbolicLink()) return { link: await readlink(CHECKOUT) };
  return { folder: true };
}

/** .vienna/, as VIENNA or flake.lock says. */
async function vienna(): Promise<{ dir: string; ours: boolean }> {
  const there = await present();
  const local = process.env.VIENNA;
  if (local) {
    const target = resolve(local);
    if (there && "folder" in there)
      throw new Error(
        ".vienna/ is a checkout: remove it to use VIENNA's instead.",
      );
    if (!there || there.link !== target) {
      await rm(CHECKOUT, { force: true });
      await symlink(target, CHECKOUT);
    }
    return { dir: CHECKOUT, ours: false };
  }
  if (there && "link" in there) await rm(CHECKOUT);
  const rev = await pinned();
  if (!(await present())) {
    await mkdir(CHECKOUT);
    run(["git", "init", "-q"], CHECKOUT);
    run(["git", "remote", "add", "origin", REPOSITORY], CHECKOUT);
  }
  const head = Bun.spawnSync(["git", "rev-parse", "HEAD"], {
    cwd: CHECKOUT,
  });
  if (head.stdout.toString().trim() !== rev) {
    console.log(`Checking out Vienna ${rev.slice(0, 7)} into .vienna/…`);
    run(["git", "fetch", "-q", "--depth", "1", "origin", rev], CHECKOUT);
    run(["git", "checkout", "-q", "--detach", "FETCH_HEAD"], CHECKOUT);
  }
  return { dir: CHECKOUT, ours: true };
}

/** Vienna's packages, copied into node_modules/@aufbau/. */
async function packages(dir: string): Promise<void> {
  const into = join(ROOT, "node_modules", "@aufbau");
  await mkdir(into, { recursive: true });
  for (const [folder, name] of Object.entries(PACKAGES)) {
    const target = join(into, name);
    await rm(target, { recursive: true, force: true });
    // A copy, not a link: what it imports (@aufbau/syntax) is then
    // this plugin's, as it is in the Nix build.
    const source = join(dir, "packages", folder);
    await cp(source, target, {
      recursive: true,
      filter: (path) => !path.slice(source.length).includes("node_modules"),
    });
  }
}

const [command = "packages", ...rest] = process.argv.slice(2);
const { dir, ours } = await vienna();
await packages(dir);
if (command === "e2e") {
  // Vienna's own dependencies, to run it (a linked checkout has its own).
  if (ours) run(["bun", "install", "--frozen-lockfile"], dir);
  const runner = Bun.spawnSync(
    [
      "bun",
      join(dir, "tests/e2e/run.ts"),
      "--with",
      join(ROOT, "tests/e2e/suite.ts"),
      ...rest,
    ],
    { cwd: ROOT, stdout: "inherit", stderr: "inherit" },
  );
  process.exit(runner.exitCode ?? 1);
} else if (command !== "packages") {
  console.error(`Unknown command "${command}": packages, or e2e.`);
  process.exit(2);
}
