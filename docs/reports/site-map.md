# konduit-app site map (as observed)

Observed from the code on 2026-12-10 (`apps/konduit-app/src/router.ts`,
`src/views/`). Describes what exists, not an intended design. Will drift.

## Shell

- `App.vue`: `RouterView` only, plus theme, PWA updates, toasts.
- `MainContainer`: page body; renders `NavBar` (home / pay / settings).
- `TheHeader`: logo, back link, `CurrencySwitch`.
- Router guard: without a wallet, every route except `launch` and `create`
  redirects to `launch`.

## Routes

```
/                                   home         HomePage
/launch                             launch       LaunchPage
/create                             create       CreatePage
/wallet                             wallet       WalletPage
/pay                                pay          PayPage
/settings                           settings     SettingsPage
/settings/edit/cardano-connector-url
                                    edit-cardano-connector-url
                                                 EditCardanoConnectorURLPage
/channels                           channel-list ChannelListPage
/channels/open-channel/wallet-selection
                                    channel-open-wallet-select
                                                 ChannelOpenWalletSelectPage
/channels/open-channel/embedded-wallet
                                    channel-open-with-embedded-wallet
                                                 ChannelOpenWithEmbeddedWalletPage
/channels/open-channel/embedded-wallet/top-up
                                    channel-open-embedded-wallet-top-up
                                                 ChannelOpenEmbeddedWalletTopUpPage
/channels/:tag                      channel-details   ChannelDetailsPage
/channels/:tag/payments             channel-payments  ChannelPaymentsPage
/channels/:tag/on-chain             channel-on-chain  ChannelOnChainPage
```

`:tag` routes resolve the channel from the store; unknown tag -> `/channels`.

## Key components per page

- LaunchPage: `KonduitLogo`, `ButtonGroup` (Import, Create).
- CreatePage: placeholder, no content.
- HomePage: `ChannelsMax`, `DataListing`, `ButtonGroup`, `ClockThrobber`.
- WalletPage: `WalletSummary`, `WalletBalance`, `NavBar`.
- PayPage: `InvoiceInput` (`QrScan`) then `InvoiceDetails` (`DataListing`,
  `FancyAmount`, `ChargingInProgressCallout`, throbbers).
- SettingsPage: `DataListing`.
- EditCardanoConnectorURLPage: `Form`.
- ChannelListPage: `DataListing`.
- ChannelOpenWalletSelectPage: `Card` per wallet option.
- ChannelOpenEmbeddedWalletTopUpPage: `WalletSummary`, `WalletBalance`,
  `Callout`.
- ChannelOpenWithEmbeddedWalletPage: `Form`, `DebugCallout`.
- ChannelDetailsPage: `FancyAmount`.
- ChannelPaymentsPage, ChannelOnChainPage: header and container only.

## Flow

```
launch --Import/Create--> home
home <-> pay <-> settings          (NavBar)
settings -> edit-cardano-connector-url -> settings
settings --forget--> launch
home -> channel-open-wallet-select -> channel-open-embedded-wallet-top-up
     -> channel-open-with-embedded-wallet -> home | pay (redirect target)
channel-list -> channel-details <-> channel-payments <-> channel-on-chain
```

## Loose ends

- `views/Bolt11Decoder.vue` is not imported anywhere.
- `create` route is a stub; Create on LaunchPage makes the wallet in place.
- Links to undefined route names: `payment-details` (ChannelPaymentsPage),
  `channel-open` (PayPage/InvoiceDetails).
- Comment at `router.ts:56` says `channels-list`; route is `channel-list`.
