# Run Meter 鈥?module contract

This file is the single source of truth for the modules of `gui/*.js`. Read it fully before writing code.

## Product

A Psychoscript GUI plugin (contract `1.20`, plain CommonJS, no build step) that adds:

1. **Live turn meter** in the session header, at the end of the header before the usage numbers
   (`session.header` slot, order 4): `~54.3 tok/s 路 2.3s 路 $0.00`, clearing two seconds after a turn settles.
2. **Hover tooltip** with output tokens, active time, time to first token, and turn cost.
3. **Run history panel** (side region tab): per-model summary cards (p50 headline, p10鈥損90 band, p95
   marker, average cost), a trend chart of the latest 60 turns, a recent-turns table, with
   24h / 7d / all and model filters.
4. **Settings page** with a header toggle, a cost toggle, and Clear history.
5. A `session.panel` + menu entry that opens the history tab.

Out of scope for this version: composer pill, assistant-footer rate, multiple locales, SVG charts.

## Hard rules

- Plain CommonJS. `"use strict"`, `module.exports = { ... }`. No ESM, no JSX, no TypeScript, no bundler.
- The only allowed `require`s are `require("@opencode/ui")` in modules that build nodes (`header.js`,
  `panel.js`, `settings.js`) and `require("./meter")` for the formatters. `history.js` requires nothing.
  Never require `./init`.
- Forbidden: `document`, `window`, `requestAnimationFrame`, `setInterval`, `MutationObserver`, CSS files,
  class names, `effect`, `solid-js`, `@opencode/plugin/gui`, `@opencode/client`.
- A render callback must be synchronous and side-effect free: no store writes, no requests, no mutation of
  `deps` state. The one exception is the plugin's own memo cache in `init.js` (`readSteps` remembers the last
  parsed page per session), which is bounded and never written to disk.
- Every user-facing string comes from `deps.t(key, args)`. No hardcoded English in code.
- Style with semantic tokens only (`text-strong`, `text-weak`, `text-faint`, `surface-1`, `border-weak`,
  `accent`, `status-*`). No hex colors.
- Give repeated siblings a stable `key`. Keep list keys unique inside one render.
- Comments in English, short, only where the code is not obvious.
- Numbers are formatted by `meter.js` helpers, never inline `toFixed`.

## Reference material

- API reference (the reference generated from `plugins/opencode.d.ts`, contract 1.21):
  - UI nodes: lines 757鈥?40
  - Layout/text/button/switch/select/segmented/pill/tooltip props: lines 2034鈥?260 and 2388鈥?700
  - Semantic color tokens: lines 841鈥?03
  - Panel / Slot / SettingsPage / ComposerPill specs: lines 4012鈥?370
  - `plugin.toml`: lines 5376鈥?403
- Working example of the exact style: the `opencode-token-totals` plugin's `gui/init.js`
  (also its `gui/format.js`, `stats.js`, `locales/en.json`).
- Original implementation whose arithmetic we keep (read-only, do not copy its UI):
  the `@kyan-plugins/run-meter` package's `src/` folder.

## Data shapes

### Step (one assistant message, normalized)

```js
{
  id: "msg_...",
  created: 1797725234721,          // ms since epoch, required
  streamed: 1797725237700,         // optional, end of streaming
  completed: 1797725238544,        // optional
  firstToken: 1797725236012,       // optional
  tokens: { output: 219, reasoning: 223 },   // optional
  cost: 0,                         // optional
  content: [ { type: "reasoning", time: { created: 1797725236012 } } ], // optional
  firstOutput: 1797725236012       // optional
}
```

Steps are passed **in chronological order** (`created` ascending). The caller guarantees this.

### Sample (one recorded turn per model)

```js
{
  timestamp: 1797725300000,   // ms, when the turn finished
  sessionID: "ses_...",
  turnKey: "ses_...:turn-id",
  providerID: "opencode",
  modelID: "deepseek-v4.1-flash",
  output: 219,                // output tokens
  reasoning: 223,             // reasoning tokens
  duration: 3214,             // ms of streaming time, >= 0
  ttft: 540,                  // optional, ms
  cost: 0                     // optional, USD
}
```

### Placement (settings store)

```js
{ header: true, cost: true }
```

## Locale keys (exact 鈥?every key below must exist in `gui/locales/en.json`)

