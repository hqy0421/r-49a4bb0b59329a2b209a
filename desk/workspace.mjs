import {readDocument} from "../ir/document.mjs";
import {describeChange} from "../ir/edit.mjs";
import {getContract} from "../contract/policy.mjs";
import {compareContracts, compareInspections} from "../contract/compare.mjs";
import {Inspection} from "../audit/inspect.mjs";
import {ReturnQueue} from "../review/queue.mjs";
import {simulateEdit, planCorrection} from "../review/amend.mjs";
import {preparePlate, releaseDecision, comparePlates} from "../press/plate.mjs";
import {PressRegister} from "../press/register.mjs";

export * from "../audit/continuation.mjs";

export class Workspace {
  #inspection;
  #revision = 1;
  #register = new PressRegister();
  #plates = new Map();
  #history = [];
  #journal = [];
  #origin;

  constructor(raw, edition = "studio") {
    const document = readDocument(raw);
    this.#origin = {document, edition};
    this.#inspection = new Inspection(document, getContract(edition));
  }

  get revision() {
    return this.#revision;
  }

  get inspection() {
    return this.#inspection;
  }

  get register() {
    return this.#register;
  }

  get document() {
    return this.#inspection.document;
  }

  get edition() {
    return this.#inspection.contract.name;
  }

  queue() {
    return new ReturnQueue(this.#inspection);
  }

  compareEdition(name) {
    const target = getContract(name);
    const next = new Inspection(this.document, target);
    return {
      contract: compareContracts(this.#inspection.contract, target),
      impact: compareInspections(this.#inspection, next),
      next: next.overview()
    };
  }

  proof(unit) {
    return this.#plates.get(unit) ?? null;
  }

  decision(unit) {
    return releaseDecision(this.#inspection, this.#revision, this.proof(unit));
  }

  inspectRevision() {
    return this.#history.map(entry => structuredClone(entry));
  }

  preview(action) {
    return simulateEdit(this.#inspection, action);
  }

  #advance(next, event, changes) {
    this.#history.push({
      from: this.#revision,
      to: this.#revision + 1,
      edition: next.contract.name,
      type: event.type,
      changes,
      beforeIssues: this.#inspection.issues.length,
      afterIssues: next.issues.length
    });
    this.#revision++;
    this.#inspection = next;
    return {revision: this.#revision, changes};
  }

  #perform(event) {
    switch (event.type) {
      case "edit": {
        const result = this.preview(event.action);
        if (!result.changes.length) throw new Error("底稿内容相同");
        return this.#advance(result.next, event, result.changes);
      }
      case "correction": {
        const result = planCorrection(this.#inspection, event.reason, event.action);
        return this.#advance(result.next, event, result.changes);
      }
      case "replace-draft": {
        const doc = readDocument(event.document);
        if (doc.key !== this.document.key) throw new Error("须保留稿号");
        const changes = describeChange(this.document, doc);
        if (!changes.length && doc.title === this.document.title) throw new Error("稿件相同");
        return this.#advance(new Inspection(doc, this.#inspection.contract), event, changes);
      }
      case "edition": {
        const contract = getContract(event.name);
        if (contract.name === this.edition) throw new Error("已在使用此版别");
        return this.#advance(new Inspection(this.document, contract), event, []);
      }
      case "proof": {
        const next = preparePlate(this.#inspection, this.#revision, event.unit);
        const previous = this.proof(event.unit);
        const comparison = previous ? comparePlates(previous, next) : null;
        this.#plates.set(event.unit, next);
        return {plate: next, comparison};
      }
      case "deliver": {
        const plate = this.proof(event.unit);
        return this.#register.deliver(this.#inspection, this.#revision, plate);
      }
      default:
        throw new Error("未知的工作台作业 " + event.type);
    }
  }

  execute(event) {
    const clean = structuredClone(event);
    if (clean.revision !== this.#revision) {
      throw new Error("底稿版次已经变化，请按当前版次重新校对");
    }
    const result = this.#perform(clean);
    this.#journal.push(clean);
    return result;
  }

  quick(type, args = {}) {
    return this.execute({...args, type, revision: this.#revision});
  }

  snapshot() {
    return {
      format: "markup-desk/1",
      origin: this.#origin,
      events: structuredClone(this.#journal)
    };
  }

  static restore(snapshot) {
    if (snapshot?.format !== "markup-desk/1" || !Array.isArray(snapshot.events)) {
      throw new Error("工作台记录格式不符");
    }
    const desk = new Workspace(snapshot.origin.document, snapshot.origin.edition);
    for (const [index, event] of snapshot.events.entries()) {
      try {
        desk.execute(event);
      } catch (error) {
        throw new Error("第 " + (index + 1) + " 笔作业无法重建：" + error.message);
      }
    }
    return desk;
  }
}
