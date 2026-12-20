"use strict"

const ui = require("@opencode/ui")

// Range bands: a window in milliseconds, or undefined for everything.
const RANGES = [
  { id: "24h", label: "history.range.24h", window: 86_400_000 },
  { id: "7d", label: "history.range.7d", window: 604_800_000 },
  { id: "all", label: "history.range.all", window: undefined },
]

const TREND_LIMIT = 60
const RECENT_LIMIT = 24

// Grow shares keep all five recent columns while they compress in a narrow panel.
// Time and cost take wider shares so a HH:MM time and a four-decimal cost still fit.
const TABLE_COLUMNS = [
  { id: "time", label: "history.time", grow: 7, align: "start" },
  { id: "model", label: "history.model", grow: 5, align: "start" },
  { id: "rate", label: "history.tpsColumn", grow: 4, align: "end" },
  { id: "ttft", label: "history.ttftColumn", grow: 5, align: "end" },
  { id: "cost", label: "history.costColumn", grow: 7, align: "end" },
]

// The host decodes a frozen props object once, so shared text styles are made here.
const SCOPE = Object.freeze({ size: 11, color: "text-faint", lineHeight: 16, wrap: true })
const EMPTY_TITLE = Object.freeze({ size: 13, color: "text-strong", weight: "medium", wrap: true })
const EMPTY_HINT = Object.freeze({ size: 11, color: "text-faint", lineHeight: 16, wrap: true })
const HEADING = Object.freeze({ size: 11, color: "text-faint", weight: "medium", noWrap: true, truncate: true })
const CAPTION = Object.freeze({ size: 10, color: "text-faint", tabular: true, noWrap: true, truncate: true })
const LEGEND = Object.freeze({ size: 10, color: "text-faint", noWrap: true, truncate: true })
const MODEL = Object.freeze({ size: 13, color: "text-base", weight: "medium", tabular: true, noWrap: true, truncate: true })
const PROVIDER = Object.freeze({ size: 11, color: "text-faint", noWrap: true, truncate: true })
const TURNS = Object.freeze({ size: 11, color: "text-faint", tabular: true, noWrap: true, truncate: true })
const METRIC_LABEL = Object.freeze({ size: 11, color: "text-faint", weight: "medium", noWrap: true, truncate: true })
const METRIC_VALUE = Object.freeze({
  size: 13,
  color: "text-strong",
  weight: "medium",
  tabular: true,
  noWrap: true,
  truncate: true,
})
const METRIC_MISSING = Object.freeze({ size: 13, color: "text-faint", tabular: true, noWrap: true, truncate: true })
const METRIC_TAIL = Object.freeze({ size: 10, color: "text-faint", tabular: true, noWrap: true, truncate: true })
const BAND_END = Object.freeze({
  size: 10,
  color: "text-faint",
  tabular: true,
  noWrap: true,
  truncate: true,
  minW: 28,
  shrink: false,
})
const SCALE = Object.freeze({ size: 10, color: "text-faint", tabular: true, noWrap: true, truncate: true })
const MISSING_LINE = Object.freeze({ size: 11, color: "text-faint", noWrap: true, truncate: true })
const MISSING_HINT = Object.freeze({ size: 10, color: "text-faint", lineHeight: 14, wrap: true })
const COLUMN_HEAD = Object.freeze({ size: 9, color: "text-faint", noWrap: true, truncate: true })
const TIME_CELL = Object.freeze({ size: 10, color: "text-muted", tabular: true, noWrap: true, truncate: true })
const MODEL_CELL = Object.freeze({ size: 10, color: "text-base", noWrap: true, truncate: true })
const NUMBER_CELL = Object.freeze({ size: 10, color: "text-base", tabular: true, noWrap: true, truncate: true })

function panel(children) {
  return ui.col({ w: "full", h: "full", pad: 12, gap: 12, scrollY: true }, children)
}

// The sample's model, as `summarizeModels` keys its summaries.
function sampleModelKey(sample) {
  return `${sample.providerID}/${sample.modelID}`
}

// The sample's identity, as `history.js` keys its samples.
function sampleRowKey(sample) {
  return `${sample.turnKey}:${sample.providerID}/${sample.modelID}`
}

function clampPercent(value) {
  if (value < 0) return 0
  if (value > 100) return 100
  return value
}

