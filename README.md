# Run Meter

Live turn throughput, time to first token and cost in the OpenCode Desktop session header, with a run history panel for the turns this device has recorded.

## Where it appears

- **Session header.** A compact capsule at the end of the header, beside the usage figures: `~54.3 tok/s · 2.3s · $0.00`. The rate, then time to first token, then the turn cost. It clears two seconds after the turn settles.
- **Hover.** Hovering the capsule lists the output tokens, the active (streaming) time, time to first token, and the turn cost.
- **Run history.** Press the capsule, or pick **Run history** from the session side panel's **+** menu, to open a tab with per-model cards, a trend chart and a table of recent turns.
- **Settings.** One page under the plugin, with a header toggle, a cost toggle and Clear history.

## How it works

The meter reads the session's assistant messages — the same message list the app already holds. It never calls a provider.

A settled turn uses the rate the TUI reports:

```text
(output tokens + reasoning tokens) / (streamed time / 1000)
```

While a step streams, its provider has not reported usage yet, so tokens are estimated from the text and reasoning received so far (about four ASCII characters or one non-ASCII character per token). The label keeps a `~` until the step's body ends, then drops it.

Time to first token comes from the first timestamp the message itself carries for text, reasoning or tool input, measured from the step's start. When a message has no such timestamp, the meter shows the rate and cost without a first-token figure.

The cost is the current turn only, summed over its steps. The context usage indicator beside it shows the session total.

## Run history

Turns are recorded as they finish, and only when they succeed: failed and interrupted runs are dropped, so their cost never enters the averages. A turn that switches model part-way through contributes once to each model it used, each with its own tokens, active time, cost and throughput.

The panel summarizes each model with a p50 headline, a p10 to p90 band and a p95 marker for throughput and time to first token, plus the average cost per turn. Bands share one scale per metric so models stay comparable. A bar chart plots the latest 60 turns, and a table lists the latest 24 with local time and cost. Two filters sit above both: 24h (the default), 7d or all, and all models or one model. The filters belong to the panel and are not saved.

Limits worth knowing:

- The history keeps the latest **500 turn/model records** in the plugin's global store, so it survives a window reload.
- It is **local to this device** and never synced. Clearing it deletes everything recorded here.
- Windows record independently. Two windows writing at the same moment can lose one record — last write wins.
- Turns still in flight are not recorded; a turn is added once, when it finishes.

## Install

```bash
opencode plugin add opencode-run-meter
```

Or point it at a local checkout — OpenCode loads a directory by path:

```bash
opencode plugin add C:/path/to/opencode-run-meter
```

The same thing in the global config, beside whatever you already have:

```jsonc
// ~/.config/opencode/opencode.json
{
  "plugins": [
    "C:/path/to/opencode-run-meter"
  ]
}
```

There is no build step: `gui/*.js` is plain CommonJS and loads as it is. The host must support the GUI plugin contract `1.20` (`@opencode/plugin` 2.2.0 or newer).

## Settings

Three controls on the plugin's settings page:

- **Session header** (on): the compact capsule in the header.
- **Show turn cost** (on): the cost in the capsule and in its hover details.
- **Clear history**: deletes every recorded turn on this device. The row shows how many turns are stored, and the button stays off while there are none.

## Relation to `@kyan-plugins/run-meter`

This plugin is derived from [`@kyan-plugins/run-meter`](https://github.com/kyan0045/opencode-plugins) by Kyan Bosman. It keeps that plugin's turn-meter arithmetic, run-history bookkeeping and percentile summaries, and rebuilds the interface for the Psychoscript GUI plugin API as plain CommonJS. Both are MIT licensed, and the upstream copyright notice is kept in [LICENSE](LICENSE). This port is maintained separately; report issues here rather than upstream. Running both plugins at once gives two header indicators, so keep only one enabled.

## Roadmap

Not in this version, planned next:

- The settled rate in the assistant footer.
- A composer pill toggle.
- More locales; English is the only one today.

## Compatibility

The GUI plugin API is experimental. A desktop release can change it, so check the release notes before assuming a newer app works unchanged.

## License

[MIT](LICENSE)
