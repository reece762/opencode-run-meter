"use strict"

const plugin = require("@opencode/plugin")
const { turnMeter, formatRate, formatDuration, formatCost } = require("./meter")
const { renderHeader } = require("./header")
const { renderHistory } = require("./history-panel")
const { renderSettings } = require("./settings")
const { normalizeSamples, mergeSamples, recordTurn, summarizeModels, recentSamples, sampleRate, sharedDomain } = require("./history")

const HEADER_SLOT = "header"
const HISTORY_PANEL = "history"
const SETTINGS_PAGE = "run-meter"
const DEFAULT_PLACEMENT = { header: true, cost: true }
const DEFAULT_HISTORY = { samples: [] }
const DEFAULT_PANEL = { range: "24h", model: "" }
const EMPTY_TURN = Object.freeze({ steps: [], outcome: undefined })

module.exports = plugin.defineWindow((ctx) => {
  const I18n = ctx.GetService("I18n")
  const Server = ctx.GetService("Server")
  const Sessions = ctx.GetService("Sessions")
  const Store = ctx.GetService("Store")
  const Layout = ctx.GetService("Layout")
  const Console = ctx.GetService("Console")

  const placement = Store.Value("placement", DEFAULT_PLACEMENT)
  const history = Store.Value("history", DEFAULT_HISTORY)
  const redraw = ctx.CreateSignal()

  const t = (key, args) => I18n.T(key, args)
  const format = { rate: formatRate, duration: formatDuration, cost: formatCost }
  // The host formats dates in the app's time zone; the script runtime would use UTC.
  const time = {
    short: (ms, now) =>
      I18n.Date(ms, "monthDayYear") === I18n.Date(now, "monthDayYear")
        ? I18n.Date(ms, "time")
        : I18n.Date(ms, "monthDayTime"),
    full: (ms) => I18n.Date(ms, "monthDayYearTime"),
  }

  let nowMs = Date.now()
  let disposed = false
  let timer
  let panelState = DEFAULT_PANEL
  let lastMinute = Math.floor(nowMs / 60000)
  let lastSettle = 0

  // busy per session id, to notice the moment a turn settles
  const busy = new Map()
  // newest resource generation per session, and the steps parsed from it
  const steps = new Map()
  let samplesCache = { version: -1, value: [] }

  function samples() {
    const version = history.Version()
    if (samplesCache.version !== version) {
      const stored = history.Get()
      samplesCache = { version, value: normalizeSamples(stored && stored.samples) }
    }
    return samplesCache.value
  }

  function parseStep(item) {
    let message
    try {
      message = JSON.parse(item.text)
    } catch {
      return undefined
    }
    if (!message || !message.time || !message.time.created) return undefined
    const time = message.time
    const tokens = message.tokens
    return {
      id: message.id || item.id,
      model: message.model,
      created: time.created,
      streamed: time.streamed,
      completed: time.completed,
      firstToken: time.firstToken,
      tokens: tokens ? { output: tokens.output || 0, reasoning: tokens.reasoning || 0 } : undefined,
      cost: message.cost,
      finish: message.finish,
      error: message.error,
      content: message.content,
    }
  }

  /** The assistant steps of the turn in flight (or the last one), oldest first. */
  function readSteps(session) {
    const version = session.busy ? Math.floor(nowMs / 500) : session.messagesVersion
    const resource = Server.Resource(
      `/api/session/${Server.EncodeUri(session.id)}/message?order=desc&limit=100`,
      version,
      true,
      { server: session.serverId },
    )
    const items = resource.items
    if (!items || items.length === 0) return EMPTY_TURN
    const cached = steps.get(session.id)
    if (cached && cached.generation === resource.generation) return cached.value

    let index = 0
    let outcome
    // A finished execution ends with an idle (or compaction) message ahead of its steps.
    while (index < items.length && (items[index].kind === "idle" || items[index].kind === "compaction")) {
      if (outcome === undefined && items[index].kind === "idle") {
        try {
          const idle = JSON.parse(items[index].text)
          if (idle && idle.outcome) outcome = idle.outcome
        } catch {}
      }
      index += 1
    }

    const list = []
    for (; index < items.length; index += 1) {
      const item = items[index]
      if (item.kind !== "assistant") break
      const step = parseStep(item)
      if (step) list.push(step)
    }
    list.reverse()

    const value = { steps: list, outcome }
    steps.set(session.id, { generation: resource.generation, value })
    if (steps.size > 8) steps.delete(steps.keys().next().value)
    return value
  }

  function record(session, turn) {
    if (turn.steps.length === 0) return
    if (turn.outcome && turn.outcome !== "succeeded") return
    const last = turn.steps[turn.steps.length - 1]
    if (!last || last.finish === "error" || last.error) return
    const turnKey = `${session.id}:${last.id}`
    const known = samples().some((sample) => sample.turnKey === turnKey)
    if (known) return

    const fresh = recordTurn({
      timestamp: last.completed ?? last.streamed ?? nowMs,
      sessionID: session.id,
      turnKey,
      steps: turn.steps.map((step) => ({
        model: step.model,
        created: step.created,
        streamed: step.streamed,
        completed: step.completed,
        output: step.tokens ? step.tokens.output : undefined,
        reasoning: step.tokens ? step.tokens.reasoning : undefined,
        cost: step.cost,
        firstOutput: step.firstToken,
      })),
    })
    if (fresh.length === 0) return
    history.Set({ samples: mergeSamples(samples(), fresh) })
  }

  function tick() {
    if (disposed) return
    nowMs = Date.now()
    let active = false
    let settled = false
    for (const session of Sessions.List()) {
      const was = busy.get(session.id)
      busy.set(session.id, session.busy)
      if (session.busy) active = true
      if (was && !session.busy) {
        settled = true
        lastSettle = nowMs
        record(session, readSteps(session))
      }
    }
    const minute = Math.floor(nowMs / 60000)
    if (active || settled || nowMs - lastSettle < 2500 || minute !== lastMinute) {
      lastMinute = minute
      redraw.Fire()
    }
    timer = task.delay(0.5, tick)
  }

  function openHistory(sessionId) {
    Layout.OpenPanel(HISTORY_PANEL, sessionId ? { sessionId } : undefined)
  }

  placement.Changed.Connect(() => redraw.Fire())
  history.Changed.Connect(() => redraw.Fire())
  I18n.Changed.Connect(() => redraw.Fire())
  ctx.Disposing.Connect(() => {
    disposed = true
    if (timer) task.cancel(timer)
  })
  timer = task.delay(0.5, tick)

  ctx.AddSlot({
    id: HEADER_SLOT,
    at: "session.header",
    order: 4,
    render: (view, props) => {
      const current = placement.Get()
      if (!current.header || !props.sessionId) return undefined
      return view.Memo("run-meter-header", `${redraw.Version()}:${props.sessionId}:${props.compact ? 1 : 0}`, () => {
        const session = Sessions.Get(props.sessionId)
        if (!session) return undefined
        const meter = turnMeter(readSteps(session).steps, {
          now: nowMs,
          running: session.busy,
          settleMs: 2000,
          firstOutput: (step) => step.firstToken,
        })
        return renderHeader(view, {
          meter,
          showCost: current.cost && !props.compact,
          t,
          onOpen: () => openHistory(props.sessionId),
        })
      })
    },
  })

  ctx.AddPanel({
    id: HISTORY_PANEL,
    title: t("history.title"),
    icon: "window-analytics",
    order: 40,
    launcher: false,
    tabTitle: () => t("history.title"),
    mobile: { title: t("history.title"), order: 40, kind: "menu", icon: "window-analytics" },
    render: (view) =>
      view.Memo(
        "run-meter-history",
        `${redraw.Version()}:${history.Version()}:${panelState.range}:${panelState.model}`,
        () =>
          renderHistory(view, {
            samples: samples(),
            now: nowMs,
            t,
            format,
            time,
            state: panelState,
            onState: (patch) => {
              panelState = { ...panelState, ...patch }
              redraw.Fire()
            },
            summarizeModels,
            recentSamples,
            sampleRate,
            sharedDomain,
          }),
      ),
  })

  ctx.AddMenuItem({
    menu: "session.panel",
    id: HISTORY_PANEL,
    title: t("history.title"),
    icon: "window-analytics",
    order: 20,
    opened: (sessionId) => Layout.PanelState(HISTORY_PANEL, sessionId) !== "closed",
    run: (target) => openHistory(target),
  })

  ctx.AddSettingsPage({
    id: SETTINGS_PAGE,
    title: t("settings.title"),
    icon: "window-analytics",
    render: (view) =>
      view.Memo("run-meter-settings", `${placement.Version()}:${redraw.Version()}`, () =>
        renderSettings(view, {
          placement: placement.Get(),
          t,
          onChange: (patch) => placement.Set({ ...placement.Get(), ...patch }),
          onClear: () => history.Set({ samples: [] }),
          sampleCount: samples().length,
        }),
      ),
  })

  Console.Log(
    `run-meter ready: header ${placement.Get().header ? "on" : "off"}, cost ${placement.Get().cost ? "on" : "off"}, ${samples().length} turns recorded`,
  )
})
