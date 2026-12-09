export class TreeIndex {
  #rows = new Map();
  #order = [];
  #units = [];

  constructor(document) {
    this.rootId = document.root.id;
    const walk = (node, parent, slot, unit, level) => {
      const start = this.#order.length;
      if (parent?.node.id === this.rootId && node.kind === "section") {
        unit = node.id;
        this.#units.push(unit);
      }
      const row = {
        node,
        parentId: parent?.node.id ?? null,
        slot,
        unit,
        level,
        start,
        end: start + 1
      };
      this.#rows.set(node.id, row);
      this.#order.push(row);
      node.children.forEach((child, index) => walk(child, row, index, unit, level + 1));
      row.end = this.#order.length;
      Object.freeze(row);
    };
    walk(document.root, null, 0, null, 0);
  }

  get size() {
    return this.#order.length;
  }

  row(id) {
    const row = this.#rows.get(id);
    if (!row) {
      throw new RangeError("稿中没有标识 " + id);
    }
    return row;
  }

  has(id) {
    return this.#rows.has(id);
  }

  rows() {
    return this.#order.values();
  }

  units() {
    return this.#units.slice();
  }

  branch(id) {
    const row = this.row(id);
    return this.#order.slice(row.start, row.end);
  }

  contains(outer, inner) {
    const a = this.row(outer);
    const b = this.row(inner);
    return a.start <= b.start && b.start < a.end;
  }

  ancestry(id) {
    const parents = [];
    let current = this.row(id);
    while (current.parentId !== null) {
      current = this.row(current.parentId);
      parents.push(current);
    }
    return parents.reverse();
  }

  breadcrumb(id) {
    return [...this.ancestry(id), this.row(id)].map(row => row.node.id);
  }

  unitLabel(id) {
    const {node} = this.row(id);
    const heading = node.children.find(child => child.kind === "heading");
    const label = heading && this.plainText(heading.id);
    return label?.trim() || node.id;
  }

  plainText(id) {
    return this.branch(id)
      .map(row => row.node.text ?? "")
      .join("");
  }

  outline() {
    return this.#units.map(id => {
      const row = this.row(id);
      const branch = this.branch(id);
      return {
        id,
        label: this.unitLabel(id),
        position: row.slot + 1,
        nodes: branch.length,
        characters: branch.reduce((sum, entry) => sum + Array.from(entry.node.text ?? "").length, 0)
      };
    });
  }

  search(needle, limit = 50) {
    const query = String(needle).trim().toLocaleLowerCase();
    const matches = [];
    if (!query) {
      return matches;
    }
    for (const row of this.#order) {
      const sample = [row.node.id, row.node.kind, row.node.text ?? ""].join(" ");
      if (sample.toLocaleLowerCase().includes(query)) {
        matches.push({
          id: row.node.id,
          unit: row.unit,
          address: this.breadcrumb(row.node.id),
          sample: (row.node.text || row.node.kind).slice(0, 72)
        });
        if (matches.length >= limit) break;
      }
    }
    return matches;
  }
}
