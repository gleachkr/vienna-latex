# The crates compiled into the WebAssembly, each with its licence's text,
# as their licences ask of copies: the packages `cargo metadata` resolves
# for the browser build (its target), read from the vendored sources.
# Run by the Nix build (default.nix), in TexLab's source. It's
# a section of THIRD-PARTY-NOTICES.md (scripts/notices.ts), so its
# headings start at the second level.
#
#   python3 notices.py > NOTICES.md

import json
import os
import re
import subprocess

meta = json.loads(
    subprocess.check_output(
        [
            "cargo", "metadata", "--offline", "--format-version", "1",
            "--filter-platform", "wasm32-unknown-unknown",
            "--manifest-path", "crates/texlab/Cargo.toml",
        ]
    )
)
packages = {p["id"]: p for p in meta["packages"]}
nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}

# From texlab, by the dependencies built for the target (not build or
# dev ones' own: a build dependency runs on the build machine).
root = next(p["id"] for p in meta["packages"] if p["name"] == "texlab"
            and p["source"] is None)
wanted, seen = [root], set()
while wanted:
    id = wanted.pop()
    if id in seen:
        continue
    seen.add(id)
    for dep in nodes[id]["deps"]:
        if any(k["kind"] in (None, "normal") for k in dep["dep_kinds"]):
            wanted.append(dep["pkg"])

MIT = """Copyright (c) {holders}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE."""

BSD3 = """Copyright (c) {holders}

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE."""


def without_file(p):
    """What's said of a crate with no licence file: its licence's text,
    where it asks for its notice to go with copies (MIT's, BSD's, written
    out with the crate's authors as the holders; Apache's is given with
    other crates'); or that it asks for none."""
    licence = p.get("license") or ""
    options = set(re.split(r"\s+OR\s+|/", licence))
    holders = ", ".join(re.sub(r"\s*<[^>]*>", "", a)
                        for a in p.get("authors") or []) \
        or f"the {p['name']} authors"
    if "Apache-2.0" in options:
        return ["The crate has no licence file; taken under Apache-2.0,"
                " whose text these notices give with other crates'.", ""]
    if "MIT" in options:
        return ["The crate has no licence file; MIT's text, its authors"
                " the holders:", "", "`````text",
                MIT.format(holders=holders), "`````", ""]
    if "BSD-3-Clause" in options:
        return ["The crate has no licence file; the BSD 3-Clause"
                " licence's text, its authors the holders:", "",
                "`````text", BSD3.format(holders=holders), "`````", ""]
    if options & {"0BSD", "CC0-1.0", "Unlicense"}:
        return [f"The crate has no licence file; {licence} asks for no"
                " notice with copies.", ""]
    return [f"The crate has no licence file; see its own for {licence}'s"
            " terms.", ""]


LICENCE = re.compile(r"^(licen[cs]e|copying|notice)", re.I)
# Each licence text printed, by the crate it was first printed for.
given = {}

out = [
    "## TexLab (texlab_bg.wasm)",
    "",
    "TexLab, built for the browser and served with the plugin, compiles",
    "in these crates, each under its own licence. Generated by its build",
    "(texlab/notices.py).",
    "",
]
for p in sorted((packages[i] for i in seen),
                key=lambda p: (p["name"], p["version"])):
    out += [f"### {p['name']} {p['version']}", "",
            f"Licence: {p.get('license') or 'see its source'}", ""]
    folder = os.path.dirname(p["manifest_path"])
    names = sorted(f for f in os.listdir(folder) if LICENCE.match(f)
                   and os.path.isfile(os.path.join(folder, f)))
    if p.get("license_file"):
        names = [p["license_file"]] + [n for n in names
                                       if n != p["license_file"]]
    if not names and p["source"] is None:
        # TexLab's own crates: its licence at the top of the source.
        names = ["../../LICENSE"]
    texts = 0
    for name in names:
        path = os.path.normpath(os.path.join(folder, name))
        if not os.path.isfile(path):
            continue
        texts += 1
        with open(path, encoding="utf-8", errors="replace") as f:
            text = f.read().strip()
        label = f"`{os.path.basename(path)}`"
        # A text given already (Apache's, mostly), named, not repeated.
        if text in given:
            out += [f"{label}: the same text as {given[text]}'s, above.", ""]
            continue
        given[text] = f"{p['name']} {p['version']}"
        out += [f"{label}:", "", "`````text", text, "`````", ""]
    if not texts:
        out += without_file(p)
print("\n".join(out))
