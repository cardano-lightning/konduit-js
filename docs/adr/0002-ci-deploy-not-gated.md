# 0002. CI: deploy to Pages without waiting for tests

Status: Accepted, 2026-12-10

## Context

We want pushes to `dev` live quickly. The Nix build is slow.

## Decision

On pushes to `dev`, build with plain Node (no Nix) and deploy to GitHub Pages.
Tests and the Nix build run as separate jobs alongside.

## Consequences

- A red `test` on `dev` means the live preview is broken.
- The Node version in `.github/actions/setup-js` must match `flake.nix`.
