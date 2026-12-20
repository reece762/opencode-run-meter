"use strict"

const DEFAULT_SETTLE_MS = 12000

// First output time carried by the step's first part, when the step has no explicit one.
function partOutput(step) {
  const part = step.content && step.content[0]
  if (!part) return undefined
  if (part.type === "reasoning") return part.time ? part.time.created : undefined
  if (part.type === "tool") return part.time ? part.time.created : undefined
  return undefined
}

function estimateTokens(content) {
  if (!content) return 0
  let narrow = 0
  let wide = 0
  for (const part of content) {
    if (!part || (part.type !== "text" && part.type !== "reasoning")) continue
    if (typeof part.text !== "string") continue
    for (const character of part.text) {
      if (character.charCodeAt(0) <= 0x7f) narrow += 1
      else wide += 1
    }
  }
  return Math.ceil(narrow / 4) + wide
}

function turnMeter(steps, opts) {
  if (!steps || steps.length === 0) return undefined
  const options = opts || {}

  // End of the turn: the latest of each step's completed, streamed or created time.
  let end = 0
  for (const step of steps) {
    const at = step.completed ?? step.streamed ?? step.created
    if (at > end) end = at
  }

  if (!options.running && options.now - end > (options.settleMs ?? DEFAULT_SETTLE_MS)) return undefined

  const settled = steps.every((step) => step.streamed !== undefined)
  const cutoff = options.running ? options.now : end

  let output = 0
  let duration = 0
  let cost = 0
  for (const step of steps) {
    if (step.tokens) output += step.tokens.output + step.tokens.reasoning
    else if (!settled) output += estimateTokens(step.content)
    duration += Math.max(0, (step.streamed ?? step.completed ?? cutoff) - step.created)
    cost += step.cost ?? 0
  }

  const first = steps[0]
  const known = options.firstOutput ? options.firstOutput(first) : undefined
  const firstOutput = known ?? first.firstOutput ?? partOutput(first)
  const ttft = firstOutput === undefined ? undefined : Math.max(0, firstOutput - first.created)

  return {
    turnId: first.id,
    rate: output > 0 && duration > 0 ? output / (duration / 1000) : undefined,
    estimated: !settled,
    ttft,
    cost,
    output,
    duration,
    running: !!options.running,
  }
}

function formatRate(rate) {
  return rate.toFixed(1)
}

function formatDuration(ms) {
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 10000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.round(ms / 1000)}s`
}

function formatCost(cost) {
  if (cost > 0 && cost < 0.001) return `$${cost.toFixed(4)}`
  if (cost > 0 && cost < 0.01) return `$${cost.toFixed(3)}`
  const safe = Number.isFinite(cost) ? cost : 0
  return `$${safe.toFixed(2)}`
}

module.exports = { turnMeter, estimateTokens, formatRate, formatDuration, formatCost }
