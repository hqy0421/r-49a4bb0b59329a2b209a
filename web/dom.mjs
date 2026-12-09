export function element(tag, className = "", text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null) node.textContent = String(text);
  return node;
}

export function button(label, action, options = {}) {
  const item = element("button", options.kind ?? "secondary", label);
  item.type = "button";
  if (options.disabled) item.disabled = true;
  if (options.id) item.id = options.id;
  if (options.title) item.title = options.title;
  item.addEventListener("click", action);
  return item;
}

export function field(label, control) {
  const wrap = element("label", "field");
  wrap.append(element("span", "field-label", label), control);
  return wrap;
}

export function select(options, selected, onChange) {
  const control = element("select");
  for (const option of options) {
    const item = element("option", "", option.label);
    item.value = option.value;
    item.selected = option.value === selected;
    control.append(item);
  }
  if (onChange) control.addEventListener("change", () => onChange(control.value));
  return control;
}

export function textArea(value, rows = 8) {
  const input = element("textarea", "mono");
  input.value = value;
  input.rows = rows;
  input.spellcheck = false;
  return input;
}

export function titleBlock(title, subtitle = "") {
  const block = element("header", "section-heading");
  block.append(element("h2", "", title));
  if (subtitle) block.append(element("p", "muted", subtitle));
  return block;
}

export function toolbar(...items) {
  const bar = element("div", "toolbar");
  bar.append(...items);
  return bar;
}

export function note(text) {
  return element("p", "note", text);
}

export function factList(pairs) {
  const list = element("dl", "facts");
  for (const [label, value] of pairs) {
    list.append(element("dt", "", label), element("dd", "", value));
  }
  return list;
}

export function table(headings, rows, caption) {
  const wrapper = element("div", "table-scroll");
  const grid = element("table");
  if (caption) grid.append(element("caption", "", caption));
  const head = element("thead");
  const tr = element("tr");
  for (const label of headings) {
    const cell = element("th", "", label);
    cell.scope = "col";
    tr.append(cell);
  }
  head.append(tr);
  const body = element("tbody");
  for (const row of rows) {
    const line = element("tr");
    for (const value of row) {
      const cell = element("td");
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value ?? "—";
      line.append(cell);
    }
    body.append(line);
  }
  grid.append(head, body);
  wrapper.append(grid);
  return wrapper;
}

export function details(label, content, open = false) {
  const box = element("details");
  box.open = open;
  box.append(element("summary", "", label), content);
  return box;
}

export function status(text, good) {
  return element("span", good ? "status ok" : "status hold", text);
}

export function safeAction(report, action) {
  return async (...args) => {
    try {
      await action(...args);
    } catch (error) {
      report(error.message);
    }
  };
}
