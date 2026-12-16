// เซิร์ฟเวอร์ระบบร้านอาหาร ครัวคุณดาว (Zero external dependencies)
// รองรับ: หน้าเมนูลูกค้า, สั่งกลับบ้านนัดรับ, หน้าพนักงานยืนยันออเดอร์, หน้าจอครัวรวมเมนูซ้ำ, แจ้งเตือนเรียลไทม์ (SSE)
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const vm = require("vm");

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".md": "text/markdown; charset=utf-8"
};

// ---------- Load Default Menu from js/data.js ----------
function loadDefaultMenu() {
  const dataJsPath = path.join(ROOT_DIR, "js", "data.js");
  const code = fs.readFileSync(dataJsPath, "utf8");
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  return ctx.window.KRUA_DEFAULT_DATA;
}

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// ---------- Persistent JSON Database ----------
function loadDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
      if (parsed && parsed.menu && Array.isArray(parsed.orders)) {
        return parsed;
      }
    } catch (e) {
      console.warn("Could not parse db.json, recreating:", e.message);
    }
  }
  const initial = {
    menu: loadDefaultMenu(),
    orders: [],
    orderSeqDate: getTodayKey(),
    orderSeq: 0
  };
  fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), "utf8");
  return initial;
}

let db = loadDb();

function saveDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = DB_FILE + ".tmp";
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpFile, DB_FILE);
}

// ---------- Server-Sent Events (Real-Time Push) ----------
const sseClients = new Set();

function broadcast(eventName, payload) {
  const dataStr = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(dataStr);
    } catch (e) {
      sseClients.delete(res);
    }
  }
}

setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(": ping\n\n");
    } catch (e) {
      sseClients.delete(res);
    }
  }
}, 25000);

// ---------- Network Helper ----------
function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === "IPv4" && !iface.internal) {
        ips.push({ name, address: iface.address });
      }
    }
  }
  return ips;
}

// ---------- HTTP Helpers ----------
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function nextOrderNumber() {
  const today = getTodayKey();
  if (db.orderSeqDate !== today) {
    db.orderSeqDate = today;
    db.orderSeq = 0;
  }
  db.orderSeq += 1;
  return "#" + String(db.orderSeq).padStart(3, "0");
}

function recomputePaymentStatus(order) {
  const items = order.items || [];
  let totalQty = 0;
  let paidQtyTotal = 0;
  let paidAmount = 0;
  for (const it of items) {
    const qty = Number(it.qty) || 0;
    const paidQty = Math.min(qty, Math.max(0, Number(it.paidQty) || 0));
    it.paidQty = paidQty;
    totalQty += qty;
    paidQtyTotal += paidQty;
    paidAmount += paidQty * (Number(it.unitPrice) || 0);
  }
  order.paidAmount = paidAmount;
  if (totalQty === 0 || paidQtyTotal === 0) {
    order.paymentStatus = "unpaid";
  } else if (paidQtyTotal >= totalQty) {
    order.paymentStatus = "paid";
    if (!order.paidAt) order.paidAt = new Date().toISOString();
    if (order.status === "ready") {
      order.status = "completed";
      if (!order.completedAt) order.completedAt = order.paidAt;
    }
  } else {
    order.paymentStatus = "partial";
  }
}

function recomputeOrderStatus(order) {
  if (order.status === "pending" || order.status === "cancelled" || order.status === "completed") {
    return;
  }
  const items = order.items || [];
  if (items.length === 0) return;

  const allDone = items.every((it) => it.kitchenStatus === "done");
  const anyCookingOrDone = items.some((it) => it.kitchenStatus === "cooking" || it.kitchenStatus === "done");

  if (allDone) {
    if (order.paymentStatus === "paid") {
      order.status = "completed";
      if (!order.completedAt) order.completedAt = new Date().toISOString();
    } else {
      order.status = "ready";
    }
    if (!order.readyAt) order.readyAt = new Date().toISOString();
  } else if (anyCookingOrDone) {
    order.status = "cooking";
  } else {
    order.status = "confirmed";
  }
}

