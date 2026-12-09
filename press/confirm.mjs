import {deliveryPacket} from "./packet.mjs";

export class PacketReadError extends Error {
  constructor(message) {
    super(message);
    this.name = "PacketReadError";
  }
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseDelivery(text) {
  if (typeof text !== "string" || text.length > 4000000) {
    throw new PacketReadError("印张记录须为 400 万字符以内的 JSON");
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new PacketReadError("印张记录不完整");
  }
  if (!record(value) || value.format !== "markup-press/1") {
    throw new PacketReadError("这不是工作台生成的版页格式");
  }
  if (!Number.isSafeInteger(value.receipt) || value.receipt < 1) {
    throw new PacketReadError("没有有效的印次编号");
  }
  if (!record(value.source) || !record(value.layout) || !Array.isArray(value.layout.pages)) {
    throw new PacketReadError("印张缺少稿位或版页");
  }
  return value;
}

function sameShape(left, right) {
  if (left === null || right === null) return left === right;
  if (Array.isArray(left)) return Array.isArray(right);
  if (record(left)) return record(right);
  return typeof left === typeof right && !record(right) && !Array.isArray(right);
}

function label(value, missing = false) {
  if (missing) return "（缺项）";
  if (Array.isArray(value)) return "序列(" + value.length + ")";
  if (record(value)) return "对象";
  const text = JSON.stringify(value);
  return text?.slice(0, 160) ?? "（无值）";
}

function compareGroup(left, right, path, findings) {
  function difference(expected, actual, kind, missingLeft = false, missingRight = false) {
    findings.count++;
    if (findings.details.length < 25) {
      findings.details.push({
        path,
        kind,
        expected: label(expected, missingLeft),
        actual: label(actual, missingRight)
      });
    }
  }
  if (!sameShape(left, right)) {
    difference(left, right, "类型不同");
    return;
  }
  if (Array.isArray(left)) {
    for (let index = 0; index < Math.min(left.length, right.length); index++) {
      compareGroup(left[index], right[index], path + "[" + index + "]", findings);
    }
    if (left.length !== right.length) difference(left, right, "项数不同");
    return;
  }
  if (record(left)) {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of keys) {
      const a = Object.hasOwn(left, key);
      const b = Object.hasOwn(right, key);
      const fieldPath = path + "." + key;
      if (!a || !b) {
        findings.count++;
        if (findings.details.length < 25) {
          findings.details.push({
            path: fieldPath,
            kind: a ? "缺项" : "多项",
            expected: label(left[key], !a),
            actual: label(right[key], !b)
          });
        }
      } else {
        compareGroup(left[key], right[key], fieldPath, findings);
      }
    }
    return;
  }
  if (left !== right) difference(left, right, "值不同");
}

export function confirmDelivery(register, packet) {
  let receipt;
  try {
    receipt = register.receipt(packet.receipt);
  } catch {
    return {
      ok: false,
      code: "missing-receipt",
      message: "此工作台找不到印次 " + packet.receipt,
      differences: [],
      count: 0
    };
  }
  const expected = deliveryPacket(receipt);
  const findings = {count: 0, details: []};
  compareGroup(expected, packet, "packet", findings);
  if (findings.count) {
    return {
      ok: false,
      code: "different",
      message: "本地印次与这份印张不一致",
      differences: findings.details,
      count: findings.count
    };
  }
  return {
    ok: true,
    code: "match",
    message: "印张与本工作台的第 " + receipt.serial + " 印次一致",
    differences: [],
    count: 0
  };
}
