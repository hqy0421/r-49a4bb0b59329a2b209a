import {element, button, field, toolbar, note, table, factList, details, status, titleBlock} from "./dom.mjs";
import {nodeDossier} from "../desk/dossier.mjs";
import {draftEditor, editNodeForm} from "./intake.mjs";

function treeView(context, dossier) {
  const {view, navigate} = context;
  const list = element("ol", "tree");
  list.setAttribute("aria-label", "章节节点");
  for (const row of dossier.tree) {
    const li = element("li");
    const choose = button(row.kind + " · " + row.id, () => {
      navigate({node: row.id});
    }, {kind: row.id === view.node ? "tree-link current" : "tree-link"});
    choose.style.marginInlineStart = (row.level * 0.8) + "rem";
    if (row.preview) choose.title = row.preview;
    li.append(choose);
    if (row.issues.length) li.append(status(String(row.issues.length), false));
    list.append(li);
  }
  return list;
}

function describeSpec(spec) {
  if (!spec) return note("当前版别没有登记此节点。");
  const wrap = element("div");
  wrap.append(factList([
    ["子项范围", spec.capacity.join(" 至 ")],
    ["可接孩子", spec.children.join("、") || "叶节点"],
    ["首项", spec.prefix ?? "自由"],
    ["唯一角色", spec.singletons.join("、") || "无"],
    ["单项字限", spec.textLimit]
  ]));
  if (spec.fields.length) {
    wrap.append(table(["属性", "允许值", "缺省值"], spec.fields.map(row => [
      row.name, row.allowed, row.fallback
    ])));
  }
  return details("本版节点契约", wrap);
}

export function nodeInspector(context, id) {
  const data = nodeDossier(context.workspace, id);
  const pane = element("article", "node-inspector");
  pane.append(element("h3", "", data.kind + " · " + data.id));
  pane.append(element("p", "address", data.address.join(" › ")));
  pane.append(factList([
    ["同层位置", data.position],
    ["本枝节点数", data.extent],
    ["原始属性", JSON.stringify(data.fields)],
    ["认可的属性值", JSON.stringify(data.resolved)]
  ]));
  if (data.continuation) {
    const chain = data.continuation;
    pane.append(factList([
      ["接续标记", chain.linkKey ? chain.linkKey + " → " + (chain.target ?? "") : "无接续"],
      ["整条链号段", chain.chain.map(segment => segment.id + " " + segment.start + "–" + segment.end).join(" → ") || "—"],
      ["本名单号码", chain.start + "–" + chain.end],
      ["接续状态", chain.valid ? (chain.overflow ? "末号超过两位数" : "合法连续") : "续段隔离：" + chain.code]
    ]));
  }
  if (data.text !== undefined) pane.append(element("blockquote", "", data.text));
  for (const item of data.issues) {
    pane.append(note(item.issue.label + " · " + item.issue.detail));
    if (item.suggestions.length) {
      pane.append(note(item.owner + "可试校 · " + item.suggestions.map(entry => entry.label).join("、")));
    }
  }
  pane.append(describeSpec(data.specification));
  if (data.proof) {
    const positions = data.proof.positions.map(pos => pos.page + " 页 " + pos.line + " 行");
    pane.append(note("上次校样位置 · " + (positions.join("、") || "容器未直接占行")));
  }
  pane.append(editNodeForm(context, id));
  return pane;
}

function findNode(context) {
  const box = element("div", "finder");
  const input = element("input");
  input.type = "search";
  const results = element("div", "search-results");
  input.addEventListener("input", () => {
    results.replaceChildren();
    const hits = context.workspace.inspection.index.search(input.value, 20);
    for (const hit of hits) {
      results.append(button(hit.address.join(" › "), () => {
        context.navigate({unit: hit.unit ?? context.view.unit, node: hit.id});
      }, {kind: "text-button", title: hit.sample}));
    }
    if (input.value.trim() && !hits.length) results.append(note("没有匹配节点。"));
  });
  box.append(field("按标识或正文定位", input), results);
  return box;
}

export function manuscriptView(context, dossier) {
  const pane = element("section");
  pane.append(titleBlock("底稿校阅", context.workspace.document.title));
  pane.append(findNode(context));
  if (dossier) {
    const split = element("div", "split");
    const outline = element("div");
    outline.append(element("h3", "", dossier.label), treeView(context, dossier));
    if (dossier.inventory) {
      outline.append(details("当前允许结构", factList([
        ["文字长度", dossier.inventory.characters],
        ["层级", dossier.inventory.maxDepth + 1],
        ["结构节点", JSON.stringify(dossier.inventory.kinds)]
      ])));
    }
    const index = context.workspace.inspection.index;
    const focus = index.has(context.view.node) ? context.view.node : dossier.unit;
    split.append(outline, nodeInspector(context, focus));
    pane.append(split);
  } else {
    pane.append(nodeInspector(context, context.workspace.document.root.id));
  }
  pane.append(draftEditor(context));
  return pane;
}

export function sectionRail(context) {
  const aside = element("aside", "rail");
  aside.append(element("h2", "", "稿件目录"));
  const summary = context.workspace.inspection.overview();
  aside.append(element("p", "muted", summary.totalNodes + " 个节点 · " + summary.totalIssues + " 项待校"));
  for (const unit of summary.outline) {
    const selected = unit.id === context.view.unit;
    const item = button(unit.label, () => context.navigate({unit: unit.id, node: unit.id}), {
      kind: selected ? "rail-item selected" : "rail-item"
    });
    item.setAttribute("aria-pressed", String(selected));
    const detail = element("span", "rail-meta", unit.characters + " 字 · " + (unit.eligible ? "可取样" : "隔离"));
    item.append(detail);
    aside.append(item);
  }
  if (summary.globalIssues) aside.append(note("整稿待校会阻断每一节取样。"));
  return aside;
}
