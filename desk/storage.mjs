import {Workspace} from "./workspace.mjs";

const storageKey = "markup-contract.desk.v1";

function decodeRecord(text) {
  let item;
  try {
    item = JSON.parse(text);
  } catch {
    throw new Error("浏览器保存的记录不是完整 JSON");
  }
  if (!item || item.version !== 1 || !Number.isSafeInteger(item.sequence) ||
      item.sequence < 1 || typeof item.body !== "object") {
    throw new Error("浏览器记录缺少序号或底稿");
  }
  return item;
}

export class DeskStorage {
  #storage;
  #lastText;

  constructor(storage) {
    this.#storage = storage;
    this.#lastText = null;
  }

  load() {
    const text = this.#storage.getItem(storageKey);
    if (text === null) {
      this.#lastText = null;
      return null;
    }
    const record = decodeRecord(text);
    const workspace = Workspace.restore(record.body);
    this.#lastText = text;
    return workspace;
  }

  changed() {
    return this.#storage.getItem(storageKey) !== this.#lastText;
  }

  save(workspace) {
    if (this.changed()) throw new Error("另一个工作台保存了较新的记录，请重新载入");
    const oldSequence = this.#lastText === null ? 0 : decodeRecord(this.#lastText).sequence;
    const text = JSON.stringify({
      version: 1,
      sequence: oldSequence + 1,
      body: workspace.snapshot()
    });
    try {
      this.#storage.setItem(storageKey, text);
    } catch {
      throw new Error("浏览器空间不足，当前作业未保存");
    }
    this.#lastText = text;
    return oldSequence + 1;
  }
}

export class LocalSession {
  #workspace;
  #store;
  #writes = Promise.resolve();
  #lock;
  constructor(fallback, store, lock = null) {
    this.#store = store;
    this.#workspace = store.load() ?? fallback;
    this.#lock = lock;
  }

  get workspace() {
    return this.#workspace;
  }

  reload() {
    const restored = this.#store.load();
    if (restored) this.#workspace = restored;
    return this.#workspace;
  }

  async #persist(event) {
    if (this.#store.changed()) throw new Error("另页有新的编校记录，请重新载入");
    const trial = Workspace.restore(this.#workspace.snapshot());
    const result = trial.execute(event);
    this.#store.save(trial);
    this.#workspace = trial;
    return result;
  }

  submit(event) {
    const copy = structuredClone(event);
    const run = () => {
      if (!this.#lock) return this.#persist(copy);
      return this.#lock.request(storageKey, () => this.#persist(copy));
    };
    const promise = this.#writes.then(run);
    this.#writes = promise.catch(() => undefined);
    return promise;
  }
}
