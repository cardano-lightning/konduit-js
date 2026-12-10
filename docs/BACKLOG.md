# Backlog

Work we've agreed is worth doing but haven't scheduled. When an item is picked
up, move the detail into a proposal under `proposals/` or just do it and delete
the entry. "Leads" are what a quick look at the code turned up, not a diagnosis.

## App: bugs

### "No active channels" shown when there is one

Leads: the text comes from `apps/konduit-app/src/components/ChannelsMax.vue`.
`activeChannels` filters `konduitConsumer.value.channels` on
`channel.isOperational`. Both are reads through the consumer object rather than
the store's `_channels` ref, which is what `store.ts` updates on
`channel-tx-submitted` / `channel-squashed`. Check whether this is a reactivity
gap (it doesn't recompute) or `isOperational` being false for a channel the user
thinks is open (e.g. pending on-chain).

### The (i) next to "Effective channel capacity" isn't clickable

Leads: `ChannelsMax.vue` renders `<Info />` (`components/icons/Info.vue`), a
bare icon with no handler or tooltip. Same for "Largest effective capacity".
Decide what it explains, then make it a real button with an accessible label.

### Two different ellipses

Leads (the reported symptom isn't pinned down yet): there are two `abbreviate`
functions, `src/utils/formatters.ts` and `src/utils/str.ts`, both using three
dots `...`. The throbbers use the single character `…`, and some rows truncate
with CSS `text-overflow: ellipsis`, which renders `…`. Pick one (`…`), and
remove the duplicate `abbreviate`.

## App: features and design

### Make the app i18n-ready

Get user-facing strings out of the templates and into message catalogues, and
route number, currency and date formatting through one locale setting
(`composables/l10n.ts` already does some of this). One locale to start with is
fine. The goal is that adding a second one is only a translation job. See also
the note on `decimal.js-i18n` in the testing items below.

### Use our logo

There's now an `apps/konduit-app/public/logo.png` (untracked) alongside the
existing `components/KonduitLogo.vue` used in `TheHeader` and `LaunchPage`. Use
it consistently in the header, launch page, PWA icons (`pwa-assets.config.ts`)
and favicon.

### Splash screen while loading

Nothing renders until the JS bundle and the konduit wasm (1.3 MB) have loaded
and `main.ts` has mounted the app, so first load shows a blank page. Put a
static splash in `index.html` (logo plus a throbber), which shows before any JS
runs and is removed on mount. Also set the PWA manifest's `background_color` so
the OS launch screen matches.

### Support CIP-30 wallets?

Open question, not yet a decision. Today there's the embedded wallet, and the
channel-open flow already has a wallet-select step
(`ChannelOpenWalletSelectPage.vue`). Work out what CIP-30 would cover (funding
channel opens? signing closes?), and how it interacts with the embedded wallet
and the Cardano connector.

### Two views of the same data: by transaction or by channel

L1 events can be grouped by tx id or by channel. Offer both views over one data
source, rather than two screens that each derive their own.

### History

Reports 10 txs regardless. probably hard coded

## Platform

### Bump the konduit wasm

`packages/konduit-consumer/wasm/konduit_wasm*` is vendored and imported from
`txBuilder.ts`, `consumer/core.ts` and `cardano/tx.ts`. The new version may have
a very different API. Scope the change before starting, and keep the wasm
boundary to those few modules so the rest of the app doesn't feel it.

### Change the Cardano connector

The connector URL comes from `VITE_CARDANO_CONNECTOR_URL` (`src/env.ts`,
`.env.preprod`) and the user can edit it in `EditCardanoConnectorURLPage`.
Decide what replaces the current one, and whether the stored URLs need
migrating.

## CI/CD and testing

### Rigorous CI/CD

Goal: iterate quickly without breaking things. At a minimum, every PR runs the
type check, unit tests, a production build, and the two checks below. Pushes to
`dev` deploy a preview (GitHub Pages). The next two items are the first concrete
pieces.

**Status (2026-12-10).** `.github/workflows/ci.yml` runs independent jobs so
nothing slow delays the live site. On pushes to `dev`, `build-pages` (plain Node
and corepack, no Nix) builds the Pages variant and `deploy` publishes it, with
no checks on that path. `test` (type check, both production builds, Playwright
smoke skeleton) runs on every PR and push alongside the deploy, so a red `test`
on `dev` means what just went live is broken. `nix` runs `nix build .#app` and
builds the dev shell. Still missing: the packages' vitest suites (`cardano-cli`
needs a real cardano-cli on PATH, which CI doesn't have) and the build-time
bundle check below. Trade-off: the non-Nix jobs set their Node major version in
`.github/actions/setup-js`, which must be kept in step with `flake.nix`, and
their Chromium comes from Playwright rather than nixpkgs.

### Smoke test the production build in a browser

**Why.** `decimal.js-i18n` crashed the built app at runtime with
`Decimal is not a constructor` while `vue-tsc` and `vite build` both passed.
Vite resolved its `"browser"` field (a UMD/CJS build) rather than the ESM build
the types describe, and the CJS interop only fails at runtime. Unit tests
wouldn't catch this: vitest resolves the Node/ESM entry, not `browser`, and
never touches the bundle. The app has no tests today.

**What.**

- Build with `vite build apps/konduit-app --mode preprod`, serve it with
  `vite preview`.
- A Playwright script visits every route in `apps/konduit-app/src/router.ts`
  (fresh profile, empty IndexedDB, then again with a wallet created) and fails
  on any `pageerror` or `console.error`.
- Get the browsers from nixpkgs (`playwright-driver.browsers`) in the flake,
  with the matching `@playwright/test` version pinned in yarn.
- Run it in CI.

**Done when.** Reintroducing the `decimal.js-i18n` bug (drop its alias in
`apps/konduit-app/vite.config.ts`) makes the test fail.

**Status (2026-12-10).** Skeleton in place (`apps/konduit-app/e2e/`, see
`notes/proposals/playwright-smoke-tests.md`): it checks that the app boots to
its first screen with no errors. It does **not** yet meet "done when": with the
alias removed the app still boots, because the launch screen never formats an
amount. That needs a page that does, which waits on the test plan.

### Build-time check for CJS-where-ESM-exists and duplicate packages

**Why.** The same bug left a second signature in the bundle: decimal.js was
included twice (`decimal.js` CJS via the i18n UMD wrapper, `decimal.mjs` for
everything else), so `Decimal.set({ precision: 50 })` in `main.ts` silently
didn't apply to the formatters. Both are detectable from sourcemaps in seconds,
without a browser.

**What.** A script run after `vite build --sourcemap` that reads every
`node_modules` source in the `.map` files and fails if:

1. one package is bundled from two different files of the same kind (e.g.
   `decimal.js` and `decimal.mjs`), or from two install paths; or
2. a CJS/UMD file is bundled from a package whose `package.json` also offers an
   ESM entry (`module`, or an `import` condition in `exports`).

Keep an explicit allowlist for accepted cases, each with a reason. At the time
of writing that's:

| Package                               | Why it's allowed                                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `qrcode`, `dijkstrajs`, `json-bigint` | CJS only, no ESM build exists                                                                                             |
| `bignumber.js`                        | Has ESM, but only reached via `json-bigint`'s `require()`, so there's one copy. Revisit if anything `import`s it directly |

**Done when.** It runs in CI and fails on the `decimal.js-i18n` case with the
alias removed.

Related: `decimal.js-i18n` hasn't been updated since 2022. Replacing it with
`Intl.NumberFormat` (which formats decimal strings in current browsers) would
remove the alias, and fits the i18n item above.
