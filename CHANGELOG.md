# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- App Settings: version (`apps/konduit-app/package.json`) and commit (with
  `-dirty` for uncommitted changes). Nix passes the commit via
  `KONDUIT_GIT_REV`.

### Changed

- App version is `0.1.0`, read by the Nix package from `package.json`.

- Yarn: PnP dropped for `nodeLinker: node-modules` (Vite 8 doesn't support PnP).
  Run `yarn install` after pulling.
- Yarn pinned: `packageManager: yarn@4.19.0`.
- Vite 8, Vitest 5.
- `@konduit/cardano-keys`: await the new `ready` export before use.
- `konduit-consumer` vite lib build: ES only.
- App QR worker: ES module worker.
- Nix: shared nodejs/yarn for shell and package; build only the app and its
  deps.

### Removed

- `vite-plugin-top-level-await`, `rollup` pin, `vite-tsconfig-paths`.

### Fixed

- zbar bundled, no longer fetched from jsDelivr.
- Missing TS project references.
