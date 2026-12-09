import {readDocument, isRecord} from "./document.mjs";
import {TreeIndex} from "./index.mjs";

function editBranch(node, id, transform) {
  if (node.id === id) return transform(node);
  let changed = false;
  const children = [];
  for (const child of node.children) {
    const next = editBranch(child, id, transform);
    if (next !== child) changed = true;
    if (next !== null) children.push(next);
  }
  return changed ? {...node, children} : node;
}

function checkSlot(value, size) {
  if (!Number.isSafeInteger(value) || value < 0 || value > size) {
    throw new RangeError("插入位置超出父节点子序列");
  }
  return value;
}

function insert(root, parentId, child, slot) {
  return editBranch(root, parentId, node => {
    const children = node.children.slice();
    children.splice(checkSlot(slot, children.length), 0, child);
    return {...node, children};
  });
}

export function applyEdit(document, action) {
  if (!isRecord(action)) throw new TypeError("修订必须是对象");
  const index = new TreeIndex(document);
  const row = index.row(action.id);
  const original = document.root;
  let root;
  switch (action.type) {
    case "text":
      root = editBranch(original, action.id, node => ({...node, text: action.value}));
      break;
    case "clear-text":
      root = editBranch(original, action.id, node => {
        const copy = {...node};
        delete copy.text;
        return copy;
      });
      break;
    case "attribute":
      if (typeof action.field !== "string") throw new TypeError("缺少属性名");
      root = editBranch(original, action.id, node => {
        const attrs = {...node.attrs, [action.field]: action.value};
        return {...node, attrs};
      });
      break;
    case "clear-attribute":
      if (!Object.hasOwn(row.node.attrs, action.field)) {
        throw new Error("底稿没有这项属性");
      }
      root = editBranch(original, action.id, node => {
        const attrs = {...node.attrs};
        delete attrs[action.field];
        return {...node, attrs};
      });
      break;
    case "rename-kind":
      root = editBranch(original, action.id, node => ({...node, kind: action.value}));
      break;
    case "replace":
      if (action.value?.id !== action.id) {
        throw new Error("替换须保留修订位置的标识");
      }
      root = editBranch(original, action.id, () => action.value);
      break;
    case "insert":
      root = insert(original, action.id, action.value, action.slot);
      break;
    case "remove":
      if (row.parentId === null) throw new Error("不能移除整稿根");
      root = editBranch(original, action.id, () => null);
      break;
    case "move": {
      if (row.parentId === null || index.contains(action.id, action.parent)) {
        throw new Error("迁移后必须仍是一棵有根树");
      }
      const without = editBranch(original, action.id, () => null);
      root = insert(without, action.parent, row.node, action.slot);
      break;
    }
    default:
      throw new Error("未登记的修订操作");
  }
  return readDocument({...document, root});
}

export function describeChange(before, after) {
  const old = new TreeIndex(before);
  const next = new TreeIndex(after);
  const changes = [];
  for (const row of old.rows()) {
    if (!next.has(row.node.id)) {
      changes.push({id: row.node.id, change: "removed", unit: row.unit});
    }
  }
  for (const row of next.rows()) {
    const id = row.node.id;
    if (!old.has(id)) {
      changes.push({id, change: "added", unit: row.unit});
      continue;
    }
    const previous = old.row(id);
    if (previous.parentId !== row.parentId || previous.slot !== row.slot) {
      changes.push({id, change: "relocated", unit: row.unit});
    }
    const a = previous.node;
    const b = row.node;
    if (a.kind !== b.kind || a.text !== b.text || !sameAttributes(a.attrs, b.attrs)) {
      changes.push({id, change: "revised", unit: row.unit});
    }
  }
  return changes;
}

function sameAttributes(a, b) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => {
    return Object.hasOwn(b, key) && a[key] === b[key];
  });
}
