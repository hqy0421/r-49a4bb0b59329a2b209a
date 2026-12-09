import {makeIssue} from "./reasons.mjs";
import {LIST_LINK_KEYS} from "../contract/vocabulary.mjs";

/**
 * 跨节编号名单的接续链。
 *
 * 一份编号名单可以用链接属性标明它接续同一份稿中更早的一份名单。
 * 排号时续号从前段最后一项之后起；多个节相接时沿整条合法链连续。
 * 链接不可解析、次序倒置、出现回环或前段未通过当前版核校时，
 * 该续段不进入接续编号，按隔离/普通名单路径处理。
 */

/** 本版编号名单使用两位数（1…99）。 */
export const NUMBER_CAP = 99;

/**
 * 接续链接属性的候选键，与契约词汇表共用同一份有序名单
 * （主名 `continues` 居首），保证“解析器认识的键”一定已登记为契约属性。
 */
export const LINK_KEYS = LIST_LINK_KEYS;

export const PRIMARY_LINK_KEY = "continues";

export const CONTINUATION_CODES = Object.freeze([
  "continue-missing",
  "continue-target",
  "continue-order",
  "continue-cycle",
  "continue-blocked",
  "continue-overflow"
]);

const ID_PATTERN = /^[a-z][a-z0-9-]{0,47}$/;

export function isNumberedList(node) {
  return Boolean(node && node.kind === "list" && node.attrs && node.attrs.style === "number");
}

/** 读取名单上声明的接续链接；没有声明时返回 null。 */
export function linkOf(node) {
  if (!isNumberedList(node)) return null;
  for (const key of LINK_KEYS) {
    const value = node.attrs[key];
    if (typeof value === "string" && value.trim()) {
      return {key, target: value.trim()};
    }
  }
  return null;
}

function ownStart(node) {
  const start = node.attrs?.start;
  return Number.isSafeInteger(start) && start >= 1 ? start : 1;
}

/**
 * 把链接值解析到具体的编号名单行。
 * 链接值通常是名单节点 id；也允许指向章节（取该节文档顺序中的第一份编号名单），
 * 或直接写章节标题作为兜底。
 */
function resolveLinkTarget(index, target) {
  if (index.has(target)) {
    const row = index.row(target);
    if (row.node.kind === "list") {
      if (isNumberedList(row.node)) return {listId: row.node.id, row, via: "list"};
      return {error: "not-list"};
    }
    if (row.node.kind === "section") {
      const listRow = index.branch(target).find(entry => isNumberedList(entry.node));
      if (listRow) return {listId: listRow.node.id, row: listRow, via: "section"};
      return {error: "section-without-list"};
    }
    return {error: "not-list"};
  }
  // 兜底：按章节标题（首个 heading 的纯文本）匹配。
  for (const unit of index.units()) {
    if (index.unitLabel(unit) === target) {
      const listRow = index.branch(unit).find(entry => isNumberedList(entry.node));
      if (listRow) return {listId: listRow.node.id, row: listRow, via: "section-label"};
    }
  }
  return {error: "missing"};
}

function detailFor(code, state) {
  switch (code) {
    case "continue-missing":
      return "接续标识 “" + state.link.target + "” 在本稿中不存在";
    case "continue-target":
      return "接续标识 “" + state.link.target + "” 没有指向编号名单";
    case "continue-order":
      return "前段名单 " + state.orderTarget + " 排在 " + state.id + " 之后，接续次序倒置";
    case "continue-cycle":
      return "接续链在 " + state.cycleIds.join(" → ") + " 之间形成回环";
    case "continue-blocked":
      return "前段名单所在章节 " + state.blockedUnit + " 未通过当前版核校，不能作为续号依据";
    case "continue-overflow":
      return "沿接续链排到末号 " + state.end + "，超过本版两位数 " + NUMBER_CAP;
    default:
      return "接续链不合法";
  }
}

/**
 * 分析整份稿的全部编号名单接续链。
 *
 * @param {TreeIndex} index 稿件索引
 * @param {object} [options]
 * @param {(unit: string) => boolean} [options.isUnitClean]
 *        判断章节是否通过当前版核校（无整稿/本章节拒收理由）。缺省视为全部合格。
 * @param {number} [options.cap] 两位数末号上限，默认 99。
 * @returns {{states: Map<string, object>, diagnostics: object[], overrides: object}}
 */
