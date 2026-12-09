import assert from "node:assert/strict";
import {mkdtemp, mkdir, readFile, rm} from "node:fs/promises";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {startServer} from "./serve.mjs";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const chrome = process.env.CHROME_BIN ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const cache = fileURLToPath(new URL("../.browser-probe/", import.meta.url));

async function eventually(action, description) {
  const end = performance.now() + 15000;
  let last;
  while (performance.now() < end) {
    try {
      const result = await action();
      if (result) return result;
    } catch (error) {
      last = error;
    }
    await delay(80);
  }
  throw Error("Timed out: " + description, {cause: last});
}

async function connect(port) {
  const request = await fetch("http://127.0.0.1:" + port + "/json/new?about:blank", {method: "PUT"});
  assert.ok(request.ok);
  const tab = await request.json();
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, {once: true});
    socket.addEventListener("error", reject, {once: true});
  });
  const pending = new Map();
  const events = [];
  let next = 0;
  socket.addEventListener("message", ({data}) => {
    const message = JSON.parse(data);
    if (message.id) {
      const entry = pending.get(message.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(message.id);
      if (message.error) entry.reject(Error(message.error.message));
      else entry.resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown" ||
      message.method === "Network.loadingFailed") {
      events.push(message);
    }
  });
  function send(method, params = {}) {
    const id = ++next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error("CDP deadline: " + method));
      }, 7000);
      pending.set(id, {resolve, reject, timer});
      socket.send(JSON.stringify({id, method, params}));
    });
  }
  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", {expression, returnByValue: true, awaitPromise: true});
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result.value;
  }
  return {send, evaluate, events, close: () => socket.close()};
}

async function exercise(client, url, downloads) {
  const {send, evaluate} = client;
  const steps = [];
  async function confirm(name, code) {
    await eventually(() => evaluate(code), name);
    steps.push({name, browserTimeMs: await evaluate("performance.now()"),
      browserTimeOriginMs: await evaluate("performance.timeOrigin")});
  }
  async function findButton(text) {
    const expression = "[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith(" +
      JSON.stringify(text) + "))?.click()";
    await evaluate(expression);
  }
  async function click(id) {
    await evaluate("document.querySelector(" + JSON.stringify("#" + id) + ").click()");
  }

  await Promise.all([send("Runtime.enable"), send("Network.enable"), send("Page.enable")]);
  await send("Browser.setDownloadBehavior", {behavior: "allow", downloadPath: downloads});
  await send("Page.navigate", {url});
  await confirm("draft loaded", "document.querySelectorAll('.rail-item').length === 3");

  const cold = await evaluate(`JSON.stringify({
    navigation: performance.getEntriesByType('navigation').map(n=>({
      responseEnd:n.responseEnd,domContentLoaded:n.domContentLoadedEventEnd,load:n.loadEventEnd,
      transferSize:n.transferSize
    })),
    resources:performance.getEntriesByType('resource').map(r=>({
      path:new URL(r.name).pathname,origin:new URL(r.name).origin,
      type:r.initiatorType,start:r.startTime,end:r.responseEnd,
      transferSize:r.transferSize,decodedBodySize:r.decodedBodySize
    }))
  })`);
  const evidence = JSON.parse(cold);
  assert.ok(evidence.navigation[0].responseEnd > 0);
  assert.ok(evidence.resources.length >= 28);
  assert.ok(evidence.resources.some(item => item.path === "/samples/reed.json" && item.decodedBodySize > 0));
  assert.ok(evidence.resources.every(item => item.origin === url));

  await findButton("岸线抄录");
  await click("tab-press");
  await confirm("quay quarantined", "document.querySelector('#make-proof').disabled && document.querySelector('#deliver').disabled");
  await findButton("文字校核接件");
  await confirm("copy review case opened", "Boolean(document.querySelector('.correction'))");
  await findButton("align 改为 start");
  await confirm("amendment recorded", "document.querySelector('#notice').textContent.includes('已复验')");
  await click("tab-press");
  await confirm("amended quay eligible", "!document.querySelector('#make-proof').disabled");
  await click("make-proof");
  await confirm("quay proof prepared", "document.querySelectorAll('.proof-line').length > 0 && !document.querySelector('#deliver').disabled");
  const lines = await evaluate("[...document.querySelectorAll('.proof-line')].map(e=>e.textContent)");
  assert.ok(lines.join("").includes("退潮后的石阶"));
  await click("deliver");
  await confirm("quay signed for printing", "document.querySelector('#notice').textContent.includes('已登记')");
  await click("tab-history");
  await confirm("registered proof appears in history", "Boolean(document.querySelector('.sheet')) && document.querySelector('.main-panel').textContent.includes('印次 1')");

  await click("tab-edition");
  await confirm("pocket comparison isolates atlas", "document.querySelector('.main-panel').textContent.includes('转入隔离')");
  await click("switch-edition");
  await confirm("pocket revision saved", "document.querySelector('#notice').textContent.includes('已按目标')");
  await findButton("图册附记");
  await click("tab-press");
  await confirm("atlas prohibited in pocket", "document.querySelector('#make-proof').disabled");
  await send("Page.reload");
  await confirm("workspace replayed in Chromium", "document.querySelector('.workspace-bar')?.textContent.includes('袖珍本') && document.querySelector('.workspace-bar').textContent.includes('第 3 版')");
  await click("tab-history");
  await confirm("signed original survives reload", "document.querySelector('.sheet')?.textContent.includes('studio / 2')");
  await findButton("下载结构化印张");
  const filename = join(downloads, "reed-folio_studio_quay_2_1.json");
  const packet = await eventually(() => readFile(filename, "utf8"), "signed packet download");
  assert.equal(JSON.parse(packet).source.edition, "studio");
  assert.equal(JSON.parse(packet).receipt, 1);
  await evaluate("document.querySelector('textarea').value = " + JSON.stringify(packet));
  await findButton("核对印张");
  await confirm("download matches saved receipt", "document.querySelector('.main-panel').textContent.includes('印次一致')");
  assert.equal(client.events.length, 0, JSON.stringify(client.events));
  return {...evidence, steps, proofLines: lines, runtimeErrors: client.events.length};
}

await mkdir(cache, {recursive: true});
const profile = await mkdtemp(join(cache, "profile-"));
const {server, url} = await startServer(0);
const child = spawn(chrome, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
  "--disable-component-update", "--disable-sync", "--remote-debugging-port=0",
  "--user-data-dir=" + profile, "about:blank"
], {windowsHide: true, stdio: "ignore"});
let startupError;
child.on("error", error => { startupError = error; });
let client;
try {
  const marker = join(profile, "DevToolsActivePort");
  const port = await eventually(async () => {
    if (startupError) return {error: startupError};
    const first = (await readFile(marker, "utf8")).split(/\r?\n/)[0];
    return Number(first);
  }, "Chrome debugging endpoint");
  if (port.error) throw port.error;
  client = await connect(port);
  const version = await client.send("Browser.getVersion");
  const downloads = join(profile, "probe-downloads");
  await mkdir(downloads);
  const result = await exercise(client, url, downloads);
  console.log(JSON.stringify({browser: version.product, origin: url, ...result}, null, 2));
} finally {
  client?.close();
  child.kill();
  server.closeAllConnections();
  server.close();
  await delay(350);
  await rm(profile, {recursive: true, force: true, maxRetries: 12, retryDelay: 150});
}