// ---------- Static File Server ----------
function serveStatic(reqPath, res) {
  const [rawPath, rawQuery = ""] = reqPath.split("?");
  let cleanPath = decodeURIComponent(rawPath);
  if (cleanPath === "/" || cleanPath === "") {
    const params = new URLSearchParams(rawQuery);
    const isCustomerScan = params.has("table") || params.has("mode") || params.has("suggest");
    // หน้าแรกของเว็บหลัก (/) เข้าหลังบ้านร้านอาหาร (orders.html + PIN) เลย
    // หากลูกค้าสแกน QR (?table=... / ?mode=...) จะเข้าหน้าสั่งอาหาร (index.html) ทันที
    cleanPath = isCustomerScan ? "/index.html" : "/orders.html";
  }

  const resolved = path.normalize(path.join(ROOT_DIR, cleanPath));
  if (!resolved.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  // Block direct download of db.json or server.js
  const rel = path.relative(ROOT_DIR, resolved).replace(/\\/g, "/");
  if (rel.startsWith("data/") || rel === "server.js") {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404 Not Found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": mime,
      "Cache-Control":
        ext === ".jpg" || ext === ".png" || ext === ".svg"
          ? "public, max-age=3600"
          : "no-store, no-cache, must-revalidate"
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

// ---------- Request Router ----------
const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  // 1. SSE Real-time Event Stream
  if (req.method === "GET" && pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*"
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, time: new Date().toISOString() })}\n\n`);
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  // 2. Server Info (Local IPs & Port for QR Code Generator)
  if (req.method === "GET" && pathname === "/api/info") {
    const ips = getLocalIPs();
    const primaryIp = ips.length ? ips[0].address : "localhost";
    sendJson(res, 200, {
      ok: true,
      port: PORT,
      ips,
      suggestedUrl: `http://${primaryIp}:${PORT}/`
    });
    return;
  }

  // 3. Get Live Menu
  if (req.method === "GET" && pathname === "/api/menu") {
    sendJson(res, 200, db.menu);
    return;
  }

  // 4. Save Live Menu (from admin.html)
  if (req.method === "PUT" && pathname === "/api/menu") {
    try {
      const body = await readJsonBody(req);
      if (!body || !body.shop || !Array.isArray(body.categories) || !Array.isArray(body.items)) {
        return sendJson(res, 400, { error: "Invalid menu structure" });
      }
      db.menu = body;
      saveDb();
      broadcast("menu_updated", { updatedAt: new Date().toISOString() });
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  // 5. Get Orders (All or single ?id=...)
  if (req.method === "GET" && pathname === "/api/orders") {
    const id = parsedUrl.searchParams.get("id");
    if (id) {
      const found = db.orders.find((o) => o.id === id);
      if (!found) return sendJson(res, 404, { error: "Order not found" });
      return sendJson(res, 200, found);
    }
    sendJson(res, 200, { orders: db.orders });
    return;
  }

  // 6. Create New Order (from customer index.html — no login!)
  if (req.method === "POST" && pathname === "/api/orders") {
    try {
      if (db.menu && db.menu.shop && db.menu.shop.isOpen === false) {
        return sendJson(res, 403, {
          error: db.menu.shop.closedMessageTh || "ขณะนี้ร้านปิดรับออเดอร์ชั่วคราวครับ"
        });
      }
      const body = await readJsonBody(req);
      if (!body || !Array.isArray(body.items) || body.items.length === 0) {
        return sendJson(res, 400, { error: "กรุณาเลือกอาหารอย่างน้อย 1 รายการ" });
      }

      const orderType = body.orderType === "takeaway" ? "takeaway" : "dinein";
      const tableNo = orderType === "dinein" ? String(body.tableNo || "").trim().slice(0, 20) : "";
      const customerName = orderType === "takeaway" ? String(body.customerName || "").trim().slice(0, 60) : "";
      const customerPhone = orderType === "takeaway" ? String(body.customerPhone || "").trim().slice(0, 30) : "";
      const pickupTime = orderType === "takeaway" ? String(body.pickupTime || "").trim().slice(0, 40) : "";

      if (orderType === "dinein" && !tableNo) {
        return sendJson(res, 400, { error: "กรุณาระบุเลขโต๊ะ" });
      }
      if (orderType === "takeaway" && !customerName) {
        return sendJson(res, 400, { error: "กรุณาระบุชื่อผู้รับออเดอร์กลับบ้าน" });
      }

      const nowIso = new Date().toISOString();
      const orderId = "ord_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
      const orderNumber = nextOrderNumber();

      let totalAmount = 0;
      const orderItems = body.items.map((it, idx) => {
        const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
        const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
        totalAmount += qty * unitPrice;
        return {
          lineId: `${orderId}_l${idx + 1}`,
          itemId: String(it.itemId || ""),
          nameTh: String(it.nameTh || ""),
          nameEn: String(it.nameEn || ""),
          size: String(it.size || "regular"),
          sizeLabelTh: String(it.sizeLabelTh || "ธรรมดา"),
          sizeLabelEn: String(it.sizeLabelEn || "Regular"),
          spice: String(it.spice || ""),
          note: String(it.note || "").trim().slice(0, 140),
          unitPrice,
          qty,
          paidQty: 0,
          kitchenStatus: "pending", // pending | cooking | done
          batchId: null,
          startedAt: null,
          doneAt: null
        };
      });

      const order = {
        id: orderId,
        orderNumber,
        orderType,
        tableNo,
        customerName,
        customerPhone,
        pickupTime: pickupTime || (orderType === "takeaway" ? "รับทันที (~15-20 นาที)" : ""),
        status: "pending", // pending -> confirmed -> cooking -> ready -> completed (or cancelled)
        paymentStatus: "unpaid", // unpaid | partial | paid
        paidAmount: 0,
        paidAt: null,
        payments: [],
        totalAmount,
        items: orderItems,
        createdAt: nowIso,
        confirmedAt: null,
        readyAt: null,
        completedAt: null
      };

      db.orders.unshift(order);
      // Keep last 300 orders max to keep db.json fast
      if (db.orders.length > 300) db.orders = db.orders.slice(0, 300);
      saveDb();

      broadcast("order_created", { order });
      sendJson(res, 201, { ok: true, order });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  // 7. Staff Confirm / Cancel / Complete Order
  const statusMatch = pathname.match(/^\/api\/orders\/([^/]+)\/status$/);
  if (req.method === "PATCH" && statusMatch) {
    try {
      const orderId = decodeURIComponent(statusMatch[1]);
      const order = db.orders.find((o) => o.id === orderId);
      if (!order) return sendJson(res, 404, { error: "ไม่พบออเดอร์นี้" });

      const body = await readJsonBody(req);
      const nextStatus = body.status;
      const allowed = ["confirmed", "cancelled", "completed", "ready"];
      if (!allowed.includes(nextStatus)) {
        return sendJson(res, 400, { error: "สถานะไม่ถูกต้อง" });
      }

      const nowIso = new Date().toISOString();
      order.status = nextStatus;
      if (nextStatus === "confirmed") {
        order.confirmedAt = nowIso;
      } else if (nextStatus === "ready") {
        order.readyAt = nowIso;
        order.items.forEach((it) => {
          it.kitchenStatus = "done";
          if (!it.doneAt) it.doneAt = nowIso;
        });
      } else if (nextStatus === "completed") {
        order.completedAt = nowIso;
        order.items.forEach((it) => {
          if (it.kitchenStatus !== "done") {
            it.kitchenStatus = "done";
            it.doneAt = nowIso;
          }
        });
      }

      saveDb();
      broadcast("order_updated", { order, action: nextStatus });
      sendJson(res, 200, { ok: true, order });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  // 8. Kitchen Update Items Status (Supports Batch Locking for Duplicate Dish Merging!)
  if (req.method === "POST" && pathname === "/api/kitchen/items-status") {
    try {
      const body = await readJsonBody(req);
      const lineIds = Array.isArray(body.lineIds) ? body.lineIds : [];
      const nextStatus = body.kitchenStatus; // pending | cooking | done
      if (!lineIds.length || !["pending", "cooking", "done"].includes(nextStatus)) {
        return sendJson(res, 400, { error: "ข้อมูลไม่ถูกต้อง" });
      }

      const idSet = new Set(lineIds);
      const nowIso = new Date().toISOString();
      const newBatchId = nextStatus === "cooking" ? "batch_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5) : null;
      const touchedOrders = [];

      for (const order of db.orders) {
        if (order.status === "pending" || order.status === "cancelled") continue;
        let changed = false;
        for (const item of order.items) {
          if (idSet.has(item.lineId)) {
            item.kitchenStatus = nextStatus;
            if (nextStatus === "cooking") {
              item.batchId = body.batchId || newBatchId;
              item.startedAt = nowIso;
              item.doneAt = null;
            } else if (nextStatus === "done") {
              item.doneAt = nowIso;
            } else if (nextStatus === "pending") {
              item.batchId = null;
              item.startedAt = null;
              item.doneAt = null;
            }
            changed = true;
          }
        }
        if (changed) {
          recomputeOrderStatus(order);
          touchedOrders.push(order);
        }
      }

      saveDb();
      broadcast("kitchen_updated", { orders: touchedOrders, nextStatus });
      sendJson(res, 200, { ok: true, updatedCount: touchedOrders.length });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  // 8b. Billing Payment Endpoint (Supports Full Bill OR Split Payment By Dish + Cash Change + Transfer)
  if (req.method === "POST" && pathname === "/api/billing/pay") {
    try {
      const body = await readJsonBody(req);
      const selections = Array.isArray(body.selections) ? body.selections : [];
      const method = body.method === "transfer" ? "transfer" : "cash";
      if (!selections.length) {
        return sendJson(res, 400, { error: "กรุณาเลือกรายการอาหารที่จะชำระเงินอย่างน้อย 1 รายการ" });
      }

      // Validate all selections first (atomic check)
      const resolved = [];
      let totalToPay = 0;
      for (const sel of selections) {
        const order = db.orders.find((o) => o.id === sel.orderId);
        if (!order || order.status === "cancelled") {
          return sendJson(res, 404, { error: "ไม่พบออเดอร์หรือออเดอร์ถูกยกเลิกแล้ว" });
        }
        const item = (order.items || []).find((i) => i.lineId === sel.lineId);
        if (!item) {
          return sendJson(res, 404, { error: "ไม่พบรายการอาหารที่เลือก" });
        }
        const alreadyPaid = Number(item.paidQty) || 0;
        const remaining = (Number(item.qty) || 0) - alreadyPaid;
        const payQty = parseInt(sel.payQty, 10) || 0;
        if (payQty <= 0 || payQty > remaining) {
          return sendJson(res, 400, { error: `จำนวนชำระของ "${item.nameTh}" ไม่ถูกต้อง (คงเหลือ ${remaining})` });
        }
        const lineAmount = payQty * (Number(item.unitPrice) || 0);
        totalToPay += lineAmount;
        resolved.push({ order, item, payQty, lineAmount });
      }

      const receivedAmount =
        method === "cash"
          ? (body.receivedAmount != null && body.receivedAmount !== "" ? Number(body.receivedAmount) : totalToPay)
          : totalToPay;

      if (method === "cash" && (isNaN(receivedAmount) || receivedAmount < totalToPay)) {
        return sendJson(res, 400, { error: "จำนวนเงินสดที่รับมาน้อยกว่ายอดที่ต้องชำระ" });
      }

      const changeAmount = method === "cash" ? Math.max(0, receivedAmount - totalToPay) : 0;
      const nowIso = new Date().toISOString();
      const paymentId = "pay_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5);

      // Group touched orders to attach payment records cleanly
      const byOrder = new Map();
      for (const r of resolved) {
        r.item.paidQty = (Number(r.item.paidQty) || 0) + r.payQty;
        if (!byOrder.has(r.order.id)) {
          byOrder.set(r.order.id, { order: r.order, amount: 0, summaries: [] });
        }
        const bucket = byOrder.get(r.order.id);
        bucket.amount += r.lineAmount;
        bucket.summaries.push(`${r.item.nameTh} ×${r.payQty}`);
      }

      const touchedOrders = [];
      for (const bucket of byOrder.values()) {
        if (!Array.isArray(bucket.order.payments)) bucket.order.payments = [];
        bucket.order.payments.push({
          id: paymentId,
          method,
          amount: bucket.amount,
          receivedAmount: byOrder.size === 1 ? receivedAmount : bucket.amount,
          changeAmount: byOrder.size === 1 ? changeAmount : 0,
          itemsSummary: bucket.summaries.join(", "),
          paidAt: nowIso
        });
        recomputePaymentStatus(bucket.order);
        touchedOrders.push(bucket.order);
      }

      saveDb();
      const receipt = {
        id: paymentId,
        method,
        amount: totalToPay,
        receivedAmount,
        changeAmount,
        itemsSummary: resolved.map((r) => `${r.item.nameTh} ×${r.payQty}`).join(", "),
        paidAt: nowIso
      };
      broadcast("billing_updated", { receipt, orderIds: touchedOrders.map((o) => o.id) });
      sendJson(res, 200, { ok: true, receipt, orders: touchedOrders });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
    return;
  }

  // 9. Clear Completed/Cancelled Orders (End of Day Cleanup)
  if (req.method === "DELETE" && pathname === "/api/orders/history") {
    db.orders = db.orders.filter((o) => o.status !== "completed" && o.status !== "cancelled");
    saveDb();
    broadcast("orders_cleared", { time: new Date().toISOString() });
    sendJson(res, 200, { ok: true });
    return;
  }

  // 10. Static Files
  serveStatic(req.url, res);
});

server.listen(PORT, "0.0.0.0", () => {
  const ips = getLocalIPs();
  const mainUrl = ips.length ? `http://${ips[0].address}:${PORT}` : `http://localhost:${PORT}`;
  console.log("=======================================================");
  console.log("  ระบบร้านอาหาร ครัวคุณดาว (Krua Khun Dao) พร้อมใช้งานแล้ว!");
  console.log("=======================================================");
  console.log(`  เปิดบนเครื่องนี้  : http://localhost:${PORT}/`);
  console.log(`  เปิดจากมือถือ (Wi-Fi เดียวกัน): ${mainUrl}/`);
  console.log("-------------------------------------------------------");
  console.log(`  หน้าเมนูลูกค้า      : ${mainUrl}/`);
  console.log(`  หน้าพนักงานรับออเดอร์ : ${mainUrl}/orders.html`);
  console.log(`  หน้าจอครัวทำอาหาร   : ${mainUrl}/kitchen.html`);
  console.log(`  หน้าจัดการเมนู (ร้าน) : ${mainUrl}/admin.html`);
  console.log(`  หน้าพิมพ์ป้าย QR Code : ${mainUrl}/qr.html`);
  console.log("=======================================================");
  console.log("  (เปิดหน้าต่างนี้ค้างไว้ระหว่างเปิดร้าน กด Ctrl+C เพื่อปิดระบบ)");
});
