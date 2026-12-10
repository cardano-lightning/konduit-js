{
  description = "Konduit: A Cardano to Bitcoin Lightning Network pipe";

  inputs = {
    flake-parts.url = "github:hercules-ci/flake-parts";
    jailed-agents.url = "github:andersonjoseph/jailed-agents";
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    git-hooks-nix.url = "github:cachix/git-hooks.nix";
    git-hooks-nix.inputs.nixpkgs.follows = "nixpkgs";
    treefmt-nix.url = "github:numtide/treefmt-nix";
    treefmt-nix.inputs.nixpkgs.follows = "nixpkgs";
  };

  outputs = inputs @ {flake-parts, ...}:
    flake-parts.lib.mkFlake {inherit inputs;}
    {
      imports = [
        inputs.git-hooks-nix.flakeModule
        inputs.treefmt-nix.flakeModule
      ];
      systems = ["x86_64-linux" "aarch64-darwin"];
      perSystem = {
        config,
        pkgs,
        ...
      }: let
        # Single source of truth for the JS toolchain (dev shell and package).
        # Keep `packageManager` in package.json in sync with yarn's version.
        nodejs = pkgs.nodejs_latest;
        yarn = pkgs.yarn-berry_4.override {inherit nodejs;};
      in {
        treefmt = {
          projectRootFile = "flake.nix";
          flakeFormatter = true;
          programs = {
            prettier = {
              enable = true;
              settings = {
                printWidth = 80;
                proseWrap = "always";
              };
            };
            alejandra.enable = true;
            rustfmt.enable = true;
          };
        };
        packages = {
          app = pkgs.callPackage ./nix/default.nix {
            repoRoot = ./.;
            # The sandbox has no .git; vite.config.ts reads this instead.
            gitRev = inputs.self.shortRev or inputs.self.dirtyShortRev or "unknown";
            inherit nodejs;
            yarn-berry_4 = yarn;
          };
        };
        pre-commit.settings.hooks = {
          treefmt.enable = true;
        };
        devShells = let
          system = pkgs.stdenv.hostPlatform.system;
          # Launch JS tools through yarn so they use the versions pinned in
          # yarn.lock and work from any directory in the repo.
          # `-T` runs the binary pinned in the root package.json; without it,
          # the one declared by the current workspace.
          yarnBin = {
            name,
            topLevel ? true,
          }:
            pkgs.writeShellScriptBin name ''
              exec ${yarn}/bin/yarn run ${pkgs.lib.optionalString topLevel "-T"} ${name} "$@"
            '';
          vite = yarnBin {name = "vite";};
          vitest = yarnBin {
            name = "vitest";
            topLevel = false;
          };
          vue-language-server = yarnBin {name = "vue-language-server";};
          vtsls = yarnBin {name = "vtsls";};
          vue-tsc = yarnBin {name = "vue-tsc";};
          ld-library-path = pkgs.lib.makeLibraryPath [
            pkgs.stdenv.cc.cc.lib
            pkgs.bzip2
            # add more only if you hit further .so errors (e.g. pkgs.zlib)
          ];
          commonPackages = [
            nodejs
            yarn
            yarn.yarn-berry-fetcher
            pkgs.typescript-language-server
            pkgs.yarn-bash-completion
            vite
            vitest
            vtsls
            vue-language-server
            vue-tsc
          ];
          commonShellHook = ''
            ${config.pre-commit.installationScript}
          '';
          # Browsers for the e2e smoke tests (apps/konduit-app/e2e). They come
          # from nixpkgs, so Playwright never downloads any. `@playwright/test`
          # in apps/konduit-app/package.json must be pinned to exactly
          # `pkgs.playwright-driver.version`.
          playwrightEnv = {
            PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
            PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
            PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
          };
          # Heavy, optional tooling (sandboxed coding agents). Only used by the
          # `extra` shell: `nix develop .#extra`.
          jailedAgents = let
            jailed = inputs.jailed-agents.lib.${system};
            jail = jailed.internals.jail;
            baseJailOptions = [
              jail.combinators.network
              jail.combinators.time-zone
              jail.combinators.no-new-session
              jail.combinators.mount-cwd
              (jail.combinators.try-fwd-env "PKG_CONFIG_PATH")
              (jail.combinators.try-fwd-env "LD_LIBRARY_PATH")
              (jail.combinators.try-fwd-env "CARDANO_NODE_NETWORK_ID")
              (jail.combinators.try-fwd-env "CARDANO_NODE_SOCKET_PATH")
            ];
            extraReadwriteDirs = [
              "/home/paluh/.config/cabal" # exactly the path it complains about
              "/home/paluh/.cache/cabal" # also include the classic cabal dir (safe)
              "/home/paluh/.cabal-devx" # also include the classic cabal dir (safe)
              "/home/paluh/.local/state/cabal" # also include the classic cabal dir (safe)
              "/home/paluh/.local/bin/cabal-plan" # also include the classic cabal dir (safe)
              "/home/paluh/.local/bin/ghcid" # also include the classic cabal dir (safe)
              "/home/paluh/.config/opencode"
              "/home/paluh/.local/share/opencode"
              "/home/paluh/.cache/opencode"
              "/home/paluh/projects/cl/"
              "/home/paluh/programming/cardano/mgdoc"
            ];
            extraPkgs =
              commonPackages
              ++ [
                pkgs.stdenv.cc.cc.lib
              ];
          in [
            (jailed.makeJailedOpencode {
              inherit baseJailOptions extraPkgs extraReadwriteDirs;
              env = {
                LD_LIBRARY_PATH = ld-library-path;
              };
            })
            (jailed.makeJailedOpencode {
              name = "jailed-bash";
              pkg = pkgs.bashInteractive;
              inherit baseJailOptions extraPkgs extraReadwriteDirs;
            })
          ];
        in {
          default = pkgs.mkShell {
            name = "konduit-js-shell";
            nativeBuildInputs = [
              config.treefmt.build.wrapper
            ];
            packages = commonPackages;
            env = playwrightEnv;
            shellHook = ''
              ${commonShellHook}
              echo 1>&2 "Welcome to the development shell! (heavier tooling: nix develop .#extra)"
            '';
          };
          extra = pkgs.mkShell {
            name = "konduit-js-shell-extra";
            nativeBuildInputs =
              [
                config.treefmt.build.wrapper
              ]
              ++ jailedAgents;
            packages = commonPackages;
            env = playwrightEnv;
            shellHook = ''
              ${commonShellHook}
              echo 1>&2 "Welcome to the extra development shell (with jailed agents)!"
            '';
          };
        };
      };
      flake = {
        nixosModules.default = import ./nix/nixos.nix inputs.self;
      };
    };
}
