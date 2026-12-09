import {releaseDecision} from "./plate.mjs";

export class PressRegister {
  #records = [];
  #keys = new Map();

  deliver(inspection, revision, plate) {
    const decision = releaseDecision(inspection, revision, plate);
    if (!decision.allowed) throw new Error(decision.detail);
    const key = JSON.stringify([plate.document, plate.unit, plate.edition, plate.revision]);
    const existing = this.#keys.get(key);
    if (existing) return existing;
    const serial = this.#records.length + 1;
    const receipt = Object.freeze({
      serial,
      document: plate.document,
      revision: plate.revision,
      unit: plate.unit,
      edition: plate.edition,
      title: plate.title,
      sheets: plate.layout.pages.length,
      lines: plate.layout.totalLines,
      characters: plate.inventory.characters,
      plate
    });
    this.#records.push(receipt);
    this.#keys.set(key, receipt);
    return receipt;
  }

  entries({unit = null, edition = null} = {}) {
    return this.#records.filter(record => {
      return (!unit || unit === record.unit) && (!edition || edition === record.edition);
    });
  }

  receipt(serial) {
    if (!Number.isSafeInteger(serial) || serial < 1 || serial > this.#records.length) {
      throw new RangeError("无此印次");
    }
    return this.#records[serial - 1];
  }

  summary() {
    const editions = new Map();
    let sheets = 0;
    let lines = 0;
    for (const record of this.#records) {
      const tally = editions.get(record.edition) ?? {receipts: 0, sheets: 0};
      tally.receipts++;
      tally.sheets += record.sheets;
      editions.set(record.edition, tally);
      sheets += record.sheets;
      lines += record.lines;
    }
    return {
      count: this.#records.length,
      sheets,
      lines,
      editions: Object.fromEntries(editions)
    };
  }
}
