# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-20

### Added

- Live turn capsule in the session header at contract slot `session.header`: `~54.3 tok/s · 2.3s · $0.00`,
  cleared two seconds after the turn settles.
- Hover details with output tokens, active time, time to first token and turn cost.
- Token estimates while a step streams, marked with `~`, replaced by the provider's own counts once the
  step ends.
- Run history panel, opened by pressing the capsule or from the side panel's **+** menu: per-model cards
  with a p50 headline, a p10 to p90 band, a p95 marker and the average cost, a bar chart of the latest
  60 turns, and a table of the latest 24.
- 24h / 7d / all time ranges and a per-model filter for the panel.
- Settings page with a header toggle, a cost toggle and Clear history, with the recorded turn count on the
  clear row.
- Global stores `placement` and `history`; the history keeps the latest 500 turn/model records on this
  device.
- English locale; no additional locales yet.

### Notes

- Derived from `@kyan-plugins/run-meter` by Kyan Bosman (MIT). The turn-meter arithmetic, run-history
  bookkeeping and percentile summaries come from that plugin; the interface is rebuilt for the
  Psychoscript GUI plugin contract `1.20` as plain CommonJS with no build step. The upstream copyright
  notice is kept in `LICENSE`.
- Not included in this release: the assistant-footer rate, the composer pill, and locales other than
  English.
