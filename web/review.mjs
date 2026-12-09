import {deskOrder, deskNames} from "../review/queue.mjs";
import {suggestedCorrections, describeCorrection} from "../review/amend.mjs";
import {element, field, button, titleBlock, table, toolbar, details, factList, select, note} from "./dom.mjs";

function issueEditor(context, issue) {
  const {workspace, submit, navigate} = context;
  const card = element("article", "issue");
  card.append(element("h4", "", issue.label));
  card.append(element("p", "address", workspace.inspection.index.breadcrumb(issue.node).join(" › ")));
  card.append(element("p", "", issue.detail));
  card.append(element("p", "muted", issue.instruction));
  const choices = suggestedCorrections(workspace.inspection, issue);
  const actions = toolbar();
  for (const action of choices) {
    actions.append(button(describeCorrection(action), () => submit("correction", {
      reason: {node: issue.node, code: issue.code, field: issue.field},
      action
    }, "已复验并采纳校改"), {kind: "secondary correction"}));
  }
  actions.append(button("在底稿定位", () => {
    navigate({tab: "draft", node: issue.node, unit: issue.unit ?? context.view.unit});
  }, {kind: "text-button"}));
  card.append(actions);
  return card;
}

function caseDetail(context, item) {
  const wrap = element("div", "case-detail");
  wrap.append(element("h3", "", item.label));
  wrap.append(factList([
    ["首接校组", deskNames[item.owner]],
    ["受影响节点", item.related.length],
    ["待处理工种", item.desks.map(desk => deskNames[desk]).join("、")]
  ]));
  for (const desk of item.desks) {
    const group = element("div");
    for (const issue of item.entries.filter(entry => entry.desk === desk)) {
      group.append(issueEditor(context, issue));
    }
    wrap.append(details(deskNames[desk], group, desk === item.owner));
  }
  return wrap;
}

export function reviewView(context) {
  const {workspace, navigate, view} = context;
  const queue = workspace.queue();
  const pane = element("section");
  pane.append(titleBlock("拒收与返校", "按当前底稿重新分派可处理的章节。"));
  const filter = select(
    [{value: "all", label: "全部校组"}, ...deskOrder.map(value => ({value, label: deskNames[value]}))],
    view.owner ?? "all",
    owner => navigate({owner, case: null})
  );
  pane.append(field("首接校组", filter));
  const owner = view.owner === "all" ? null : view.owner;
  const jobs = queue.list(owner);
  const totals = queue.totals();
  pane.append(table(["校组", "章节退件", "理由条目", "节点"], deskOrder.map(desk => [
    deskNames[desk], totals[desk].cases, totals[desk].reasons, totals[desk].nodes
  ])));
  if (!jobs.length) {
    pane.append(note("该组当前没有待办。"));
  } else {
    const options = jobs.map(item => ({
      value: item.key,
      label: item.label + " · " + item.entries.length + " 条理由"
    }));
    const currentUnit = queue.forUnit(view.unit);
    const selected = jobs.find(item => item.key === view.case) ??
      jobs.find(item => item === currentUnit) ?? jobs[0];
    const picker = select(options, selected.key, key => navigate({case: key}));
    const next = queue.next(owner, selected.key);
    pane.append(toolbar(field("待校件", picker), button("下一件", () => {
      navigate({case: next.key});
    }, {disabled: jobs.length < 2})));
    pane.append(caseDetail(context, selected));
  }
  const summary = workspace.inspection.overview();
  if (summary.reasons.length) {
    pane.append(details("按拒收原因汇总", table(
      ["理由", "校组", "节点", "出现次数"],
      summary.reasons.map(row => [row.label, deskNames[row.desk], row.nodes, row.occurrences])
    )));
  }
  return pane;
}

export function dispatchPanel(context) {
  const queue = context.workspace.queue();
  const region = element("div", "dispatch");
  for (const desk of deskOrder) {
    const next = queue.dispatch(desk);
    if (!next) continue;
    const unit = next.unit ?? context.view.unit;
    region.append(button(deskNames[desk] + "接件", () => {
      context.navigate({tab: "review", owner: desk, case: next.case, node: next.node, unit});
    }));
  }
  return region;
}
