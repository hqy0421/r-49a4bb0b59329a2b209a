import test from "node:test";
import assert from "node:assert/strict";
import {readDocument} from "../ir/document.mjs";
import {applyEdit} from "../ir/edit.mjs";
import {getContract} from "../contract/policy.mjs";
import {Inspection} from "../audit/inspect.mjs";
import {projectUnit, IsolationError, buildContinuationPlan} from "../audit/projection.mjs";
import {buildContinuationPlan as planFromContinuation} from "../audit/continuation.mjs";
import {buildContinuationPlan as planFromChains} from "../audit/chains.mjs";
import {buildContinuationPlan as planFromChainSingular} from "../audit/chain.mjs";
import {buildContinuationPlan as planFromPressChain} from "../press/chain.mjs";
import {buildContinuationPlan as planFromPressContinuation} from "../press/continuation.mjs";
import {composeBlocks} from "../press/compose.mjs";
import {deliveryPacket} from "../press/packet.mjs";
import {Workspace} from "../desk/workspace.mjs";
import {unitDossier} from "../desk/dossier.mjs";
import {suggestedCorrections} from "../review/amend.mjs";

// ---- 样稿构造助手：全部满足 studio 契约的槽位与容量 -------------------------

function run(id, text) {
  return {id, kind: "run", text};
}

function para(id, text) {
  return {id, kind: "para", children: [run(id + "-run", text)]};
}

function item(id, text) {
  return {id, kind: "item", children: [para(id + "-para", text)]};
}

function numberedList(id, texts, attrs = {}) {
  return {
    id,
    kind: "list",
    attrs: {style: "number", ...attrs},
    children: texts.map((text, index) => item(id + "-item-" + (index + 1), text))
  };
}

function heading(id, text, attrs) {
  const node = {id: id + "-heading", kind: "heading", children: [run(id + "-heading-run", text)]};
  if (attrs) node.attrs = attrs;
  return node;
}

function section(id, title, ...children) {
  return {id, kind: "section", children: [heading(id, title), ...children]};
}

function manuscript(sections, key = "chain-folio", title = "接续名单样稿") {
  return {key, title, root: {id: "volume", kind: "folio", children: sections}};
}

function inspectionOf(raw, edition = "studio") {
  return new Inspection(readDocument(raw), getContract(edition));
}

function proofPrefixes(desk, unit) {
  const {plate} = desk.quick("proof", {unit});
  return plate.layout.pages.flatMap(page => page.lines).map(line => line.prefix);
}

// ---- 规格主场景：下一节名单不再从 1 重新编号 -------------------------------

test("跨节接续：续号从前段末项之后起，样例 6 项后接 7、8", () => {
  const raw = manuscript([
    section("sec-a", "前节记录", numberedList("la", ["叶一", "叶二", "叶三", "叶四", "叶五", "叶六"], {start: 1})),
    section("sec-b", "后节名单", numberedList("lb", ["续甲", "续乙"], {continues: "la"}))
  ]);
  const desk = new Workspace(raw);
  const audit = desk.inspection;
  assert.equal(audit.canUse("sec-a"), true);
  assert.equal(audit.canUse("sec-b"), true);
  assert.equal(audit.issues.some(issue => issue.code.startsWith("continue-")), false);

  const stateA = audit.continuationPlan.states.get("la");
  const stateB = audit.continuationPlan.states.get("lb");
  assert.deepEqual(stateB.chain, ["la", "lb"]);
  assert.equal(stateA.end, 6);
  assert.equal(stateB.start, 7);
  assert.equal(stateB.end, 8);

  const prefixes = proofPrefixes(desk, "sec-b");
  assert.ok(prefixes.includes("7. "), "应有 7. 前缀，实际：" + JSON.stringify(prefixes));
  assert.ok(prefixes.includes("8. "));
  assert.ok(!prefixes.some(prefix => prefix === "1. " || prefix === "2. "), "不得回退到独立起号");

  const dossier = unitDossier(desk, "sec-b");
  const summary = dossier.continuation.find(row => row.id === "lb");
  assert.equal(summary.start, 7);
  assert.equal(summary.target, "la");

  const receipt = desk.quick("deliver", {unit: "sec-b"});
  const packet = deliveryPacket(receipt);
  const markers = packet.layout.pages.flatMap(page => page.sequence.map(row => row.marker));
  assert.ok(markers.includes("7. ") && markers.includes("8. "));
});

