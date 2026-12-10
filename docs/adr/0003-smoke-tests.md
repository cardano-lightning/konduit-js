# 0003. Smoke tests run against production builds

Status: Accepted, 2026-12-10

## Context

A runtime crash (`decimal.js-i18n`) passed type check and build. Unit tests
never touch the bundle.

## Decision

Playwright loads the production build, served locally on `127.0.0.1`, under both
bases (`/` and `/konduit-js/`), and fails on any page error or `console.error`.

## Consequences

- Catches bundling and base-path regressions.
- No test reaches a page that formats amounts yet, so the original bug would
  still pass.
