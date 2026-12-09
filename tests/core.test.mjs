import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readDocument, parseDraft, writeDraft, IntakeError} from "../ir/document.mjs";
import {TreeIndex} from "../ir/index.mjs";
import {applyEdit} from "../ir/edit.mjs";
import {getContract} from "../contract/policy.mjs";
import {compareContracts} from "../contract/compare.mjs";
import {Inspection} from "../audit/inspect.mjs";
import {projectUnit, IsolationError} from "../audit/projection.mjs";
import {ReturnQueue} from "../review/queue.mjs";
import {planCorrection} from "../review/amend.mjs";
import {composeBlocks, breakLines, cellWidth} from "../press/compose.mjs";
import {paginate, checkPagination} from "../press/paginate.mjs";
import {deliveryPacket} from "../press/packet.mjs";
import {confirmDelivery, parseDelivery} from "../press/confirm.mjs";
import {Workspace} from "../desk/workspace.mjs";
import {DeskStorage, LocalSession} from "../desk/storage.mjs";

const raw = () => JSON.parse(readFileSync(new URL("../samples/reed.json", import.meta.url), "utf8"));
const read = () => readDocument(raw());
const inspect = (edition = "studio") => new Inspection(read(), getContract(edition));
const make = () => new Workspace(raw());
const fixed = {type: "attribute", id: "quay-p", field: "align", value: "start"};

test("intake round trip retains text and IDs", () => {
  const doc = read();
  assert.deepEqual(parseDraft(writeDraft(doc)), doc);
  const index = new TreeIndex(doc);
  assert.equal(index.units().length, 3);
  assert.equal(index.row("first-note-text").unit, "reed");
  assert.deepEqual(index.breadcrumb("first-note-text"), ["volume", "reed", "order", "first", "first-note", "first-note-text"]);
});

test("duplicate ID is an atomic intake error", () => {
  const doc = raw();
  doc.root.children[1].id = "reed";
  assert.throws(() => readDocument(doc), IntakeError);
});

test("moves preserve branch addresses and disallow moving into itself", () => {
  const doc = read();
  const next = applyEdit(doc, {type: "move", id: "aside", parent: "quay", slot: 2});
  assert.equal(new TreeIndex(next).row("quotation-text").unit, "quay");
  assert.equal(new TreeIndex(doc).row("aside").unit, "reed");
  assert.throws(() => applyEdit(doc, {type: "move", id: "aside", parent: "quotation", slot: 0}));
});

test("bad attribute is localized and other units can produce a projection", () => {
  const audit = inspect();
  assert.equal(audit.localIssues("quay")[0].code, "value");
  assert.equal(audit.canUse("reed"), true);
  assert.equal(audit.canUse("quay"), false);
  assert.throws(() => projectUnit(audit, "quay"), IsolationError);
  assert.equal(projectUnit(audit, "reed").root.children[2].fields.start, 3);
});

test("global structure fault stops every unit", () => {
  const doc = raw();
  doc.root.kind = "cover";
  const inspection = new Inspection(readDocument(doc), getContract("studio"));
  assert.equal(inspection.canUse("reed"), false);
  assert.ok(inspection.localIssues(null).some(issue => issue.code === "root-kind"));
});

test("pocket checks placement and attributes under its own contract", () => {
  const audit = inspect("pocket");
  assert.equal(audit.canUse("atlas"), false);
  assert.ok(audit.localIssues("atlas").some(issue => issue.node === "card" && issue.code === "kind"));
  const changes = compareContracts(getContract("studio"), getContract("pocket"));
  assert.ok(changes.changes.some(row => row.kind === "panel" && row.loss));
  assert.ok(changes.changes.some(row => row.part === "columns" && row.loss));
});

test("review dispatches reason to copy desk and confirms correction", () => {
  const audit = inspect();
  const queue = new ReturnQueue(audit);
  const item = queue.dispatch("copy");
  assert.equal(item.node, "quay-p");
  const selection = {node: item.node, code: item.reason, field: "align"};
  const corrected = planCorrection(audit, selection, fixed);
  assert.equal(corrected.next.canUse("quay"), true);
  assert.deepEqual(corrected.opened, ["quay"]);
  assert.throws(() => planCorrection(audit, selection, {...fixed, value: "aside"}));
});

