import {element, titleBlock, field, select, button, toolbar, note, details, table, factList, status} from "./dom.mjs";
import {comparePlates, inspectPlateNode} from "../press/plate.mjs";

function renderLine(line) {
  const row = element("div", "proof-line");
  if (!line.chunks.length) {
    row.textContent = line.text;
    return row;
  }
  row.append(document.createTextNode(" ".repeat(line.indent) + line.prefix));
  for (const chunk of line.chunks) {
    const span = element("span", "ink-" + chunk.tone + " emphasis-" + chunk.emphasis, chunk.text);
    span.title = chunk.source;
    row.append(span);
  }
  return row;
}

function sheet(plate, pageIndex) {
  const page = plate.layout.pages[pageIndex];
  if (!page) return note("没有该版页。");
  const paper = element("article", "sheet");
  paper.setAttribute("aria-label", "校样页 " + page.number);
  const running = element("header", "running");
  running.append(element("strong", "", plate.title), element("span", "", plate.edition + " / " + plate.revision));
  paper.append(running);
  for (const line of page.lines) paper.append(renderLine(line));
  paper.append(element("footer", "folio", String(page.number)));
  return paper;
}

function pagePicker(plate, onChange) {
  const pages = plate.layout.pages.map((page, index) => {
    return {value: String(index), label: page.number + " / " + plate.layout.pages.length};
  });
  return field("版页", select(pages, "0", value => onChange(Number(value))));
}

function provenance(plate) {
  const box = element("div");
  const input = element("input");
  input.placeholder = "如 intro-text";
  const found = element("div");
  function locate() {
    found.replaceChildren();
    const result = inspectPlateNode(plate, input.value.trim());
    if (!result) {
      found.append(note("该标识未入此印样。"));
      return;
    }
    found.append(factList([
      ["节点", result.kind],
      ["入样属性", JSON.stringify(result.fields)],
      ["直接子项", result.children.join("、") || "无"],
      ["正文", result.text ?? "由子项承载"]
    ]));
    if (result.positions.length) {
      found.append(table(["页", "行", "排字块"],
        result.positions.map(pos => [pos.page, pos.line, pos.source])));
    }
  }
  box.append(toolbar(field("入样节点", input), button("查版面位置", locate)), found);
  return details("追查入样位置", box);
}

export function plateReader(plate) {
  const box = element("div", "reader");
  const canvas = element("div", "paper-well");
  const anchors = element("div");
  function show(index) {
    canvas.replaceChildren(sheet(plate, index));
    const rows = plate.layout.pages[index].anchors.map(anchor => [
      anchor.node,
      anchor.firstLine,
      anchor.count,
      anchor.continued ? "承前页" : "本页起",
      anchor.continues ? "接后页" : "本页止"
    ]);
    anchors.replaceChildren(table(["稿位", "起行", "占行", "起点", "终点"], rows));
  }
  show(0);
  box.append(pagePicker(plate, show), canvas, details("本页行的归属", anchors), provenance(plate));
  box.append(details("允许输出的结构树",
    element("pre", "json", JSON.stringify(plate.projection.root, null, 2))));
  box.append(details("入样清单", factList([
    ["总字数", plate.inventory.characters],
    ["结构深度", plate.inventory.maxDepth],
    ["节点数", JSON.stringify(plate.inventory.kinds)],
    ["生效属性", JSON.stringify(plate.inventory.fields)]
  ])));
  return box;
}

function continuationPanel(dossier) {
  const lists = (dossier.continuation ?? []).filter(item => item.target);
  if (!lists.length) return null;
  const rows = lists.map(item => {
    const chainText = item.chain.length
      ? item.chain.map(segment => segment.id + "·" + segment.start + "–" + segment.end).join(" → ")
      : item.target;
    const verdict = item.valid
      ? status(item.overflow ? "末号超 99" : "已连续", !item.overflow)
      : status("已隔离：" + (item.code ?? "非法接续"), false);
    return [
      item.id,
      item.linkKey + " → " + item.target,
      chainText,
      item.start + "–" + item.end,
      verdict
    ];
  });
  return details("跨节名单接续（续号沿合法链连续）",
    table(["名单", "接续标记", "整条链号段", "本名单号码", "状态"], rows), true);
}

export function pressView(context, dossier) {
  const {workspace, submit, navigate} = context;
  const pane = element("section");
  pane.append(titleBlock("取样与交印", dossier?.label ?? workspace.document.title));
  if (!dossier) {
    pane.append(note("底稿还没有可定位的章节。"));
    return pane;
  }
  pane.append(factList([
    ["底稿版次", dossier.revision],
    ["版别", dossier.edition],
    ["章节核校", dossier.eligible ? "可取样" : "待校"],
    ["末次交印", dossier.lastReceipt ?? "尚未交印"]
  ]));
  const proof = button("制作校样", () => submit("proof", {unit: dossier.unit}, "校样已制成"), {
    id: "make-proof",
    kind: "primary",
    disabled: !dossier.eligible
  });
  const deliver = button("交印本节", () => submit("deliver", {unit: dossier.unit}, "已登记印次"), {
    id: "deliver",
    disabled: !dossier.decision.allowed
  });
  pane.append(toolbar(proof, deliver, status(dossier.decision.detail, dossier.decision.allowed)));
  if (!dossier.eligible) {
    const list = element("ul");
    for (const issue of dossier.blockers) {
      const li = element("li");
      li.append(button(issue.node + " · " + issue.label, () => {
        navigate({tab: "draft", node: issue.node});
      }, {kind: "text-button"}));
      list.append(li);
    }
    pane.append(details("隔离理由", list, true));
  }
  const chainPanel = continuationPanel(dossier);
  if (chainPanel) pane.append(chainPanel);
  if (dossier.plate) {
    pane.append(plateReader(dossier.plate));
    const old = workspace.register.entries({unit: dossier.unit}).at(-1);
    if (old && old.plate !== dossier.plate) {
      const delta = comparePlates(old.plate, dossier.plate);
      const rows = delta.changes.map(row => [row.page, row.line, row.before, row.after]);
      pane.append(details("与末次交印对读 · " + rows.length + " 行",
        rows.length ? table(["页", "行", "上次", "本次"], rows) : note("行样相同。")));
    }
  }
  return pane;
}
