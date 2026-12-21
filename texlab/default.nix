# TexLab, LaTeX's language server, built for the browser: its WebAssembly
# and wasm-bindgen's glue for it (`--target web`), from the release
# flake.nix pins, with our patch. The plugin pins the WebAssembly by its
# hash (plugin.json) and bundles the glue, both kept in this folder
# (scripts/texlab.ts writes them from this build).
#
# web.patch: TexLab builds for wasm32-unknown-unknown (no file watching,
# processes or stdio server there; `url`'s file paths, which that target
# lacks, given as on Unix; tex-fmt, compiled in, formatting .tex, as the
# server runs it, for latexindent too), and `TexLab`, its workspace and
# features asked one message at a time from JavaScript
# (crates/texlab/src/web.rs), with semantic tokens from its syntax tree;
# and a file naming its
# document in a root comment (`% !TeX root = main.tex`) is part of it, as
# if the document included it.
#
# NOTICES.md beside it: the crates it compiles in, with their licences
# (notices.py), built apart, so they don't rebuild the WebAssembly.
{
  pkgs,
  src,
  version,
}:
let
  patches = [ ./web.patch ];
  # The patch moves wasm-bindgen in Cargo.lock to the CLI's version, and
  # adds tex-fmt's crates, so the crates are those of the patched source. Update when the release or the
  # lock changes: set it to pkgs.lib.fakeHash, build, and take the hash
  # Nix says it got.
  cargoDeps = pkgs.rustPlatform.fetchCargoVendor {
    inherit src patches;
    name = "texlab-web-${version}";
    hash = "sha256-BkwyGhQQ1kTYn/tqX8wbrl4CKKQaSZxzZRwFbo+qXKE=";
  };

  wasm = pkgs.stdenv.mkDerivation {
    pname = "texlab-web";
    inherit src version;

    inherit patches cargoDeps;

    nativeBuildInputs = [
      pkgs.rustPlatform.cargoSetupHook
      pkgs.cargo
      pkgs.rustc
      pkgs.lld
      # The version Cargo.lock has for wasm-bindgen (web.patch): they must
      # match.
      pkgs.wasm-bindgen-cli_0_2_125
      pkgs.binaryen
    ];

    # wasm-opt as wasm-pack would run it.
    buildPhase = ''
      runHook preBuild
      cargo build --offline --release --target wasm32-unknown-unknown \
        -p texlab --lib
      wasm-bindgen --target web --out-dir pkg \
        target/wasm32-unknown-unknown/release/texlab.wasm
      wasm-opt -O --enable-bulk-memory --enable-nontrapping-float-to-int \
        --enable-sign-ext --enable-mutable-globals --enable-reference-types \
        --enable-multivalue pkg/texlab_bg.wasm -o pkg/texlab_bg.opt.wasm
      runHook postBuild
    '';

    installPhase = ''
      runHook preInstall
      mkdir -p $out
      cp pkg/texlab_bg.opt.wasm $out/texlab_bg.wasm
      cp pkg/texlab.js pkg/texlab.d.ts $out/
      runHook postInstall
    '';

    doCheck = false;
  };

  notices = pkgs.stdenv.mkDerivation {
    pname = "texlab-web-notices";
    inherit
      src
      version
      patches
      cargoDeps
      ;
    nativeBuildInputs = [
      pkgs.rustPlatform.cargoSetupHook
      pkgs.cargo
      pkgs.python3
    ];
    buildPhase = ''
      runHook preBuild
      python3 ${./notices.py} > NOTICES.md
      runHook postBuild
    '';
    installPhase = ''
      mkdir -p $out
      cp NOTICES.md $out/
    '';
  };
in
pkgs.symlinkJoin {
  name = "texlab-web-${version}";
  paths = [
    wasm
    notices
  ];
}
