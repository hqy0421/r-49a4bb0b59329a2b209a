import {applyEdit, describeChange} from "../ir/edit.mjs";
import {Inspection} from "../audit/inspect.mjs";

function signature(issue) {
  return JSON.stringify([issue.node, issue.code, issue.field, issue.detail]);
}

export function issueDelta(before, after) {
  const previous = new Set(before.issues.map(signature));
  const current = new Set(after.issues.map(signature));
  return {
    fixed: before.issues.filter(item => !current.has(signature(item))),
    added: after.issues.filter(item => !previous.has(signature(item))),
    kept: after.issues.filter(item => previous.has(signature(item)))
  };
}

export function simulateEdit(inspection, action) {
  const nextDocument = applyEdit(inspection.document, action);
  const next = new Inspection(nextDocument, inspection.contract);
  const delta = issueDelta(inspection, next);
  const opened = [];
  const closed = [];
  for (const unit of new Set([...inspection.index.units(), ...next.index.units()])) {
    const was = inspection.canUse(unit);
    const now = next.canUse(unit);
    if (!was && now) opened.push(unit);
    if (was && !now) closed.push(unit);
  }
  return {
    next,
    delta,
    opened,
    closed,
    changes: describeChange(inspection.document, nextDocument)
  };
}

export function locateReason(inspection, selection) {
  if (!selection || typeof selection.node !== "string") {
    throw new Error("请选择底稿中的一个拒收理由");
  }
  const reason = inspection.issuesAt(selection.node).find(issue => {
    return issue.code === selection.code && issue.field === (selection.field ?? null);
  });
  if (!reason) throw new Error("这项拒收理由已不在底稿");
  return reason;
}

export function planCorrection(inspection, selection, action) {
  const reason = locateReason(inspection, selection);
  if (action.id !== reason.node) {
    throw new Error("修订位置与选定的退件理由不一致");
  }
  const result = simulateEdit(inspection, action);
  const remains = result.next.issuesAt(reason.node).some(issue => {
    return issue.code === reason.code && issue.field === reason.field;
  });
  if (remains) throw new Error("修订没有消除选定的理由");
  if (result.delta.added.length) {
    throw new Error("校改引入新的拒收理由 " + result.delta.added[0].label);
  }
  return result;
}

export function suggestedCorrections(inspection, issue) {
  const node = inspection.index.row(issue.node).node;
  const rules = inspection.contract.rule(node.kind);
  const actions = [];
  if (issue.code === "attribute" || issue.code === "bullet-start") {
    actions.push({type: "clear-attribute", id: node.id, field: issue.field});
  }
  if (issue.code.startsWith("continue-")) {
    actions.push({
      type: "clear-attribute",
      id: node.id,
      field: issue.field || "continues"
    });
  }
  if (issue.code === "value" && rules) {
    const field = rules.attributes[issue.field];
    const values = field.type === "enum" ? field.values : [field.min, field.max];
    for (const value of new Set(values)) {
      actions.push({type: "attribute", id: node.id, field: issue.field, value});
    }
  }
  if (issue.code === "extra-text") {
    actions.push({type: "clear-text", id: node.id});
  }
  if (issue.code === "list-overflow") {
    actions.push({type: "attribute", id: node.id, field: "start", value: 1});
  }
  return actions;
}

export function describeCorrection(action) {
  if (action.type === "clear-attribute") return "移除属性 " + action.field;
  if (action.type === "attribute") return action.field + " 改为 " + String(action.value);
  if (action.type === "clear-text") return "清除容器附带的文字";
  return "修订 " + action.id;
}
