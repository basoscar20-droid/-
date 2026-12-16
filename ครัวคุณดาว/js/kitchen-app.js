// แอปพลิเคชันหน้าจอครัวทำอาหาร (KDS) — รวมเมนูซ้ำอัตโนมัติ (เฉพาะรายการที่ยังไม่เริ่มทำ) + รายการทำสำเร็จแล้ว
(function () {
  const Api = window.KruaApi;
  const $ = (id) => document.getElementById(id);

  let orders = [];
  let viewMode = "batch"; // batch | byOrder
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
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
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
      const all = await Api.fetchOrders();
      // เฉพาะออเดอร์ที่พนักงานกดยืนยันแล้วเท่านั้น (ไม่แสดง pending หรือ cancelled)
      orders = all.filter((o) => o.status !== "pending" && o.status !== "cancelled");
      setLiveState(true);
      render();
    } catch (e) {
      setLiveState(false);
    }
  }

  function formatSourceLabel(ord) {
    if (ord.orderType === "takeaway") {
      return `🛍 กลับบ้าน ${ord.orderNumber} (${ord.customerName} • ${ord.pickupTime})`;
    }
    return `🍽 โต๊ะ ${ord.tableNo} (${ord.orderNumber})`;
  }

  function formatOptionSummary(item) {
    const parts = [];
    if (item.size === "special" && item.sizeLabelTh) parts.push(item.sizeLabelTh);
    if (item.spice && SPICE_MAP[item.spice]) parts.push(SPICE_MAP[item.spice]);
    return parts.join(" • ");
  }

  // ---------- Core Smart Grouping Algorithm ----------
  // 1) Pending items: Merge identical dishes (same dish + size + spice) across different tables/takeaway orders!
  // 2) Cooking items: Group by locked batchId so new orders NEVER merge into what's already cooking!
  // 3) Done items: Flat chronological list of completed dishes (most recent first).
  function buildKitchenBuckets() {
    const pendingMap = new Map();
    const cookingMap = new Map();
    const doneList = [];

    // Sort oldest confirmed orders first so earlier orders appear at top
    const chronological = orders
      .slice()
      .sort((a, b) => new Date(a.confirmedAt || a.createdAt) - new Date(b.confirmedAt || b.createdAt));

    for (const ord of chronological) {
      for (const item of ord.items || []) {
        const entry = { order: ord, item };

        if (item.kitchenStatus === "pending") {
          const key = `${item.itemId || item.nameTh}|${item.size || "regular"}|${item.spice || ""}`;
          if (!pendingMap.has(key)) {
            pendingMap.set(key, {
              key,
              nameTh: item.nameTh,
              optionText: formatOptionSummary(item),
              totalQty: 0,
              entries: []
            });
          }
          const grp = pendingMap.get(key);
          grp.totalQty += item.qty;
          grp.entries.push(entry);
        } else if (item.kitchenStatus === "cooking") {
          const key = item.batchId || item.lineId;
          if (!cookingMap.has(key)) {
            cookingMap.set(key, {
              key,
              nameTh: item.nameTh,
              optionText: formatOptionSummary(item),
              totalQty: 0,
              startedAt: item.startedAt,
              entries: []
            });
          }
          const grp = cookingMap.get(key);
          grp.totalQty += item.qty;
          grp.entries.push(entry);
        } else if (item.kitchenStatus === "done") {
          doneList.push(entry);
        }
      }
    }

    // Done list sorted most recent first (limit display to latest 40 items)
    doneList.sort((a, b) => new Date(b.item.doneAt || 0) - new Date(a.item.doneAt || 0));

    return {
      pendingGroups: Array.from(pendingMap.values()),
      cookingGroups: Array.from(cookingMap.values()),
      doneList: doneList.slice(0, 40)
    };
  }

  function renderPendingCard(grp) {
    const lineIds = grp.entries.map((e) => e.item.lineId);
    const uniqueOrders = new Set(grp.entries.map((e) => e.order.id)).size;
    const isMerged = uniqueOrders > 1;

    const sourcesHtml = grp.entries
      .map(({ order, item }) => {
        const isTk = order.orderType === "takeaway";
        return `
          <div class="kds-source-row" style="${isTk ? "border-color:#181c1a;background:#f7f7f5;" : ""}">
            <div style="min-width:0;flex:1;">
              <div class="kds-source-tag">${escapeHtml(formatSourceLabel(order))}</div>
              ${item.note ? `<div class="kds-source-note">หมายเหตุ: ${escapeHtml(item.note)}</div>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <strong class="num" style="font-size:15px;color:var(--accent);">×${item.qty}</strong>
              <button type="button" class="btn btn-sm btn-outline" style="height:30px;padding:0 9px;" title="ทำเฉพาะรายการนี้เสร็จแล้ว" data-line-done="${escapeHtml(item.lineId)}">✓</button>
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <article class="kds-batch-card ${isMerged ? "merged" : ""}">
        ${isMerged ? `<div class="kds-merge-banner">🔗 รวมออเดอร์ซ้ำจาก ${uniqueOrders} บิล (${grp.totalQty} จาน)</div>` : ""}
        <div class="kds-dish-header">
          <div>
            <h3 class="kds-dish-name">${escapeHtml(grp.nameTh)}</h3>
            ${grp.optionText ? `<div style="font-size:13.5px;color:var(--ink-secondary);margin-top:2px;">${escapeHtml(grp.optionText)}</div>` : ""}
          </div>
          <div class="kds-total-qty num">×${grp.totalQty}</div>
        </div>

        <div class="kds-source-list">${sourcesHtml}</div>

        <div class="kds-actions">
          <button type="button" class="btn btn-dark" style="flex:1.2;font-size:13.5px;" data-batch-start='${escapeHtml(JSON.stringify(lineIds))}'>
            🔥 เริ่มทำชุดนี้
          </button>
          <button type="button" class="btn btn-primary" style="flex:1;font-size:13.5px;" data-batch-done='${escapeHtml(JSON.stringify(lineIds))}'>
            ✓ เสร็จทั้งหมด
          </button>
        </div>
      </article>
    `;
  }

  function renderCookingCard(grp) {
    const lineIds = grp.entries.map((e) => e.item.lineId);

    const sourcesHtml = grp.entries
      .map(({ order, item }) => {
        return `
          <div class="kds-source-row">
            <div style="min-width:0;flex:1;">
              <div class="kds-source-tag">${escapeHtml(formatSourceLabel(order))}</div>
              ${item.note ? `<div class="kds-source-note">หมายเหตุ: ${escapeHtml(item.note)}</div>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <strong class="num" style="font-size:15px;color:#ea580c;">×${item.qty}</strong>
              <button type="button" class="btn btn-sm btn-outline" style="height:30px;padding:0 9px;" data-line-done="${escapeHtml(item.lineId)}">✓</button>
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <article class="kds-batch-card cooking">
        <div style="font-size:12px;color:#9a3412;font-weight:600;margin-bottom:6px;">
          🔥 เริ่มทำเมื่อ ${Api.formatTime(grp.startedAt)} (ล็อกไม่รวมกับออเดอร์ใหม่แล้ว)
        </div>
        <div class="kds-dish-header">
          <div>
            <h3 class="kds-dish-name">${escapeHtml(grp.nameTh)}</h3>
            ${grp.optionText ? `<div style="font-size:13.5px;color:var(--ink-secondary);margin-top:2px;">${escapeHtml(grp.optionText)}</div>` : ""}
          </div>
          <div class="kds-total-qty num">×${grp.totalQty}</div>
        </div>

        <div class="kds-source-list">${sourcesHtml}</div>

        <div class="kds-actions">
          <button type="button" class="btn btn-primary" style="flex:1.5;font-weight:600;" data-batch-done='${escapeHtml(JSON.stringify(lineIds))}'>
            ✓ ทำเสร็จทั้งหมดแล้ว
          </button>
          <button type="button" class="btn btn-outline" style="flex:0.7;font-size:13px;" data-batch-undo='${escapeHtml(JSON.stringify(lineIds))}'>
            ย้อนกลับ
          </button>
        </div>
      </article>
    `;
  }

  function renderDoneItem({ order, item }) {
    const optText = formatOptionSummary(item);
    return `
      <article class="kds-batch-card done" style="padding:11px 13px;margin-bottom:9px;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:15px;">
              ${escapeHtml(item.nameTh)} <span class="num" style="color:var(--accent);">×${item.qty}</span>
            </div>
            ${optText ? `<div style="font-size:12px;color:var(--ink-secondary);">${escapeHtml(optText)}</div>` : ""}
            <div style="font-size:12.5px;color:var(--ink);margin-top:3px;">${escapeHtml(formatSourceLabel(order))}</div>
            ${item.note ? `<div class="kds-source-note">หมายเหตุ: ${escapeHtml(item.note)}</div>` : ""}
            <div style="font-size:11.5px;color:var(--ink-muted);margin-top:3px;">ทำเสร็จเมื่อ ${Api.formatTime(item.doneAt)}</div>
          </div>
          <button type="button" class="btn btn-sm btn-outline" style="height:30px;padding:0 9px;font-size:12px;" data-line-undo="${escapeHtml(item.lineId)}">
            ทำใหม่
          </button>
        </div>
      </article>
    `;
  }

  function renderByOrderView() {
    const activeOrders = orders.filter((o) => o.status !== "completed");
    const container = $("kdsOrderView");
    if (activeOrders.length === 0) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1 / -1;"><h3>ไม่มีบิลค้างทำในครัว</h3><p>เมื่อพนักงานกดยืนยันออเดอร์ รายการจะแสดงที่นี่ทันที</p></div>`;
      return;
    }

    container.innerHTML = activeOrders
      .map((ord) => {
        const allPendingOrCooking = ord.items.filter((i) => i.kitchenStatus !== "done").map((i) => i.lineId);
        const lines = ord.items
          .map((it) => {
            const opt = formatOptionSummary(it);
            const isDone = it.kitchenStatus === "done";
            return `
              <div class="order-line ${isDone ? "item-done" : ""}">
                <div>
                  <strong>${escapeHtml(it.nameTh)} ×${it.qty}</strong>
                  ${opt ? `<div style="font-size:12px;color:var(--ink-secondary);">${escapeHtml(opt)}</div>` : ""}
                  ${it.note ? `<div class="kds-source-note">หมายเหตุ: ${escapeHtml(it.note)}</div>` : ""}
                </div>
                ${
                  isDone
                    ? `<button type="button" class="btn btn-sm btn-outline" style="height:28px;" data-line-undo="${escapeHtml(it.lineId)}">เสร็จ ✓</button>`
                    : `<button type="button" class="btn btn-sm btn-primary" style="height:30px;" data-line-done="${escapeHtml(it.lineId)}">เสร็จแล้ว ✓</button>`
                }
              </div>
            `;
          })
          .join("");

        return `
          <article class="order-ticket ${ord.status === "ready" ? "is-ready" : ""}">
            <div class="order-ticket-head">
              <div>
                <strong style="font-size:17px;">${escapeHtml(formatSourceLabel(ord))}</strong>
                <div style="font-size:12px;color:var(--ink-muted);margin-top:2px;">เข้าครัวเมื่อ ${Api.formatTime(ord.confirmedAt || ord.createdAt)}</div>
              </div>
              <span class="status-pill ${ord.status}">${ord.status === "ready" ? "เสร็จครบ ✓" : "กำลังทำ"}</span>
            </div>
            <div class="order-ticket-body">${lines}</div>
            ${
              allPendingOrCooking.length
                ? `<div class="order-ticket-foot"><button type="button" class="btn btn-primary btn-block" data-batch-done='${escapeHtml(JSON.stringify(allPendingOrCooking))}'>✓ ทำบิลนี้เสร็จทั้งหมด</button></div>`
                : ""
            }
          </article>
        `;
      })
      .join("");
  }

  function render() {
    const { pendingGroups, cookingGroups, doneList } = buildKitchenBuckets();

    const pendingDishTotal = pendingGroups.reduce((s, g) => s + g.totalQty, 0);
    const cookingDishTotal = cookingGroups.reduce((s, g) => s + g.totalQty, 0);
    const doneDishTotal = doneList.reduce((s, e) => s + e.item.qty, 0);

    $("cntPending").textContent = pendingDishTotal;
    $("cntCooking").textContent = cookingDishTotal;
    $("cntDone").textContent = doneDishTotal;
    $("mCntPending").textContent = pendingDishTotal;
    $("mCntCooking").textContent = cookingDishTotal;
    $("mCntDone").textContent = doneDishTotal;

    $("colPending").innerHTML = pendingGroups.length
      ? pendingGroups.map(renderPendingCard).join("")
      : `<div class="empty-state" style="padding:36px 14px;"><h3>ไม่มีเมนูรอทำ</h3><p style="margin:0;">ออเดอร์ที่พนักงานยืนยันแล้วจะเด้งมาที่นี่อัตโนมัติ</p></div>`;

    $("colCooking").innerHTML = cookingGroups.length
      ? cookingGroups.map(renderCookingCard).join("")
      : `<div class="empty-state" style="padding:36px 14px;background:rgba(255,255,255,0.6);"><h3>ยังไม่ได้เริ่มทำ</h3><p style="margin:0;">กด "เริ่มทำชุดนี้" จากช่องรอทำเพื่อล็อกกระทะ</p></div>`;

    $("colDone").innerHTML = doneList.length
      ? doneList.map(renderDoneItem).join("")
      : `<div class="empty-state" style="padding:36px 14px;background:rgba(255,255,255,0.6);"><h3>ยังไม่มีรายการที่ทำเสร็จ</h3><p style="margin:0;">เมนูที่กดเสร็จแล้วจะเก็บประวัติไว้ที่นี่</p></div>`;

    renderByOrderView();
  }

  // ---------- Actions ----------
  async function handleActionClick(e) {
    const startBtn = e.target.closest("[data-batch-start]");
    if (startBtn) {
      const ids = JSON.parse(startBtn.dataset.batchStart);
      startBtn.disabled = true;
      await Api.updateKitchenItems(ids, "cooking");
      await loadOrders();
      showToast("เริ่มทำชุดนี้แล้ว (ล็อกไม่รวมกับออเดอร์ใหม่)");
      return;
    }

    const doneBatchBtn = e.target.closest("[data-batch-done]");
    if (doneBatchBtn) {
      const ids = JSON.parse(doneBatchBtn.dataset.batchDone);
      doneBatchBtn.disabled = true;
      await Api.updateKitchenItems(ids, "done");
      await loadOrders();
      showToast("ทำเสร็จเรียบร้อย! แจ้งหน้าพนักงานแล้ว");
      return;
    }

    const undoBatchBtn = e.target.closest("[data-batch-undo]");
    if (undoBatchBtn) {
      const ids = JSON.parse(undoBatchBtn.dataset.batchUndo);
      undoBatchBtn.disabled = true;
      await Api.updateKitchenItems(ids, "pending");
      await loadOrders();
      showToast("ย้ายกลับไปช่องรอทำแล้ว");
      return;
    }

    const singleDone = e.target.closest("[data-line-done]");
    if (singleDone) {
      singleDone.disabled = true;
      await Api.updateKitchenItems([singleDone.dataset.lineDone], "done");
      await loadOrders();
      showToast("ทำรายการนี้เสร็จแล้ว ✓");
      return;
    }

    const singleUndo = e.target.closest("[data-line-undo]");
    if (singleUndo) {
      singleUndo.disabled = true;
      await Api.updateKitchenItems([singleUndo.dataset.lineUndo], "pending");
      await loadOrders();
      showToast("ย้ายรายการกลับไปช่องรอทำแล้ว");
    }
  }

  $("kdsBatchView").addEventListener("click", handleActionClick);
  $("kdsOrderView").addEventListener("click", handleActionClick);

  $("kdsModeTabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    viewMode = btn.dataset.view;
    document.querySelectorAll("#kdsModeTabs .cat-chip").forEach((b) => b.classList.toggle("active", b === btn));
    $("kdsBatchView").classList.toggle("hidden", viewMode !== "batch");
    $("kdsMobileTabs").classList.toggle("hidden", viewMode !== "batch");
    $("kdsOrderView").classList.toggle("hidden", viewMode !== "byOrder");
  });

  $("kdsMobileTabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mcol]");
    if (!btn) return;
    const col = btn.dataset.mcol;
    document.querySelectorAll("#kdsMobileTabs .kds-mobile-tab").forEach((b) => b.classList.toggle("active", b === btn));
    $("kdsColPending").classList.toggle("mobile-hidden", col !== "pending");
    $("kdsColCooking").classList.toggle("mobile-hidden", col !== "cooking");
    $("kdsColDone").classList.toggle("mobile-hidden", col !== "done");
  });

  // Periodic refresh + auto-refresh when phone wakes up
  setInterval(() => {
    if (!document.hidden) loadOrders();
  }, 8000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadOrders();
  });

  $("soundToggleBtn").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    $("soundToggleBtn").textContent = soundEnabled ? "🔊 เสียงครัว: เปิด" : "🔇 เสียงครัว: ปิด";
    if (soundEnabled) Api.playDing("kitchen");
  });

  // ---------- Real-Time SSE Subscription ----------
  Api.subscribeEvents({
    onConnect: () => setLiveState(true),
    onDisconnect: () => setLiveState(false),
    order_updated: (payload) => {
      if (payload && payload.action === "confirmed") {
        if (soundEnabled) Api.playDing("kitchen");
        const o = payload.order;
        if (o) showToast(`🍳 ออเดอร์ใหม่เข้าครัว: ${formatSourceLabel(o)}`);
      }
      loadOrders();
    },
    kitchen_updated: () => loadOrders(),
    orders_cleared: () => loadOrders()
  });

  loadOrders();
})();
