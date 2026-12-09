import {Workspace} from "../desk/workspace.mjs";
import {DeskStorage, LocalSession} from "../desk/storage.mjs";
import {unitDossier} from "../desk/dossier.mjs";
import {editionNames} from "../contract/vocabulary.mjs";
import {element, button, toolbar, note} from "./dom.mjs";
import {sectionRail, manuscriptView} from "./manuscript.mjs";
import {reviewView, dispatchPanel} from "./review.mjs";
import {editionsView} from "./editions.mjs";
import {pressView} from "./pressroom.mjs";
import {historyView} from "./history.mjs";

const tabs = [
  ["draft", "底稿"],
  ["review", "拒收校改"],
  ["edition", "版别试校"],
  ["press", "取样交印"],
  ["history", "印次记录"]
];
const root = document.querySelector("#workspace");
const banner = document.querySelector("#notice");
const sampleResponse = await fetch("./samples/reed.json", {cache: "no-store"});
if (!sampleResponse.ok) throw new Error("本机样稿读取失败");
const sample = await sampleResponse.json();
const fallback = new Workspace(sample);
const storage = new DeskStorage(localStorage);
let session;
try {
  session = new LocalSession(fallback, storage, navigator.locks);
} catch (error) {
  banner.textContent = error.message;
  throw error;
}
const view = {
  tab: "draft",
  unit: null,
  node: null,
  owner: "all",
  case: null,
  target: "pocket",
  serial: null,
  historyEdition: "all"
};
let busy = false;
let foreign = false;

function report(message, kind = "error") {
  banner.textContent = message;
  banner.dataset.type = kind;
}

function normalize(workspace) {
  const index = workspace.inspection.index;
  const units = index.units();
  if (!units.includes(view.unit)) view.unit = units[0] ?? null;
  if (!index.has(view.node)) view.node = view.unit ?? index.rootId;
  const nodeUnit = index.row(view.node).unit;
  if (nodeUnit && nodeUnit !== view.unit) {
    view.node = view.unit ?? index.rootId;
  }
  if (!editionNames.includes(view.target) || view.target === workspace.edition) {
    view.target = editionNames.find(name => name !== workspace.edition);
  }
}

function reload() {
  try {
    session.reload();
    foreign = false;
    report("已载入浏览器最近一次保存", "success");
    render();
  } catch (error) {
    report(error.message);
  }
}

function navigate(updates) {
  if (busy) return;
  Object.assign(view, updates);
  render();
}

async function submit(type, args, success, revision) {
  if (busy || foreign) return;
  busy = true;
  root.setAttribute("aria-busy", "true");
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();
  try {
    await session.submit({...args, type, revision});
    report(success, "success");
  } catch (error) {
    report(error.message);
    foreign = storage.changed();
  } finally {
    busy = false;
    root.removeAttribute("aria-busy");
    render();
  }
}

function renderNavigation(context) {
  const nav = element("nav", "tabs");
  nav.setAttribute("aria-label", "编校作业");
  for (const [name, label] of tabs) {
    const tab = button(label, () => navigate({tab: name}), {
      id: "tab-" + name,
      kind: view.tab === name ? "tab active" : "tab"
    });
    if (view.tab === name) tab.setAttribute("aria-current", "page");
    nav.append(tab);
  }
  const bar = element("div", "workspace-bar");
  const meta = note(context.workspace.document.title + " · " +
    context.workspace.inspection.contract.label + " · 第 " +
    context.workspace.revision + " 版");
  bar.append(meta, dispatchPanel(context));
  return [nav, bar];
}

function render() {
  const workspace = session.workspace;
  normalize(workspace);
  const revision = workspace.revision;
  const context = {
    workspace,
    view,
    navigate,
    report,
    submit: (type, args, message) => submit(type, args, message, revision)
  };
  const shell = element("div", "desk");
  shell.append(...renderNavigation(context));
  if (foreign) {
    const caution = element("aside", "foreign");
    caution.append(note("另一个标签页已保存，请载入新版后继续编校。"),
      toolbar(button("重新载入", reload)));
    shell.append(caution);
  }
  const layout = element("div", "desk-layout");
  layout.append(sectionRail(context));
  const panel = element("main", "main-panel");
  const dossier = view.unit ? unitDossier(workspace, view.unit) : null;
  switch (view.tab) {
    case "draft":
      panel.append(manuscriptView(context, dossier));
      break;
    case "review":
      panel.append(reviewView(context));
      break;
    case "edition":
      panel.append(editionsView(context));
      break;
    case "press":
      panel.append(pressView(context, dossier));
      break;
    case "history":
      panel.append(historyView(context));
      break;
  }
  layout.append(panel);
  shell.append(layout);
  root.replaceChildren(shell);
  document.title = "MarkupContract · " + workspace.document.title;
}

window.addEventListener("storage", () => {
  if (storage.changed()) {
    foreign = true;
    report("浏览器记录已有更新");
    if (!busy) render();
  }
});
render();