test("line layout preserves numbering, Unicode clusters, and source positions", () => {
  const blocks = composeBlocks(projectUnit(inspect(), "reed"));
  const cells = blocks.flatMap(block => breakLines(block, 20));
  assert.ok(cells.some(line => line.prefix === "3. "));
  assert.ok(cells.some(line => line.prefix === "4. "));
  assert.equal(cellWidth("岸"), 2);
  const layout = paginate(blocks, {columns: 20, lines: 5, pages: 8});
  assert.equal(checkPagination(layout, blocks), true);
  assert.ok(layout.pages.length >= 2);
});

test("proof requires clean unit and new revision after edit", () => {
  const desk = make();
  assert.throws(() => desk.quick("proof", {unit: "quay"}));
  const {plate} = desk.quick("proof", {unit: "reed"});
  assert.equal(desk.decision("reed").allowed, true);
  const receipt = desk.quick("deliver", {unit: "reed"});
  assert.equal(receipt.plate, plate);
  assert.equal(desk.quick("deliver", {unit: "reed"}).serial, receipt.serial);
  desk.quick("edit", {action: fixed});
  assert.equal(desk.decision("reed").code, "revision");
  assert.throws(() => desk.quick("deliver", {unit: "reed"}));
});

test("proof over page capacity remains readable but cannot print", () => {
  const doc = raw();
  const para = doc.root.children[0].children[1];
  para.children = Array.from({length: 15}, (_, n) => ({id: "long-" + n, kind: "run", text: "岸".repeat(128)}));
  const desk = new Workspace(doc, "pocket");
  assert.ok(desk.inspection.canUse("reed"));
  assert.equal(desk.quick("proof", {unit: "reed"}).plate.layout.fits, false);
  assert.equal(desk.decision("reed").code, "capacity");
});

test("receipt survives edition change and local snapshot replay", () => {
  const desk = make();
  desk.quick("proof", {unit: "reed"});
  desk.quick("deliver", {unit: "reed"});
  desk.quick("edition", {name: "pocket"});
  const restore = Workspace.restore(desk.snapshot());
  assert.equal(restore.edition, "pocket");
  assert.equal(restore.decision("reed").code, "edition");
  assert.equal(restore.register.receipt(1).edition, "studio");
  const packet = deliveryPacket(restore.register.receipt(1));
  assert.equal(confirmDelivery(restore.register, parseDelivery(JSON.stringify(packet))).ok, true);
  packet.layout.pages[0].sequence[0].text = "另一页文字";
  assert.equal(confirmDelivery(restore.register, packet).code, "different");
});

test("stale revision prevents changing unrelated later state", () => {
  const desk = make();
  desk.quick("edit", {action: fixed});
  assert.throws(() => desk.execute({type: "edit", revision: 1, action: fixed}));
  assert.equal(desk.revision, 2);
});

class MemoryStorage {
  data = new Map();
  fail = false;
  getItem(key) {
    return this.data.get(key) ?? null;
  }
  setItem(key, value) {
    if (this.fail) throw Error("capacity");
    this.data.set(key, value);
  }
}

test("storage failure leaves active workspace unmodified", async () => {
  const mock = new MemoryStorage();
  const session = new LocalSession(make(), new DeskStorage(mock));
  mock.fail = true;
  await assert.rejects(session.submit({type: "edit", revision: 1, action: fixed}));
  assert.equal(session.workspace.revision, 1);
  mock.fail = false;
  await session.submit({type: "edit", revision: 1, action: fixed});
  assert.equal(session.workspace.revision, 2);
});

test("two sessions cannot overwrite the newer saved manuscript", async () => {
  const mock = new MemoryStorage();
  const left = new LocalSession(make(), new DeskStorage(mock));
  const right = new LocalSession(make(), new DeskStorage(mock));
  await left.submit({type: "edit", revision: 1, action: fixed});
  await assert.rejects(right.submit({type: "proof", revision: 1, unit: "reed"}));
  right.reload();
  assert.equal(right.workspace.revision, 2);
  assert.equal(right.workspace.inspection.canUse("quay"), true);
});