// A compact local clock: 24-hour and a numeric date keep the whole value inside the column.
function formatTime(timestamp, now) {
  const date = new Date(timestamp)
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  if (date.toDateString() === new Date(now).toDateString()) return time
  return `${date.toLocaleDateString(undefined, { month: "numeric", day: "numeric" })} ${time}`
}

function emptyState(t, titleKey, hintKey, key) {
  return ui.col({ key, w: "full", gap: 4, pad: 16 }, [
    ui.text(t(titleKey), EMPTY_TITLE, { key: `${key}/title` }),
    ui.text(t(hintKey), EMPTY_HINT, { key: `${key}/hint` }),
  ])
}

function filterRow(props) {
  const { t, range, summaries, modelKey, onState } = props

  const buttons = RANGES.map((entry) =>
    ui.button({
      key: `ranges/${entry.id}`,
      text: t(entry.label),
      size: "small",
      variant: entry.id === range.id ? "neutral" : "ghost-muted",
      pressed: entry.id === range.id,
      onPress: () => onState({ range: entry.id }),
    }),
  )

  const options = [{ value: "", label: t("history.allModels") }]
  for (const entry of summaries) {
    options.push({ value: entry.key, label: `${entry.modelID} · ${entry.providerID}` })
  }

  return ui.row({ key: "filters", w: "full", gap: 8, align: "center" }, [
    ui.row(
      {
        key: "filters/ranges",
        gap: 2,
        align: "center",
        fill: "surface-1",
        radius: 6,
        pad: 2,
        shrink: false,
        role: "group",
        label: t("history.range"),
      },
      buttons,
    ),
    ui.select({
      key: "filters/model",
      grow: 1,
      minW: 0,
      value: modelKey,
      label: t("history.modelFilter"),
      placeholder: t("history.allModels"),
      options,
      onChange: (event) => onState({ model: event.value || "" }),
    }),
  ])
}

function legendRow(t) {
  return ui.row({ key: "models/legend", gap: 10, align: "center", shrink: false }, [
    ui.row({ key: "models/legend/p50", gap: 4, align: "center" }, [
      ui.box({ w: 1, h: 8, fill: "text-strong" }),
      ui.text(t("history.legend.p50"), LEGEND),
    ]),
    ui.row({ key: "models/legend/p95", gap: 4, align: "center" }, [
      ui.box({ w: 3, h: 8, radius: 999, fill: "text-strong" }),
      ui.text(t("history.legend.p95"), LEGEND),
    ]),
  ])
}

// The band is one row: the fill and its markers are ordinary flow children of the gray track,
// so nothing is laid out beside the track and nothing paints outside the card.
function bandRow(props) {
  const { t, format, scope, label, p10, p50, p90, p95, domain } = props

  const place = (value) => {
    const min = domain[0]
    const max = domain[1]
    if (!(max > min)) return 50
    return clampPercent(((value - min) / (max - min)) * 100)
  }

  const single = p10 === p95
  const accessible = single
    ? t("history.bandSingleAria", { metric: label, value: format(p50) })
    : t("history.bandAria", {
        metric: label,
        p10: format(p10),
        p50: format(p50),
        p90: format(p90),
        p95: format(p95),
      })

  const ends = single
    ? ui.row({ key: `${scope}/ends`, w: "full", gap: 6, align: "center" }, [
        ui.text(format(p50), BAND_END, { key: `${scope}/ends/value` }),
      ])
    : ui.row({ key: `${scope}/ends`, w: "full", gap: 6, align: "center" }, [
        ui.text(format(p10), BAND_END, { key: `${scope}/ends/low` }),
        ui.spacer({ key: `${scope}/ends/space`, grow: 1 }),
        ui.text(format(p90), BAND_END, { key: `${scope}/ends/high`, textAlign: "end" }),
      ])

  const parts = []
  if (single) {
    const at = place(p50)
    if (at > 0) parts.push(ui.spacer({ key: `${scope}/b/lead`, grow: at }))
    parts.push(ui.box({ key: `${scope}/b/mark`, w: 14, h: 6, radius: 999, fill: "text-strong" }))
    if (at < 100) parts.push(ui.spacer({ key: `${scope}/b/trail`, grow: 100 - at }))
  } else {
    const from = place(p10)
    const to = place(p90)
    const low = Math.min(from, to)
    const high = Math.max(from, to)
    const median = Math.min(high, Math.max(low, place(p50)))
    const tail = Math.min(100, Math.max(high, place(p95)))

    if (low > 0) parts.push(ui.spacer({ key: `${scope}/b/lead`, grow: low }))
    if (median > low) parts.push(ui.box({ key: `${scope}/b/low`, grow: median - low, h: 6, fill: "accent" }))
    parts.push(ui.box({ key: `${scope}/b/p50`, w: 1, h: 6, fill: "text-strong" }))
    if (high > median) parts.push(ui.box({ key: `${scope}/b/high`, grow: high - median, h: 6, fill: "accent" }))
    if (tail > high) parts.push(ui.spacer({ key: `${scope}/b/gap`, grow: tail - high }))
    parts.push(ui.box({ key: `${scope}/b/p95`, w: 3, h: 6, radius: 999, fill: "text-strong" }))
    if (tail < 100) parts.push(ui.spacer({ key: `${scope}/b/trail`, grow: 100 - tail }))
  }

  const bar = ui.row(
    { key: `${scope}/bar`, w: "full", h: 6, radius: 999, fill: "surface-3", align: "center", clip: 999 },
    parts,
  )

  return ui.col({ key: `${scope}/band`, w: "full", gap: 2, role: "img", label: accessible }, [ends, bar])
}

