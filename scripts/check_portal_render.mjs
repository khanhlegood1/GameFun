#!/usr/bin/env node
/* check_portal_render.mjs — trang phải THỰC SỰ vẽ được, không chỉ tải được.
 *
 * Một cổng chỉ kiểm HTTP 200 trên `index.html` sẽ xanh trong khi `app.js` ném lỗi
 * và người xem thấy trang trắng. Không có trình duyệt trong CI, nên ở đây dựng một
 * DOM tối thiểu trong Node, nạp `app.js` NGUYÊN VĂN (không sửa), rồi khẳng định
 * những con số đã vẽ ra khớp với `data.json`.
 *
 * Sáu bất biến:
 *   1. `derive()` chạy không ném, và các con số khớp dữ liệu.
 *   2. Mỗi việc trong sổ đều vẽ ra được một dòng (hoặc bị lọc có lý do).
 *   3. Việc bị chặn phải mang nhãn "Đang chờ", KHÔNG phải "Đang mở".
 *   4. ADR `chờ ký` phải hiện chữ "Chờ ký" — không được hiện "Đã nhận".
 *
 * Chạy: node scripts/check_portal_render.mjs
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(fs.readFileSync(path.join(ROOT, "portal/data.json"), "utf8"));
const src = fs.readFileSync(path.join(ROOT, "portal/app.js"), "utf8");

const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); };

/* ---------- DOM tối thiểu ---------- */
class Node_ {
  constructor(tag) {
    this.tagName = (tag || "div").toUpperCase();
    this.children = [];
    this.attrs = {};
    this._text = "";
    this.className = "";
    this.hidden = false;
    this.dataset = {};
    this.classList = {
      _s: new Set(),
      add: (c) => this.classList._s.add(c),
      remove: (c) => this.classList._s.delete(c),
      toggle: (c, on) => (on ? this.classList._s.add(c) : this.classList._s.delete(c)),
      contains: (c) => this.classList._s.has(c),
    };
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this._text = String(v ?? ""); this.children = []; }
  append(...ns) { for (const n of ns) this.children.push(typeof n === "string" ? new Node_("#text") : n); this._text += ""; }
  appendChild(n) { this.children.push(n); return n; }
  replaceChildren(...ns) { this.children = []; this._text = ""; this.append(...ns); }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {}
  focus() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  /* đệ quy tìm theo class, đủ cho phép kiểm */
  all(pred, out = []) {
    if (pred(this)) out.push(this);
    for (const c of this.children) if (c.all) c.all(pred, out);
    return out;
  }
}
class TextNode extends Node_ {
  constructor(t) { super("#text"); this._text = String(t); }
}

const registry = new Map();
const byId = (id) => {
  if (!registry.has(id)) registry.set(id, new Node_("div"));
  return registry.get(id);
};
const documentStub = {
  createElement: (t) => new Node_(t),
  createTextNode: (t) => new TextNode(t),
  querySelector: (sel) => (sel.startsWith("#") ? byId(sel.slice(1)) : null),
  querySelectorAll: () => [],
  addEventListener: () => {},
  body: new Node_("body"),
};

/* ---------- chạy app.js ---------- */
const ctx = {
  document: documentStub,
  window: { addEventListener: () => {} },
  fetch: async () => ({ ok: true, json: async () => data }),
  console,
  Date,
  Math,
  Set,
  Map,
  Object,
  Array,
  JSON,
  String,
  Number,
  encodeURIComponent,
  setTimeout,
};
ctx.globalThis = ctx;
ctx.window.document = documentStub;

let thrown = null;
try {
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: "portal/app.js" });
} catch (e) {
  thrown = e;
}
ok(!thrown, `app.js ném lỗi khi nạp: ${thrown && thrown.message}`);

/* ---------- chờ boot() xong rồi kiểm ---------- */
const tick = () => new Promise((r) => setTimeout(r, 50));