export function buildContinuationPlan(index, options = {}) {
  const isUnitClean = typeof options.isUnitClean === "function" ? options.isUnitClean : () => true;
  const cap = Number.isSafeInteger(options.cap) && options.cap > 0 ? options.cap : NUMBER_CAP;

  const listRows = [...index.rows()].filter(row => isNumberedList(row.node));
  const lists = new Map(listRows.map(row => [row.node.id, row]));

  // 先建立直接链接图（解析目标），用于整图回环检测。
  const edges = new Map(); // listId -> {link, targetId|null, resolveError|null}
  for (const row of listRows) {
    const id = row.node.id;
    const link = linkOf(row.node);
    if (!link) {
      edges.set(id, {link: null, targetId: null, resolveError: null});
      continue;
    }
    const resolved = resolveLinkTarget(index, link.target);
    edges.set(id, {
      link,
      targetId: resolved.listId ?? null,
      resolveError: resolved.error ?? null,
      targetRow: resolved.row ?? null
    });
  }

  // 标记沿链接可达回环的名单（图中任意有向环上的点及其上游续段）。
  const cyclic = new Set();
  for (const startId of lists.keys()) {
    const trail = [];
    const position = new Map();
    let current = startId;
    while (current) {
      if (position.has(current)) {
        const cycle = trail.slice(position.get(current));
        for (const id of cycle) cyclic.add(id);
        // 从回环节点沿反向（谁指向环）不必在这里扩散；逐起点扫描会覆盖所有可达点。
        break;
      }
      if (!lists.has(current)) break;
      position.set(current, trail.length);
      trail.push(current);
      current = edges.get(current)?.targetId ?? null;
    }
  }
  // 凡是链接链上能走到回环的名单，都视为回环续段。
  for (const id of lists.keys()) {
    const seen = new Set();
    let current = id;
    while (current && !seen.has(current)) {
      seen.add(current);
      if (cyclic.has(current)) {
        cyclic.add(id);
        break;
      }
      current = edges.get(current)?.targetId ?? null;
    }
  }

  const states = new Map();

  function segmentOf(id, start, end) {
    const row = lists.get(id);
    return {id, unit: row.unit, order: row.start, start, end, count: row.node.children.length};
  }

  function analyze(id) {
    if (states.has(id)) return states.get(id);
    const row = lists.get(id);
    const node = row.node;
    const edge = edges.get(id);
    const base = {
      id,
      unit: row.unit,
      order: row.start,
      count: node.children.length,
      ownStart: ownStart(node),
      link: edge.link,
      targetId: edge.targetId ?? null,
      chain: null,
      segments: [],
      start: ownStart(node),
      end: ownStart(node) + node.children.length - 1,
      chainEnd: ownStart(node) + node.children.length - 1,
      valid: false,
      code: null,
      detail: "",
      overflow: false
    };
    states.set(id, base);

    // 没有接续声明：普通名单，按自己的起号单排。
    if (!edge.link) {
      const segment = segmentOf(id, base.ownStart, base.end);
      base.segments = [segment];
      base.chain = [id];
      base.valid = true;
      return base;
    }

    // 1) 链接目标无法解析。
    if (edge.resolveError === "missing") {
      base.code = "continue-missing";
      base.detail = detailFor(base.code, base);
      return base;
    }
    if (edge.resolveError) {
      base.code = "continue-target";
      base.detail = detailFor(base.code, base);
      return base;
    }
    const targetId = edge.targetId;
    const targetRow = lists.get(targetId);

    // 2) 回环（整图检测结果优先于单条次序判断，确保回环可被明确报告）。
    if (cyclic.has(id)) {
      const cycleIds = [];
      const seen = new Set();
      let current = id;
      while (current && !seen.has(current)) {
        seen.add(current);
        cycleIds.push(current);
        current = edges.get(current)?.targetId ?? null;
        if (cycleIds.length > 64) break;
      }
      base.cycleIds = cycleIds;
      base.code = "continue-cycle";
      base.detail = detailFor(base.code, base);
      return base;
    }

    // 3) 次序：前段名单必须在本名单之前（稿树先序即排字顺序）。
    if (targetRow.start >= row.start) {
      base.orderTarget = targetId;
      base.code = "continue-order";
      base.detail = detailFor(base.code, base);
      return base;
    }

    // 4) 递归解析前段整条合法链。
    const previous = analyze(targetId);
    if (!previous.valid) {
      // 上游链本身不合法时，本续段同样隔离，沿用最贴近的原因码。
      base.code = previous.code ?? "continue-target";
      base.detail = previous.detail;
      base.upstream = previous.id;
      return base;
    }

    // 5) 前段每一节都必须通过当前版核校（实际可交的前段）。
    const blocked = previous.segments.find(segment => !isUnitClean(segment.unit));
    if (blocked) {
      base.blockedUnit = blocked.unit;
      base.code = "continue-blocked";
      base.detail = detailFor(base.code, base);
      return base;
    }

    // 6) 续号从前段最后一项之后起，沿整条链连续。
    const start = previous.chainEnd + 1;
    const end = start + base.count - 1;
    base.start = start;
    base.end = end;
    base.chainEnd = end;
    base.segments = [...previous.segments, segmentOf(id, start, end)];
    base.chain = [...previous.chain, id];
    base.valid = true;
    base.overflow = end > cap;
    if (base.overflow) {
      base.code = "continue-overflow";
      base.detail = detailFor("continue-overflow", base);
    }
    return base;
  }

  for (const id of lists.keys()) analyze(id);

  const diagnostics = [];
  const overrides = {};
  for (const state of states.values()) {
    // 排字起点覆盖：合法链给出续号起点；普通名单即其自身起号。
    overrides[state.id] = state.start;
    if (state.code) {
      diagnostics.push(Object.freeze({
        node: state.id,
        unit: state.unit,
        code: state.code,
        field: state.link?.key ?? PRIMARY_LINK_KEY,
        detail: state.detail,
        start: state.start,
        end: state.end,
        chain: state.chain?.slice() ?? null
      }));
    }
  }
  diagnostics.sort((a, b) => {
    const ra = index.row(a.node).start;
    const rb = index.row(b.node).start;
    return ra - rb || a.code.localeCompare(b.code);
  });

  return Object.freeze({
    cap,
    states,
    diagnostics: Object.freeze(diagnostics.map(d => Object.freeze({...d}))),
    overrides: Object.freeze(overrides),
    overridesForUnit(unit) {
      const result = {};
      for (const state of states.values()) {
        if (state.unit === unit) result[state.id] = state.start;
      }
      return Object.freeze(result);
    },
    unitSummary(unit) {
      return [...states.values()]
        .filter(state => state.unit === unit)
        .map(state => ({
          id: state.id,
          linkKey: state.link?.key ?? null,
          target: state.link?.target ?? null,
          targetId: state.link ? edges.get(state.id)?.targetId ?? null : null,
          valid: state.valid,
          code: state.code,
          start: state.start,
          end: state.end,
          count: state.count,
          overflow: state.overflow,
          chain: state.segments.map(segment => ({...segment}))
        }));
    }
  });
}

/** 供核校流程把链诊断转成标准拒收理由（与 Inspection 的 add 路径一致）。 */
export function continuationIssues(index, plan) {
  return plan.diagnostics.map(diagnostic => {
    const row = index.row(diagnostic.node);
    return makeIssue(row, diagnostic.code, diagnostic.detail, diagnostic.field);
  });
}

// 兼容不同入口命名的别名导出。
export const resolveContinuationPlan = buildContinuationPlan;
export const planContinuations = buildContinuationPlan;
export const analyzeContinuation = buildContinuationPlan;
export const resolveListChains = buildContinuationPlan;
export const buildListChains = buildContinuationPlan;
export const resolveContinuations = buildContinuationPlan;
export const buildChainPlan = buildContinuationPlan;
export const resolveChainPlan = buildContinuationPlan;
export const planListChains = buildContinuationPlan;
export const analyzeListChains = buildContinuationPlan;
export const getContinuationPlan = buildContinuationPlan;
export const continuationNumbering = (index, options) =>
  buildContinuationPlan(index, options).overrides;
export const listNumberingOverrides = (index, options) =>
  buildContinuationPlan(index, options).overrides;