function metricBlock(props) {
  const { t, format, missing, scope, label, p10, p50, p90, p95, domain } = props

  const headline = p50 === undefined ? missing : format(p50)
  const tail = p95 === undefined || p95 === p50 ? undefined : t("history.p95", { value: format(p95) })
  const banded =
    p10 !== undefined && p50 !== undefined && p90 !== undefined && p95 !== undefined && domain !== undefined

  const head = [
    ui.text(label, METRIC_LABEL, { key: `${scope}/label` }),
    ui.spacer({ key: `${scope}/space`, grow: 1 }),
    ui.text(headline, p50 === undefined ? METRIC_MISSING : METRIC_VALUE, { key: `${scope}/value`, shrink: false }),
  ]
  if (tail !== undefined) head.push(ui.text(tail, METRIC_TAIL, { key: `${scope}/tail`, shrink: false }))

  const children = [ui.row({ key: `${scope}/head`, w: "full", gap: 6, align: "center" }, head)]
  if (banded) {
    children.push(bandRow({ t, format, scope, label, p10, p50, p90, p95, domain }))
  }
  return ui.col({ key: scope, w: "full", gap: 3 }, children)
}

function modelCard(props) {
  const { entry, t, format, missing, tpsDomain, ttftDomain } = props
  const scope = entry.key

  return ui.col({ key: `card/${scope}`, w: "full", gap: 6, pad: 10, radius: 8, fill: "surface-1" }, [
    ui.row({ key: `${scope}/head`, w: "full", gap: 8, align: "center" }, [
      ui.text(entry.modelID, MODEL, {
        key: `${scope}/name`,
        dir: "auto",
        grow: 1,
        minW: 0,
        help: `${entry.providerID}/${entry.modelID}`,
      }),
      ui.text(t("history.turns", { count: entry.turns }), TURNS, { key: `${scope}/turns`, shrink: false }),
    ]),
    ui.text(entry.providerID, PROVIDER, { key: `${scope}/provider`, dir: "auto" }),
    ui.col({ key: `${scope}/metrics`, w: "full", gap: 6, mt: 2 }, [
      metricBlock({
        t,
        format: format.rate,
        missing,
        scope: `${scope}/tps`,
        label: t("history.tps"),
        p10: entry.tpsP10,
        p50: entry.tpsP50,
        p90: entry.tpsP90,
        p95: entry.tpsP95,
        domain: tpsDomain,
      }),
      metricBlock({
        t,
        format: format.duration,
        missing,
        scope: `${scope}/ttft`,
        label: t("history.ttft"),
        p10: entry.ttftP10,
        p50: entry.ttftP50,
        p90: entry.ttftP90,
        p95: entry.ttftP95,
        domain: ttftDomain,
      }),
      metricBlock({
        t,
        format: format.cost,
        missing,
        scope: `${scope}/cost`,
        label: t("history.cost"),
        p50: entry.averageCost,
      }),
    ]),
  ])
}

