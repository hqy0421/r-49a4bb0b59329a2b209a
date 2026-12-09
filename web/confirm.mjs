import {element, button, field, textArea, toolbar, note, details, status, table, safeAction} from "./dom.mjs";
import {parseDelivery, confirmDelivery} from "../press/confirm.mjs";

export function confirmationPanel(context) {
  const {workspace, report} = context;
  const region = element("div", "editor");
  const input = textArea("", 6);
  input.placeholder = "粘贴已交印 JSON";
  const outcome = element("div");
  let evaluated = false;
  const verify = button("核对印张", safeAction(report, () => {
    const packet = parseDelivery(input.value);
    const verdict = confirmDelivery(workspace.register, packet);
    evaluated = true;
    show(verdict);
  }));
  function clear() {
    evaluated = false;
    outcome.replaceChildren();
  }
  function show(verdict) {
    outcome.replaceChildren(status(verdict.message, verdict.ok));
    if (verdict.differences.length) {
      outcome.append(note("记录有 " + verdict.count + " 项差异，列出前 25 项。"));
      outcome.append(table(["位置", "差异", "本地记录", "印张内容"],
        verdict.differences.map(item => [item.path, item.kind, item.expected, item.actual])));
    }
    if (verdict.ok) {
      outcome.append(note("核对依据为已登记印次的允许输出与版页记录。"));
    }
  }
  const remove = button("清空输入", () => {
    input.value = "";
    clear();
    input.focus();
  });
  input.addEventListener("input", () => {
    if (evaluated) clear();
  });
  region.append(field("待核对的结构化印张", input), toolbar(verify, remove), outcome);
  return details("核对已下载印张", region);
}