```
meter.rate            "{{rate}} tok/s"
meter.rate.live       "~{{rate}} tok/s"
meter.starting
meter.empty
meter.cost            "{{cost}}"
meter.output
meter.tokens.one      "{{count}} token"
meter.tokens.other    "{{count}} tokens"
meter.time
meter.ttftRow
meter.costRow
meter.openHistory

history.title
history.scope
history.empty
history.emptyHint
history.range
history.range.24h
history.range.7d
history.range.all
history.modelFilter
history.allModels
history.allModelsMixed
history.rangeEmpty
history.rangeEmptyHint
history.models
history.legend.p50
history.legend.p95
history.trend
history.recent
history.time
history.model
history.tpsColumn
history.ttftColumn
history.costColumn
history.turns.one     "{{count}} turn"
history.turns.other   "{{count}} turns"
history.tps
history.ttft
history.cost
history.missing       "鈥?
history.p95           "p95 {{value}}"
history.bandSingleAria  "{{metric}}: {{value}}"
history.bandAria        "{{metric}}: p10 {{p10}}, p50 {{p50}}, p90 {{p90}}, p95 {{p95}}"
history.lastTurns.one   "last {{count}} turn"
history.lastTurns.other "last {{count}} turns"
history.trendAria       "Throughput trend for {{model}}"
history.trendRange      "{{min}} to {{max}} tok/s"
history.trendMissing

settings.title
settings.publisher
settings.description
settings.section.placement
settings.header
settings.headerDescription
settings.cost
settings.costDescription
settings.section.data
settings.clear
settings.clearDescription
settings.count.one    "{{count}} turn recorded"
settings.count.other  "{{count}} turns recorded"
```

Use `t(key, { count })` for `.one`/`.other`; the host picks the plural form.

## Module contracts

### `gui/meter.js`

```js
module.exports = { turnMeter, estimateTokens, formatRate, formatDuration, formatCost }
```

`turnMeter(steps, opts) -> TurnMeter | undefined`

- `opts`: `{ now: number, running: boolean, settleMs?: number, firstOutput?: (step) => number | undefined }`
- `end = max(step.completed ?? step.streamed ?? step.created)` over the steps
- return `undefined` when `!opts.running && opts.now - end > (opts.settleMs ?? 12000)`
- `settled = steps.every((step) => step.streamed !== undefined)`
- `cutoff = opts.running ? opts.now : end`
- `output = 危 (step.tokens ? step.tokens.output + step.tokens.reasoning : (settled ? 0 : estimateTokens(step.content)))`
- `duration = 危 max(0, (step.streamed ?? step.completed ?? cutoff) - step.created)`
- `ttft`: the first step's, `max(0, (opts.firstOutput?.(first) ?? first.firstOutput ?? firstPartOutput(first)) - first.created)`,
  where `firstPartOutput` returns `content[0].time.created` for a reasoning or tool part, else `undefined`;
  `undefined` when not known
- returns `{ turnId, rate, estimated, ttft, cost, output, duration, running }`:
  - `turnId = steps[0]?.id`
  - `rate = output > 0 && duration > 0 ? output / (duration / 1000) : undefined`
  - `estimated = !settled`
  - `cost = 危 (step.cost ?? 0)`
  - `running = !!opts.running`
- returns `undefined` when `steps` is empty

`estimateTokens(content) -> number`: count characters with `charCodeAt(0) <= 0x7f` as narrow, the rest as
wide, over `text` and `reasoning` parts; `Math.ceil(narrow / 4) + wide`.

`formatRate(rate) -> "54.3"` 鈥?`toFixed(1)`.
`formatDuration(ms) -> "842ms" | "2.3s" | "12s"` 鈥?`<1000`: rounded ms; `<10000`: one decimal of seconds;
else rounded seconds.
`formatCost(cost) -> "$0.0042" | "$0.003" | "$1.20"` 鈥?`0 < c < 0.001`: 4 decimals; `0 < c < 0.01`: 3;
else 2; always prefixed `$`. Zero reads `$0.00`.

### `gui/header.js`

```js
module.exports = { renderHeader }
```

`renderHeader(view, deps) -> UiNode | undefined`

