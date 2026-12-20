"use strict"

const ui = require("@opencode/ui")

// The placement store defaults to on; only an explicit false turns a row off.
function isOn(placement, key) {
  return placement[key] !== false
}

function renderSettings(view, deps) {
  const placement = deps.placement || {}
  const count = Number.isFinite(deps.sampleCount) ? deps.sampleCount : 0

  const placementRows = [
    ui.settingsRow(
      {
        key: "run-meter-header",
        id: "run-meter-header",
        title: deps.t("settings.header"),
        description: deps.t("settings.headerDescription"),
      },
      ui.switch({
        checked: isOn(placement, "header"),
        label: deps.t("settings.header"),
        onChange: (event) => deps.onChange({ header: !!event.checked }),
      }),
    ),
    ui.settingsRow(
      {
        key: "run-meter-cost",
        id: "run-meter-cost",
        title: deps.t("settings.cost"),
        description: deps.t("settings.costDescription"),
      },
      ui.switch({
        checked: isOn(placement, "cost"),
        label: deps.t("settings.cost"),
        onChange: (event) => deps.onChange({ cost: !!event.checked }),
      }),
    ),
  ]

  const dataRows = [
    ui.settingsRow(
      {
        key: "run-meter-clear",
        id: "run-meter-clear",
        title: deps.t("settings.clear"),
        description: `${deps.t("settings.count", { count })}. ${deps.t("settings.clearDescription")}`,
      },
      ui.button({
        text: deps.t("settings.clear"),
        variant: "neutral",
        size: "small",
        disabled: count === 0,
        onPress: () => deps.onClear(),
      }),
    ),
  ]

  return ui.col({ w: "full", gap: 12 }, [
    ui.text(`${deps.t("settings.publisher")} · ${deps.t("settings.description")}`, {
      size: 11,
      color: "text-faint",
      lineHeight: 16,
      wrap: true,
    }),
    ui.settingsList({ key: "placement", title: deps.t("settings.section.placement"), w: "full" }, placementRows),
    ui.settingsList({ key: "data", title: deps.t("settings.section.data"), w: "full" }, dataRows),
  ])
}

module.exports = { renderSettings }