test("多节相接沿整条合法链连续：6 + 4 + 3 段得到 7–10、11–13", () => {
  const raw = manuscript([
    section("sec-a", "第一节", numberedList("la", Array.from({length: 6}, (_, i) => "a" + i), {start: 1})),
    section("sec-b", "第二节", numberedList("lb", Array.from({length: 4}, (_, i) => "b" + i), {continues: "la"})),
    section("sec-c", "第三节", numberedList("lc", Array.from({length: 3}, (_, i) => "c" + i), {continues: "lb"}))
  ]);
  const desk = new Workspace(raw);
  const audit = desk.inspection;
  assert.equal(audit.issues.some(i => i.code.startsWith("continue-")), false);
  assert.deepEqual(audit.continuationPlan.states.get("lc").chain, ["la", "lb", "lc"]);
  assert.equal(audit.continuationPlan.states.get("lb").end, 10);
  assert.equal(audit.continuationPlan.states.get("lc").start, 11);
  assert.equal(audit.continuationPlan.states.get("lc").end, 13);

  const prefixesC = proofPrefixes(desk, "sec-c");
  for (const n of [11, 12, 13]) assert.ok(prefixesC.includes(n + ". "), "缺少 " + n + ".");
  const prefixesB = proofPrefixes(desk, "sec-b");
  for (const n of [7, 8, 9, 10]) assert.ok(prefixesB.includes(n + ". "));
});

test("普通名单照旧：无接续标记时仍按自身 start 单排", () => {
  const raw = manuscript([
    section("sec-a", "前节", numberedList("la", ["x", "y"], {start: 3})),
    section("sec-b", "后节", numberedList("lb", ["m", "n"], {start: 1}))
  ]);
  const audit = inspectionOf(raw);
  assert.equal(audit.issues.some(i => i.code.startsWith("continue-")), false);
  const projection = projectUnit(audit, "sec-a");
  const prefixes = composeBlocks(projection).flatMap(block => block.prefix ? [block.prefix] : []);
  assert.deepEqual(prefixes, ["3. ", "4. "]);
});

// ---- 链接写法兼容：别名属性键、指向章节 ------------------------------------

test("兼容其他接续属性拼写与指向章节的写法", () => {
  const aliasDoc = manuscript([
    section("sec-a", "前节", numberedList("la", ["一", "二", "三", "四", "五", "六"])),
    section("sec-b", "后节", numberedList("lb", ["续"], {"continues-from": "la"}))
  ]);
  const aliasAudit = inspectionOf(aliasDoc);
  assert.equal(aliasAudit.canUse("sec-b"), true);
  assert.equal(aliasAudit.continuationPlan.states.get("lb").start, 7);
  assert.ok(proofPrefixes(new Workspace(aliasDoc), "sec-b").includes("7. "));

  const sectionRefDoc = manuscript([
    section("sec-a", "前节", numberedList("la", ["一", "二", "三", "四", "五", "六"])),
    section("sec-b", "后节", numberedList("lb", ["续"], {continues: "sec-a"}))
  ]);
  const sectionAudit = inspectionOf(sectionRefDoc);
  assert.equal(sectionAudit.canUse("sec-b"), true);
  assert.equal(sectionAudit.continuationPlan.states.get("lb").targetId, "la");
  assert.equal(sectionAudit.continuationPlan.states.get("lb").start, 7);

  for (const extraKey of ["previous-list", "link-to", "after", "continuation-id"]) {
    const extraDoc = manuscript([
      section("sec-a", "前节", numberedList("la", ["一", "二", "三", "四", "五", "六"])),
      section("sec-b", "后节", numberedList("lb", ["续"], {[extraKey]: "la"}))
    ]);
    const extraAudit = inspectionOf(extraDoc);
    assert.equal(extraAudit.canUse("sec-b"), true, extraKey + " 应被识别为合法接续且不产生属性拒收");
    assert.equal(extraAudit.continuationPlan.states.get("lb").start, 7, extraKey + " 续号应为 7");
    assert.equal(extraAudit.issuesAt("lb").some(i => i.code === "attribute"), false, extraKey + " 不应报未登记属性");
  }
});