- `deps`: `{ meter, showCost: boolean, t, onOpen: () => void }`
- `undefined` when `deps.meter` is undefined
- Label: rate (`meter.rate.live` when `estimated`, else `meter.rate`), then `formatDuration(ttft)` bare,
  then `t("meter.cost", { cost: formatCost(cost) })` when `showCost`; parts joined with `" 路 "`.
  When there is neither a rate nor a ttft: `t("meter.starting")` while running, else `t("meter.empty")`.
- Tooltip content: rows of label + value, right-aligned values, tabular figures:
  - `t("meter.output")` 鈫?`(estimated ? "~" : "") + t("meter.tokens", { count: Math.round(output) })`
  - `t("meter.time")` 鈫?`formatDuration(duration)`
  - `t("meter.ttftRow")` 鈫?`formatDuration(ttft)`, only when known
  - `t("meter.costRow")` 鈫?`formatCost(cost)`, only when `showCost`
- Built with `ui.tooltip({ side: "bottom", align: "start", gap: 6 }, [trigger, content])`; the trigger is a
  compact ghost button whose text is the label, with `onPress: deps.onOpen`, `help: t("meter.openHistory")`
  used as its accessible label (`label`), size `small`, variant `ghost`, `noWrap`.
- Keep the whole node compact: it lives inside the header row. Do not wrap it in a column or add padding
  beyond the button's own.

### `gui/history.js`

```js
module.exports = {
  HISTORY_LIMIT,   // 500
  normalizeSamples, sampleKey, mergeSamples, recordTurn,
  summarizeModels, recentSamples, sampleRate, percentile, sharedDomain,
}
```

- `normalizeSamples(value) -> samples[]`: validate a plain-data value read from the store. Accept only rows
  with finite numbers `timestamp`, `output`, `reasoning`, `duration` and non-empty strings `sessionID`,
  `turnKey`, `providerID`, `modelID`; keep `ttft`/`cost` only when finite; sort by `timestamp` ascending;
  keep the last `HISTORY_LIMIT`.
- `sampleKey(sample) -> "turnKey:provider/model"`.
- `mergeSamples(current, incoming) -> samples[]`: dedupe by `sampleKey` (incoming wins), sort ascending,
  keep the last `HISTORY_LIMIT`.
- `recordTurn(turn) -> samples[]`: `turn = { timestamp, sessionID, turnKey, steps }` where a step is
  `{ model: { providerID, id }, created, streamed?, completed?, output?, reasoning?, cost?, firstOutput? }`.
  Only steps with `output !== undefined` count. Group steps by `providerID/id`. Per group: sum `output`,
  sum `reasoning`, skip the group when `output + reasoning === 0`, `duration = 危 max(0, (streamed ?? completed
  ?? created) - created)`, `ttft` from the earliest step that has `firstOutput` (`max(0, firstOutput - created)`),
  `cost` = sum of defined costs, or `undefined` when none is defined. One sample per group.
- `summarizeModels(samples) -> ModelSummary[]` with
  `{ key, providerID, modelID, turns, tpsP10, tpsP50, tpsP90, tpsP95, ttftP10, ttftP50, ttftP90, ttftP95,
  averageCost }`, sorted by `turns` descending then `key` ascending. `averageCost` averages defined costs.
- `recentSamples(samples, limit = 24)`: newest first.
- `sampleRate(sample)`: `(output + reasoning) > 0 && duration > 0 ? tokens / (duration / 1000) : undefined`.
- `percentile(values, fraction)`: sorted, `Math.max(0, Math.ceil(fraction * n) - 1)`, `undefined` when empty.
- `sharedDomain(values)`: min/max of defined values; a single value gets 卤10% padding (at least 卤1), clamped
  at 0 for the low end; `undefined` when nothing is defined.

### `gui/history-panel.js`

```js
module.exports = { renderHistory, RANGES, TREND_LIMIT /* 60 */, RECENT_LIMIT /* 24 */ }
```

`renderHistory(view, deps) -> UiNode`

- `deps`: `{ samples, now: number, t, format: { rate, duration, cost }, time: { short(ms, now), full(ms) },
  state: { range: "24h"|"7d"|"all", model: "" }, onState: (patch) => void, summarizeModels, recentSamples,
  sampleRate, sharedDomain }` (the data helpers come from `history.js`, injected by `init.js`; the panel
  never requires them itself)
- `RANGES = [{ id: "24h", label: "history.range.24h", window: 86400000 }, { id: "7d", ... 604800000 },
  { id: "all", ... undefined }]`