function modelsSection(props) {
  const { t, format, missing, models, tpsDomain, ttftDomain } = props

  const cards = models.map((entry) => modelCard({ entry, t, format, missing, tpsDomain, ttftDomain }))

  return ui.col({ key: "models", w: "full", gap: 8 }, [
    ui.row({ key: "models/head", w: "full", gap: 8, align: "center" }, [
      ui.text(t("history.models"), HEADING, { key: "models/title", grow: 1, minW: 0 }),
      legendRow(t),
    ]),
    ui.col({ key: "models/cards", w: "full", gap: 8 }, cards),
  ])
}

function trendSection(props) {
  const { t, format, missing, trend, selectionLabel, truncated, sampleRate } = props

  const rates = trend.map((sample) => sampleRate(sample))
  const present = rates.filter((rate) => rate !== undefined)
  const turnLabel = truncated
    ? t("history.lastTurns", { count: TREND_LIMIT })
    : t("history.turns", { count: trend.length })

  const head = ui.row({ key: "trend/head", w: "full", gap: 8, align: "center" }, [
    ui.text(t("history.trend"), HEADING, { key: "trend/title", shrink: false }),
    ui.text(`${selectionLabel} · ${turnLabel}`, CAPTION, {
      key: "trend/caption",
      grow: 1,
      minW: 0,
      textAlign: "end",
    }),
  ])

  if (present.length === 0) {
    return ui.col({ key: "trend", w: "full", gap: 8, pad: 10, radius: 8, fill: "surface-1" }, [
      head,
      ui.col({ key: "trend/missing", w: "full", gap: 2, py: 8 }, [
        ui.text(missing, MISSING_LINE, { key: "trend/missing/value" }),
        ui.text(t("history.trendMissing"), MISSING_HINT, { key: "trend/missing/hint" }),
      ]),
    ])
  }

  const max = Math.max(...present)
  const min = Math.min(...present)
  const flat = max === min

  // One equal-width column per turn, each a spacer plus a 2 pt bar length by value.
  const columns = []
  for (let index = 0; index < rates.length; index += 1) {
    const rate = rates[index]
    const parts = []
    if (rate === undefined) {
      parts.push(ui.spacer({ key: `trend/col/${index}/blank`, grow: 1 }))
    } else {
      const value = max > 0 ? Math.max(0.06, Math.min(1, rate / max)) : 1
      parts.push(
        ui.spacer({ key: `trend/col/${index}/space`, grow: 1 - value }),
        ui.box({ key: `trend/col/${index}/bar`, w: 2, grow: value, radius: 1, fill: "accent" }),
      )
    }
    columns.push(
      ui.col({ key: `trend/col/${index}`, grow: 1, h: "full", justify: "end", align: "center" }, parts),
    )
  }

  const scaleParts = [ui.text(format.rate(max), SCALE, { key: "trend/max", textAlign: "end" })]
  if (!flat) scaleParts.push(ui.text(format.rate(min), SCALE, { key: "trend/min", textAlign: "end" }))

  const label = [
    t("history.trendAria", { model: selectionLabel }),
    t("history.trendRange", { min: format.rate(min), max: format.rate(max) }),
    t("history.turns", { count: trend.length }),
  ].join(". ")

  const chart = ui.row({ key: "trend/chart", w: "full", gap: 8, role: "img", label }, [
    ui.row({ key: "trend/plot", grow: 1, minW: 0, h: 40, align: "end" }, columns),
    ui.col(
      { key: "trend/scale", w: 30, h: 40, shrink: false, gap: 1, justify: flat ? "center" : "between", align: "end" },
      scaleParts,
    ),
  ])

  return ui.col({ key: "trend", w: "full", gap: 8, pad: 10, radius: 8, fill: "surface-1" }, [head, chart])
}

