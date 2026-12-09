import {breakLines} from "./compose.mjs";

function newPage(number) {
  return {number, lines: [], anchors: [], used: 0};
}

function append(page, group, offset, count) {
  const lines = group.lines.slice(offset, offset + count);
  page.anchors.push({
    node: group.block.source,
    firstLine: page.used + 1,
    count: lines.length,
    continued: offset > 0,
    continues: offset + count < group.lines.length
  });
  page.lines.push(...lines);
  page.used = page.lines.length;
}

export function paginate(blocks, format) {
  const groups = blocks.map(block => ({block, lines: breakLines(block, format.columns)}));
  const pages = [];
  let page = newPage(1);
  function turn() {
    if (page.used === 0) return;
    pages.push(page);
    page = newPage(page.number + 1);
  }
  for (const [index, group] of groups.entries()) {
    const room = format.lines - page.used;
    const following = groups[index + 1];
    const reserve = group.block.keepNext && following ? 1 : 0;
    if (group.lines.length + reserve <= format.lines && group.lines.length + reserve > room) {
      turn();
    }
    let offset = 0;
    while (offset < group.lines.length) {
      if (page.used >= format.lines) turn();
      const space = format.lines - page.used;
      const left = group.lines.length - offset;
      let take = Math.min(space, left);
      if (left > space && space > 2 && left - space === 1) {
        take -= 1;
      }
      append(page, group, offset, take);
      offset += take;
      if (offset < group.lines.length) turn();
    }
  }
  turn();
  const overflow = Math.max(0, pages.length - format.pages);
  return {
    pages,
    overflow,
    fits: pages.length > 0 && !overflow,
    columns: format.columns,
    linesPerPage: format.lines,
    limit: format.pages,
    totalLines: pages.reduce((sum, item) => sum + item.used, 0)
  };
}

export function locateInLayout(layout, id) {
  const positions = [];
  for (const page of layout.pages) {
    for (const [offset, line] of page.lines.entries()) {
      if (line.source === id || line.chunks.some(chunk => chunk.source === id)) {
        positions.push({page: page.number, line: offset + 1, source: line.source});
      }
    }
  }
  return positions;
}

export function checkPagination(layout, blocks) {
  const expected = blocks.flatMap(block => breakLines(block, layout.columns));
  const actual = layout.pages.flatMap(page => page.lines);
  if (expected.length !== actual.length) throw new Error("拼版遗失或重复了行");
  let cursor = 0;
  for (const [index, page] of layout.pages.entries()) {
    if (page.number !== index + 1 || page.used !== page.lines.length ||
        !page.used || page.used > layout.linesPerPage) {
      throw new Error("版页容量不符");
    }
    let assigned = 0;
    for (const anchor of page.anchors) {
      if (anchor.firstLine !== assigned + 1 || anchor.count < 1) {
        throw new Error("版页定位不连续");
      }
      const segment = page.lines.slice(assigned, assigned + anchor.count);
      if (segment.length !== anchor.count || segment.some(line => line.source !== anchor.node)) {
        throw new Error("版页行的归属不符");
      }
      assigned += anchor.count;
    }
    if (assigned !== page.used) throw new Error("版页存在无主行");
    for (const line of page.lines) {
      const original = expected[cursor++];
      if (line.text !== original.text || line.source !== original.source ||
          line.serial !== original.serial || line.cells > layout.columns) {
        throw new Error("版页文字与排字依据不一致");
      }
    }
  }
  return true;
}
