const definitions = new Map([
  ["root-kind", ["structure", "整稿根不属于本版", "换用本版稿根，保留原章节顺序。"]],
  ["kind", ["structure", "节点种类未收录", "改写为本版认可的稿件结构。"]],
  ["placement", ["structure", "父槽不接收这个孩子", "检查实际父位与此类节点允许出现的位置。"]],
  ["too-few", ["structure", "子项不足", "补齐此位置需要的标题、标签或正文。"]],
  ["too-many", ["structure", "子项过多", "分开编排超过容量的内容。"]],
  ["first", ["structure", "首项角色不符", "把规定的首项移至序列开头。"]],
  ["repeat", ["structure", "单例角色重复", "核对该位置应保留的唯一条目。"]],
  ["attribute", ["copy", "属性未登记", "移除本版没有登记的属性。"]],
  ["value", ["copy", "属性取值不符", "按当前版别的选项重选属性。"]],
  ["missing-text", ["copy", "文字节点缺少正文", "为该节点补上可读文字。"]],
  ["empty-text", ["copy", "正文仅含空白", "填写文字或调整空段结构。"]],
  ["extra-text", ["structure", "容器直接携带文字", "把文字排入合约允许的文字节点。"]],
  ["text-limit", ["copy", "单段文字超过契约上限", "把文字分成几个可独立核校的文字节点。"]],
  ["bullet-start", ["copy", "无号列表声明了起号", "核对名单是顺序编号还是项目符号。"]],
  ["list-overflow", ["composition", "编号超出二位数", "调整起号或拆分名单。"]],
  ["continue-missing", ["structure", "接续名单不存在", "把接续属性指向同一份稿中实际存在的编号名单标识，或移除该标记。"]],
  ["continue-target", ["structure", "接续目标不是名单", "改指一份顺序编号名单，或移除接续标记按普通名单排号。"]],
  ["continue-order", ["structure", "接续前段次序倒置", "把前段名单移回接续名单之前的章节或位置，再重新取样。"]],
  ["continue-cycle", ["structure", "接续链出现回环", "打断其中一条接续标记，使续号沿单一方向连到最早的名单。"]],
  ["continue-blocked", ["structure", "前段未通过当前版核校", "先处理前段章节的拒收理由，使其在当前版别下可取样，再接续编号。"]],
  ["continue-overflow", ["composition", "接续末号超出二位数", "缩短或拆分整条接续链上的名单，或移除接续标记改由本节自身起号。"]]
]);

export function reasonFor(code) {
  const entry = definitions.get(code);
  if (!entry) throw new Error("未登记的退件原因 " + code);
  const [desk, label, instruction] = entry;
  return {code, desk, label, instruction};
}

export function makeIssue(row, code, detail, field = null) {
  return Object.freeze({
    node: row.node.id,
    unit: row.unit,
    kind: row.node.kind,
    order: row.start,
    code,
    field,
    detail,
    ...reasonFor(code)
  });
}

export function groupReasons(issues) {
  const counts = new Map();
  for (const issue of issues) {
    let bucket = counts.get(issue.code);
    if (!bucket) {
      bucket = {
        ...reasonFor(issue.code),
        occurrences: 0,
        nodes: new Set(),
        units: new Set()
      };
      counts.set(issue.code, bucket);
    }
    bucket.occurrences += 1;
    bucket.nodes.add(issue.node);
    bucket.units.add(issue.unit);
  }
  return Array.from(counts.values(), item => ({
    code: item.code,
    desk: item.desk,
    label: item.label,
    occurrences: item.occurrences,
    nodes: item.nodes.size,
    units: Array.from(item.units)
  })).sort((a, b) => {
    return b.occurrences - a.occurrences || a.code.localeCompare(b.code);
  });
}
