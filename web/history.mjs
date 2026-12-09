import {element, button, field, select, details, titleBlock, table, note, factList, toolbar} from "./dom.mjs";
import {editionNames} from "../contract/vocabulary.mjs";
import {getContract} from "../contract/policy.mjs";
import {plateReader} from "./pressroom.mjs";
import {deliveryPacket, deliveryFilename} from "../press/packet.mjs";
import {confirmationPanel} from "./confirm.mjs";

const eventNames = {
  edit: "修订",
  correction: "退件校改",
  "replace-draft": "换稿",
  edition: "切换版别"
};
const changeNames = {
  added: "新增",
  removed: "移除",
  revised: "修订",
  relocated: "移位"
};

function editionLabel(name) {
  return getContract(name).label;
}

function downloadRecord(receipt) {
  const packet = deliveryPacket(receipt);
  const blob = new Blob([JSON.stringify(packet, null, 2)], {type: "application/json"});
  const link = element("a");
  link.download = deliveryFilename(packet);
  const url = URL.createObjectURL(blob);
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 300);
}

function historyRows(context) {
  const state = context.workspace.inspectRevision();
  if (!state.length) return note("尚无底稿修订。");
  const pane = element("div");
  for (const event of state.slice().reverse()) {
    const caption = "第 " + event.to + " 版 · " + eventNames[event.type];
    const group = element("div");
    group.append(factList([
      ["原版次", event.from],
      ["版别", editionLabel(event.edition)],
      ["退件数量变化", event.beforeIssues + " → " + event.afterIssues],
      ["变动位置", String(event.changes.length)]
    ]));
    if (event.changes.length) {
      const index = context.workspace.inspection.index;
      group.append(table(["节点", "变动", "所在章节"], event.changes.map(change => {
        const target = index.has(change.id)
          ? button(change.id, () => context.navigate({
            tab: "draft",
            node: change.id,
            unit: index.row(change.id).unit ?? context.view.unit
          }), {kind: "text-button"})
          : change.id;
        return [target, changeNames[change.change], change.unit];
      })));
    }
    pane.append(details(caption, group));
  }
  return pane;
}

function receiptSummary(register) {
  const summary = register.summary();
  return factList([
    ["印次", summary.count],
    ["版页", summary.sheets],
    ["累计行数", summary.lines],
    ["已印版别", Object.keys(summary.editions).map(editionLabel).join("、") || "无"]
  ]);
}

export function historyView(context) {
  const pane = element("section");
  const {workspace, view, navigate} = context;
  pane.append(titleBlock("印次与修订", "已交印的校样按当时的版次保存。"));
  pane.append(receiptSummary(workspace.register));
  const editions = [{value: "all", label: "全部版别"}].concat(editionNames.map(name => ({
    value: name,
    label: editionLabel(name)
  })));
  const filter = view.historyEdition ?? "all";
  pane.append(field("按印次版别查看", select(editions, filter, historyEdition => {
    navigate({historyEdition, serial: null});
  })));
  const receipts = workspace.register.entries({edition: filter === "all" ? null : filter});
  if (receipts.length) {
    const selected = receipts.find(item => item.serial === view.serial) ?? receipts.at(-1);
    const options = receipts.map(receipt => ({
      value: String(receipt.serial),
      label: "印次 " + receipt.serial + " · " + receipt.title
    }));
    const picker = select(options, String(selected.serial), value => navigate({serial: Number(value)}));
    pane.append(toolbar(field("印次", picker), button("下载结构化印张", () => downloadRecord(selected))));
    pane.append(factList([
      ["交印依据", "第 " + selected.revision + " 版"],
      ["版别", editionLabel(selected.edition)],
      ["章号", selected.unit],
      ["占版", selected.sheets],
      ["字数", selected.characters]
    ]));
    pane.append(plateReader(selected.plate));
  } else {
    pane.append(note("此版别没有已交印记录。"));
  }
  pane.append(details("底稿版次记录", historyRows(context)));
  pane.append(confirmationPanel(context));
  return pane;
}