function recentSection(props) {
  const { t, format, missing, now, recent, sampleRate } = props

  const headerCells = TABLE_COLUMNS.map((column) =>
    ui.text(t(column.label), COLUMN_HEAD, {
      key: `recent/head/${column.id}`,
      grow: column.grow,
      minW: 0,
      textAlign: column.align,
    }),
  )

  const share = (index) => ({
    grow: TABLE_COLUMNS[index].grow,
    minW: 0,
    textAlign: TABLE_COLUMNS[index].align,
  })

  const rows = recent.map((sample) => {
    const rate = sampleRate(sample)
    const rowKey = sampleRowKey(sample)
    const cellKey = (id) => `recent/${rowKey}/${id}`
    return ui.row(
      { key: `recent/${rowKey}`, w: "full", gap: 4, align: "center", radius: 4, py: 2, hover: "surface-hover" },
      [
        ui.text(formatTime(sample.timestamp, now), TIME_CELL, {
          key: cellKey("time"),
          help: new Date(sample.timestamp).toLocaleString(),
          ...share(0),
        }),
        ui.text(sample.modelID, MODEL_CELL, {
          key: cellKey("model"),
          dir: "auto",
          help: `${sample.providerID}/${sample.modelID}`,
          ...share(1),
        }),
        ui.text(rate === undefined ? missing : format.rate(rate), NUMBER_CELL, { key: cellKey("rate"), ...share(2) }),
        ui.text(sample.ttft === undefined ? missing : format.duration(sample.ttft), NUMBER_CELL, {
          key: cellKey("ttft"),
          ...share(3),
        }),
        ui.text(sample.cost === undefined ? missing : format.cost(sample.cost), NUMBER_CELL, {
          key: cellKey("cost"),
          ...share(4),
        }),
      ],
    )
  })

  const body = [
    ui.row({ key: "recent/columns", w: "full", gap: 4, align: "center" }, headerCells),
    ui.divider({ key: "recent/rule", w: "full", color: "border-weak" }),
  ]
  for (const row of rows) body.push(row)

  return ui.col({ key: "recent", w: "full", gap: 6, pad: 10, radius: 8, fill: "surface-1" }, [
    ui.text(t("history.recent"), HEADING, { key: "recent/title" }),
    ui.col({ key: "recent/table", w: "full", gap: 2 }, body),
  ])
}

function renderHistory(view, deps) {
  const t = deps.t
  const format = deps.format
  const now = deps.now
  const state = deps.state || {}
  const samples = deps.samples || []
  const missing = t("history.missing")

  // The model list spans every recorded model; a key that left history selects all.
  const allModels = deps.summarizeModels(samples)
  const range = RANGES.find((entry) => entry.id === state.range) || RANGES[0]
  const modelKey = allModels.some((entry) => entry.key === state.model) ? state.model : ""
  const since = range.window === undefined ? undefined : now - range.window

  const filtered = samples.filter((sample) => {
    if (since !== undefined && sample.timestamp < since) return false
    return modelKey === "" || sampleModelKey(sample) === modelKey
  })

  const content = [ui.text(t("history.scope"), SCOPE, { key: "scope" })]

  if (samples.length === 0) {
    content.push(emptyState(t, "history.empty", "history.emptyHint", "empty"))
    return panel(content)
  }

  content.push(filterRow({ t, range, summaries: allModels, modelKey, onState: deps.onState }))

  if (filtered.length === 0) {
    content.push(emptyState(t, "history.rangeEmpty", "history.rangeEmptyHint", "range-empty"))
    return panel(content)
  }

  const models = deps.summarizeModels(filtered)
  const tpsDomain = deps.sharedDomain(models.flatMap((entry) => [entry.tpsP10, entry.tpsP95]))
  const ttftDomain = deps.sharedDomain(models.flatMap((entry) => [entry.ttftP10, entry.ttftP95]))
  const selection = allModels.find((entry) => entry.key === modelKey)
  const selectionLabel = selection ? selection.modelID : t("history.allModelsMixed")
  const recent = deps.recentSamples(filtered, RECENT_LIMIT)
  const trend = filtered.slice(-TREND_LIMIT)

  content.push(modelsSection({ t, format, missing, models, tpsDomain, ttftDomain }))
  content.push(
    trendSection({
      t,
      format,
      missing,
      trend,
      selectionLabel,
      truncated: filtered.length > TREND_LIMIT,
      sampleRate: deps.sampleRate,
    }),
  )
  content.push(recentSection({ t, format, missing, now, recent, sampleRate: deps.sampleRate }))

  return panel(content)
}

module.exports = { renderHistory, RANGES, TREND_LIMIT, RECENT_LIMIT }
