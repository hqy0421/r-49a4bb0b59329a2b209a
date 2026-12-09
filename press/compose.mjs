export * from "../audit/continuation.mjs";

function textBlock(node, context) {
  return {
    source: node.id,
    role: node.kind,
    indent: context.indent,
    prefix: context.prefix,
    align: node.fields.align ?? "start",
    keepNext: node.kind === "heading" || node.kind === "label",
    runs: node.children.map(child => ({
      source: child.id,
      text: child.text,
      emphasis: child.fields.emphasis,
      tone: child.fields.tone
    }))
  };
}

export function composeBlocks(projection, options = {}) {
  const blocks = [];
  const listTrail = [];
  // 跨节接续编号：{ [listId]: 该名单首个号码 }。
  // 优先取显式参数，其次取 projectUnit 挂在投影上的编号表。
  const numbering = options.numbering ?? projection.numbering ?? null;
  const firstNumber = node => {
    if (numbering && Object.hasOwn(numbering, node.id)) {
      const value = Number(numbering[node.id]);
      if (Number.isSafeInteger(value) && value >= 1) return value;
    }
    return node.fields.start;
  };
  function walk(node, context) {
    switch (node.kind) {
      case "section":
        for (const child of node.children) walk(child, context);
        break;
      case "heading":
      case "label":
      case "para":
        blocks.push(textBlock(node, context));
        break;
      case "divider":
        blocks.push({
          source: node.id,
          role: "divider",
          indent: context.indent,
          weight: node.fields.weight,
          prefix: "",
          align: "start",
          keepNext: false,
          runs: []
        });
        break;
      case "quote":
      case "panel":
        for (const child of node.children) {
          walk(child, {
            indent: context.indent + 2,
            prefix: child.kind === "label" ? "◇ " : ""
          });
        }
        break;
      case "list": {
        const numbered = node.fields.style === "number";
        const first = numbered ? firstNumber(node) : node.fields.start;
        for (const [position, item] of node.children.entries()) {
          const marker = numbered ? String(first + position) + "." : "•";
          listTrail.push(marker);
          for (const [offset, child] of item.children.entries()) {
            walk(child, {
              indent: context.indent + 2,
              prefix: offset === 0 ? listTrail.at(-1) + " " : ""
            });
          }
          listTrail.pop();
        }
        break;
      }
      default:
        throw new Error("允许输出没有对应排字角色 " + node.kind);
    }
  }
  walk(projection.root, {indent: 0, prefix: ""});
  return blocks;
}

const splitter = new Intl.Segmenter("zh", {granularity: "grapheme"});
const wide = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Extended_Pictographic}\u3000-\u303f\uff01-\uff60]/u;

export function cellWidth(cluster) {
  if (cluster === "\n") return 0;
  if (cluster === "\t") return 2;
  return wide.test(cluster) ? 2 : 1;
}

function emitLine(lines, block, serial, prefix, chunks, used, columns, indent) {
  const spare = Math.max(0, columns - indent - used);
  let leading = indent;
  if (block.align === "center") leading += Math.floor(spare / 2);
  if (block.align === "end") leading += spare;
  lines.push({
    source: block.source,
    role: block.role,
    serial,
    indent: leading,
    prefix,
    chunks,
    cells: used + leading,
    text: " ".repeat(leading) + prefix + chunks.map(chunk => chunk.text).join("")
  });
}

export function breakLines(block, columns) {
  const indent = Math.min(block.indent, columns - 4);
  if (block.role === "divider") {
    const width = columns - indent;
    return [{
      source: block.source,
      role: block.role,
      serial: 0,
      indent,
      prefix: "",
      chunks: [],
      cells: columns,
      text: " ".repeat(indent) + (block.weight === 2 ? "═" : "─").repeat(width)
    }];
  }
  const lines = [];
  let chunks = [];
  let prefix = block.prefix;
  let used = Array.from(prefix).reduce((sum, ch) => sum + cellWidth(ch), 0);
  function flush() {
    emitLine(lines, block, lines.length, prefix, chunks, used, columns, indent);
    chunks = [];
    prefix = "";
    used = 0;
  }
  for (const run of block.runs) {
    for (const {segment} of splitter.segment(run.text)) {
      if (segment === "\n") {
        flush();
        continue;
      }
      const width = cellWidth(segment);
      if (used + width > columns - indent && used > 0) flush();
      const text = segment === "\t" ? "  " : segment;
      const tail = chunks.at(-1);
      if (tail?.source === run.source) {
        tail.text += text;
      } else {
        chunks.push({
          source: run.source,
          emphasis: run.emphasis,
          tone: run.tone,
          text
        });
      }
      used += width;
    }
  }
  flush();
  return lines;
}
