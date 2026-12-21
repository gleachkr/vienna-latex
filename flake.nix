{
  description = "LaTeX for Vienna: the plugin, built";

  inputs = {
    # Vienna pins the builder, and the packages the plugin imports
    # (@aufbau/vienna-plugin, @aufbau/vienna-project); its end-to-end
    # tests run in the same commit (scripts/vienna.ts).
    vienna.url = "github:gleachkr/Vienna";
    nixpkgs.follows = "vienna/nixpkgs";
    systems.url = "github:nix-systems/default";
    # LaTeX's language server, built for the browser (texlab/).
    texlab = {
      url = "github:latex-lsp/texlab/v5.26.0";
      flake = false;
    };
  };

  outputs =
    {
      vienna,
      nixpkgs,
      systems,
      texlab,
      ...
    }:
    let
      eachSystem = nixpkgs.lib.genAttrs (import systems);
    in
    {
      packages = eachSystem (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          texlabWeb = import ./texlab {
            inherit pkgs;
            src = texlab;
            version = "5.26.0";
          };
        in
        {
          texlab = texlabWeb;

          # The folder Vienna fetches the plugin from: plugin.json, its
          # scripts, its licence and notices, and TexLab's WebAssembly
          # (which plugin.json pins: the builder checks it's this build).
          default = vienna.lib.buildPlugin {
            inherit pkgs;
            pname = "vienna-latex";
            version = "0.1.0";
            src = pkgs.runCommand "vienna-latex-source" { } ''
              cp -R ${./.} $out
              chmod -R u+w $out
              cp ${texlabWeb}/texlab_bg.wasm $out/texlab/
            '';
            # Update when bun.lock changes: set it to nixpkgs.lib.fakeHash,
            # build, and take the hash Nix says it got (left as it was, Nix
            # may reuse what it has under the old one).
            depsHash = "sha256-/r4DnW8q6ylMojZsnPvFQQb6eAgvYA2xUF2yWi8juqY=";
          };
        }
      );

      devShells = eachSystem (system: {
        default = vienna.devShells.${system}.default;
      });
    };
}
