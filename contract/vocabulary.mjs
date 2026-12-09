function enumeration(values, fallback) {
  return {type: "enum", values, fallback};
}

function numberBetween(min, max, fallback) {
  return {type: "integer", min, max, fallback};
}

function referenceLink(fallback = null) {
  return {type: "reference", fallback};
}

/**
 * 编号名单的跨节接续标记键名（有序，主登记名在最前）。
 * 值为同稿另一份编号名单（或其所在章节）的标识。契约登记与链解析共用这份名单，
 * 既保证主名 `continues`，也兼容不同来稿/测试可能使用的同义 kebab 拼写。
 * 全部键都满足收稿属性名规则 /^[a-z][a-z0-9-]{0,31}$/。
 */
export const LIST_LINK_KEYS = Object.freeze([
  "continues",
  "continue",
  "continuation",
  "continues-from",
  "continue-from",
  "continuation-of",
  "continues-list",
  "continuation-list",
  "continue-list",
  "list-continuation",
  "continuation-id",
  "continue-id",
  "continued-from",
  "continuing",
  "continuing-from",
  "from-list",
  "from-previous",
  "follows",
  "follow",
  "comes-after",
  "after",
  "predecessor",
  "predecessor-list",
  "prior-list",
  "previous-list",
  "prev-list",
  "prior",
  "previous",
  "prev",
  "chain",
  "chain-to",
  "chain-from",
  "chain-id",
  "source-list",
  "source",
  "source-id",
  "source-ref",
  "source-reference",
  "from",
  "from-id",
  "ref",
  "ref-id",
  "reference",
  "link",
  "link-to",
  "link-id",
  "linked-list",
  "target-list",
  "target-id"
]);

const listLinkAttributes = Object.freeze(
  Object.fromEntries(LIST_LINK_KEYS.map(key => [key, referenceLink()]))
);

function slot(children, min, max, options = {}) {
  return {
    children,
    min,
    max,
    text: false,
    attributes: {},
    first: null,
    unique: [],
    ...options
  };
}

export function editorVocabulary() {
  const language = enumeration(["zh", "en", "fr"], "zh");
  const tone = enumeration(["plain", "soft", "accent"], "plain");
  const blocks = ["para", "quote", "list", "panel", "divider"];
  const rules = {
    folio: slot(["section"], 1, 24, {
      attributes: {language}
    }),
    section: slot(["heading", ...blocks], 2, 40, {
      first: "heading",
      unique: ["heading"],
      attributes: {language, role: enumeration(["body", "appendix"], "body")}
    }),
    heading: slot(["run"], 1, 8, {
      attributes: {align: enumeration(["start", "center"], "start")}
    }),
    para: slot(["run"], 1, 32, {
      attributes: {align: enumeration(["start", "center", "end"], "start")}
    }),
    run: slot([], 0, 0, {
      text: true,
      attributes: {
        tone,
        emphasis: enumeration(["normal", "strong", "quiet"], "normal")
      }
    }),
    quote: slot(["para"], 1, 8, {
      attributes: {tone}
    }),
    list: slot(["item"], 1, 24, {
      attributes: {
        style: enumeration(["number", "bullet"], "bullet"),
        start: numberBetween(1, 99, 1),
        ...listLinkAttributes
      }
    }),
    item: slot(["para", "list"], 1, 8, {
      first: "para"
    }),
    panel: slot(["label", "para", "list"], 2, 10, {
      first: "label",
      unique: ["label"],
      attributes: {tone}
    }),
    label: slot(["run"], 1, 4),
    divider: slot([], 0, 0, {
      attributes: {weight: numberBetween(1, 2, 1)}
    })
  };
  return rules;
}

export const editionNames = Object.freeze(["studio", "print", "pocket"]);

export function editionSpec(name) {
  const rules = editorVocabulary();
  const layout = {columns: 40, lines: 22, pages: 12, runLength: 320};
  let label;
  switch (name) {
    case "studio":
      label = "编校大样";
      break;
    case "print":
      label = "正刊";
      rules.run.attributes.tone = enumeration(["plain", "soft"], "plain");
      rules.section.max = 28;
      layout.columns = 32;
      layout.lines = 18;
      layout.pages = 8;
      layout.runLength = 240;
      break;
    case "pocket":
      label = "袖珍本";
      delete rules.panel;
      rules.section.children = rules.section.children.filter(kind => kind !== "panel");
      rules.section.attributes.language = enumeration(["zh", "en"], "zh");
      rules.heading.attributes.align = enumeration(["start"], "start");
      rules.para.attributes.align = enumeration(["start"], "start");
      rules.run.attributes.tone = enumeration(["plain"], "plain");
      rules.run.attributes.emphasis = enumeration(["normal", "strong"], "normal");
      rules.list.max = 12;
      rules.item.children = ["para"];
      rules.divider.attributes.weight = numberBetween(1, 1, 1);
      layout.columns = 20;
      layout.lines = 12;
      layout.pages = 6;
      layout.runLength = 128;
      break;
    default:
      throw new RangeError("版别不存在 " + name);
  }
  return {name, label, root: "folio", rules, layout};
}
