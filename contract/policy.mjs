import {editionSpec} from "./vocabulary.mjs";

function freezeTree(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

export function acceptsValue(spec, value) {
  if (spec.type === "integer") {
    return Number.isSafeInteger(value) && value >= spec.min && value <= spec.max;
  }
  if (spec.type === "enum") {
    return spec.values.includes(value);
  }
  if (spec.type === "reference") {
    return value === null || (typeof value === "string" && /^[a-z][a-z0-9-]{0,47}$/.test(value));
  }
  return false;
}

export function describeValue(spec) {
  if (spec.type === "integer") return spec.min + "…" + spec.max;
  if (spec.type === "reference") return "同稿名单标识";
  return spec.values.join(" / ");
}

function verifySlot(kind, rule, rules) {
  if (!Number.isInteger(rule.min) || !Number.isInteger(rule.max) ||
      rule.min < 0 || rule.max < rule.min) {
    throw new Error("无效的子序列限额 " + kind);
  }
  if (!rule.children.length && rule.max !== 0) {
    throw new Error("叶节点有非零容量 " + kind);
  }
  for (const child of rule.children) {
    if (!Object.hasOwn(rules, child)) throw new Error("槽位引用未定义 " + child);
  }
  for (const child of [...rule.unique, ...(rule.first ? [rule.first] : [])]) {
    if (!rule.children.includes(child)) throw new Error("顺序约束无对应槽位");
  }
  for (const [name, spec] of Object.entries(rule.attributes)) {
    if (!acceptsValue(spec, spec.fallback)) {
      throw new Error(kind + "." + name + " 默认值超出契约");
    }
  }
}

export class Contract {
  constructor(name) {
    const raw = editionSpec(name);
    for (const [kind, rule] of Object.entries(raw.rules)) {
      verifySlot(kind, rule, raw.rules);
    }
    this.name = raw.name;
    this.label = raw.label;
    this.root = raw.root;
    this.rules = freezeTree(raw.rules);
    this.layout = freezeTree(raw.layout);
    Object.freeze(this);
  }

  rule(kind) {
    return Object.hasOwn(this.rules, kind) ? this.rules[kind] : null;
  }

  permitsChild(parent, child) {
    return this.rule(parent)?.children.includes(child) ?? false;
  }

  fields(kind) {
    return Object.entries(this.rule(kind)?.attributes ?? {});
  }

  resolveFields(node) {
    const fields = {};
    for (const [name, spec] of this.fields(node.kind)) {
      const value = node.attrs[name];
      if (value === undefined) {
        // 接续标识之类的可选引用缺省时不写入生效属性。
        if (spec.type === "reference") continue;
        fields[name] = spec.fallback;
      } else if (acceptsValue(spec, value)) {
        fields[name] = value;
      }
    }
    return fields;
  }

  describe(kind) {
    const rule = this.rule(kind);
    if (!rule) return null;
    return {
      kind,
      capacity: [rule.min, rule.max],
      children: rule.children.slice(),
      prefix: rule.first,
      singletons: rule.unique.slice(),
      textLimit: rule.text ? this.layout.runLength : 0,
      fields: this.fields(kind).map(([name, spec]) => ({
        name,
        allowed: describeValue(spec),
        fallback: spec.fallback
      }))
    };
  }
}

const editions = new Map();
export function getContract(name) {
  if (!editions.has(name)) editions.set(name, new Contract(name));
  return editions.get(name);
}
