import {element, button, field, textArea, toolbar, note, details, factList, table, safeAction} from "./dom.mjs";
import {writeDraft, parseDraft} from "../ir/document.mjs";
import {describeChange} from "../ir/edit.mjs";
import {Inspection} from "../audit/inspect.mjs";
import {issueDelta} from "../review/amend.mjs";

export function draftEditor(context) {
  const {workspace, submit, report} = context;
  const before = workspace.document;
  const area = textArea(writeDraft(before), 18);
  area.id = "draft-json";
  const output = element("div", "comparison");
  const pane = element("div", "editor");
  let approved = null;
  function compare() {
    const doc = parseDraft(area.value);
    if (doc.key !== before.key) throw new Error("本次换稿需保留原稿号 " + before.key);
    const next = new Inspection(doc, workspace.inspection.contract);
    const delta = issueDelta(workspace.inspection, next);
    const changes = describeChange(before, doc);
    approved = changes.length || doc.title !== before.title ? doc : null;
    const rows = changes.slice(0, 30).map(row => [row.id, row.change, row.unit]);
    output.replaceChildren(factList([
      ["新稿名", doc.title],
      ["结构或内容变化", changes.length],
      ["新拒收理由", delta.added.length],
      ["已解除理由", delta.fixed.length],
      ["仍需核校", delta.kept.length]
    ]));
    if (rows.length) output.append(table(["位置", "变动", "章节"], rows, "前 30 项变动"));
    if (!approved) output.append(note("稿件内容相同。"));
    apply.disabled = !approved;
  }
  const apply = button("采纳这份底稿", safeAction(report, async () => {
    if (!approved) throw new Error("请先核对变动");
    await submit("replace-draft", {document: approved}, "新底稿已登记");
  }), {disabled: true});
  area.addEventListener("input", () => {
    approved = null;
    apply.disabled = true;
    output.replaceChildren();
  });
  pane.append(
    field("结构化稿件 JSON", area),
    toolbar(button("核对变动", safeAction(report, compare)), apply),
    output
  );
  return details("整稿换稿", pane);
}

function buildAction(type, nodeId, inputs) {
  switch (type) {
    case "text":
    case "rename-kind":
      return {type, id: nodeId, value: inputs.value.value};
    case "attribute":
      return {type, id: nodeId, field: inputs.name.value, value: JSON.parse(inputs.value.value)};
    case "clear-attribute":
      return {type, id: nodeId, field: inputs.name.value};
    case "insert":
      return {type, id: nodeId, slot: Number(inputs.slot.value), value: JSON.parse(inputs.value.value)};
    case "replace":
      return {type, id: nodeId, value: JSON.parse(inputs.value.value)};
    case "move":
      return {type, id: nodeId, parent: inputs.parent.value, slot: Number(inputs.slot.value)};
    default:
      return {type, id: nodeId};
  }
}

export function editNodeForm(context, nodeId) {
  const {workspace, submit, report} = context;
  const node = workspace.inspection.index.row(nodeId).node;
  const box = element("div", "editor");
  const mode = element("select");
  const controls = element("div");
  const preview = element("div");
  const modes = [
    ["text", "改正文"],
    ["attribute", "设属性"],
    ["clear-attribute", "移除属性"],
    ["rename-kind", "改节点种类"],
    ["clear-text", "去掉容器正文"],
    ["insert", "插入孩子"],
    ["replace", "替换本枝"],
    ["move", "移动本枝"],
    ["remove", "移除本枝"]
  ];
  for (const [value, label] of modes) {
    const option = element("option", "", label);
    option.value = value;
    mode.append(option);
  }
  const inputs = {
    value: textArea("", 3),
    name: element("input"),
    parent: element("input"),
    slot: element("input")
  };
  inputs.slot.type = "number";
  inputs.slot.min = "0";
  inputs.slot.value = "0";
  let pending = null;
  const apply = button("保存修订", safeAction(report, async () => {
    if (!pending) return;
    await submit("edit", {action: pending}, "修订已入稿");
  }), {disabled: true});
  function reset() {
    apply.disabled = true;
    pending = null;
    preview.replaceChildren();
  }
  function configure() {
    reset();
    controls.replaceChildren();
    const type = mode.value;
    if (type === "attribute" || type === "clear-attribute") {
      inputs.name.value = Object.keys(node.attrs)[0] ?? "";
      controls.append(field("属性名", inputs.name));
    }
    if (type === "move") controls.append(field("目标父节点标识", inputs.parent));
    if (type === "move" || type === "insert") controls.append(field("插入位置（从 0 起）", inputs.slot));
    if (["text", "attribute", "rename-kind", "insert", "replace"].includes(type)) {
      const values = {
        text: node.text ?? "",
        attribute: JSON.stringify(node.attrs[inputs.name.value] ?? ""),
        "rename-kind": node.kind,
        insert: JSON.stringify({id: "new-run", kind: "run", text: "新稿"}),
        replace: JSON.stringify(node, null, 2)
      };
      inputs.value.value = values[type];
      const label = ["attribute", "insert", "replace"].includes(type) ? "新值（JSON）" : "新值";
      controls.append(field(label, inputs.value));
    }
  }
  mode.addEventListener("change", configure);
  controls.addEventListener("input", reset);
  const inspect = button("试校", safeAction(report, () => {
    reset();
    const action = buildAction(mode.value, nodeId, inputs);
    const trial = workspace.preview(action);
    preview.append(factList([
      ["节点变动", trial.changes.length],
      ["新增拒收", trial.delta.added.length],
      ["消除拒收", trial.delta.fixed.length],
      ["解除隔离", trial.opened.join("、") || "无"],
      ["新隔离", trial.closed.join("、") || "无"]
    ]));
    if (trial.changes.length) {
      pending = action;
      apply.disabled = false;
    }
  }));
  configure();
  box.append(field("底稿修订方式", mode), controls, toolbar(inspect, apply), preview);
  return details("修订选中节点", box);
}
