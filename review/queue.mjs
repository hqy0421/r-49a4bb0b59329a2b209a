import {reasonFor} from "../audit/reasons.mjs";

export const deskOrder = Object.freeze(["structure", "copy", "composition"]);
export const deskNames = Object.freeze({
  structure: "结构校核",
  copy: "文字校核",
  composition: "排字校核"
});

function caseKey(unit) {
  return unit === null ? "document" : "section/" + unit;
}

function makeCase(inspection, unit, issues) {
  const byDesk = new Map();
  const kinds = new Set();
  const nodes = new Set();
  let earliest = Infinity;
  for (const issue of issues) {
    earliest = Math.min(earliest, issue.order);
    kinds.add(issue.code);
    nodes.add(issue.node);
    const desk = reasonFor(issue.code).desk;
    if (!byDesk.has(desk)) byDesk.set(desk, []);
    byDesk.get(desk).push(issue);
  }
  const owner = deskOrder.find(desk => byDesk.has(desk));
  const focus = byDesk.get(owner)[0];
  return {
    key: caseKey(unit),
    unit,
    label: unit === null ? inspection.document.title : inspection.index.unitLabel(unit),
    owner,
    first: earliest,
    focus: focus.node,
    focusCode: focus.code,
    related: Array.from(nodes),
    reasons: Array.from(kinds),
    entries: issues.slice(),
    desks: deskOrder.filter(desk => byDesk.has(desk)),
    global: unit === null
  };
}

export class ReturnQueue {
  #cases;
  constructor(inspection) {
    const groups = new Map();
    for (const issue of inspection.issues) {
      if (!groups.has(issue.unit)) groups.set(issue.unit, []);
      groups.get(issue.unit).push(issue);
    }
    this.#cases = Array.from(groups, ([unit, issues]) => {
      return makeCase(inspection, unit, issues);
    }).sort((left, right) => {
      if (left.global !== right.global) return left.global ? -1 : 1;
      return left.first - right.first;
    });
  }

  list(owner = null) {
    return this.#cases.filter(item => owner === null || item.owner === owner);
  }

  forUnit(unit) {
    return this.#cases.find(item => item.unit === unit) ?? null;
  }

  next(owner, after = null) {
    const cases = this.list(owner);
    if (!cases.length) return null;
    if (after === null) return cases[0];
    const current = cases.findIndex(item => item.key === after);
    return cases[(current + 1) % cases.length];
  }

  dispatch(owner) {
    if (!deskOrder.includes(owner)) throw new Error("校核工种不存在");
    const item = this.next(owner);
    if (!item) return null;
    return {
      case: item.key,
      unit: item.unit,
      node: item.focus,
      reason: item.focusCode,
      desk: item.owner
    };
  }

  totals() {
    const result = {};
    for (const desk of deskOrder) {
      const cases = this.list(desk);
      result[desk] = {
        cases: cases.length,
        reasons: cases.reduce((sum, item) => sum + item.entries.length, 0),
        nodes: cases.reduce((sum, item) => sum + item.related.length, 0)
      };
    }
    return result;
  }
}
