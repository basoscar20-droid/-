// แอปพลิเคชันหน้าเช็คบิล / คิดเงิน (เงินสดคำนวณเงินทอน + โอน QR พร้อมเพย์ + แยกจ่ายทีละจาน) — ครัวคุณดาว
(function () {
  const Store = window.KruaStore;
  const Api = window.KruaApi;
  const $ = (id) => document.getElementById(id);

  let shopData = Store.loadData();
  let orders = [];
  let activeTab = "unpaid"; // unpaid | paid
  let toastTimer = null;

  // Checkout Modal State
  let currentBill = null;
  let splitMode = "full"; // full | split
  let payMethod = "cash"; // cash | transfer
  let selectedQtyMap = {}; // lineId -> qty to pay now
  let cashReceivedStr = "";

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
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  function setLiveState(online) {
    const pill = $("liveStatusPill");
    const txt = $("liveStatusText");
    pill.classList.toggle("offline", !online);
    txt.textContent = online ? "เชื่อมต่อเรียลไทม์" : "ขาดการเชื่อมต่อ";
  }

  async function loadAll() {
    if (!Api.isServerMode()) {
      setLiveState(false);
      render();
      return;
    }
    try {
      const [liveMenu, liveOrders] = await Promise.all([Api.fetchLiveMenu(), Api.fetchOrders()]);
      if (liveMenu && liveMenu.shop) {
        shopData = liveMenu;
        Store.saveData(liveMenu);
      }
      orders = liveOrders || [];
      setLiveState(true);
      render();

      // If pay modal is open, refresh the current bill seamlessly
      if (currentBill && !$("payModal").classList.contains("hidden")) {
        const bills = buildBills();
        const updated = bills.find((b) => b.key === currentBill.key);
        if (updated && updated.remainingAmount > 0) {
          openPayModal(updated, true);
        } else {
          closePayModal();
        }
      }
    } catch (e) {
      setLiveState(false);
    }
  }

  // Group confirmed/active unpaid orders by Table (so multiple orders from Table 1 combine into ONE Table 1 bill!)
  // Takeaway orders and already-paid orders stay clearly separated per bill.
  function buildBills() {
    const valid = orders.filter((o) => o.status !== "cancelled" && o.status !== "pending");
    const unpaidMap = new Map();
    const paidBills = [];

    for (const ord of valid) {
      const pStatus = ord.paymentStatus || "unpaid";
      const items = (ord.items || []).map((it) => {
        const paidQty = Number(it.paidQty) || 0;
        const remQty = Math.max(0, (Number(it.qty) || 0) - paidQty);
        return Object.assign({}, it, {
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          paidQty,
          remQty
        });
      });

      const orderPaidAmt = items.reduce((s, i) => s + i.paidQty * i.unitPrice, 0);
      const orderRemAmt = items.reduce((s, i) => s + i.remQty * i.unitPrice, 0);

      if (pStatus === "paid" || orderRemAmt === 0) {
        paidBills.push({
          key: "paid_" + ord.id,
          isPaid: true,
          orderType: ord.orderType,
          title:
            ord.orderType === "takeaway"
              ? `🛍 กลับบ้าน ${ord.orderNumber} (${ord.customerName})`
              : `🍽 โต๊ะ ${ord.tableNo} (${ord.orderNumber})`,
          subtitle: ord.orderType === "takeaway" ? ord.pickupTime : `ชำระครบเมื่อ ${Api.formatTime(ord.paidAt || ord.completedAt || ord.createdAt)}`,
          orderNumbers: [ord.orderNumber],
          items,
          payments: ord.payments || [],
          totalAmount: ord.totalAmount,
          paidAmount: orderPaidAmt,
          remainingAmount: 0,
          paymentStatus: "paid",
          createdAt: ord.paidAt || ord.createdAt
        });
      } else {
        const groupKey = ord.orderType === "dinein" ? `table_${ord.tableNo}` : `takeaway_${ord.id}`;
        if (!unpaidMap.has(groupKey)) {
          unpaidMap.set(groupKey, {
            key: groupKey,
            isPaid: false,
            orderType: ord.orderType,
            tableNo: ord.tableNo,
            title:
              ord.orderType === "takeaway"
                ? `🛍 กลับบ้าน ${ord.orderNumber} (${ord.customerName})`
                : `🍽 โต๊ะ ${ord.tableNo}`,
            subtitle:
              ord.orderType === "takeaway"
                ? `${ord.pickupTime}${ord.customerPhone ? " • โทร " + ord.customerPhone : ""}`
                : "",
            orderNumbers: [],
            items: [],
            payments: [],
            totalAmount: 0,
            paidAmount: 0,
            remainingAmount: 0,
            paymentStatus: "unpaid",
            createdAt: ord.createdAt
          });
        }
        const bill = unpaidMap.get(groupKey);
        bill.orderNumbers.push(ord.orderNumber);
        bill.items.push(...items);
        if (Array.isArray(ord.payments)) bill.payments.push(...ord.payments);
        bill.totalAmount += ord.totalAmount;
        bill.paidAmount += orderPaidAmt;
        bill.remainingAmount += orderRemAmt;
        bill.paymentStatus = bill.paidAmount > 0 ? "partial" : "unpaid";
      }
    }

    const unpaidBills = Array.from(unpaidMap.values());
    return [...unpaidBills, ...paidBills];
  }

  function computeDailyTotals() {
    let cash = 0;
    let transfer = 0;
    for (const ord of orders) {
      if (ord.status === "cancelled") continue;
      for (const p of ord.payments || []) {
        if (p.method === "transfer") transfer += Number(p.amount) || 0;
        else cash += Number(p.amount) || 0;
      }
    }
    return { cash, transfer, grand: cash + transfer };
  }

  function renderBillCard(bill) {
    const currency = (shopData.shop && shopData.shop.currency) || "฿";
    const payBadge =
      bill.paymentStatus === "paid"
        ? `<span class="pay-badge paid">✓ จ่ายครบแล้ว</span>`
        : bill.paymentStatus === "partial"
        ? `<span class="pay-badge partial">✂️ จ่ายแล้วบางส่วน</span>`
        : `<span class="pay-badge unpaid">ยังไม่จ่าย</span>`;

    const linesHtml = bill.items
      .map((it) => {
        const isDonePaid = it.remQty === 0;
        const paidNote =
          it.paidQty > 0 && it.remQty > 0
            ? `<span class="pay-badge partial" style="font-size:10.5px;padding:1px 7px;">จ่ายแล้ว ${it.paidQty}/${it.qty}</span>`
            : isDonePaid
            ? `<span class="pay-badge paid" style="font-size:10.5px;padding:1px 7px;">จ่ายแล้ว ✓</span>`
            : "";

        return `
          <div class="order-line ${isDonePaid && !bill.isPaid ? "item-done" : ""}">
            <div style="min-width:0;flex:1;">
              <div><strong>${escapeHtml(it.nameTh)}</strong> <span class="num" style="color:var(--accent);font-weight:700;">×${it.qty}</span> ${paidNote}</div>
              ${it.note ? `<div style="font-size:12px;color:var(--warn);">“${escapeHtml(it.note)}”</div>` : ""}
            </div>
            <strong class="num" style="font-size:14px;">${Store.formatPrice(it.unitPrice * it.qty, currency)}</strong>
          </div>
        `;
      })
      .join("");

    const paymentsLogHtml = bill.payments.length
      ? `
        <div style="margin-top:8px;">
          <div style="font-size:12px;font-weight:600;color:var(--ink-secondary);margin-bottom:4px;">ประวัติการรับเงิน:</div>
          ${bill.payments
            .map(
              (p) => `
              <div class="payment-log-row">
                <div>
                  <strong>${p.method === "transfer" ? "📲 โอนเงิน" : "💵 เงินสด"}</strong>
                  <span> (${Api.formatTime(p.paidAt)})</span>
                  ${p.itemsSummary ? `<div style="font-size:11.5px;color:var(--ink-muted);">${escapeHtml(p.itemsSummary)}</div>` : ""}
                </div>
                <div style="text-align:right;white-space:nowrap;">
                  <strong class="num" style="color:var(--accent);">${Store.formatPrice(p.amount, currency)}</strong>
                  ${p.method === "cash" && p.changeAmount > 0 ? `<div style="font-size:11px;color:var(--ink-muted);">รับ ${Store.formatPrice(p.receivedAmount, currency)} ทอน ${Store.formatPrice(p.changeAmount, currency)}</div>` : ""}
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `
      : "";

    return `
      <article class="order-ticket ${bill.paymentStatus === "paid" ? "is-ready" : ""}">
        <div class="order-ticket-head">
          <div>
            <strong style="font-size:19px;">${escapeHtml(bill.title)}</strong>
            <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:2px;">
              บิล: ${escapeHtml(bill.orderNumbers.join(", "))}${bill.subtitle ? " • " + escapeHtml(bill.subtitle) : ""}
            </div>
          </div>
          <div>${payBadge}</div>
        </div>

        <div class="order-ticket-body">
          ${linesHtml}
          ${paymentsLogHtml}
        </div>

        <div class="order-ticket-foot">
          ${
            bill.paidAmount > 0 && bill.remainingAmount > 0
              ? `<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--ink-secondary);">
                   <span>ยอดรวมทั้งหมด ${Store.formatPrice(bill.totalAmount, currency)} • จ่ายแล้ว</span>
                   <strong class="num" style="color:var(--accent);">${Store.formatPrice(bill.paidAmount, currency)}</strong>
                 </div>`
              : ""
          }
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:14px;font-weight:600;">${bill.isPaid ? "ชำระครบทั้งหมด" : "ยอดคงเหลือที่ต้องชำระ"}</span>
            <strong class="num" style="font-size:21px;color:${bill.isPaid ? "var(--accent)" : "var(--danger)"};">
              ${Store.formatPrice(bill.isPaid ? bill.totalAmount : bill.remainingAmount, currency)}
            </strong>
          </div>
          ${
            !bill.isPaid
              ? `
                <div style="display:flex;gap:8px;margin-top:4px;">
                  <button type="button" class="btn btn-primary" style="flex:1.4;font-weight:600;" data-open-pay="${escapeHtml(bill.key)}" data-pay-mode="full">
                    💳 เช็คบิล / รับเงิน
                  </button>
                  <button type="button" class="btn btn-outline" style="flex:1;" data-open-pay="${escapeHtml(bill.key)}" data-pay-mode="split">
                    ✂️ แยกจ่ายทีละจาน
                  </button>
                </div>
              `
              : ""
          }
        </div>
      </article>
    `;
  }

  function render() {
    const currency = (shopData.shop && shopData.shop.currency) || "฿";
    const bills = buildBills();
    const unpaidBills = bills.filter((b) => !b.isPaid);
    const paidBills = bills.filter((b) => b.isPaid);

    const unpaidSum = unpaidBills.reduce((s, b) => s + b.remainingAmount, 0);
    const totals = computeDailyTotals();

    $("kpiUnpaidTotal").textContent = Store.formatPrice(unpaidSum, currency);
    $("kpiUnpaidCount").textContent = `${unpaidBills.length} บิลค้างชำระ`;
    $("kpiUnpaidCard").classList.toggle("highlight", unpaidBills.length > 0);
    $("kpiCashToday").textContent = Store.formatPrice(totals.cash, currency);
    $("kpiTransferToday").textContent = Store.formatPrice(totals.transfer, currency);
    $("kpiGrandToday").textContent = Store.formatPrice(totals.grand, currency);

    $("tabCntUnpaid").textContent = unpaidBills.length;
    $("tabCntPaid").textContent = paidBills.length;

    const list = activeTab === "unpaid" ? unpaidBills : paidBills;
    const grid = $("billsGrid");

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1 / -1;">
          <h3>${activeTab === "unpaid" ? "ไม่มีบิลค้างชำระในขณะนี้" : "ยังไม่มีบิลที่ชำระครบแล้ว"}</h3>
          <p>ออเดอร์ที่พนักงานกดยืนยันแล้วจะมาขึ้นที่หน้าเช็คบิลโดยอัตโนมัติครับ</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = list.map(renderBillCard).join("");
  }

  // ---------- Checkout & Split-Payment Modal ----------
  function openPayModal(bill, keepMode) {
    currentBill = bill;
    if (!keepMode) {
      payMethod = "cash";
    }
    cashReceivedStr = "";
    resetSelectionsForMode();
    $("payModalTitle").textContent = `เช็คบิล • ${bill.title}`;
    $("payModalSub").textContent = `คงเหลือทั้งบิล ${Store.formatPrice(bill.remainingAmount)} (จ่ายแล้ว ${Store.formatPrice(bill.paidAmount)})`;
    renderPayModalBody();
    $("payModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closePayModal() {
    $("payModal").classList.add("hidden");
    document.body.style.overflow = "";
    currentBill = null;
  }

  function resetSelectionsForMode() {
    selectedQtyMap = {};
    if (!currentBill) return;
    currentBill.items.forEach((it) => {
      if (it.remQty > 0) {
        selectedQtyMap[it.lineId] = splitMode === "full" ? it.remQty : 0;
      }
    });
  }

  function getSelectedSummary() {
    if (!currentBill) return { selections: [], total: 0, count: 0 };
    const selections = [];
    let total = 0;
    let count = 0;
    currentBill.items.forEach((it) => {
      const q = Math.min(it.remQty, Math.max(0, Number(selectedQtyMap[it.lineId]) || 0));
      if (q > 0) {
        selections.push({ orderId: it.orderId, lineId: it.lineId, payQty: q });
        total += q * it.unitPrice;
        count += q;
      }
    });
    return { selections, total, count };
  }

  function renderPayModalBody() {
    if (!currentBill) return;
    const currency = (shopData.shop && shopData.shop.currency) || "฿";
    const { total, count } = getSelectedSummary();

    let html = `
      <!-- 1. Full Bill vs Split By Dish -->
      <div class="segmented">
        <button type="button" class="segmented-btn ${splitMode === "full" ? "active" : ""}" data-split-mode="full">
          💳 จ่ายทั้งหมดที่เหลือ
        </button>
        <button type="button" class="segmented-btn ${splitMode === "split" ? "active" : ""}" data-split-mode="split">
          ✂️ แยกจ่ายทีละจาน
        </button>
      </div>
    `;

    // Items list (editable in split mode, summary in full mode)
    if (splitMode === "split") {
      html += `<div style="font-size:13px;color:var(--ink-secondary);margin-bottom:8px;">ติ๊กเลือกจานและจำนวนที่จะจ่ายในรอบนี้ (เหมาะสำหรับมากันหลายคน):</div>`;
      html += currentBill.items
        .map((it) => {
          if (it.remQty === 0) {
            return `
              <div class="split-item-row already-paid">
                <div>
                  <strong>${escapeHtml(it.nameTh)} ×${it.qty}</strong>
                  <div style="font-size:12px;">ชำระครบแล้ว ✓</div>
                </div>
                <span class="num">${Store.formatPrice(it.unitPrice * it.qty, currency)}</span>
              </div>
            `;
          }
          const selQty = Number(selectedQtyMap[it.lineId]) || 0;
          const isChecked = selQty > 0;
          return `
            <div class="split-item-row ${isChecked ? "selected" : ""}">
              <label style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;cursor:pointer;">
                <input type="checkbox" data-split-check="${escapeHtml(it.lineId)}" ${isChecked ? "checked" : ""} style="width:20px;height:20px;accent-color:var(--accent);">
                <div style="min-width:0;">
                  <strong style="font-size:14.5px;">${escapeHtml(it.nameTh)}</strong>
                  <div style="font-size:12px;color:var(--ink-secondary);">
                    ${Store.formatPrice(it.unitPrice, currency)} / จาน • คงเหลือ ${it.remQty} จาน
                  </div>
                </div>
              </label>
              <div class="stepper" style="transform:scale(0.88);transform-origin:right;">
                <button type="button" data-split-dec="${escapeHtml(it.lineId)}">−</button>
                <span class="num">${selQty}</span>
                <button type="button" data-split-inc="${escapeHtml(it.lineId)}">+</button>
              </div>
            </div>
          `;
        })
        .join("");
    } else {
      const remItems = currentBill.items.filter((i) => i.remQty > 0);
      html += `
        <div class="panel-card" style="padding:12px 14px;margin-bottom:14px;background:var(--bg);">
          ${remItems
            .map(
              (it) => `
              <div style="display:flex;justify-content:space-between;font-size:14px;padding:4px 0;">
                <span>${escapeHtml(it.nameTh)} ×${it.remQty}</span>
                <strong class="num">${Store.formatPrice(it.unitPrice * it.remQty, currency)}</strong>
              </div>
            `
            )
            .join("")}
        </div>
      `;
    }

    // Subtotal box
    html += `
      <div style="display:flex;justify-content:space-between;align-items:baseline;padding:12px 14px;border-radius:12px;background:var(--ink);color:#ffffff;margin:12px 0 14px;">
        <span style="font-size:14px;">ยอดที่ต้องชำระรอบนี้ (${count} จาน)</span>
        <strong class="num" style="font-size:24px;">${Store.formatPrice(total, currency)}</strong>
      </div>
    `;

    // 2. Payment Method (Cash vs PromptPay Transfer)
    html += `
      <div class="segmented">
        <button type="button" class="segmented-btn ${payMethod === "cash" ? "active" : ""}" data-pay-method="cash">
          💵 จ่ายเงินสด
        </button>
        <button type="button" class="segmented-btn ${payMethod === "transfer" ? "active" : ""}" data-pay-method="transfer">
          📲 โอน / QR พร้อมเพย์
        </button>
      </div>
    `;

    if (payMethod === "cash") {
      const receivedNum = cashReceivedStr === "" ? null : Number(cashReceivedStr);
      const diff = receivedNum === null ? 0 : receivedNum - total;
      const isShort = receivedNum !== null && diff < 0;

      html += `
        <div class="panel-card" style="padding:14px;margin-bottom:0;">
          <label for="cashReceivedInput" class="option-label" style="margin-bottom:6px;">รับเงินสดจากลูกค้า (บาท)</label>
          <input type="number" inputmode="decimal" id="cashReceivedInput" class="text-input num" style="font-size:22px;font-weight:700;text-align:center;" value="${escapeHtml(cashReceivedStr)}" placeholder="เช่น ${total}">
          <div class="cash-quick-btns">
            <button type="button" class="cash-quick-btn" data-cash-preset="${total}">พอดีเป๊ะ (${Store.formatPrice(total, currency)})</button>
            <button type="button" class="cash-quick-btn" data-cash-preset="100">฿100</button>
            <button type="button" class="cash-quick-btn" data-cash-preset="500">฿500</button>
            <button type="button" class="cash-quick-btn" data-cash-preset="1000">฿1,000</button>
            <button type="button" class="cash-quick-btn" data-cash-preset="2000">฿2,000</button>
          </div>
          <div class="change-box ${isShort ? "short" : ""}" id="cashChangeBox">
            <span style="font-weight:600;font-size:15px;">${isShort ? "ยังรับเงินไม่ครบ" : "เงินทอนให้ลูกค้า"}</span>
            <span class="change-amount num">${
              receivedNum === null
                ? Store.formatPrice(0, currency)
                : isShort
                ? `ขาดอีก ${Store.formatPrice(Math.abs(diff), currency)}`
                : Store.formatPrice(diff, currency)
            }</span>
          </div>
        </div>
      `;
    } else {
      const qrImg = shopData.shop && shopData.shop.promptPayQr;
      const bankInfo = shopData.shop && shopData.shop.bankInfoTh;
      html += `
        <div class="promptpay-box">
          <div style="font-weight:700;font-size:15px;color:var(--accent);">สแกน QR พร้อมเพย์เพื่อชำระเงิน</div>
          <div class="num" style="font-size:24px;font-weight:700;color:var(--ink);margin-top:2px;">ยอดโอน ${Store.formatPrice(total, currency)}</div>
          ${
            qrImg
              ? `<img class="promptpay-qr-img" src="${escapeHtml(qrImg)}" alt="QR พร้อมเพย์ของร้าน">`
              : `<div style="padding:26px 14px;margin:12px 0;border:1.5px dashed var(--border-strong);border-radius:12px;background:#fff;">
                   <div style="font-size:14px;color:var(--ink-secondary);margin-bottom:10px;">ยังไม่ได้อัปโหลดรูป QR พร้อมเพย์ของร้าน</div>
                   <a href="settings.html" class="btn btn-sm btn-primary">ไปอัปโหลด QR ที่หน้าตั้งค่า</a>
                 </div>`
          }
          ${bankInfo ? `<div style="font-size:13.5px;font-weight:600;color:var(--ink);margin-top:6px;">${escapeHtml(bankInfo)}</div>` : ""}
          <div style="font-size:12px;color:var(--ink-muted);margin-top:4px;">ตรวจสอบสลิปโอนเงินให้เรียบร้อยแล้วกดปุ่ม "ยืนยันรับเงินโอน" ด้านล่าง</div>
        </div>
      `;
    }

    $("payModalBody").innerHTML = html;

    // Bind live cash input without losing focus
    const cashInp = $("cashReceivedInput");
    if (cashInp) {
      cashInp.addEventListener("input", (e) => {
        cashReceivedStr = e.target.value;
        updateCashChangeLive();
      });
    }
    updateConfirmButton();
  }

  function updateCashChangeLive() {
    const currency = (shopData.shop && shopData.shop.currency) || "฿";
    const { total } = getSelectedSummary();
    const box = $("cashChangeBox");
    if (box) {
      const receivedNum = cashReceivedStr === "" ? null : Number(cashReceivedStr);
      const diff = receivedNum === null ? 0 : receivedNum - total;
      const isShort = receivedNum !== null && diff < 0;
      box.className = `change-box ${isShort ? "short" : ""}`;
      box.innerHTML = `
        <span style="font-weight:600;font-size:15px;">${isShort ? "ยังรับเงินไม่ครบ" : "เงินทอนให้ลูกค้า"}</span>
        <span class="change-amount num">${
          receivedNum === null
            ? Store.formatPrice(0, currency)
            : isShort
            ? `ขาดอีก ${Store.formatPrice(Math.abs(diff), currency)}`
            : Store.formatPrice(diff, currency)
        }</span>
      `;
    }
    updateConfirmButton();
  }

  function updateConfirmButton() {
    const currency = (shopData.shop && shopData.shop.currency) || "฿";
    const { total, count } = getSelectedSummary();
    const btn = $("confirmPayBtn");
    const receivedNum = cashReceivedStr === "" ? total : Number(cashReceivedStr);
    const cashInvalid = payMethod === "cash" && (isNaN(receivedNum) || receivedNum < total);

    btn.disabled = count === 0 || cashInvalid;
    btn.textContent =
      payMethod === "transfer"
        ? `✓ ยืนยันรับเงินโอน ${Store.formatPrice(total, currency)}`
        : `✓ ยืนยันรับเงินสด ${Store.formatPrice(total, currency)}`;
  }

  async function submitPayment() {
    const { selections, total } = getSelectedSummary();
    if (!selections.length) return;

    const receivedAmount =
      payMethod === "cash"
        ? (cashReceivedStr === "" ? total : Number(cashReceivedStr))
        : total;

    const btn = $("confirmPayBtn");
    btn.disabled = true;
    btn.textContent = "กำลังบันทึกการรับเงิน...";

    try {
      const res = await Api.payBill({
        selections,
        method: payMethod,
        receivedAmount
      });
      const r = res.receipt;
      const changeText =
        r.method === "cash" && r.changeAmount > 0
          ? ` (เงินทอน ${Store.formatPrice(r.changeAmount)})`
          : "";
      showToast(`✓ รับเงิน ${Store.formatPrice(r.amount)} เรียบร้อยแล้ว${changeText}`);
      await loadAll();
    } catch (err) {
      showToast(err.message || "เกิดข้อผิดพลาดในการบันทึกการรับเงิน");
      updateConfirmButton();
    }
  }

  // ---------- Event Listeners ----------
  $("billingTabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (!btn) return;
    activeTab = btn.dataset.tab;
    document.querySelectorAll("#billingTabs .cat-chip").forEach((b) => b.classList.toggle("active", b === btn));
    render();
  });

  $("billsGrid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open-pay]");
    if (!btn) return;
    const bills = buildBills();
    const found = bills.find((b) => b.key === btn.dataset.openPay);
    if (found) {
      splitMode = btn.dataset.payMode === "split" ? "split" : "full";
      openPayModal(found, false);
    }
  });

  $("closePayModal").addEventListener("click", closePayModal);
  $("payModal").addEventListener("click", (e) => {
    if (e.target === $("payModal")) closePayModal();
  });

  $("payModalBody").addEventListener("click", (e) => {
    const sm = e.target.closest("[data-split-mode]");
    if (sm) {
      splitMode = sm.dataset.splitMode;
      cashReceivedStr = "";
      resetSelectionsForMode();
      renderPayModalBody();
      return;
    }
    const pm = e.target.closest("[data-pay-method]");
    if (pm) {
      payMethod = pm.dataset.payMethod;
      renderPayModalBody();
      return;
    }
    const preset = e.target.closest("[data-cash-preset]");
    if (preset) {
      cashReceivedStr = String(preset.dataset.cashPreset);
      const inp = $("cashReceivedInput");
      if (inp) inp.value = cashReceivedStr;
      updateCashChangeLive();
      return;
    }
    const inc = e.target.closest("[data-split-inc]");
    if (inc && currentBill) {
      const it = currentBill.items.find((x) => x.lineId === inc.dataset.splitInc);
      if (it) {
        const cur = Number(selectedQtyMap[it.lineId]) || 0;
        if (cur < it.remQty) {
          selectedQtyMap[it.lineId] = cur + 1;
          renderPayModalBody();
        }
      }
      return;
    }
    const dec = e.target.closest("[data-split-dec]");
    if (dec && currentBill) {
      const id = dec.dataset.splitDec;
      const cur = Number(selectedQtyMap[id]) || 0;
      if (cur > 0) {
        selectedQtyMap[id] = cur - 1;
        renderPayModalBody();
      }
    }
  });

  $("payModalBody").addEventListener("change", (e) => {
    const chk = e.target.closest("[data-split-check]");
    if (chk && currentBill) {
      const it = currentBill.items.find((x) => x.lineId === chk.dataset.splitCheck);
      if (it) {
        selectedQtyMap[it.lineId] = chk.checked ? it.remQty : 0;
        renderPayModalBody();
      }
    }
  });

  $("confirmPayBtn").addEventListener("click", submitPayment);

  // Real-time SSE sync
  Api.subscribeEvents({
    onConnect: () => setLiveState(true),
    onDisconnect: () => setLiveState(false),
    order_created: () => loadAll(),
    order_updated: () => loadAll(),
    kitchen_updated: () => loadAll(),
    billing_updated: () => loadAll(),
    menu_updated: () => loadAll(),
    orders_cleared: () => loadAll()
  });

  setInterval(() => {
    if (!document.hidden && (!currentBill || $("payModal").classList.contains("hidden"))) {
      loadAll();
    }
  }, 10000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadAll();
  });

  loadAll();
})();
