"use strict";

const HISTORY_LIMIT = 500;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function byTimestamp(a, b) {
  return a.timestamp - b.timestamp;
}

function sampleKey(sample) {
  const row = isRecord(sample) ? sample : {};
  return `${row.turnKey}:${row.providerID}/${row.modelID}`;
}

// Rebuild one clean sample row; undefined when a required field is unusable.
function fromRow(value) {
  if (!isRecord(value)) return undefined;
  if (
    !isFiniteNumber(value.timestamp) ||
    !isFiniteNumber(value.output) ||
    !isFiniteNumber(value.reasoning) ||
    !isFiniteNumber(value.duration)
  ) {
    return undefined;
  }
  if (
    !isNonEmptyString(value.sessionID) ||
    !isNonEmptyString(value.turnKey) ||
    !isNonEmptyString(value.providerID) ||
    !isNonEmptyString(value.modelID)
  ) {
    return undefined;
  }

  const sample = {
    timestamp: value.timestamp,
    sessionID: value.sessionID,
    turnKey: value.turnKey,
    providerID: value.providerID,
    modelID: value.modelID,
    output: value.output,
    reasoning: value.reasoning,
    duration: value.duration,
  };
  if (isFiniteNumber(value.ttft)) sample.ttft = value.ttft;
  if (isFiniteNumber(value.cost)) sample.cost = value.cost;
  return sample;
}

function normalizeSamples(value) {
  if (!Array.isArray(value)) return [];

  // Duplicate keys collapse; the later row wins.
  const unique = new Map();
  for (const row of value) {
    const sample = fromRow(row);
    if (sample !== undefined) unique.set(sampleKey(sample), sample);
  }

  return Array.from(unique.values()).sort(byTimestamp).slice(-HISTORY_LIMIT);
}

function mergeSamples(current, incoming) {
  const merged = new Map();
  for (const list of [current, incoming]) {
    if (!Array.isArray(list)) continue;
    for (const row of list) {
      const sample = fromRow(row);
      if (sample !== undefined) merged.set(sampleKey(sample), sample);
    }
  }

  return Array.from(merged.values()).sort(byTimestamp).slice(-HISTORY_LIMIT);
}

