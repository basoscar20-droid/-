// แอปพลิเคชันหน้าพนักงานรับและยืนยันออเดอร์ — ครัวคุณดาว
(function () {
  const Store = window.KruaStore;
  const Api = window.KruaApi;
  const $ = (id) => document.getElementById(id);

  let orders = [];
  let activeTab = "pending";
  let soundEnabled = true;
  let toastTimer = null;

  const SPICE_MAP = {
    none: "ไม่เผ็ด",
    mild: "เผ็ดน้อย",
    medium: "เผ็ดกลาง",
    hot: "เผ็ดมาก"
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function setLiveState(online) {
    const pill = $("liveStatusPill");
    const txt = $("liveStatusText");
    pill.classList.toggle("offline", !online);
    txt.textContent = online ? "เชื่อมต่อเรียลไทม์" : "ขาดการเชื่อมต่อ";
  }

  async function loadOrders() {
    if (!Api.isServerMode()) {
      $("serverWarn").classList.remove("hidden");
      setLiveState(false);
      render();
      return;
    }
    try {
      orders = await Api.fetchOrders();
      setLiveState(true);
      render();
    } catch (e) {
      setLiveState(false);
    }
  }

  function getBuckets() {
    const pending = orders.filter((o) => o.status === "pending");
    const active = orders.filter((o) => o.status === "confirmed" || o.status === "cooking");
    const ready = orders.filter((o) => o.status === "ready");
    const takeaway = orders.filter(
      (o) => o.orderType === "takeaway" && o.status !== "completed" && o.status !== "cancelled"
    );
    const history = orders.filter((o) => o.status === "completed" || o.status === "cancelled");
    return { pending, active, ready, takeaway, history };
  }

  function renderOrderCard(ord) {
    const isPending = ord.status === "pending";
    const isReady = ord.status === "ready";
    const mins = Api.minutesAgo(ord.createdAt);
    const timeLabel = mins === 0 ? "เมื่อสักครู่" : `${mins} นาทีที่แล้ว`;

    const placeBadge =
      ord.orderType === "takeaway"
        ? `<span class="badge badge-takeaway">🛍 สั่งกลับบ้าน</span>`
        : `<span class="badge badge-dinein" style="font-size:14px;padding:4px 12px;">🍽 โต๊ะ ${escapeHtml(ord.tableNo)}</span>`;

    const takeawayMeta =
      ord.orderType === "takeaway"
        ? `
          <div class="pickup-highlight">⏰ ${escapeHtml(ord.pickupTime || "รับทันที")}</div>
          <div style="font-size:13px;color:var(--ink-secondary);margin-top:5px;">
            ผู้รับ: <strong>${escapeHtml(ord.customerName)}</strong>${ord.customerPhone ? ` • โทร ${escapeHtml(ord.customerPhone)}` : ""}
          </div>
        `
        : "";

    const statusBadgeMap = {
      pending: `<span class="status-pill pending">รอยืนยัน</span>`,
      confirmed: `<span class="status-pill confirmed">ส่งเข้าครัวแล้ว</span>`,
      cooking: `<span class="status-pill cooking">กำลังทำอาหาร</span>`,
      ready: `<span class="status-pill ready">เสร็จพร้อมเสิร์ฟ/รับ</span>`,
      completed: `<span class="status-pill completed">เสร็จสิ้น</span>`,
      cancelled: `<span class="status-pill cancelled">ยกเลิกแล้ว</span>`
    };

    const payStatus = ord.paymentStatus || "unpaid";
    const payBadgeHtml =
      ord.status === "cancelled" || ord.status === "pending"
        ? ""
        : payStatus === "paid"
        ? `<span class="pay-badge paid">✓ จ่ายแล้ว</span>`
        : payStatus === "partial"
        ? `<span class="pay-badge partial">✂️ จ่ายบางส่วน</span>`
        : `<span class="pay-badge unpaid">ยังไม่จ่าย</span>`;

    const doneCount = ord.items.filter((i) => i.kitchenStatus === "done").length;

    const linesHtml = ord.items
      .map((it) => {
        const opts = [];
        if (it.size === "special" && it.sizeLabelTh) opts.push(it.sizeLabelTh);
        if (it.spice && SPICE_MAP[it.spice]) opts.push(SPICE_MAP[it.spice]);

        const kPill =
          ord.status === "pending" || ord.status === "cancelled"
            ? ""
            : it.kitchenStatus === "done"
            ? `<span class="status-pill ready" style="font-size:11px;">เสร็จ ✓</span>`
            : it.kitchenStatus === "cooking"
            ? `<span class="status-pill cooking" style="font-size:11px;">กำลังทำ</span>`
            : `<span class="status-pill pending" style="font-size:11px;">รอทำ</span>`;

        return `
          <div class="order-line ${it.kitchenStatus === "done" && ord.status !== "pending" ? "item-done" : ""}">
            <div style="min-width:0;flex:1;">
              <div><strong>${escapeHtml(it.nameTh)}</strong> <span class="num" style="color:var(--accent);font-weight:700;">× ${it.qty}</span></div>
              ${opts.length ? `<div style="font-size:12.5px;color:var(--ink-secondary);">${escapeHtml(opts.join(" • "))}</div>` : ""}
              ${it.note ? `<div style="font-size:12.5px;color:var(--warn);font-weight:600;">หมายเหตุ: ${escapeHtml(it.note)}</div>` : ""}
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
              <span class="num" style="font-size:13.5px;color:var(--ink-secondary);">${Store.formatPrice(it.unitPrice * it.qty)}</span>
              ${kPill}
            </div>
          </div>
        `;
      })
      .join("");

    let actionsHtml = "";
    if (ord.status === "pending") {
      actionsHtml = `
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-primary" style="flex:1.6;font-weight:600;" data-act="confirm" data-id="${escapeHtml(ord.id)}">
            ✓ ยืนยัน → ส่งเข้าครัว
          </button>
          <button type="button" class="btn btn-danger-soft" style="flex:0.8;" data-act="cancel" data-id="${escapeHtml(ord.id)}">
            ยกเลิก
          </button>
        </div>
      `;
    } else if (ord.status === "confirmed" || ord.status === "cooking") {
      actionsHtml = `
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:13px;color:var(--ink-secondary);">
          <span>ความคืบหน้าครัว: <strong>${doneCount} / ${ord.items.length}</strong> รายการ</span>
          <button type="button" class="btn btn-sm btn-outline" data-act="complete" data-id="${escapeHtml(ord.id)}">เสิร์ฟครบแล้ว</button>
        </div>
      `;
    } else if (ord.status === "ready") {
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-block" data-act="complete" data-id="${escapeHtml(ord.id)}">
          ✓ ${ord.orderType === "takeaway" ? "ลูกค้ารับอาหารแล้ว" : "เสิร์ฟครบเรียบร้อย"}
        </button>
      `;
    }

    return `
      <article class="order-ticket ${isPending ? "is-pending" : ""} ${isReady ? "is-ready" : ""}">
        <div class="order-ticket-head">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong class="num" style="font-size:19px;">${escapeHtml(ord.orderNumber)}</strong>
              ${placeBadge}
            </div>
            ${takeawayMeta}
            <div style="font-size:12px;color:var(--ink-muted);margin-top:5px;">สั่งเมื่อ ${Api.formatTime(ord.createdAt)} (${timeLabel})</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;">
            ${statusBadgeMap[ord.status] || ""}
            ${payBadgeHtml}
          </div>
        </div>

        <div class="order-ticket-body">${linesHtml}</div>

        <div class="order-ticket-foot">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:13.5px;color:var(--ink-secondary);">ยอดรวม (${ord.items.reduce((s, i) => s + i.qty, 0)} จาน)</span>
            <div style="display:flex;align-items:center;gap:8px;">
              <strong class="num" style="font-size:18px;color:var(--accent);">${Store.formatPrice(ord.totalAmount)}</strong>
              ${ord.status !== "pending" && ord.status !== "cancelled" && payStatus !== "paid" ? `<a href="billing.html" class="btn btn-sm btn-outline" style="height:30px;">💳 เช็คบิล</a>` : ""}
            </div>
          </div>
          ${actionsHtml}
        </div>
      </article>
    `;
  }

  function render() {
    const b = getBuckets();
    $("kpiPending").textContent = b.pending.length;
    $("kpiKitchen").textContent = b.active.length;
    $("kpiReady").textContent = b.ready.length;
    $("kpiTakeaway").textContent = b.takeaway.length;
    $("kpiPendingCard").classList.toggle("highlight", b.pending.length > 0);

    $("tabCntPending").textContent = b.pending.length;
    $("tabCntActive").textContent = b.active.length;
    $("tabCntReady").textContent = b.ready.length;
    $("tabCntTakeaway").textContent = b.takeaway.length;
    $("tabCntHistory").textContent = b.history.length;

    $("clearHistoryBtn").classList.toggle("hidden", activeTab !== "history" || b.history.length === 0);

    const list = b[activeTab] || [];
    const grid = $("ordersGrid");

    if (list.length === 0) {
      const emptyLabels = {
        pending: "ยังไม่มีออเดอร์รอยืนยันในขณะนี้",
        active: "ยังไม่มีออเดอร์ที่กำลังทำในครัว",
        ready: "ยังไม่มีออเดอร์ที่พร้อมเสิร์ฟ/พร้อมรับ",
        takeaway: "ยังไม่มีออเดอร์สั่งกลับบ้านที่กำลังดำเนินการ",
        history: "ยังไม่มีประวัติออเดอร์ที่เสร็จสิ้น"
      };
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1 / -1;">
          <h3>${emptyLabels[activeTab]}</h3>
          <p>เมื่อลูกค้าสแกน QR สั่งอาหาร รายการจะเด้งขึ้นมาที่หน้านี้โดยอัตโนมัติครับ</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = list.map(renderOrderCard).join("");
  }

  // ---------- Events ----------
  $("orderTabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (!btn) return;
    activeTab = btn.dataset.tab;
    document.querySelectorAll("#orderTabs .cat-chip").forEach((b) => b.classList.toggle("active", b === btn));
    render();
  });

  $("ordersGrid").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const id = btn.dataset.id;

    if (act === "cancel" && !confirm("ยืนยันการยกเลิกออเดอร์นี้หรือไม่?")) return;

    btn.disabled = true;
    try {
      const statusMap = { confirm: "confirmed", cancel: "cancelled", complete: "completed" };
      await Api.updateOrderStatus(id, statusMap[act]);
      await loadOrders();
      if (act === "confirm") showToast("ยืนยันแล้ว! ส่งออเดอร์เข้าหน้าจอครัวเรียบร้อย");
      else if (act === "complete") showToast("ปิดออเดอร์เรียบร้อยแล้ว");
      else showToast("ยกเลิกออเดอร์แล้ว");
    } catch (err) {
      showToast(err.message || "เกิดข้อผิดพลาด");
      btn.disabled = false;
    }
  });

  $("soundToggleBtn").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    $("soundToggleBtn").textContent = soundEnabled ? "🔊 เสียงแจ้งเตือน: เปิด" : "🔇 เสียงแจ้งเตือน: ปิด";
    if (soundEnabled) Api.playDing("staff");
  });

  $("refreshBtn").addEventListener("click", loadOrders);

  $("clearHistoryBtn").addEventListener("click", async () => {
    if (!confirm("ต้องการล้างประวัติออเดอร์ที่เสร็จสิ้น/ยกเลิกแล้วทั้งหมดหรือไม่?")) return;
    await Api.clearOrderHistory();
    await loadOrders();
    showToast("ล้างประวัติเรียบร้อยแล้ว");
  });

  // ---------- Real-Time SSE Subscription ----------
  Api.subscribeEvents({
    onConnect: () => setLiveState(true),
    onDisconnect: () => setLiveState(false),
    order_created: (payload) => {
      if (soundEnabled) Api.playDing("staff");
      const o = payload.order;
      if (o) {
        const who = o.orderType === "takeaway" ? `กลับบ้าน (${o.customerName})` : `โต๊ะ ${o.tableNo}`;
        showToast(`🔔 ออเดอร์ใหม่ ${o.orderNumber} จาก${who}!`);
      }
      loadOrders();
    },
    order_updated: () => loadOrders(),
    kitchen_updated: () => loadOrders(),
    billing_updated: () => loadOrders(),
    orders_cleared: () => loadOrders()
  });

  // Periodic refresh + auto-refresh when phone screen wakes up
  setInterval(() => {
    if (!document.hidden) loadOrders();
  }, 8000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadOrders();
  });

  loadOrders();
})();