const run = async () => {
  await tick();
  if (thrown) return report();

  const appHidden = byId("app").hidden;
  ok(appHidden === false, "app vẫn bị ẩn sau khi nạp data.json — người xem thấy trang trắng");

  /* 1. KPI khớp dữ liệu */
  const kpis = byId("kpis").all((n) => n.className && n.className.includes("kpi-v")).map((n) => n.textContent);
  const open = data.actions.filter((a) => a.status === "OPEN");
  ok(kpis[0] === String(open.length), `KPI 'Việc đang mở' = ${kpis[0]}, sổ có ${open.length} việc OPEN`);

  /* 2. Mỗi việc mở vẽ ra một dòng */
  const rows = byId("task-body").all((n) => n.tagName === "TR" && n.className.includes("task"));
  ok(rows.length === open.length, `vẽ ${rows.length} dòng, sổ có ${open.length} việc đang mở`);
  const drawnIds = rows.map((r) => {
    const idNode = r.all((n) => n.className === "id")[0];
    return idNode ? idNode.textContent : null;
  });
  for (const a of open) ok(drawnIds.includes(a.id), `việc ${a.id} không được vẽ ra`);

  /* 3. Việc bị chặn phải mang nhãn "Đang chờ" */
  for (const a of open) {
    const row = rows.find((r) => r.all((n) => n.className === "id")[0]?.textContent === a.id);
    if (!row) continue;
    const label = row.all((n) => n.className && n.className.includes("chip"))[0]?.textContent || "";
    if ((a.blocked_by || []).length) {
      ok(label.includes("Đang chờ"), `${a.id} bị chặn bởi ${a.blocked_by.join(",")} nhưng nhãn là "${label}"`);
    }
    if (a.due && a.due < new Date().toISOString().slice(0, 10)) {
      ok(label.includes("Quá hạn"), `${a.id} quá hạn (${a.due}) nhưng nhãn là "${label}"`);
    }
  }

  /* 4. ADR chờ ký không được hiện như đã nhận */
  const adrCards = byId("adr-list").all((n) => n.className === "adr-card");
  ok(adrCards.length === data.adr.items.length, `vẽ ${adrCards.length} ADR, dữ liệu có ${data.adr.items.length}`);
  const needSig = data.adr.items.filter((i) => i.needs_signature);
  for (const item of needSig) {
    const card = adrCards.find((c) => c.all((n) => n.className === "id")[0]?.textContent === item.id.replace("ADR-", ""));
    if (!card) { fails.push(`ADR ${item.id} không được vẽ ra`); continue; }
    const chip = card.all((n) => n.className && n.className.includes("chip"))[0]?.textContent || "";
    // `Đã nhận` hợp lệ trong ĐÚNG HAI trường hợp: tệp ghi Accepted, hoặc có một
    // ADR phê chuẩn nó (docs/49). Nhưng ở trường hợp thứ hai, thẻ PHẢI nói thêm
    // rằng tệp vẫn chờ ký — nếu không, người xem chỉ đọc được một nửa sự thật.
    const ratified = (item.signer_alternatives || []).length > 0;
    const drawn = card.all((n) => n.className && n.className.includes("adr-"));
    const allText = drawn.map((n) => n.textContent).join(" ");
    ok(!chip.includes("Đã nhận") || item.state === "accepted" || ratified,
      `${item.id} còn 'chờ ký' nhưng hiện ra là "${chip.trim()}" và KHÔNG có phê chuẩn`);
    if (ratified && chip.includes("Đã nhận")) {
      ok(allText.includes("có hiệu lực theo"),
        `${item.id}: hiện "Đã nhận" nhờ phê chuẩn nhưng thẻ KHÔNG nói có hiệu lực theo ADR nào`);
      ok(allText.includes("chờ ký"),
        `${item.id}: hiện "Đã nhận" nhưng tệp vẫn ghi chờ ký — thẻ phải nói cả hai, `
        + `đang hiện "${allText.slice(0, 90)}"`);
    }
  }

  /* 5. Không nhãn người nào được đọc thành "LKLXK".
   * `aria-hidden` chỉ ảnh hưởng trình đọc màn hình — bộ trích văn bản, ảnh chụp
   * màn hình cho nhà đầu tư, và bản in PDF đều đọc hết. Nên phần CHỮ phải là tên
   * người thật, không phải hai lần mã ghép lại.
   */
  for (const code of Object.keys(data.people || {})) {
    const shown = byId("task-body").all((n) => n.className === "owner-name");
    const texts = shown.map((n) => n.textContent);
    const dup = texts.filter((x) => x === code + code || (x.length === 4 && x.slice(2) === code));
    ok(dup.length === 0, `mã người "${code}" bị lặp thành "${dup[0]}" — phải hiện TÊN, không hiện mã hai lần`);
  }
  // (★) MỤC TIÊU (docs/50 §1): mỗi dòng việc phải nói nó phục vụ module nào,
  // và nhãn phải lấy từ sổ mục tiêu — không phải chuỗi gõ tay trong app.js.
  const goalNodes = byId("task-body").all((n) => n.className === "t-goal");
  const openWithGoal = open.filter((a) => a.goal);
  ok(goalNodes.length === openWithGoal.length,
    `vẽ ${goalNodes.length} nhãn mục tiêu, sổ có ${openWithGoal.length} việc có goal`);
  for (const a of openWithGoal) {
    const want = `${a.goal} · ${data.goals[a.goal]}`;
    ok(goalNodes.some((n) => n.textContent === want),
      `việc ${a.id} có goal ${a.goal} nhưng không dòng nào hiện "${want}"`);
  }

  // (★) HEARTBEAT (docs/50 §2): nhãn ngày phải nói được ĐỘ CŨ, không chỉ ngày chốt.
  // Một trang ghi "chốt 23/11" mà không nói hôm nay là ngày nào thì buộc người
  // đọc phải tự trừ — và không ai trừ.
  const asofNode = byId("asof");
  ok(asofNode !== null, "không tìm thấy #asof — heartbeat không vẽ ra");
  if (asofNode) {
    const asofText = asofNode.textContent;
    ok(/cũ \d+ ngày|chốt hôm nay/.test(asofText),
      `nhãn ngày "${asofText}" không nói được độ cũ — phải có "cũ N ngày" hoặc "chốt hôm nay"`);
  }

  const nameShown = byId("task-body").all((n) => n.className === "owner-name").map((n) => n.textContent);
  const expected = Object.values(data.people || {}).map((p) => p.name);
  for (const nm of expected) {
    ok(nameShown.includes(nm), `tên "${nm}" không xuất hiện ở cột Người — cột này đang hiện mã, không hiện tên`);
  }

  /* 5b. Chữ trong avatar phải đúng là chữ đầu của từ ĐẦU + từ CUỐI.
   * "Lê Xuân Khánh" → "LK". Lần đầu tôi viết ngược ra "XK", và cổng cũ không
   * thấy vì nó chỉ kiểm TÊN. Hai chữ cái nào cũng hợp lệ với một cổng chỉ đếm.
   */
  const initialsOf = (name) => {
    const n = String(name).trim().split(/\s+/).filter(Boolean);
    if (!n.length) return "?";
    return (n[0][0] + (n.length > 1 ? n[n.length - 1][0] : "")).toUpperCase();
  };
  for (const [code, p] of Object.entries(data.people || {})) {
    if (code === "AGENT") continue;
    const avatars = byId("task-body").all((n) => n.className === "avatar").map((n) => n.textContent);
    const want = initialsOf(p.name);
    for (const got of new Set(avatars)) {
      ok(got === want || got === "🤖",
        `avatar hiện "${got}" nhưng chữ viết tắt đúng của "${p.name}" là "${want}"`);
    }
  }

  /* 5c. Bẫy chức danh: ADR `Accepted` mà người quyết là một VAI ("Principal
   * Architect") phải hiện "chỉ có chức danh — chưa ai ký", không được hiện
   * "Đã nhận" trơn. Đây là 12 ADR thật trong bộ tài liệu (0001..0014 bỏ 0008/0011).
   */
  const roleOnly = data.adr.items.filter((i) => i.signature === "role_only");
  // Dòng dưới kiểm qua ĐƯỜNG VẼ THẬT (`renderAdr`), không chỉ qua biến `sigText`:
  // Kiểm cái ĐÃ VẼ, không kiểm biến. Lần đầu tôi viết kiểm này trên `item`
  // (dữ liệu) nên nó vẫn xanh khi app.js vẽ nhãn sai — đúng lỗi cũ: cổng đọc
  // dữ liệu, không đọc màn hình.
  for (const item of roleOnly) {
    const card = adrCards.find((c) => c.all((n) => n.className === "id")[0]?.textContent === item.id.replace("ADR-", ""));
    if (!card) { fails.push(`ADR ${item.id} không được vẽ ra`); continue; }
    const stateChip = card.all((n) => n.className && /chip-(accepted|proposed|missing)/.test(n.className))[0];
    const drawn = stateChip ? stateChip.textContent.trim() : "(không có nhãn)";
    const ratified2 = (item.signer_alternatives || []).length > 0;
    ok(!drawn.includes("Đã nhận") || ratified2,
      `${item.id} do chức danh "${item.decider}" ký nhưng THẺ VẼ RA "${drawn}" — phải là "Chờ ký" `
      + `(trừ khi có ADR phê chuẩn; đây ${ratified2 ? "có" : "KHÔNG có"})`);
  }
  ok(roleOnly.length > 0, "không có ADR nào 'role_only' — dữ liệu đổi thì kiểm này vô nghĩa");
  for (const item of roleOnly) {
    const card = adrCards.find((c) => c.all((n) => n.className === "id")[0]?.textContent === item.id.replace("ADR-", ""));
    if (!card) { fails.push(`ADR ${item.id} không được vẽ ra`); continue; }
    const sigText = card.all((n) => n.className && n.className.includes("adr-sig"))[0]?.textContent || "";
    ok(sigText.includes("chưa ai ký"),
      `${item.id} do chức danh "${item.decider}" ký nhưng thẻ hiện "${sigText}" — phải nói rõ chưa có người ký`);
  }

  /* 5d. Có NGƯỜI GIỮ VAI không có nghĩa ADR đã ký. PO xác nhận giữ 4 vai
   * (docs/48 §2) ⇒ 18 ADR nay có `role_holder`, nhưng chính tệp vẫn ghi
   * `*(chờ ký)*`. Nếu portal gộp hai chuyện đó, nó ký khống 18 quyết định.
   */
  const roleHeld = data.adr.items.filter((i) => i.role_holder && i.signature !== "named");
  ok(roleHeld.length > 0, "không còn ADR nào 'có người giữ vai nhưng chưa ký' — kiểm này vô nghĩa");
  for (const item of roleHeld) {
    const card = adrCards.find((c) => c.all((n) => n.className === "id")[0]?.textContent === item.id.replace("ADR-", ""));
    if (!card) { fails.push(`ADR ${item.id} không được vẽ ra`); continue; }
    const roleEl = card.all((n) => n.className && n.className.includes("adr-role"))[0];
    const txt = roleEl ? roleEl.textContent : "(không có nhãn người giữ vai)";
    ok(txt.includes("chờ ký"),
      `${item.id}: vai "${item.role_holder.role}" nay có người giữ (${item.role_holder.person}) `
      + `nhưng tệp vẫn chờ ký — thẻ phải nói rõ, đang hiện "${txt}"`);
  }

  /* 6. Hàng đợi quyết định phải có, và đúng là những việc đang chặn việc khác */
  const queue = byId("queue").all((n) => n.className === "queue-card");
  const blockers = new Set(open.flatMap((a) => a.blocked_by || []));
  for (const b of blockers) {
    ok(queue.some((c) => c.all((n) => n.className === "id")[0]?.textContent === b),
      `${b} đang chặn việc khác nhưng không có trong hàng đợi quyết định`);
  }
  report();
};

function report() {
  if (fails.length) {
    console.log(`PORTAL RENDER: FAIL — ${fails.length} vi phạm`);
    for (const f of fails) console.log("  -", f);
    process.exit(1);
  }
  const open = data.actions.filter((a) => a.status === "OPEN").length;
  console.log(`PORTAL RENDER: PASS — app.js chạy trong DOM tối thiểu · ${open} việc vẽ ra · ` +
    `${data.adr.items.length} ADR · nhãn khớp dữ liệu`);
  process.exit(0);
}

run();
