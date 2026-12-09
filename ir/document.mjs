const identifier = /^[a-z][a-z0-9-]{0,47}$/;
const word = /^[a-z][a-z0-9-]{0,31}$/;
const envelopeFields = new Set(["key", "title", "root"]);
const nodeFields = new Set(["id", "kind", "attrs", "text", "children"]);

export class IntakeError extends Error {
  constructor(location, detail) {
    super(location + " · " + detail);
    this.name = "IntakeError";
    this.location = location;
    this.detail = detail;
  }
}

export function isRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function requireRecord(value, path) {
  if (!isRecord(value)) {
    throw new IntakeError(path, "需要一个对象");
  }
}

function rejectExtra(value, allowed, path) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      throw new IntakeError(path + "." + key, "信封字段未登记");
    }
  }
}

function readName(value, pattern, path) {
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new IntakeError(path, "名称须为有限长度的小写英文标识");
  }
  return value;
}

function readString(value, limit, path) {
  if (typeof value !== "string") {
    throw new IntakeError(path, "需要文本");
  }
  if (value.length > limit) {
    throw new IntakeError(path, "文本超过收稿上限");
  }
  return value.replace(/\r\n?/g, "\n");
}

function readAttributes(input, path) {
  requireRecord(input, path);
  const pairs = Object.entries(input);
  if (pairs.length > 24) {
    throw new IntakeError(path, "属性多于 24 项");
  }
  const result = Object.create(null);
  for (const [key, value] of pairs) {
    readName(key, word, path + "." + key);
    if (typeof value === "string") {
      result[key] = readString(value, 128, path + "." + key);
    } else if (typeof value === "boolean" || Number.isSafeInteger(value)) {
      result[key] = value;
    } else {
      throw new IntakeError(path + "." + key, "属性只接收短文本、整数或布尔值");
    }
  }
  return Object.freeze(result);
}

export function readDocument(raw) {
  requireRecord(raw, "document");
  rejectExtra(raw, envelopeFields, "document");
  const key = readName(raw.key, identifier, "document.key");
  const title = readString(raw.title, 120, "document.title").trim();
  if (!title) {
    throw new IntakeError("document.title", "稿名不能为空");
  }
  const ids = new Set();
  let textSize = 0;
  function visit(input, path, depth) {
    if (depth > 32 || ids.size >= 4096) {
      throw new IntakeError(path, "稿件层级或节点总数超限");
    }
    requireRecord(input, path);
    rejectExtra(input, nodeFields, path);
    const id = readName(input.id, identifier, path + ".id");
    if (ids.has(id)) {
      throw new IntakeError(path + ".id", "节点标识重复 " + id);
    }
    ids.add(id);
    const kind = readName(input.kind, word, path + ".kind");
    const attrs = readAttributes(input.attrs === undefined ? {} : input.attrs, path + ".attrs");
    const children = input.children === undefined ? [] : input.children;
    if (!Array.isArray(children) || children.length > 512) {
      throw new IntakeError(path + ".children", "需要至多 512 项的子序列");
    }
    const node = { id, kind, attrs };
    if (Object.hasOwn(input, "text")) {
      node.text = readString(input.text, 4096, path + ".text");
      textSize += node.text.length;
      if (textSize > 196608) {
        throw new IntakeError(path, "整稿文字超过收稿上限");
      }
    }
    node.children = Object.freeze(children.map((child, index) => {
      return visit(child, path + ".children[" + index + "]", depth + 1);
    }));
    return Object.freeze(node);
  }
  return Object.freeze({ key, title, root: visit(raw.root, "root", 0) });
}

export function parseDraft(text) {
  if (typeof text !== "string" || text.length > 1500000) {
    throw new IntakeError("document", "输入须为 150 万字符以内的 JSON");
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new IntakeError("document", "无法解析稿件 JSON");
  }
  return readDocument(raw);
}

export function writeDraft(document) {
  return JSON.stringify(document, (key, value) => {
    if (key === "attrs" && isRecord(value) && !Object.keys(value).length) {
      return undefined;
    }
    if (key === "children" && Array.isArray(value) && !value.length) {
      return undefined;
    }
    return value;
  }, 2);
}
