import {editionNames} from "../contract/vocabulary.mjs";
import {getContract} from "../contract/policy.mjs";
import {editionDossier} from "../desk/dossier.mjs";
import {element, titleBlock, select, field, details, toolbar, table, button, note, status} from "./dom.mjs";

const changeNames = {
  maximum: "子项上限",
  minimum: "子项下限",
  field: "属性",
  values: "取值域",
  default: "缺省值",
  kind: "整类节点",
  child: "子槽",
  columns: "每行格数",
  lines: "每页行数",
  pages: "每节页额",
  runLength: "文字长度"
};

function describeCell(value) {
  if (value === true) return "认可";
  if (value === false) return "未收录";
  return value ?? "无";
}

function changesTable(rows) {
  if (!rows.length) return note("无此类差异。");
  return table(["对象", "约束", "当前", "目标"], rows.map(change => {
    const fieldName = change.field ?? change.child;
    const caption = changeNames[change.part] + (fieldName ? " · " + fieldName : "");
    return [change.kind, caption, describeCell(change.from), describeCell(change.to)];
  }));
}

function impactTable(context, dossier) {
  const groups = [
    [dossier.lost, "转入隔离", false],
    [dossier.gained, "解除隔离", true],
    [dossier.retained, "两版均可取稿", true]
  ];
  const rows = [];
  for (const [units, effect, good] of groups) {
    for (const unit of units) {
      rows.push([
        button(unit.title, () => context.navigate({tab: "draft", unit: unit.id, node: unit.id}), {
          kind: "text-button"
        }),
        status(effect, good)
      ]);
    }
  }
  const covered = new Set(groups.flatMap(([units]) => units.map(unit => unit.id)));
  for (const row of dossier.overview.outline) {
    if (!covered.has(row.id)) rows.push([row.label, status("两版均待校", false)]);
  }
  return table(["本稿章节", "切换后"], rows);
}

function inspectionChanges(context, rows) {
  if (!rows.length) return note("没有对应节点。");
  return table(["章节", "原因", "位置"], rows.map(issue => {
    const jump = button(issue.node, () => {
      context.navigate({tab: "draft", unit: issue.unit ?? context.view.unit, node: issue.node});
    }, {kind: "text-button"});
    return [issue.unit ?? "整稿", issue.label, jump];
  }));
}

export function editionsView(context) {
  const {workspace, view, navigate, submit} = context;
  const targets = editionNames.filter(name => name !== workspace.edition);
  const target = targets.includes(view.target) ? view.target : targets[0];
  const dossier = editionDossier(workspace, target);
  const pane = element("section");
  pane.append(titleBlock("版别试校", "当前使用 " + workspace.inspection.contract.label));
  const chooser = select(targets.map(name => ({value: name, label: getContract(name).label})),
    target, name => navigate({target: name}));
  pane.append(toolbar(field("拟用版别", chooser), button("整稿切换版别", () => {
    return submit("edition", {name: target}, "已按目标版别复核底稿");
  }, {kind: "primary", id: "switch-edition"})));
  pane.append(impactTable(context, dossier));
  pane.append(details("新增拒收理由 · " + dossier.introduced.length,
    inspectionChanges(context, dossier.introduced), dossier.introduced.length > 0));
  pane.append(details("解除拒收理由 · " + dossier.removed.length,
    inspectionChanges(context, dossier.removed)));
  pane.append(details("收紧的契约 · " + dossier.restrictions.length, changesTable(dossier.restrictions)));
  pane.append(details("放宽的契约 · " + dossier.expansions.length, changesTable(dossier.expansions)));
  const rule = getContract(target);
  const kinds = Object.keys(rule.rules);
  pane.append(details("目标版认可的节点", table(
    ["节点", "允许子项", "容量", "直接文字"],
    kinds.map(kind => {
      const spec = rule.describe(kind);
      return [kind, spec.children.join("、") || "无", spec.capacity.join("–"), spec.textLimit];
    })
  )));
  return pane;
}