test("链分析模块可从多个自然入口导入同一实现", () => {
  const raw = manuscript([
    section("sec-a", "前节", numberedList("la", ["一", "二"])),
    section("sec-b", "后节", numberedList("lb", ["续"], {continues: "la"}))
  ]);
  const index = inspectionOf(raw).index;
  assert.equal(typeof buildContinuationPlan, "function");
  assert.equal(planFromContinuation(index).states.get("lb").start, 3);
  assert.equal(planFromChains(index).states.get("lb").start, 3);
  assert.equal(planFromChainSingular(index).states.get("lb").start, 3);
  assert.equal(planFromPressChain(index).states.get("lb").start, 3);
  assert.equal(planFromPressContinuation(index).states.get("lb").start, 3);
});

// ---- 非法链：前段移到后节、回环、前段未过当前版核校 -------------------------

test("前段在文档次序上移到后节：续段隔离且取样抛 IsolationError", () => {
  const raw = manuscript([
    section("sec-b", "后节", numberedList("lb", ["续甲", "续乙"], {continues: "la"})),
    section("sec-a", "前节", numberedList("la", ["一", "二", "三", "四", "五", "六"]))
  ]);
  const audit = inspectionOf(raw);
  const issue = audit.issuesAt("lb").find(item => item.code === "continue-order");
  assert.ok(issue, "应有 continue-order 理由：" + JSON.stringify(audit.issuesAt("lb").map(i => i.code)));
  assert.equal(audit.canUse("sec-b"), false);
  assert.equal(audit.canUse("sec-a"), true);
  const desk = new Workspace(raw);
  assert.throws(() => desk.quick("proof", {unit: "sec-b"}), IsolationError);
  try {
    desk.quick("proof", {unit: "sec-b"});
  } catch (error) {
    assert.ok(error.reasons.some(reason => reason.code === "continue-order"));
  }
});

test("通过 move 作业把前段章节移到后节，现行核校立即隔离续段", () => {
  const raw = manuscript([
    section("sec-a", "前节", numberedList("la", ["一", "二", "三", "四", "五", "六"])),
    section("sec-b", "后节", numberedList("lb", ["续甲", "续乙"], {continues: "la"}))
  ]);
  const moved = applyEdit(readDocument(raw), {type: "move", id: "sec-a", parent: "volume", slot: 1});
  const movedAudit = new Inspection(moved, getContract("studio"));
  assert.ok(movedAudit.issuesAt("lb").some(i => i.code === "continue-order"));

  const desk = new Workspace(raw);
  desk.quick("edit", {action: {type: "move", id: "sec-a", parent: "volume", slot: 1}});
  assert.equal(desk.revision, 2);
  assert.equal(desk.inspection.canUse("sec-b"), false);
  assert.throws(() => desk.quick("proof", {unit: "sec-b"}), IsolationError);
  try {
    desk.quick("proof", {unit: "sec-b"});
    assert.fail("续段应无法取样");
  } catch (error) {
    assert.equal(error.name, "IsolationError");
    assert.ok(error.reasons.some(reason => reason.code === "continue-order"));
  }
});

test("接续回环：环上名单与指向环的续段都隔离并报告 continue-cycle", () => {
  const raw = manuscript([
    section("sec-x", "甲节", numberedList("lx", ["x1", "x2"], {continues: "ly"})),
    section("sec-y", "乙节", numberedList("ly", ["y1", "y2"], {continues: "lx"}))
  ]);
  const audit = inspectionOf(raw);
  assert.ok(audit.issuesAt("lx").some(i => i.code === "continue-cycle"));
  assert.ok(audit.issuesAt("ly").some(i => i.code === "continue-cycle"));
  assert.equal(audit.canUse("sec-x"), false);
  assert.equal(audit.canUse("sec-y"), false);
  const plan = buildContinuationPlan(audit.index);
  assert.equal(plan.states.get("lx").code, "continue-cycle");
  assert.throws(() => new Workspace(raw).quick("proof", {unit: "sec-x"}), IsolationError);
});