- Filtering: `timestamp >= now - window` (all ranges keep everything), plus the model key when `state.model`
  is set. A `state.model` that no longer exists selects all models 鈥?do not crash, just treat it as `""`.
- Layout, top to bottom, inside a scrollable column with `pad: 12, gap: 12`:
  1. scope line (`history.scope`, size 11, `text-faint`)
  2. empty state when `samples` is empty (`history.empty` + `history.emptyHint`)
  3. filter row: range buttons (small buttons in a `surface-1` radius-6 pad-2 row; `neutral` + `pressed`
     for the selected one, `ghost-muted` otherwise), and a `ui.select` of models (`history.allModels` plus
     one option per model with history, label `"modelID 路 providerID"`), right-aligned, `minW: 0` so it
     truncates; label `history.modelFilter`
  4. filtered-empty state (`history.rangeEmpty` + `history.rangeEmptyHint`)
  5. Models section: heading `history.models`, legend `p50` / `p95`, then one card per summary:
     model name (tabular, `dir: "auto"`, truncated, help = `providerID/modelID`), turn count, provider line,
     and three metric blocks: Throughput, First token, Cost. Each metric shows its p50 (or `history.missing`),
     a p95 tail caption when it differs from p50, and a band when all four percentiles and the shared domain
     exist. The band is a single row: a 6 pt `surface-3` track (radius 999) holding an `accent` fill
     from p10 to p90 split at the p50 position, a 1 pt p50 tick and a 3 pt p95 marker (both
     `text-strong`), and the p10 / p90 values printed on the line above. Never stack nodes inside a
     `ui.box`: the host lays its children out in flow, so a second full-width child lands beside the
     track and paints outside the card. A single-turn model shows one value instead of a band
     (`history.bandSingleAria` for `label`).
  6. Trend section: heading `history.trend`, caption (`selectionLabel` + `history.lastTurns` /
     `history.turns`), and the chart. The chart is a **bar chart**, not a line: a fixed-height row (40 pt)
     of up to `TREND_LIMIT` equal-width columns, each a `col` with `grow: 1` holding a spacer (`grow` = 1-value)
     and a 2 pt `accent` bar (`grow` = value); turns without a rate render an empty gap. Scale the max and
     min rate as text at the right, `formatRate`. Give the chart `role: "img"` and a `label` built from
     `history.trendAria`, `history.trendRange` and the turn count. When no sample in the window has a rate,
     show `history.missing` + `history.trendMissing` instead.
  7. Recent section: heading `history.recent`, a table of `RECENT_LIMIT` rows: Time (local time, date added
     when not today), Model (truncated, help = provider/model), tok/s, First token, Cost. Use a `row` per
     line with fixed column widths and `noWrap`/`truncate` on the model column; header row in `text-faint`.
     Drop the time column and the cost column at narrow widths using `deps` ... NOT available; instead lay
     the columns out with `grow` shares so they compress, and always keep all five columns.
- Every node built here must be cheap: derive everything from `deps` synchronously.

### `gui/settings.js`

```js
module.exports = { renderSettings }
```

`renderSettings(view, deps) -> UiNode`

- `deps`: `{ placement, t, onChange: (patch) => void, onClear: () => void, sampleCount: number }`
- One `ui.settingsList` for placement rows (`run-meter-header`, `run-meter-cost`), each with a `ui.switch`
  bound to `placement` and calling `onChange({ header })` / `onChange({ cost })`.
- One `ui.settingsList` for data: a row `run-meter-clear` with a neutral small button calling `onClear`,
  disabled while `sampleCount === 0`, and a description that includes `t("settings.count", { count })`.
- Above the lists, a short publisher/description line (`settings.publisher` 路 `settings.description`),
  size 11, `text-faint`.

## Output rules for every module

- File starts with `"use strict"`.
- Export exactly the names above, nothing else.
- No dead code, no TODOs, no commented-out blocks.
- The module must not reference any other module of this plugin (`require("./history")` etc.) 鈥?the
  wiring lives in `init.js`.
- No JS runtime is on PATH for a syntax check, so be careful: a parse error stops the plugin from loading.
  The coordinator verifies by loading the plugin and reading the host log and the plugin console. Re-read
  your own file once, end to end, before reporting done.
