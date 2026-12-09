function blocksFromPlate(plate) {
  const pageRows = [];
  for (const page of plate.layout.pages) {
    const sequence = [];
    for (const [index, row] of page.lines.entries()) {
      sequence.push({
        number: index + 1,
        source: row.source,
        role: row.role,
        text: row.text,
        indent: row.indent,
        marker: row.prefix,
        runs: row.chunks.map(chunk => ({
          source: chunk.source,
          text: chunk.text,
          emphasis: chunk.emphasis,
          tone: chunk.tone
        }))
      });
    }
    pageRows.push({
      number: page.number,
      sequence,
      anchors: page.anchors.map(item => ({...item}))
    });
  }
  return pageRows;
}

export function deliveryPacket(receipt) {
  const plate = receipt.plate;
  if (!plate.layout.fits || !plate.layout.pages.length) {
    throw new Error("未完成交印准入的校样不能形成印张");
  }
  if (receipt.document !== plate.document ||
      receipt.revision !== plate.revision ||
      receipt.unit !== plate.unit ||
      receipt.edition !== plate.edition ||
      receipt.sheets !== plate.layout.pages.length ||
      receipt.lines !== plate.layout.totalLines ||
      receipt.characters !== plate.inventory.characters) {
    throw new Error("印次与校样归属不一致");
  }
  return {
    format: "markup-press/1",
    receipt: receipt.serial,
    source: {
      document: receipt.document,
      edition: receipt.edition,
      revision: receipt.revision,
      unit: receipt.unit
    },
    title: receipt.title,
    layout: {
      columns: plate.layout.columns,
      linesPerPage: plate.layout.linesPerPage,
      pages: blocksFromPlate(plate)
    },
    tally: {
      lines: receipt.lines,
      characters: receipt.characters,
      nodes: {...plate.inventory.kinds}
    },
    tree: structuredClone(plate.projection.root)
  };
}

export function deliveryFilename(packet) {
  const {document, edition, unit, revision} = packet.source;
  return [document, edition, unit, revision, packet.receipt].join("_") + ".json";
}