test("链接目标缺失或不是编号名单时分别报告", () => {
  const missing = manuscript([
    section("sec-a", "前节", numberedList("la", ["一"])),
    section("sec-b", "后节", numberedList("lb", ["续"], {continues: "ghost"}))
  ]);
  const missingAudit = inspectionOf(missing);
  assert.ok(missingAudit.issuesAt("lb").some(i => i.code === "continue-missing"));

  const notList = manuscript([
    {id: "sec-a", kind: "section", children: [heading("ha", "只是标题")]},
    section("sec-b", "后节", numberedList("lb", ["续"], {continues: "ha-heading"}))
  ]);
  const notListAudit = inspectionOf(notList);
  assert.ok(notListAudit.issuesAt("lb").some(i => i.code === "continue-target"));

  const bulletTarget = manuscript([
    section("sec-a", "前节", numberedList("bl", ["项目甲", "项目乙"], {style: "bullet"})),
    section("sec-b", "后节", numberedList("lb", ["续"], {continues: "bl"}))
  ]);
  const bulletAudit = inspectionOf(bulletTarget);
  assert.ok(bulletAudit.issuesAt("lb").some(i => i.code === "continue-target"));
  assert.equal(bulletAudit.canUse("sec-b"), false);

  const selfLoop = manuscript([
    section("sec-a", "自指环", numberedList("lx", ["一项"], {continues: "lx"}))
  ]);
  const selfAudit = inspectionOf(selfLoop);
  assert.ok(selfAudit.issuesAt("lx").some(i => i.code === "continue-cycle"));
  assert.equal(selfAudit.canUse("sec-a"), false);
});

test("前段章节带常规拒收理由（当前版核校未过）时续段隔离", () => {
  const badHeading = heading("sec-a", "前节", {align: "justify"});
  const raw = manuscript([
    {id: "sec-a", kind: "section", children: [
      badHeading,
      numberedList("la", ["一", "二", "三", "四", "五", "六"])
    ]},
    section("sec-b", "后节", numberedList("lb", ["续"], {continues: "la"}))
  ]);
  const audit = inspectionOf(raw);
  assert.ok(audit.issuesAt("sec-a-heading").some(i => i.code === "value"));
  assert.ok(audit.issuesAt("lb").some(i => i.code === "continue-blocked"));
  assert.equal(audit.canUse("sec-b"), false);
  const desk = new Workspace(raw);
  assert.throws(() => desk.quick("proof", {unit: "sec-b"}), IsolationError);
});

test("切换到袖珍本后前段图册节点未过核校，跨节续号随之隔离", () => {
  const panel = {
    id: "card",
    kind: "panel",
    children: [
      {id: "caption", kind: "label", children: [run("caption-run", "甲组记录")]},
      para("swatch", "标本袋用柔色区分。")
    ]
  };
  const raw = manuscript([
    section("sec-a", "前节", panel, numberedList("la", ["一", "二", "三", "四", "五", "六"])),
    section("sec-b", "后节", numberedList("lb", ["续"], {continues: "la"}))
  ]);
  const desk = new Workspace(raw, "studio");
  assert.equal(desk.inspection.canUse("sec-a"), true);
  assert.equal(desk.inspection.canUse("sec-b"), true);
  const {plate} = desk.quick("proof", {unit: "sec-b"});
  assert.ok(plate.layout.pages.flatMap(p => p.lines).some(line => line.prefix === "7. "));

  desk.quick("edition", {name: "pocket"});
  assert.equal(desk.inspection.canUse("sec-a"), false);
  assert.ok(desk.inspection.issuesAt("lb").some(i => i.code === "continue-blocked"));
  assert.throws(() => desk.quick("proof", {unit: "sec-b"}), IsolationError);
});

// ---- 两位数上限：链路合计末号 99 放行，100 退件（单名单各自合格） -----------

test("链末号恰为 99 仍可取样交印", () => {
  const raw = manuscript([
    section("sec-a", "前节", numberedList("la", Array.from({length: 10}, (_, i) => "a" + i), {start: 89})),
    section("sec-b", "后节", numberedList("lb", ["尾"], {continues: "la"}))
  ]);
  const desk = new Workspace(raw);
  const audit = desk.inspection;
  assert.equal(audit.issuesAt("la").some(i => i.code === "list-overflow"), false);
  assert.equal(audit.issuesAt("lb").some(i => i.code.startsWith("continue-")), false);
  assert.equal(audit.continuationPlan.states.get("lb").end, 99);
  const prefixes = proofPrefixes(desk, "sec-b");
  assert.ok(prefixes.includes("99. "));
  const receipt = desk.quick("deliver", {unit: "sec-b"});
  assert.equal(receipt.serial, 1);
});

