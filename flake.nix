{
  description = "LaTeX for Vienna: the plugin, built";

  inputs = {
    # Vienna pins the builder, and the packages the plugin imports
    # (@aufbau/vienna-plugin, @aufbau/vienna-project); its end-to-end
    # tests run in the same commit (scripts/vienna.ts).
    vienna.url = "github:gleachkr/Vienna";
    nixpkgs.follows = "vienna/nixpkgs";
    systems.url = "github:nix-systems/default";
  };

  outputs =
    {
      vienna,
      nixpkgs,
      systems,
      ...
    }:
    let
      eachSystem = nixpkgs.lib.genAttrs (import systems);
    in
    {
      packages = eachSystem (system: {
        # The folder Vienna fetches the plugin from: plugin.json, its
        # scripts, its licence and notices.
        default = vienna.lib.buildPlugin {
          pkgs = nixpkgs.legacyPackages.${system};
          pname = "vienna-latex";
          version = "0.1.0";
          src = ./.;
          # Update when bun.lock changes: set it to nixpkgs.lib.fakeHash,
          # build, and take the hash Nix says it got (left as it was, Nix
          # may reuse what it has under the old one).
          depsHash = "sha256-/r4DnW8q6ylMojZsnPvFQQb6eAgvYA2xUF2yWi8juqY=";
        };
      });

      devShells = eachSystem (system: {
        default = vienna.devShells.${system}.default;
      });
    };
}
