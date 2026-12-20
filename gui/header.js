"use strict"

const ui = require("@opencode/ui")
const { formatRate, formatDuration, formatCost } = require("./meter")

function compactLabel(meter, showCost, t) {
  const parts = []
  if (meter.rate !== undefined) {
    parts.push(t(meter.estimated ? "meter.rate.live" : "meter.rate", { rate: formatRate(meter.rate) }))
  }
  if (meter.ttft !== undefined) parts.push(formatDuration(meter.ttft))
  if (parts.length === 0) return t(meter.running ? "meter.starting" : "meter.empty")
  if (showCost) parts.push(t("meter.cost", { cost: formatCost(meter.cost) }))
  return parts.join(" · ")
}

function detailRow(key, label, value) {
  return ui.row({ key, w: "full", gap: 12, align: "center" }, [
    ui.text(label, { size: 11, color: "text-faint", noWrap: true, grow: 1 }),
    ui.text(value, { size: 11, color: "text-strong", tabular: true, noWrap: true, textAlign: "end" }),
  ])
}

function renderHeader(view, deps) {
  const meter = deps.meter
  if (!meter) return undefined

  const t = deps.t
  const open = t("meter.openHistory")
  const rows = [
    detailRow(
      "output",
      t("meter.output"),
      (meter.estimated ? "~" : "") + t("meter.tokens", { count: Math.round(meter.output) }),
    ),
    detailRow("time", t("meter.time"), formatDuration(meter.duration)),
  ]
  if (meter.ttft !== undefined) rows.push(detailRow("ttft", t("meter.ttftRow"), formatDuration(meter.ttft)))
  if (deps.showCost) rows.push(detailRow("cost", t("meter.costRow"), formatCost(meter.cost)))

  const trigger = ui.button({
    text: compactLabel(meter, deps.showCost, t),
    size: "small",
    variant: "ghost",
    label: open,
    onPress: deps.onOpen,
  })

  return ui.tooltip({ side: "bottom", align: "start", gap: 6 }, [
    trigger,
    ui.col({ gap: 2, minW: 140 }, rows),
  ])
}

module.exports = { renderHeader }
