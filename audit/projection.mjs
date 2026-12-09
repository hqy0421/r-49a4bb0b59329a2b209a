export class IsolationError extends Error {
  constructor(unit, issues) {
    super("章节 " + unit + " 待校，无法取稿");
    this.name = "IsolationError";
    this.unit = unit;
    this.reasons = issues.map(issue => ({
      node: issue.node,
      code: issue.code,
      field: issue.field
    }));
  }
}

function copyApproved(node, contract) {
  const result = {
    id: node.id,
    kind: node.kind,
    fields: contract.resolveFields(node),
    children: node.children.map(child => copyApproved(child, contract))
  };
  if (contract.rule(node.kind).text) result.text = node.text;
  return result;
}

export function projectUnit(inspection, unit) {
  const issues = inspection.blockers(unit);
  if (issues.length) throw new IsolationError(unit, issues);
  const row = inspection.index.row(unit);
  return {
    edition: inspection.contract.name,
    document: inspection.document.key,
    unit,
    root: copyApproved(row.node, inspection.contract)
  };
}

export function walkProjection(root, callback) {
  function walk(node, ancestors) {
    callback(node, ancestors);
    for (const child of node.children) walk(child, [...ancestors, node]);
  }
  walk(root, []);
}

export function projectionInventory(projection) {
  const kinds = new Map();
  const fields = new Map();
  let characters = 0;
  let maxDepth = 0;
  walkProjection(projection.root, (node, ancestors) => {
    kinds.set(node.kind, (kinds.get(node.kind) ?? 0) + 1);
    for (const [name, value] of Object.entries(node.fields)) {
      const key = [node.kind, name, String(value)].join(".");
      fields.set(key, (fields.get(key) ?? 0) + 1);
    }
    maxDepth = Math.max(maxDepth, ancestors.length);
    if (node.text) characters += Array.from(node.text).length;
  });
  return {
    unit: projection.unit,
    kinds: Object.fromEntries(kinds),
    fields: Object.fromEntries(fields),
    characters,
    maxDepth
  };
}
