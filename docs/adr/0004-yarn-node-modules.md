# 0004. Yarn with the node-modules linker

Status: Accepted, 2026-12-10

## Context

Vite 8 dropped support for Yarn PnP.

## Decision

Stay on Yarn 4, with `nodeLinker: node-modules`.

## Consequences

- No package manager migration.