function recordTurn(turn) {
  if (!isRecord(turn)) return [];
  const timestamp = turn.timestamp;
  if (!isFiniteNumber(timestamp) || !isNonEmptyString(turn.sessionID) || !isNonEmptyString(turn.turnKey)) {
    return [];
  }
  if (!Array.isArray(turn.steps)) return [];

  const groups = new Map();
  for (const step of turn.steps) {
    if (!isRecord(step) || !isRecord(step.model)) continue;
    const providerID = step.model.providerID;
    const modelID = step.model.id;
    if (!isNonEmptyString(providerID) || !isNonEmptyString(modelID)) continue;
    // Only settled steps (with numeric output tokens) count.
    if (!isFiniteNumber(step.created) || !isFiniteNumber(step.output)) continue;

    const record = {
      created: step.created,
      streamed: isFiniteNumber(step.streamed) ? step.streamed : undefined,
      completed: isFiniteNumber(step.completed) ? step.completed : undefined,
      firstOutput: isFiniteNumber(step.firstOutput) ? step.firstOutput : undefined,
      providerID,
      modelID,
      output: step.output,
      reasoning: isFiniteNumber(step.reasoning) ? step.reasoning : 0,
      cost: isFiniteNumber(step.cost) ? step.cost : undefined,
    };

    const key = `${providerID}/${modelID}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [record]);
    else group.push(record);
  }

  const samples = [];
  for (const group of groups.values()) {
    const first = group[0];
    const output = group.reduce((total, step) => total + step.output, 0);
    const reasoning = group.reduce((total, step) => total + step.reasoning, 0);
    if (output + reasoning === 0) continue;

    let cost = 0;
    let costed = 0;
    for (const step of group) {
      if (step.cost === undefined) continue;
      cost += step.cost;
      costed += 1;
    }

    const sample = {
      timestamp,
      sessionID: turn.sessionID,
      turnKey: turn.turnKey,
      providerID: first.providerID,
      modelID: first.modelID,
      output,
      reasoning,
      duration: group.reduce((total, step) => total + stepDuration(step), 0),
    };
    const ttft = ttftFor(group);
    if (ttft !== undefined) sample.ttft = ttft;
    if (costed > 0) sample.cost = cost;
    samples.push(sample);
  }

  return samples;
}

function stepDuration(step) {
  return Math.max(0, (step.streamed ?? step.completed ?? step.created) - step.created);
}

// First output across the group, relative to the step that produced it.
function ttftFor(group) {
  let first;
  for (const step of group) {
    if (step.firstOutput === undefined) continue;
    if (first === undefined || step.firstOutput < first.firstOutput) first = step;
  }
  return first === undefined ? undefined : Math.max(0, first.firstOutput - first.created);
}

function summarizeModels(samples) {
  const drafts = new Map();
  if (Array.isArray(samples)) {
    for (const sample of samples) {
      if (!isRecord(sample) || !isNonEmptyString(sample.providerID) || !isNonEmptyString(sample.modelID)) {
        continue;
      }

      const key = `${sample.providerID}/${sample.modelID}`;
      let draft = drafts.get(key);
      if (draft === undefined) {
        draft = {
          providerID: sample.providerID,
          modelID: sample.modelID,
          turns: 0,
          tps: [],
          ttft: [],
          cost: 0,
          costTurns: 0,
        };
        drafts.set(key, draft);
      }

      draft.turns += 1;
      const rate = sampleRate(sample);
      if (rate !== undefined) draft.tps.push(rate);
      if (isFiniteNumber(sample.ttft)) draft.ttft.push(sample.ttft);
      if (isFiniteNumber(sample.cost)) {
        draft.cost += sample.cost;
        draft.costTurns += 1;
      }
    }
  }

  return Array.from(drafts.entries())
    .map(([key, draft]) => ({
      key,
      providerID: draft.providerID,
      modelID: draft.modelID,
      turns: draft.turns,
      tpsP10: percentile(draft.tps, 0.1),
      tpsP50: percentile(draft.tps, 0.5),
      tpsP90: percentile(draft.tps, 0.9),
      tpsP95: percentile(draft.tps, 0.95),
      ttftP10: percentile(draft.ttft, 0.1),
      ttftP50: percentile(draft.ttft, 0.5),
      ttftP90: percentile(draft.ttft, 0.9),
      ttftP95: percentile(draft.ttft, 0.95),
      averageCost: draft.costTurns === 0 ? undefined : draft.cost / draft.costTurns,
    }))
    .sort((a, b) => b.turns - a.turns || a.key.localeCompare(b.key));
}

function recentSamples(samples, limit = 24) {
  if (!Array.isArray(samples)) return [];

  const take = isFiniteNumber(limit) ? Math.max(0, Math.floor(limit)) : 24;
  return samples
    .filter((sample) => isRecord(sample) && isFiniteNumber(sample.timestamp))
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, take);
}

function sampleRate(sample) {
  if (!isRecord(sample)) return undefined;
  if (
    !isFiniteNumber(sample.output) ||
    !isFiniteNumber(sample.reasoning) ||
    !isFiniteNumber(sample.duration)
  ) {
    return undefined;
  }

  const tokens = sample.output + sample.reasoning;
  return tokens > 0 && sample.duration > 0 ? tokens / (sample.duration / 1000) : undefined;
}

function percentile(values, fraction) {
  if (!Array.isArray(values)) return undefined;

  const sorted = values.filter(isFiniteNumber).sort((a, b) => a - b);
  if (sorted.length === 0) return undefined;

  const index = Math.max(0, Math.ceil(fraction * sorted.length) - 1);
  return sorted[index];
}

// Array tuple plus named fields, so consumers may index or read .min/.max.
function makeDomain(min, max) {
  const range = [min, max];
  range.min = min;
  range.max = max;
  return range;
}

function sharedDomain(values) {
  if (!Array.isArray(values)) return undefined;

  const present = values.filter(isFiniteNumber);
  if (present.length === 0) return undefined;

  let min = present[0];
  let max = present[0];
  for (const value of present) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (max > min) return makeDomain(min, max);

  const padding = Math.max(1, Math.abs(min) * 0.1);
  return makeDomain(Math.max(0, min - padding), max + padding);
}

module.exports = {
  HISTORY_LIMIT,
  normalizeSamples,
  sampleKey,
  mergeSamples,
  recordTurn,
  summarizeModels,
  recentSamples,
  sampleRate,
  percentile,
  sharedDomain,
};
