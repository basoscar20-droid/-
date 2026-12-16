// แอปพลิเคชันหน้าเมนูอาหารสำหรับลูกค้า — ครัวคุณดาว (v2: สั่งตรงเข้าครัว + สั่งกลับบ้านนัดรับ + ช่วยคิดเมนู + ติดตามสถานะสด)
(function () {
  const Store = window.KruaStore;
  const Api = window.KruaApi;
  const I18N = window.KRUA_I18N;
  const $ = (id) => document.getElementById(id);

  let data = Store.loadData();
  let cart = Store.loadCart();
  let lang = Store.loadLang();
  let activeCategory = "all";
  let searchQuery = "";

  // ล็อกโต๊ะและโหมดตาม QR ที่สแกน (ห้ามลูกค้ากดเปลี่ยนโต๊ะหรือสลับโหมดเอง)
  const urlParams = new URLSearchParams(window.location.search);
  const rawUrlTable = (urlParams.get("table") || "").trim().slice(0, 20);
  const urlMode = (urlParams.get("mode") || "").trim().toLowerCase();
  const isTableLocked = Boolean(rawUrlTable);
  const isTakeawayLocked = !isTableLocked && urlMode === "takeaway";
  const isScanLocked = isTableLocked || isTakeawayLocked;

  let tableNo = isTableLocked ? rawUrlTable : Store.loadTable();
  let orderType = isTableLocked ? "dinein" : (isTakeawayLocked ? "takeaway" : "dinein");
  let takeawayInfo = loadTakeawayInfo();

  // Active tracked order IDs on this customer device
  let trackedOrderIds = loadTrackedOrderIds();
  let trackedOrders = [];

  // Dish customization modal state
  let currentDish = null;
  let modalState = { size: "regular", spice: "medium", note: "", qty: 1 };

  // Dish Suggester state
  let suggestMode = "solo"; // solo | group | single
  let suggestedItems = [];

  let toastTimer = null;

  function loadTakeawayInfo() {
    try {
      const raw = sessionStorage.getItem("krua_takeaway_info");
      if (raw) return JSON.parse(raw);
    } catch (e) {
      // ignore
    }
    return { name: "", phone: "", pickupTime: "รับทันที (~15-20 นาที)", customTime: "" };
  }

  function saveTakeawayInfo() {
    try {
      sessionStorage.setItem("krua_takeaway_info", JSON.stringify(takeawayInfo));
    } catch (e) {
      // ignore
    }
  }

  function loadTrackedOrderIds() {
    try {
      const raw = sessionStorage.getItem("krua_tracked_orders");
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) {
      // ignore
    }
    return [];
  }

  function saveTrackedOrderIds() {
    try {
      sessionStorage.setItem("krua_tracked_orders", JSON.stringify(trackedOrderIds.slice(0, 5)));
    } catch (e) {
      // ignore
    }
  }

  function t(key) {
    return (I18N[lang] && I18N[lang][key]) || I18N.th[key] || key;
  }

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

  function getDishName(item, targetLang) {
    const l = targetLang || lang;
    return l === "en" ? (item.nameEn || item.nameTh) : (item.nameTh || item.nameEn);
  }

  function getDishSubName(item) {
    return lang === "en" ? item.nameTh : item.nameEn;
  }

  function getDishDesc(item) {
    return lang === "en" ? (item.descEn || item.descTh) : (item.descTh || item.descEn);
  }

  function getCatName(cat) {
    return lang === "en" ? (cat.nameEn || cat.nameTh) : (cat.nameTh || cat.nameEn);
  }

  function getSpiceText(spiceKey, targetLang) {
    const l = targetLang || lang;
    const map = {
      none: I18N[l].spiceNone,
      mild: I18N[l].spiceMild,
      medium: I18N[l].spiceMedium,
      hot: I18N[l].spiceHot
    };
    return map[spiceKey] || "";
  }

  function getSizeLabel(item, sizeKey, targetLang) {
    const l = targetLang || lang;
    if (sizeKey === "special" && item.hasSpecial) {
      return l === "en"
        ? (item.specialLabelEn || I18N.en.special)
        : (item.specialLabelTh || I18N.th.special);
    }
    return I18N[l].regular;
  }

  function getUnitPrice(item, sizeKey) {
    if (sizeKey === "special" && item.hasSpecial && item.specialPrice) {
      return Number(item.specialPrice);
    }
    return Number(item.price) || 0;
  }

  function getCartCountForDish(itemId) {
    return cart.reduce((sum, entry) => (entry.itemId === itemId ? sum + entry.qty : sum), 0);
  }

  function getCartTotals() {
    let qty = 0;
    let total = 0;
    cart.forEach((entry) => {
      qty += entry.qty;
      total += entry.unitPrice * entry.qty;
    });
    return { qty, total };
  }

  // ---------- Render Header & Static Labels ----------
  function renderHeader() {
    const shop = data.shop;
    document.documentElement.lang = lang;
    const displayShopName = lang === "en" ? (shop.nameEn || shop.nameTh) : shop.nameTh;
    document.title = `${displayShopName} — ${lang === "en" ? "Online Menu" : "เมนูอาหารออนไลน์"}`;
    $("shopName").textContent = displayShopName;
    $("shopTagline").textContent = lang === "en" ? (shop.taglineEn || shop.taglineTh) : shop.taglineTh;
    $("footerShopName").textContent = displayShopName;
    $("footerShopPhone").textContent = shop.phone ? ` • ${shop.phone}` : "";

    // Table / Takeaway Pill
    const tableBtn = $("headerTableBtn");
    const tableText = $("headerTableText");
    tableBtn.classList.toggle("locked", isScanLocked);
    if (isScanLocked) {
      tableBtn.setAttribute("aria-disabled", "true");
    } else {
      tableBtn.removeAttribute("aria-disabled");
    }

    if (orderType === "takeaway") {
      tableBtn.classList.remove("empty");
      tableText.textContent = lang === "en" ? "Takeaway" : "กลับบ้าน";
    } else if (tableNo) {
      tableBtn.classList.remove("empty");
      tableText.textContent = `${t("tableLabel")} ${tableNo}`;
    } else {
      tableBtn.classList.add("empty");
      tableText.textContent = t("tableLabel");
    }

    // แถบแสดงเลขโต๊ะ / สั่งกลับบ้านขนาดใหญ่ชัดเจนเมื่อสแกน QR เข้ามา
    const scanBanner = $("scanTableBanner");
    if (scanBanner) {
      if (isTableLocked) {
        scanBanner.classList.remove("hidden");
        $("scanTableIcon").textContent = "🍽";
        $("scanTableSub").textContent = lang === "en" ? "Ordering for" : "กำลังสั่งอาหารสำหรับ";
        $("scanTableTitle").textContent = `${t("tableLabel")} ${tableNo}`;
        $("scanTableLock").textContent = lang === "en" ? "Verified QR" : "ล็อกตามป้ายโต๊ะ";
      } else if (isTakeawayLocked) {
        scanBanner.classList.remove("hidden");
        $("scanTableIcon").textContent = "🛍";
        $("scanTableSub").textContent = lang === "en" ? "Order Mode" : "รูปแบบการสั่ง";
        $("scanTableTitle").textContent = t("takeawayTab");
        $("scanTableLock").textContent = lang === "en" ? "Takeaway QR" : "สั่งกลับบ้าน";
      } else {
        scanBanner.classList.add("hidden");
      }
    }

    // ซ่อนลิงก์หลังร้านเมื่อลูกค้าสแกนมาจากป้าย QR โต๊ะหรือสั่งกลับบ้าน
    const footerLinks = document.querySelector(".footer-links");
    if (footerLinks) {
      footerLinks.classList.toggle("hidden", isScanLocked);
    }

    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === lang);
    });

    const metaParts = [];
    const hours = lang === "en" ? (shop.hoursEn || shop.hoursTh) : shop.hoursTh;
    if (hours) {
      metaParts.push(
        `<span class="meta-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>${escapeHtml(hours)}</span>`
      );
    }
    if (shop.phone) {
      const telClean = shop.phone.replace(/[^0-9+]/g, "");
      metaParts.push(
        `<a class="meta-item" href="tel:${escapeHtml(telClean)}" style="color:inherit;text-decoration:none;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>${escapeHtml(shop.phone)}</a>`
      );
    }
    if (shop.lineId) {
      metaParts.push(
        `<span class="meta-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>LINE: ${escapeHtml(shop.lineId)}</span>`
      );
    }
    if (shop.addressTh) {
      const addrHtml = shop.mapsUrl
        ? `<a class="meta-item" href="${escapeHtml(shop.mapsUrl)}" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:underline;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>${escapeHtml(shop.addressTh)}</a>`
        : `<span class="meta-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>${escapeHtml(shop.addressTh)}</span>`;
      metaParts.push(addrHtml);
    }
    $("shopMeta").innerHTML = metaParts.join("");

    // Open / Closed Shop Banner
    const isClosed = shop.isOpen === false;
    const closedBanner = $("shopClosedBanner");
    if (isClosed) {
      closedBanner.classList.remove("hidden");
      $("shopClosedText").textContent =
        lang === "en"
          ? (shop.closedMessageEn || "We are currently closed for online orders.")
          : (shop.closedMessageTh || "ขณะนี้ร้านปิดให้บริการชั่วคราว");
    } else {
      closedBanner.classList.add("hidden");
    }
    const submitBtn = $("submitOrderBtn");
    if (submitBtn) {
      submitBtn.disabled = isClosed;
    }

    const notice = lang === "en" ? (shop.noticeEn || shop.noticeTh) : shop.noticeTh;
    if (notice && notice.trim()) {
      $("shopNotice").classList.remove("hidden");
      $("shopNoticeText").textContent = notice;
    } else {
      $("shopNotice").classList.add("hidden");
    }

    $("ideaStripLabel").textContent = t("suggestBtn");
    $("openSuggestBtn").textContent = lang === "en" ? "Pick for Me" : "สุ่มเมนูเด็ด";
    $("searchInput").placeholder = t("searchPlaceholder");
    $("floatingCartLabel").textContent = t("orderSummaryBar");
    $("cartModalTitle").textContent = t("orderDrawerTitle");
    $("clearCartBtn").textContent = t("clearAll");
    $("cartTotalLabel").textContent = t("totalLabel");
    $("submitOrderBtnText").textContent = t("submitOrderBtn");
    $("showStaffBtnText").textContent = t("showStaffBtn");
    $("copyOrderBtnText").textContent = t("copyOrderBtn");
    $("sendLineBtnText").textContent = t("sendLineBtn");
    $("staffShopName").textContent = shop.nameTh + (shop.nameEn ? ` • ${shop.nameEn}` : "");
    $("staffModeTitle").textContent = t("staffModeTitle");
    $("staffModeSubtitle").textContent = t("staffModeSubtitle");
    $("staffTotalLabel").textContent = t("totalLabel");
    $("closeStaffOverlay").textContent = t("staffModeClose");
    $("tableModalTitle").textContent = t("tableSelectPlaceholder");
    $("saveTableModalBtn").textContent = lang === "en" ? "Save" : "บันทึก";
    $("suggestModalTitle").textContent = t("suggestTitle");
    $("suggestModalSub").textContent = t("suggestSubtitle");
    $("suggestRerollBtn").textContent = t("suggestReroll");
    $("suggestAddAllBtn").textContent = t("suggestAddAll");
    $("trackerModalTitle").textContent = t("orderStatusBtn");
    $("trackerOrderMoreBtn").textContent = lang === "en" ? "Order More Dishes" : "สั่งอาหารเพิ่ม";
  }

  // ---------- Render Category Tabs ----------
  function renderCategoryTabs() {
    const container = $("categoryTabs");
    const chips = [
      { id: "all", label: t("all") },
      { id: "recommended", label: `★ ${t("recommended")}` }
    ];
    data.categories.forEach((cat) => {
      chips.push({ id: cat.id, label: getCatName(cat) });
    });

    container.innerHTML = chips
      .map(
        (c) =>
          `<button type="button" role="tab" aria-selected="${activeCategory === c.id}" class="cat-chip ${activeCategory === c.id ? "active" : ""}" data-cat="${escapeHtml(c.id)}">${escapeHtml(c.label)}</button>`
      )
      .join("");
  }

  // ---------- Render Dish Card ----------
  function renderDishCard(item) {
    const currency = data.shop.currency || "฿";
    const inCartQty = getCartCountForDish(item.id);
    const name = getDishName(item);
    const subName = getDishSubName(item);
    const desc = getDishDesc(item);

    const badges = [];
    if (item.soldOut) {
      badges.push(`<span class="badge badge-soldout">${escapeHtml(t("soldOut"))}</span>`);
    } else {
      if (item.recommended) {
        badges.push(`<span class="badge badge-rec">★ ${escapeHtml(t("recommendedBadge"))}</span>`);
      }
      if (item.spiceLevel > 0) {
        badges.push(`<span class="badge badge-spicy">${"🌶".repeat(Math.min(item.spiceLevel, 3))}</span>`);
      }
      if (inCartQty > 0) {
        badges.push(`<span class="badge badge-incart num">${inCartQty} ${escapeHtml(t("dishCountLabel"))}</span>`);
      }
    }

    const priceAlt =
      item.hasSpecial && item.specialPrice
        ? `<span class="dish-price-alt num">/ ${escapeHtml(getSizeLabel(item, "special"))} ${Store.formatPrice(item.specialPrice, currency)}</span>`
        : "";

    const mediaHtml = item.image
      ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(name)}" loading="lazy">`
      : `<div class="dish-placeholder" aria-hidden="true">
           <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
             <path d="M4 12h16M6 12a6 6 0 0 0 12 0M9 7c0-1 .8-2 1.5-2S12 6 12 7M13 6c0-1 .8-2 1.5-2S16 5 16 6"/>
           </svg>
         </div>`;

    return `
      <article class="dish-card ${item.soldOut ? "sold-out" : ""}" data-item-id="${escapeHtml(item.id)}" tabindex="${item.soldOut ? "-1" : "0"}" role="button" aria-disabled="${item.soldOut ? "true" : "false"}">
        <div class="dish-info">
          ${badges.length ? `<div class="dish-badges">${badges.join("")}</div>` : ""}
          <h3 class="dish-name">${escapeHtml(name)}</h3>
          ${subName ? `<div class="dish-subname">${escapeHtml(subName)}</div>` : ""}
          ${desc ? `<p class="dish-desc">${escapeHtml(desc)}</p>` : ""}
          <div class="dish-bottom">
            <div class="dish-price-group">
              <span class="dish-price num">${Store.formatPrice(item.price, currency)}</span>
              ${priceAlt}
            </div>
            <button type="button" class="dish-add-btn" ${item.soldOut ? "disabled" : ""}>
              ${item.soldOut ? escapeHtml(t("soldOut")) : `+ ${escapeHtml(t("addBtn"))}`}
            </button>
          </div>
        </div>
        <div class="dish-media">${mediaHtml}</div>
      </article>
    `;
  }

  function renderMenu() {
    const container = $("menuContainer");
    const q = searchQuery.trim().toLowerCase();

    const filtered = data.items.filter((item) => {
      if (activeCategory === "recommended" && !item.recommended) return false;
      if (activeCategory !== "all" && activeCategory !== "recommended" && item.categoryId !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.nameTh} ${item.nameEn} ${item.descTh} ${item.descEn}`.toLowerCase();
      return haystack.includes(q);
    });

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" stroke-width="1.6"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <h3>${escapeHtml(t("noResultsTitle"))}</h3>
          <p>${escapeHtml(t("noResultsDesc"))}</p>
          <button type="button" class="btn btn-outline" id="resetFilterBtn">${escapeHtml(t("clearSearch"))}</button>
        </div>
      `;
      const resetBtn = $("resetFilterBtn");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          searchQuery = "";
          activeCategory = "all";
          $("searchInput").value = "";
          $("searchClearBtn").classList.add("hidden");
          renderCategoryTabs();
          renderMenu();
        });
      }
      return;
    }

    let html = "";
    if (activeCategory === "recommended") {
      html += `
        <section class="menu-section">
          <div class="section-header">
            <h2 class="section-title">★ ${escapeHtml(t("recommended"))}</h2>
            <span class="section-count num">${filtered.length} ${escapeHtml(t("itemsCount"))}</span>
          </div>
          <div class="menu-grid">${filtered.map(renderDishCard).join("")}</div>
        </section>
      `;
    } else {
      const catsToShow =
        activeCategory === "all"
          ? data.categories
          : data.categories.filter((c) => c.id === activeCategory);

      catsToShow.forEach((cat) => {
        const itemsInCat = filtered.filter((item) => item.categoryId === cat.id);
        if (itemsInCat.length === 0) return;
        html += `
          <section class="menu-section" id="cat-${escapeHtml(cat.id)}">
            <div class="section-header">
              <h2 class="section-title">${escapeHtml(getCatName(cat))}</h2>
              <span class="section-count num">${itemsInCat.length} ${escapeHtml(t("itemsCount"))}</span>
            </div>
            <div class="menu-grid">${itemsInCat.map(renderDishCard).join("")}</div>
          </section>
        `;
      });
    }

    container.innerHTML = html;
  }

  function renderFloatingCart() {
    const wrap = $("floatingCartWrap");
    const { qty, total } = getCartTotals();
    if (qty > 0) {
      wrap.classList.remove("hidden");
      $("floatingCartCount").textContent = qty;
      $("floatingCartTotal").textContent = Store.formatPrice(total, data.shop.currency);
    } else {
      wrap.classList.add("hidden");
    }
  }

  // ---------- Dish Customization Modal ----------
  function openDishModal(itemId) {
    const item = data.items.find((i) => i.id === itemId);
    if (!item || item.soldOut) return;

    currentDish = item;
    modalState = {
      size: "regular",
      spice: item.hasSpice ? (item.defaultSpice || "medium") : "",
      note: "",
      qty: 1
    };

    $("dishModalTitle").textContent = getDishName(item);
    $("dishModalSub").textContent = getDishSubName(item) || "";
    renderDishModalBody();
    updateDishModalPrice();
    $("dishModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeDishModal() {
    $("dishModal").classList.add("hidden");
    document.body.style.overflow = "";
    currentDish = null;
  }

  function renderDishModalBody() {
    const item = currentDish;
    const currency = data.shop.currency || "฿";
    const desc = getDishDesc(item);

    const quickNotes =
      item.categoryId === "drinks"
        ? (lang === "en" ? ["Less sweet", "No sugar", "Less ice", "No ice"] : ["หวานน้อย", "ไม่หวาน", "น้ำแข็งน้อย", "แยกน้ำแข็ง"])
        : (lang === "en" ? ["No cilantro", "No MSG", "Sauce on side", "No peanuts"] : ["ไม่ใส่ผักชี", "ไม่ใส่ผงชูรส", "แยกน้ำจิ้ม", "ไม่ใส่ถั่ว"]);

    let html = "";
    if (item.image) {
      html += `<img class="modal-hero-img" src="${escapeHtml(item.image)}" alt="${escapeHtml(getDishName(item))}">`;
    }
    if (desc) {
      html += `<p style="margin:0;color:var(--ink-secondary);font-size:14.5px;">${escapeHtml(desc)}</p>`;
    }

    if (item.hasSpecial && item.specialPrice) {
      html += `
        <div class="option-group">
          <span class="option-label">${escapeHtml(t("sizeLabel"))}</span>
          <div class="radio-grid">
            <button type="button" class="radio-card ${modalState.size === "regular" ? "selected" : ""}" data-size="regular">
              <span class="radio-card-title">${escapeHtml(getSizeLabel(item, "regular"))}</span>
              <span class="radio-card-price num">${Store.formatPrice(item.price, currency)}</span>
            </button>
            <button type="button" class="radio-card ${modalState.size === "special" ? "selected" : ""}" data-size="special">
              <span class="radio-card-title">${escapeHtml(getSizeLabel(item, "special"))}</span>
              <span class="radio-card-price num">${Store.formatPrice(item.specialPrice, currency)}</span>
            </button>
          </div>
        </div>
      `;
    }

    if (item.hasSpice) {
      const levels = ["none", "mild", "medium", "hot"];
      html += `
        <div class="option-group">
          <span class="option-label">${escapeHtml(t("spiceLabel"))}</span>
          <div class="spice-pills">
            ${levels
              .map(
                (lv) =>
                  `<button type="button" class="spice-pill ${modalState.spice === lv ? "selected" : ""}" data-spice="${lv}">${escapeHtml(getSpiceText(lv))}</button>`
              )
              .join("")}
          </div>
        </div>
      `;
    }

    html += `
      <div class="option-group">
        <label class="option-label" for="dishNoteInput">${escapeHtml(t("noteLabel"))}</label>
        <input type="text" id="dishNoteInput" class="text-input" value="${escapeHtml(modalState.note)}" placeholder="${escapeHtml(t("notePlaceholder"))}">
        <div class="quick-notes">
          ${quickNotes
            .map((qn) => `<button type="button" class="quick-note-chip" data-quick-note="${escapeHtml(qn)}">+ ${escapeHtml(qn)}</button>`)
            .join("")}
        </div>
      </div>
    `;

    $("dishModalBody").innerHTML = html;
    $("modalQtyVal").textContent = modalState.qty;
    $("modalAddBtnText").textContent = t("addToOrder");
  }

  function updateDishModalPrice() {
    if (!currentDish) return;
    const unit = getUnitPrice(currentDish, modalState.size);
    const subtotal = unit * modalState.qty;
    $("modalQtyVal").textContent = modalState.qty;
    $("modalAddBtnPrice").textContent = Store.formatPrice(subtotal, data.shop.currency);
  }

  function addItemToCart(item, opts) {
    const size = (opts && opts.size) || "regular";
    const spice = opts && opts.spice !== undefined ? opts.spice : (item.hasSpice ? (item.defaultSpice || "medium") : "");
    const note = ((opts && opts.note) || "").trim();
    const qty = (opts && opts.qty) || 1;
    const unitPrice = getUnitPrice(item, size);
    const signature = `${item.id}|${size}|${spice}|${note}`;

    const existing = cart.find((c) => c.signature === signature);
    if (existing) {
      existing.qty += qty;
    } else {
      cart.push({
        signature,
        itemId: item.id,
        nameTh: item.nameTh,
        nameEn: item.nameEn,
        size,
        sizeLabelTh: getSizeLabel(item, size, "th"),
        sizeLabelEn: getSizeLabel(item, size, "en"),
        spice,
        note,
        unitPrice,
        qty
      });
    }
    Store.saveCart(cart);
  }

  function commitModalToCart() {
    if (!currentDish) return;
    const noteEl = $("dishNoteInput");
    const note = noteEl ? noteEl.value.trim() : "";
    addItemToCart(currentDish, {
      size: modalState.size,
      spice: modalState.spice,
      note,
      qty: modalState.qty
    });
    closeDishModal();
    renderMenu();
    renderFloatingCart();
    showToast(t("addedToast"));
  }

  // ---------- Dish Suggester Modal ("คิดเมนูไม่ออก") ----------
  function pickRandom(arr, count) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, count);
  }

  function rollSuggestions() {
    const available = data.items.filter((i) => !i.soldOut);
    if (suggestMode === "solo") {
      const mains = available.filter((i) => i.categoryId === "singles" && i.id !== "jasmine-rice");
      const drinks = available.filter((i) => i.categoryId === "drinks" && i.id !== "drinking-water");
      suggestedItems = [...pickRandom(mains.length ? mains : available, 1), ...pickRandom(drinks, 1)];
    } else if (suggestMode === "group") {
      const soups = available.filter((i) => i.categoryId === "soups");
      const stir = available.filter((i) => i.categoryId === "stirfry");
      const salads = available.filter((i) => i.categoryId === "salads");
      suggestedItems = [
        ...pickRandom(soups, 1),
        ...pickRandom(stir, 1),
        ...pickRandom(salads, 1)
      ];
      if (suggestedItems.length < 3) {
        suggestedItems = pickRandom(available, 3);
      }
    } else {
      const rec = available.filter((i) => i.recommended);
      suggestedItems = pickRandom(rec.length ? rec : available, 1);
    }
    renderSuggestModalBody();
  }

  function renderSuggestModalBody() {
    const currency = data.shop.currency || "฿";
    const total = suggestedItems.reduce((s, i) => s + Number(i.price || 0), 0);

    let html = `
      <div class="suggest-mode-row">
        <button type="button" class="suggest-mode-btn ${suggestMode === "solo" ? "active" : ""}" data-smode="solo">${escapeHtml(t("suggestSolo"))}</button>
        <button type="button" class="suggest-mode-btn ${suggestMode === "group" ? "active" : ""}" data-smode="group">${escapeHtml(t("suggestGroup"))}</button>
        <button type="button" class="suggest-mode-btn ${suggestMode === "single" ? "active" : ""}" data-smode="single">${escapeHtml(t("suggestSingle"))}</button>
      </div>
    `;

    html += suggestedItems
      .map((item) => {
        const imgHtml = item.image
          ? `<img class="suggest-pick-img" src="${escapeHtml(item.image)}" alt="">`
          : `<div class="suggest-pick-img" style="display:flex;align-items:center;justify-content:center;color:var(--accent);">★</div>`;
        return `
          <div class="suggest-pick-card">
            ${imgHtml}
            <div style="flex:1;min-width:0;">
              <strong style="font-size:15px;">${escapeHtml(getDishName(item))}</strong>
              <div style="font-size:12.5px;color:var(--ink-secondary);">${escapeHtml(getDishDesc(item))}</div>
              <div class="num" style="font-size:14px;font-weight:700;color:var(--accent);margin-top:3px;">${Store.formatPrice(item.price, currency)}</div>
            </div>
            <button type="button" class="btn btn-sm btn-outline" data-suggest-pick="${escapeHtml(item.id)}">+ ${escapeHtml(t("addBtn"))}</button>
          </div>
        `;
      })
      .join("");

    html += `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 4px 0;font-size:14px;">
        <span style="color:var(--ink-secondary);">${escapeHtml(t("totalLabel"))}</span>
        <strong class="num" style="font-size:18px;color:var(--accent);">${Store.formatPrice(total, currency)}</strong>
      </div>
    `;

    $("suggestModalBody").innerHTML = html;
  }

  function openSuggestModal() {
    rollSuggestions();
    $("suggestModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeSuggestModal() {
    $("suggestModal").classList.add("hidden");
    document.body.style.overflow = "";
  }

  // ---------- Cart / Checkout Modal ----------
  function openCartModal() {
    renderCartModal();
    $("cartModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeCartModal() {
    $("cartModal").classList.add("hidden");
    document.body.style.overflow = "";
  }

  function renderCartModal() {
    const body = $("cartModalBody");
    const footer = $("cartModalFooter");
    const clearBtn = $("clearCartBtn");
    const currency = data.shop.currency || "฿";

    if (cart.length === 0) {
      footer.classList.add("hidden");
      clearBtn.classList.add("hidden");
      body.innerHTML = `
        <div class="empty-state" style="border:none;padding:36px 12px;">
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" stroke-width="1.5"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          <h3>${escapeHtml(t("emptyOrderTitle"))}</h3>
          <p>${escapeHtml(t("emptyOrderDesc"))}</p>
        </div>
      `;
      return;
    }

    footer.classList.remove("hidden");
    clearBtn.classList.remove("hidden");
    const { total } = getCartTotals();
    $("cartTotalPrice").textContent = Store.formatPrice(total, currency);

    const pickupPresets =
      lang === "en"
        ? ["ASAP (~15–20 min)", "In 30 mins", "11:30", "12:00", "12:30", "13:00", "17:30", "18:00"]
        : ["รับทันที (~15-20 นาที)", "อีก 30 นาที", "11:30 น.", "12:00 น.", "12:30 น.", "13:00 น.", "17:30 น.", "18:00 น."];

    let html = "";
    if (!isScanLocked) {
      html += `
        <div class="segmented" role="tablist">
          <button type="button" class="segmented-btn ${orderType === "dinein" ? "active" : ""}" data-order-type="dinein">
            🍽 ${escapeHtml(t("dineInTab"))}
          </button>
          <button type="button" class="segmented-btn ${orderType === "takeaway" ? "active" : ""}" data-order-type="takeaway">
            🛍 ${escapeHtml(t("takeawayTab"))}
          </button>
        </div>
      `;
    }

    if (orderType === "dinein") {
      if (isTableLocked) {
        const lockedLabel = lang === "en" ? "Locked to QR" : "ล็อกตาม QR ที่สแกน";
        html += `
          <div class="table-input-box locked-scan-box">
            <span style="font-family:var(--font-display);font-weight:700;font-size:15.5px;color:var(--accent);">
              🍽 ${escapeHtml(t("dineInTab"))} • ${escapeHtml(t("tableLabel"))} ${escapeHtml(tableNo)}
            </span>
            <span class="badge badge-rec">${escapeHtml(lockedLabel)}</span>
          </div>
        `;
      } else {
        html += `
          <div class="table-input-box">
            <label for="cartTableInput">${escapeHtml(t("tablePrompt"))}</label>
            <input type="text" id="cartTableInput" class="text-input" value="${escapeHtml(tableNo)}" placeholder="${escapeHtml(t("tableSelectPlaceholder"))}">
          </div>
        `;
      }
    } else {
      const lockedTkHeader = isTakeawayLocked
        ? `<div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:6px;border-bottom:1px solid var(--border);margin-bottom:2px;">
             <strong style="font-size:14.5px;color:var(--ink);">🛍 ${escapeHtml(t("takeawayTab"))}</strong>
             <span class="badge badge-rec">${lang === "en" ? "Locked to QR" : "ล็อกตาม QR ที่สแกน"}</span>
           </div>`
        : "";
      html += `
        <div class="takeaway-box">
          ${lockedTkHeader}
          <div class="form-grid cols-2" style="gap:10px;">
            <div class="field">
              <label for="tkNameInput">${escapeHtml(t("takeawayNameLabel"))}</label>
              <input type="text" id="tkNameInput" class="text-input" value="${escapeHtml(takeawayInfo.name)}" placeholder="${escapeHtml(t("takeawayNamePh"))}">
            </div>
            <div class="field">
              <label for="tkPhoneInput">${escapeHtml(t("takeawayPhoneLabel"))}</label>
              <input type="tel" id="tkPhoneInput" class="text-input" value="${escapeHtml(takeawayInfo.phone)}" placeholder="${escapeHtml(t("takeawayPhonePh"))}">
            </div>
          </div>
          <div class="field">
            <label>${escapeHtml(t("pickupTimeLabel"))}</label>
            <div class="pickup-chips">
              ${pickupPresets
                .map(
                  (preset) =>
                    `<button type="button" class="pickup-chip ${!takeawayInfo.customTime && takeawayInfo.pickupTime === preset ? "active" : ""}" data-pickup-preset="${escapeHtml(preset)}">${escapeHtml(preset)}</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="pickup-custom-row">
            <label for="tkCustomTime" style="margin:0;white-space:nowrap;">${escapeHtml(t("pickupCustomLabel"))}</label>
            <input type="time" id="tkCustomTime" class="text-input" style="max-width:140px;padding:6px 10px;" value="${escapeHtml(takeawayInfo.customTime || "")}">
          </div>
        </div>
      `;
    }

    html += cart
      .map((entry, idx) => {
        const title = lang === "en" ? (entry.nameEn || entry.nameTh) : entry.nameTh;
        const metaParts = [];
        if (entry.size === "special") {
          metaParts.push(lang === "en" ? entry.sizeLabelEn : entry.sizeLabelTh);
        }
        if (entry.spice) {
          metaParts.push(getSpiceText(entry.spice));
        }
        return `
          <div class="cart-item">
            <div style="min-width:0;flex:1;">
              <h4 class="cart-item-title">${escapeHtml(title)}</h4>
              ${metaParts.length ? `<div class="cart-item-meta">${escapeHtml(metaParts.join(" • "))}</div>` : ""}
              ${entry.note ? `<div class="cart-item-note">“${escapeHtml(entry.note)}”</div>` : ""}
            </div>
            <div class="cart-item-right">
              <strong class="num" style="color:var(--accent);">${Store.formatPrice(entry.unitPrice * entry.qty, currency)}</strong>
              <div class="stepper" style="transform:scale(0.9);transform-origin:right;">
                <button type="button" data-cart-dec="${idx}" aria-label="ลด">−</button>
                <span class="num">${entry.qty}</span>
                <button type="button" data-cart-inc="${idx}" aria-label="เพิ่ม">+</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    body.innerHTML = html;

    const tblInput = $("cartTableInput");
    if (tblInput) {
      tblInput.addEventListener("input", (e) => {
        tableNo = e.target.value.trim();
        Store.saveTable(tableNo);
        renderHeader();
      });
    }

    const tkName = $("tkNameInput");
    if (tkName) {
      tkName.addEventListener("input", (e) => {
        takeawayInfo.name = e.target.value;
        saveTakeawayInfo();
      });
    }
    const tkPhone = $("tkPhoneInput");
    if (tkPhone) {
      tkPhone.addEventListener("input", (e) => {
        takeawayInfo.phone = e.target.value;
        saveTakeawayInfo();
      });
    }
    const tkCustom = $("tkCustomTime");
    if (tkCustom) {
      tkCustom.addEventListener("change", (e) => {
        takeawayInfo.customTime = e.target.value;
        if (e.target.value) {
          takeawayInfo.pickupTime = `รับเวลา ${e.target.value} น.`;
        }
        saveTakeawayInfo();
        renderCartModal();
      });
    }
  }

  function updateCartQty(idx, delta) {
    if (!cart[idx]) return;
    cart[idx].qty += delta;
    if (cart[idx].qty <= 0) {
      cart.splice(idx, 1);
    }
    Store.saveCart(cart);
    renderCartModal();
    renderFloatingCart();
    renderMenu();
  }

  // ---------- Submit Live Order Directly to Shop Server (No Login!) ----------
  async function submitLiveOrder() {
    if (cart.length === 0) return;

    if (data.shop.isOpen === false) {
      showToast(lang === "en" ? (data.shop.closedMessageEn || "Shop is currently closed") : (data.shop.closedMessageTh || "ขณะนี้ร้านปิดรับออเดอร์ชั่วคราว"));
      return;
    }

    if (isTableLocked) {
      orderType = "dinein";
      tableNo = rawUrlTable;
    } else if (isTakeawayLocked) {
      orderType = "takeaway";
    }

    if (orderType === "dinein" && !tableNo.trim()) {
      showToast(t("errNeedTable"));
      const inp = $("cartTableInput");
      if (inp) inp.focus();
      return;
    }

    if (orderType === "takeaway" && !takeawayInfo.name.trim()) {
      showToast(t("errNeedName"));
      const inp = $("tkNameInput");
      if (inp) inp.focus();
      return;
    }

    if (!Api.isServerMode()) {
      showToast(t("errServerOffline"));
      openStaffOverlay();
      return;
    }

    const btn = $("submitOrderBtn");
    const btnText = $("submitOrderBtnText");
    btn.disabled = true;
    btnText.textContent = t("submittingBtn");

    try {
      const pickupText = takeawayInfo.customTime
        ? `รับเวลา ${takeawayInfo.customTime} น.`
        : (takeawayInfo.pickupTime || "รับทันที (~15-20 นาที)");

      const res = await Api.createOrder({
        orderType,
        tableNo: orderType === "dinein" ? tableNo.trim() : "",
        customerName: orderType === "takeaway" ? takeawayInfo.name.trim() : "",
        customerPhone: orderType === "takeaway" ? takeawayInfo.phone.trim() : "",
        pickupTime: orderType === "takeaway" ? pickupText : "",
        items: cart
      });

      const created = res.order;
      trackedOrderIds.unshift(created.id);
      trackedOrderIds = [...new Set(trackedOrderIds)].slice(0, 5);
      saveTrackedOrderIds();

      cart = [];
      Store.saveCart(cart);
      closeCartModal();
      renderFloatingCart();
      renderMenu();
      showToast(t("orderSentToast"));

      await refreshTrackedOrders();
      openTrackerModal();
    } catch (err) {
      showToast(err.message || t("errServerOffline"));
    } finally {
      btn.disabled = false;
      btnText.textContent = t("submitOrderBtn");
    }
  }

  // ---------- Live Order Status Tracker ----------
  async function refreshTrackedOrders() {
    if (!Api.isServerMode() || trackedOrderIds.length === 0) {
      trackedOrders = [];
      renderTrackerBanner();
      return;
    }
    const results = [];
    for (const id of trackedOrderIds) {
      try {
        const ord = await Api.fetchOrderById(id);
        if (ord && ord.id) results.push(ord);
      } catch (e) {
        // order might have been cleared
      }
    }
    trackedOrders = results;
    renderTrackerBanner();
    if (!$("trackerModal").classList.contains("hidden")) {
      renderTrackerModal();
    }
  }

  function getOrderStatusText(ord) {
    if (ord.status === "pending") return t("statusPending");
    if (ord.status === "confirmed") return t("statusConfirmed");
    if (ord.status === "cooking") return t("statusCooking");
    if (ord.status === "ready") {
      return ord.orderType === "takeaway" ? t("statusReadyTakeaway") : t("statusReadyDinein");
    }
    if (ord.status === "completed") return t("statusCompleted");
    if (ord.status === "cancelled") return t("statusCancelled");
    return ord.status;
  }

  function renderTrackerBanner() {
    const banner = $("activeOrderBanner");
    const active = trackedOrders.find((o) => o.status !== "completed" && o.status !== "cancelled") || trackedOrders[0];
    if (!active) {
      banner.classList.add("hidden");
      return;
    }
    banner.classList.remove("hidden");
    const placeText =
      active.orderType === "takeaway"
        ? `กลับบ้าน (${active.pickupTime})`
        : `${t("tableLabel")} ${active.tableNo}`;
    $("trackerBannerTitle").textContent = `ออเดอร์ ${active.orderNumber} • ${placeText}`;
    $("trackerBannerSub").textContent = getOrderStatusText(active);
    $("trackerBannerAction").textContent = t("orderStatusBtn");

    const dot = $("trackerBannerDot");
    dot.className = "tracker-dot";
    if (active.status === "pending") dot.classList.add("pending");
    else if (active.status === "ready") dot.classList.add("ready");
  }

  function openTrackerModal() {
    renderTrackerModal();
    $("trackerModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeTrackerModal() {
    $("trackerModal").classList.add("hidden");
    document.body.style.overflow = "";
  }

  function renderTrackerModal() {
    const body = $("trackerModalBody");
    const currency = data.shop.currency || "฿";
    if (trackedOrders.length === 0) {
      body.innerHTML = `<div class="empty-state" style="border:none;"><h3>ยังไม่มีออเดอร์ล่าสุด</h3></div>`;
      return;
    }

    const stepOrder = ["pending", "confirmed", "cooking", "ready"];

    body.innerHTML = trackedOrders
      .map((ord) => {
        const curIdx = stepOrder.indexOf(ord.status === "completed" ? "ready" : ord.status);
        const headerBadge =
          ord.orderType === "takeaway"
            ? `<span class="badge badge-takeaway">🛍 กลับบ้าน • ${escapeHtml(ord.pickupTime)}</span>`
            : `<span class="badge badge-dinein">🍽 โต๊ะ ${escapeHtml(ord.tableNo)}</span>`;

        const stepsHtml =
          ord.status === "cancelled"
            ? `<div style="padding:10px;border-radius:10px;background:var(--danger-soft);color:var(--danger);font-size:13.5px;margin:10px 0;">${escapeHtml(t("statusCancelled"))}</div>`
            : `
              <div class="tracker-steps">
                ${[
                  { k: "pending", th: "รอยืนยัน", en: "Pending" },
                  { k: "confirmed", th: "รับแล้ว", en: "Confirmed" },
                  { k: "cooking", th: "กำลังทำ", en: "Cooking" },
                  { k: "ready", th: "เสร็จแล้ว", en: "Ready" }
                ]
                  .map((st, idx) => {
                    let cls = "tracker-step";
                    if (ord.status === "completed" || idx < curIdx) cls += " done";
                    else if (idx === curIdx) cls += " current";
                    return `<div class="${cls}">${lang === "en" ? st.en : st.th}</div>`;
                  })
                  .join("")}
              </div>
            `;

        const itemsHtml = ord.items
          .map((it) => {
            const ksLabel =
              it.kitchenStatus === "done"
                ? `<span class="status-pill ready">เสร็จแล้ว ✓</span>`
                : it.kitchenStatus === "cooking"
                ? `<span class="status-pill cooking">กำลังทำ</span>`
                : `<span class="status-pill pending">รอคิว</span>`;
            return `
              <div class="order-line">
                <div>
                  <strong>${escapeHtml(lang === "en" ? (it.nameEn || it.nameTh) : it.nameTh)} × ${it.qty}</strong>
                  ${it.note ? `<div style="font-size:12px;color:var(--warn);">“${escapeHtml(it.note)}”</div>` : ""}
                </div>
                <div>${ksLabel}</div>
              </div>
            `;
          })
          .join("");

        return `
          <div class="panel-card" style="padding:14px;margin-bottom:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div>
                <strong style="font-size:18px;" class="num">ออเดอร์ ${escapeHtml(ord.orderNumber)}</strong>
                <span style="font-size:12px;color:var(--ink-muted);margin-left:6px;">${Api.formatTime(ord.createdAt)}</span>
              </div>
              ${headerBadge}
            </div>
            <div style="margin-top:6px;font-size:14px;font-weight:600;color:var(--accent);">${escapeHtml(getOrderStatusText(ord))}</div>
            ${stepsHtml}
            <div>${itemsHtml}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid var(--border);margin-top:6px;font-weight:600;">
              <span>${escapeHtml(t("totalLabel"))} ${
                ord.paymentStatus === "paid"
                  ? `<span class="pay-badge paid" style="margin-left:6px;">${lang === "en" ? "Paid ✓" : "ชำระเงินแล้ว ✓"}</span>`
                  : ord.paymentStatus === "partial"
                  ? `<span class="pay-badge partial" style="margin-left:6px;">${lang === "en" ? "Partially Paid" : "ชำระแล้วบางส่วน"}</span>`
                  : ""
              }</span>
              <span class="num" style="color:var(--accent);">${Store.formatPrice(ord.totalAmount, currency)}</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ---------- Plain Text / LINE / Staff Fullscreen Fallback ----------
  function buildOrderPlainText() {
    const shop = data.shop;
    const currency = shop.currency || "฿";
    const { total } = getCartTotals();
    const lines = [];

    lines.push(`🍽️ รายการสั่งอาหาร — ${shop.nameTh}`);
    if (orderType === "takeaway") {
      lines.push(`🛍 สั่งกลับบ้าน: ${takeawayInfo.name || "-"} ${takeawayInfo.phone ? `(${takeawayInfo.phone})` : ""}`);
      lines.push(`⏰ เวลารับ: ${takeawayInfo.customTime ? `รับเวลา ${takeawayInfo.customTime} น.` : takeawayInfo.pickupTime}`);
    } else if (tableNo) {
      lines.push(`📍 โต๊ะ: ${tableNo}`);
    }
    lines.push("--------------------");

    cart.forEach((entry, i) => {
      const opts = [];
      if (entry.size === "special" && entry.sizeLabelTh) opts.push(entry.sizeLabelTh);
      if (entry.spice) opts.push(getSpiceText(entry.spice, "th"));
      const optStr = opts.length ? ` (${opts.join(", ")})` : "";
      lines.push(`${i + 1}. ${entry.nameTh}${optStr} x${entry.qty} — ${Store.formatPrice(entry.unitPrice * entry.qty, currency)}`);
      if (entry.note) lines.push(`   ↳ หมายเหตุ: ${entry.note}`);
    });

    lines.push("--------------------");
    lines.push(`ยอดรวมโดยประมาณ: ${Store.formatPrice(total, currency)}`);
    return lines.join("\n");
  }

  async function copyOrderText() {
    const text = buildOrderPlainText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      showToast(t("copiedToast"));
    } catch (e) {
      showToast(t("copiedToast"));
    }
  }

  function sendViaLine() {
    const text = buildOrderPlainText();
    const encoded = encodeURIComponent(text);
    const lineId = (data.shop.lineId || "").trim();
    copyOrderText();
    if (lineId && lineId.startsWith("@")) {
      window.open(`https://line.me/R/oaMessage/${encodeURIComponent(lineId)}/?${encoded}`, "_blank", "noopener");
    } else {
      window.open(`https://line.me/R/share?text=${encoded}`, "_blank", "noopener");
    }
  }

  function openStaffOverlay() {
    const currency = data.shop.currency || "฿";
    const { total } = getCartTotals();
    const badge = $("staffTableBadge");

    if (orderType === "takeaway") {
      badge.classList.remove("hidden");
      badge.textContent = `กลับบ้าน • ${takeawayInfo.customTime ? takeawayInfo.customTime + " น." : takeawayInfo.pickupTime}`;
    } else if (tableNo) {
      badge.classList.remove("hidden");
      badge.textContent = `โต๊ะ ${tableNo}`;
    } else {
      badge.classList.add("hidden");
    }

    $("staffTotalPrice").textContent = Store.formatPrice(total, currency);
    $("staffTicketBody").innerHTML = cart
      .map((entry) => {
        const opts = [];
        if (entry.size === "special" && entry.sizeLabelTh) opts.push(entry.sizeLabelTh);
        if (entry.spice) opts.push(getSpiceText(entry.spice, "th"));
        return `
          <div class="staff-ticket-row">
            <div style="display:flex;gap:14px;align-items:flex-start;">
              <span class="staff-ticket-qty num">${entry.qty}</span>
              <div>
                <div class="staff-ticket-name">${escapeHtml(entry.nameTh)}</div>
                ${entry.nameEn ? `<div style="font-size:13px;color:var(--ink-muted);">${escapeHtml(entry.nameEn)}</div>` : ""}
                ${opts.length ? `<div class="staff-ticket-sub">${escapeHtml(opts.join(" • "))}</div>` : ""}
                ${entry.note ? `<div class="staff-ticket-note">หมายเหตุ: ${escapeHtml(entry.note)}</div>` : ""}
              </div>
            </div>
            <strong class="num" style="font-size:18px;color:var(--accent);white-space:nowrap;">${Store.formatPrice(entry.unitPrice * entry.qty, currency)}</strong>
          </div>
        `;
      })
      .join("");

    $("staffOverlay").classList.remove("hidden");
  }

  function closeStaffOverlay() {
    $("staffOverlay").classList.add("hidden");
  }

  // ---------- Event Bindings ----------
  function bindEvents() {
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        lang = btn.dataset.lang;
        Store.saveLang(lang);
        renderHeader();
        renderCategoryTabs();
        renderMenu();
        renderFloatingCart();
        renderTrackerBanner();
      });
    });

    const searchInput = $("searchInput");
    const searchClear = $("searchClearBtn");
    searchInput.addEventListener("input", (e) => {
      searchQuery = e.target.value;
      searchClear.classList.toggle("hidden", !searchQuery);
      renderMenu();
    });
    searchClear.addEventListener("click", () => {
      searchQuery = "";
      searchInput.value = "";
      searchClear.classList.add("hidden");
      renderMenu();
    });

    $("categoryTabs").addEventListener("click", (e) => {
      const btn = e.target.closest(".cat-chip");
      if (!btn) return;
      activeCategory = btn.dataset.cat;
      renderCategoryTabs();
      renderMenu();
    });

    $("menuContainer").addEventListener("click", (e) => {
      const card = e.target.closest(".dish-card");
      if (!card || card.classList.contains("sold-out")) return;
      openDishModal(card.dataset.itemId);
    });

    // Dish Modal
    $("closeDishModal").addEventListener("click", closeDishModal);
    $("dishModal").addEventListener("click", (e) => {
      if (e.target === $("dishModal")) closeDishModal();
    });
    $("dishModalBody").addEventListener("click", (e) => {
      const sizeBtn = e.target.closest("[data-size]");
      if (sizeBtn) {
        modalState.size = sizeBtn.dataset.size;
        const noteEl = $("dishNoteInput");
        if (noteEl) modalState.note = noteEl.value;
        renderDishModalBody();
        updateDishModalPrice();
        return;
      }
      const spiceBtn = e.target.closest("[data-spice]");
      if (spiceBtn) {
        modalState.spice = spiceBtn.dataset.spice;
        const noteEl = $("dishNoteInput");
        if (noteEl) modalState.note = noteEl.value;
        renderDishModalBody();
        return;
      }
      const quickNoteBtn = e.target.closest("[data-quick-note]");
      if (quickNoteBtn) {
        const input = $("dishNoteInput");
        const val = quickNoteBtn.dataset.quickNote;
        if (input) {
          const current = input.value.trim();
          input.value = !current ? val : (current.includes(val) ? current : `${current}, ${val}`);
          modalState.note = input.value;
        }
      }
    });
    $("modalQtyMinus").addEventListener("click", () => {
      if (modalState.qty > 1) {
        modalState.qty -= 1;
        updateDishModalPrice();
      }
    });
    $("modalQtyPlus").addEventListener("click", () => {
      if (modalState.qty < 50) {
        modalState.qty += 1;
        updateDishModalPrice();
      }
    });
    $("modalAddBtn").addEventListener("click", commitModalToCart);

    // Cart Modal
    $("openCartBtn").addEventListener("click", openCartModal);
    $("closeCartModal").addEventListener("click", closeCartModal);
    $("cartModal").addEventListener("click", (e) => {
      if (e.target === $("cartModal")) closeCartModal();
    });
    $("cartModalBody").addEventListener("click", (e) => {
      const modeBtn = e.target.closest("[data-order-type]");
      if (modeBtn) {
        if (isScanLocked) return;
        orderType = modeBtn.dataset.orderType;
        renderHeader();
        renderCartModal();
        return;
      }
      const presetBtn = e.target.closest("[data-pickup-preset]");
      if (presetBtn) {
        takeawayInfo.pickupTime = presetBtn.dataset.pickupPreset;
        takeawayInfo.customTime = "";
        saveTakeawayInfo();
        renderCartModal();
        return;
      }
      const inc = e.target.closest("[data-cart-inc]");
      if (inc) updateCartQty(Number(inc.dataset.cartInc), 1);
      const dec = e.target.closest("[data-cart-dec]");
      if (dec) updateCartQty(Number(dec.dataset.cartDec), -1);
    });
    $("clearCartBtn").addEventListener("click", () => {
      cart = [];
      Store.saveCart(cart);
      renderCartModal();
      renderFloatingCart();
      renderMenu();
    });

    $("submitOrderBtn").addEventListener("click", submitLiveOrder);
    $("showStaffBtn").addEventListener("click", openStaffOverlay);
    $("closeStaffOverlay").addEventListener("click", closeStaffOverlay);
    $("copyOrderBtn").addEventListener("click", copyOrderText);
    $("sendLineBtn").addEventListener("click", sendViaLine);

    // Tracker Modal
    $("activeOrderBanner").addEventListener("click", () => {
      refreshTrackedOrders();
      openTrackerModal();
    });
    $("closeTrackerModal").addEventListener("click", closeTrackerModal);
    $("trackerOrderMoreBtn").addEventListener("click", closeTrackerModal);
    $("trackerModal").addEventListener("click", (e) => {
      if (e.target === $("trackerModal")) closeTrackerModal();
    });

    // Dish Suggester Modal
    $("openSuggestBtn").addEventListener("click", openSuggestModal);
    $("closeSuggestModal").addEventListener("click", closeSuggestModal);
    $("suggestModal").addEventListener("click", (e) => {
      if (e.target === $("suggestModal")) closeSuggestModal();
    });
    $("suggestRerollBtn").addEventListener("click", rollSuggestions);
    $("suggestAddAllBtn").addEventListener("click", () => {
      suggestedItems.forEach((item) => addItemToCart(item, { qty: 1 }));
      closeSuggestModal();
      renderMenu();
      renderFloatingCart();
      showToast(t("addedToast"));
    });
    $("suggestModalBody").addEventListener("click", (e) => {
      const mBtn = e.target.closest("[data-smode]");
      if (mBtn) {
        suggestMode = mBtn.dataset.smode;
        rollSuggestions();
        return;
      }
      const pickBtn = e.target.closest("[data-suggest-pick]");
      if (pickBtn) {
        const item = data.items.find((i) => i.id === pickBtn.dataset.suggestPick);
        if (item) {
          addItemToCart(item, { qty: 1 });
          renderMenu();
          renderFloatingCart();
          showToast(`เพิ่ม "${getDishName(item)}" แล้ว`);
        }
      }
    });

    // Table Quick Modal (disabled when table/mode is locked by scanned QR)
    $("headerTableBtn").addEventListener("click", () => {
      if (isScanLocked) return;
      $("tableModalInput").value = tableNo;
      $("tableModal").classList.remove("hidden");
      setTimeout(() => $("tableModalInput").focus(), 60);
    });
    $("closeTableModal").addEventListener("click", () => $("tableModal").classList.add("hidden"));
    $("tableModal").addEventListener("click", (e) => {
      if (e.target === $("tableModal")) $("tableModal").classList.add("hidden");
    });
    $("saveTableModalBtn").addEventListener("click", () => {
      if (isScanLocked) return;
      tableNo = $("tableModalInput").value.trim();
      orderType = "dinein";
      Store.saveTable(tableNo);
      $("tableModal").classList.add("hidden");
      renderHeader();
    });
    $("tableModalInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") $("saveTableModalBtn").click();
    });
  }

  // ---------- Live Sync with Shop Server ----------
  async function initLiveSync() {
    const liveMenu = await Api.fetchLiveMenu();
    if (liveMenu && liveMenu.shop && Array.isArray(liveMenu.items)) {
      data = liveMenu;
      Store.saveData(data);
      renderHeader();
      renderCategoryTabs();
      renderMenu();
    }

    await refreshTrackedOrders();

    Api.subscribeEvents({
      menu_updated: async () => {
        const updated = await Api.fetchLiveMenu();
        if (updated) {
          data = updated;
          Store.saveData(data);
          renderHeader();
          renderCategoryTabs();
          renderMenu();
        }
      },
      order_updated: () => refreshTrackedOrders(),
      kitchen_updated: () => refreshTrackedOrders(),
      billing_updated: () => refreshTrackedOrders()
    });
  }

  // ---------- Init ----------
  renderHeader();
  renderCategoryTabs();
  renderMenu();
  renderFloatingCart();
  bindEvents();
  initLiveSync();

  // If scanned the "Can't decide / Browse" QR (?mode=browse or ?suggest=1)
  if (urlMode === "browse" || urlParams.get("suggest") === "1") {
    activeCategory = "recommended";
    renderCategoryTabs();
    renderMenu();
    setTimeout(openSuggestModal, 250);
  }
})();
