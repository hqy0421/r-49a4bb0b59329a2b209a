import {acceptsValue, describeValue} from "./policy.mjs";

function capacityDelta(left, right) {
  const changes = [];
  if (right.min !== left.min) {
    changes.push({part: "minimum", from: left.min, to: right.min, loss: right.min > left.min});
  }
  if (right.max !== left.max) {
    changes.push({part: "maximum", from: left.max, to: right.max, loss: right.max < left.max});
  }
  return changes;
}

function fieldDelta(left, right) {
  const records = [];
  const names = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const field of names) {
    const a = left[field];
    const b = right[field];
    if (!a || !b) {
      records.push({
        part: "field",
        field,
        from: a ? describeValue(a) : null,
        to: b ? describeValue(b) : null,
        loss: !b
      });
      continue;
    }
    if (a.fallback !== b.fallback) {
      records.push({part: "default", field, from: a.fallback, to: b.fallback, loss: true});
    }
    const before = describeValue(a);
    const after = describeValue(b);
    if (before === after && a.type === b.type) continue;
    const boundary = a.type === "integer"
      ? [a.min, a.max]
      : a.type === "enum"
        ? a.values
        : [a.fallback];
    records.push({
      part: "values",
      field,
      from: before,
      to: after,
      loss: boundary.some(value => !acceptsValue(b, value))
    });
  }
  return records;
}

export function compareContracts(source, target) {
  const changes = [];
  const kinds = new Set([...Object.keys(source.rules), ...Object.keys(target.rules)]);
  for (const kind of kinds) {
    const a = source.rule(kind);
    const b = target.rule(kind);
    if (!a || !b) {
      changes.push({kind, part: "kind", from: !!a, to: !!b, loss: !b});
      continue;
    }
    const rows = capacityDelta(a, b);
    for (const child of new Set([...a.children, ...b.children])) {
      const before = a.children.includes(child);
      const after = b.children.includes(child);
      if (before !== after) {
        rows.push({part: "child", child, from: before, to: after, loss: !after});
      }
    }
    rows.push(...fieldDelta(a.attributes, b.attributes));
    for (const row of rows) changes.push({kind, ...row});
  }
  for (const field of Object.keys(source.layout)) {
    const from = source.layout[field];
    const to = target.layout[field];
    if (from !== to) {
      changes.push({kind: "(版式)", part: field, from, to, loss: to < from});
    }
  }
  return {
    from: source.name,
    to: target.name,
    changes,
    restrictions: changes.filter(change => change.loss).length,
    expansions: changes.filter(change => !change.loss).length
  };
}

export function compareInspections(before, after) {
  const key = issue => JSON.stringify([issue.node, issue.code, issue.field]);
  const left = new Set(before.issues.map(key));
  const right = new Set(after.issues.map(key));
  const retained = [];
  const gained = [];
  const lost = [];
  for (const unit of before.index.units()) {
    const wasOpen = before.canUse(unit);
    const nowOpen = after.canUse(unit);
    if (nowOpen && wasOpen) retained.push(unit);
    if (nowOpen && !wasOpen) gained.push(unit);
    if (!nowOpen && wasOpen) lost.push(unit);
  }
  return {
    retained,
    gained,
    lost,
    introduced: after.issues.filter(issue => !left.has(key(issue))),
    removed: before.issues.filter(issue => !right.has(key(issue)))
  };
}