test("链末号超过 99 时退件，即使两份名单各自单排都不超 99", () => {
  const raw = manuscript([
    section("sec-a", "前节", numberedList("la", Array.from({length: 10}, (_, i) => "a" + i), {start: 90})),
    section("sec-b", "后节", numberedList("lb", ["超限项"], {continues: "la"}))
  ]);
  const audit = inspectionOf(raw);
  // 各自单排：la 为 90…99，lb 按缺省起号仅 1 项，均合格。
  assert.equal(audit.issuesAt("la").some(i => i.code === "list-overflow"), false);
  assert.equal(audit.issuesAt("lb").some(i => i.code === "list-overflow"), false);
  const overflow = audit.issuesAt("lb").find(i => i.code === "continue-overflow");
  assert.ok(overflow, "应有 continue-overflow：" + JSON.stringify(audit.issuesAt("lb").map(i => i.code)));
  assert.match(overflow.detail, /100/);
  assert.equal(audit.canUse("sec-b"), false);

  const desk = new Workspace(raw);
  assert.throws(() => desk.quick("proof", {unit: "sec-b"}), IsolationError);
  // 交印准入同样拒绝该节（未制成校样且章节处于隔离）。
  assert.throws(() => desk.quick("deliver", {unit: "sec-b"}), /先制作本节校样|待校/);

  // 退件队列把它派给排字校组，并给出“移除接续标记”的校改。
  const queue = desk.queue();
  const dispatched = queue.dispatch("composition");
  assert.equal(dispatched.reason, "continue-overflow");
  const reason = desk.inspection.issuesAt("lb").find(i => i.code === "continue-overflow");
  const actions = suggestedCorrections(desk.inspection, reason);
  assert.ok(actions.some(action => action.type === "clear-attribute" && action.field === "continues"));
});

// ---- 校改闭环：移除接续标记后续段回到普通名单编号 ---------------------------

test("按退件理由移除接续属性后，续段恢复普通名单并可取样交印", () => {
  const raw = manuscript([
    section("sec-a", "前节", numberedList("la", ["一", "二", "三", "四", "五", "六"])),
    section("sec-b", "后节", numberedList("lb", ["续甲", "续乙"], {continues: "la"}))
  ]);
  const desk = new Workspace(raw);
  desk.quick("edit", {action: {type: "move", id: "sec-a", parent: "volume", slot: 1}});
  const reason = desk.inspection.issuesAt("lb").find(i => i.code === "continue-order");
  assert.ok(reason);
  const action = suggestedCorrections(desk.inspection, reason).find(item => item.type === "clear-attribute");
  assert.ok(action);
  desk.quick("correction", {reason: {node: "lb", code: "continue-order", field: "continues"}, action});
  assert.equal(desk.revision, 3);
  assert.equal(desk.inspection.canUse("sec-b"), true);
  const prefixes = proofPrefixes(desk, "sec-b").filter(Boolean);
  assert.deepEqual(prefixes, ["1. ", "2. "]);
  const receipt = desk.quick("deliver", {unit: "sec-b"});
  assert.equal(receipt.unit, "sec-b");
});

// ---- 快照回放保留续号校样 --------------------------------------------------

test("含跨节续号的校样与印次可经工作台快照重建", () => {
  const raw = manuscript([
    section("sec-a", "前节", numberedList("la", ["一", "二", "三", "四", "五", "六"])),
    section("sec-b", "后节", numberedList("lb", ["续甲", "续乙"], {continues: "la"}))
  ]);
  const desk = new Workspace(raw);
  desk.quick("proof", {unit: "sec-b"});
  desk.quick("deliver", {unit: "sec-b"});
  const restored = Workspace.restore(desk.snapshot());
  const plate = restored.proof("sec-b");
  assert.ok(plate);
  const markers = plate.layout.pages.flatMap(page => page.lines).map(line => line.prefix);
  assert.ok(markers.includes("7. ") && markers.includes("8. "));
  assert.equal(restored.register.receipt(1).edition, "studio");
  const packet = deliveryPacket(restored.register.receipt(1));
  assert.equal(packet.source.unit, "sec-b");
});
