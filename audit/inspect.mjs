import {TreeIndex} from "../ir/index.mjs";
import {acceptsValue, describeValue} from "../contract/policy.mjs";
import {makeIssue, groupReasons} from "./reasons.mjs";
import {buildContinuationPlan} from "./continuation.mjs";

export * from "./continuation.mjs";

function inspectChildren(node, rule, add) {
  const size = node.children.length;
  if (size < rule.min) add("too-few", size + " / 至少 " + rule.min);
  if (size > rule.max) add("too-many", size + " / 至多 " + rule.max);
  if (size && rule.first && node.children[0].kind !== rule.first) {
    add("first", "首项须为 " + rule.first);
  }
  for (const kind of rule.unique) {
    const count = node.children.filter(child => child.kind === kind).length;
    if (count > 1) add("repeat", kind + " 出现 " + count + " 次", kind);
  }
}

function inspectFields(node, rule, add) {
  for (const [field, value] of Object.entries(node.attrs)) {
    if (!Object.hasOwn(rule.attributes, field)) {
      add("attribute", "未登记 " + field, field);
      continue;
    }
    const spec = rule.attributes[field];
    if (!acceptsValue(spec, value)) {
      add("value", String(value) + "；允许 " + describeValue(spec), field);
    }
  }
  if (node.kind === "list") {
    const numbered = node.attrs.style === "number";
    if (Object.hasOwn(node.attrs, "start") && !numbered) {
      add("bullet-start", "仅编号名单可以有起号", "start");
    }
    const start = node.attrs.start ?? 1;
    if (numbered && Number.isInteger(start) && start + node.children.length - 1 > 99) {
      add("list-overflow", "末号不能超过 99", "start");
    }
  }
}

function inspectText(node, rule, limit, add) {
  const present = Object.hasOwn(node, "text");
  if (present && !rule.text) {
    add("extra-text", "文字应由 run 承载");
  }
  if (!rule.text) return;
  if (!present) {
    add("missing-text", "缺少 text");
    return;
  }
  const length = Array.from(node.text).length;
  if (!node.text.trim()) add("empty-text", "此处需要可读文字");
  if (length > limit) add("text-limit", length + " / 至多 " + limit);
}

export class Inspection {
  #byUnit = new Map();
  #byNode = new Map();

  constructor(document, contract) {
    this.document = document;
    this.contract = contract;
    this.index = new TreeIndex(document);
    const issues = [];
    const recordIssue = (row, code, detail, field = null) => {
      const issue = makeIssue(row, code, detail, field);
      issues.push(issue);
      for (const [bucket, key] of [[this.#byUnit, row.unit], [this.#byNode, row.node.id]]) {
        if (!bucket.has(key)) bucket.set(key, []);
        bucket.get(key).push(issue);
      }
    };
    for (const row of this.index.rows()) {
      const node = row.node;
      const add = (code, detail, field) => recordIssue(row, code, detail, field);
      if (row.parentId === null && node.kind !== contract.root) {
        add("root-kind", "版别要求 " + contract.root);
      }
      if (row.parentId !== null) {
        const parent = this.index.row(row.parentId).node;
        if (contract.rule(parent.kind) && !contract.permitsChild(parent.kind, node.kind)) {
          add("placement", parent.kind + " 不接收 " + node.kind);
        }
      }
      const rule = contract.rule(node.kind);
      if (!rule) {
        add("kind", node.kind + " 不在当前词表内");
        continue;
      }
      inspectChildren(node, rule, add);
      inspectFields(node, rule, add);
      inspectText(node, rule, contract.layout.runLength, add);
    }
    // 跨节编号名单接续链：结构合法性、前段当前版核校与整条链的两位数末号。
    // 此处 #byUnit 只含常规核校理由，正好作为“前段是否实际可交”的判据，
    // 避免与下面追加的接续理由相互循环。
    const continuationPlan = buildContinuationPlan(this.index, {
      isUnitClean: unit => !this.#byUnit.has(null) && !this.#byUnit.has(unit)
    });
    for (const diagnostic of continuationPlan.diagnostics) {
      recordIssue(
        this.index.row(diagnostic.node),
        diagnostic.code,
        diagnostic.detail,
        diagnostic.field
      );
    }
    this.continuationPlan = continuationPlan;
    this.issues = Object.freeze(issues);
    Object.freeze(this);
  }

  localIssues(unit) {
    return (this.#byUnit.get(unit) ?? []).slice();
  }

  blockers(unit) {
    if (!this.index.units().includes(unit)) throw new RangeError("需要有效章节");
    return [...this.localIssues(null), ...this.localIssues(unit)];
  }

  issuesAt(node) {
    return (this.#byNode.get(node) ?? []).slice();
  }

  canUse(unit) {
    return this.index.units().includes(unit) &&
      !this.#byUnit.has(null) && !this.#byUnit.has(unit);
  }

  overview() {
    const outline = this.index.outline().map(row => ({
      ...row,
      eligible: this.canUse(row.id),
      local: this.localIssues(row.id).length
    }));
    return {
      edition: this.contract.name,
      totalNodes: this.index.size,
      totalIssues: this.issues.length,
      globalIssues: this.localIssues(null).length,
      outline,
      reasons: groupReasons(this.issues)
    };
  }
}
