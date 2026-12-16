// แอปพลิเคชันหน้าจัดการเมนูสำหรับทางร้าน — ครัวคุณดาว
(function () {
  const Store = window.KruaStore;
  const Api = window.KruaApi;
  const $ = (id) => document.getElementById(id);

  let data = Store.loadData();
  let currentTab = "items";
  let searchText = "";
  let filterCat = "all";
  let toastTimer = null;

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
    toastTimer = setTimeout(() => el.classList.remove("show"), 2500);
  }

  function persist() {
    Store.saveData(data);
    updateCounts();
    if (Api && Api.isServerMode()) {
      Api.saveLiveMenu(data).catch((e) => console.warn("Server menu sync failed:", e));
    }
  }

  function updateCounts() {
    $("countItems").textContent = data.items.length;
    $("countCats").textContent = data.categories.length;
  }

  // ---------- PIN Auth ----------
  function checkPinSession() {
    try {
      if (sessionStorage.getItem("krua_admin_unlocked") === "1") {
        unlockAdmin();
        return;
      }
    } catch (e) {
      // ignore
    }
    $("pinInput").focus();
  }

  async function unlockAdmin() {
    if (Api && Api.isServerMode()) {
      const live = await Api.fetchLiveMenu();
      if (live && live.shop && Array.isArray(live.items)) {
        data = live;
        Store.saveData(data);
      }
    }
    $("pinScreen").classList.add("hidden");
    $("adminMain").classList.remove("hidden");
    updateCounts();
    populateCatSelects();
    renderItemsList();
    renderCatsList();
    populateSettingsForm();
  }

  $("pinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const entered = $("pinInput").value.trim();
    const expected = (data.shop.adminPin || "1234").trim();
    if (entered === expected) {
      try {
        sessionStorage.setItem("krua_admin_unlocked", "1");
      } catch (err) {
        // ignore
      }
      $("pinError").textContent = "";
      unlockAdmin();
    } else {
      $("pinError").textContent = "รหัส PIN ไม่ถูกต้อง ลองใหม่อีกครั้ง";
      $("pinInput").select();
    }
  });

  // ---------- Tabs ----------
  document.querySelectorAll(".admin-tabs .cat-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentTab = btn.dataset.tab;
      document.querySelectorAll(".admin-tabs .cat-chip").forEach((b) => b.classList.toggle("active", b === btn));
      $("tabItems").classList.toggle("hidden", currentTab !== "items");
      $("tabCategories").classList.toggle("hidden", currentTab !== "categories");
      $("tabSettings").classList.toggle("hidden", currentTab !== "settings");
    });
  });

  // ---------- Category Selects ----------
  function populateCatSelects() {
    const filterSelect = $("adminCatFilter");
    filterSelect.innerHTML =
      `<option value="all">ทุกหมวดหมู่</option>` +
      data.categories
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.nameTh)}</option>`)
        .join("");
    filterSelect.value = filterCat;

    const dishCat = $("dishCat");
    dishCat.innerHTML = data.categories
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.nameTh)} (${escapeHtml(c.nameEn || "-")})</option>`)
      .join("");
  }

  // ---------- Render Items List ----------
  function renderItemsList() {
    const q = searchText.trim().toLowerCase();
    const catMap = {};
    data.categories.forEach((c) => (catMap[c.id] = c.nameTh));

    const filtered = data.items.filter((item) => {
      if (filterCat !== "all" && item.categoryId !== filterCat) return false;
      if (!q) return true;
      return `${item.nameTh} ${item.nameEn} ${item.descTh}`.toLowerCase().includes(q);
    });

    const container = $("adminItemsList");
    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state"><h3>ไม่พบรายการอาหาร</h3><p>ลองเปลี่ยนคำค้นหา หรือกดปุ่ม "+ เพิ่มเมนูใหม่"</p></div>`;
      return;
    }

    container.innerHTML = filtered
      .map((item) => {
        const thumb = item.image
          ? `<img class="admin-thumb" src="${escapeHtml(item.image)}" alt="">`
          : `<div class="admin-thumb" style="display:flex;align-items:center;justify-content:center;color:var(--ink-muted);font-size:11px;">ไม่มีรูป</div>`;

        const priceText =
          item.hasSpecial && item.specialPrice
            ? `${Store.formatPrice(item.price)} / ${escapeHtml(item.specialLabelTh || "พิเศษ")} ${Store.formatPrice(item.specialPrice)}`
            : Store.formatPrice(item.price);

        return `
          <div class="admin-list-row ${item.soldOut ? "is-soldout" : ""}">
            <div class="admin-item-main">
              ${thumb}
              <div style="min-width:0;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong style="font-size:15.5px;">${escapeHtml(item.nameTh)}</strong>
                  ${item.recommended ? `<span class="badge badge-rec">★ แนะนำ</span>` : ""}
                  ${item.soldOut ? `<span class="badge badge-soldout">หมดชั่วคราว</span>` : ""}
                </div>
                <div style="font-size:12.5px;color:var(--ink-muted);">${escapeHtml(catMap[item.categoryId] || "-")} • ${escapeHtml(item.nameEn || "")}</div>
                <div class="num" style="font-size:14px;font-weight:600;color:var(--accent);margin-top:2px;">${priceText}</div>
              </div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="btn btn-sm ${item.soldOut ? "btn-primary" : "btn-danger-soft"}" data-toggle-soldout="${escapeHtml(item.id)}">
                ${item.soldOut ? "เปิดขายอีกครั้ง" : "ปิด (หมดชั่วคราว)"}
              </button>
              <button type="button" class="btn btn-sm btn-outline" data-toggle-rec="${escapeHtml(item.id)}" title="เมนูแนะนำ">
                ${item.recommended ? "★ แนะนำอยู่" : "☆ ตั้งเป็นแนะนำ"}
              </button>
              <button type="button" class="btn btn-sm btn-outline" data-edit-item="${escapeHtml(item.id)}">แก้ไข</button>
              <button type="button" class="btn btn-sm btn-danger-soft" data-delete-item="${escapeHtml(item.id)}">ลบ</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  $("adminSearch").addEventListener("input", (e) => {
    searchText = e.target.value;
    renderItemsList();
  });

  $("adminCatFilter").addEventListener("change", (e) => {
    filterCat = e.target.value;
    renderItemsList();
  });

  $("adminItemsList").addEventListener("click", (e) => {
    const soldBtn = e.target.closest("[data-toggle-soldout]");
    if (soldBtn) {
      const item = data.items.find((i) => i.id === soldBtn.dataset.toggleSoldout);
      if (item) {
        item.soldOut = !item.soldOut;
        persist();
        renderItemsList();
        showToast(item.soldOut ? `ปิด "${item.nameTh}" เป็นหมดชั่วคราวแล้ว` : `เปิดขาย "${item.nameTh}" แล้ว`);
      }
      return;
    }

    const recBtn = e.target.closest("[data-toggle-rec]");
    if (recBtn) {
      const item = data.items.find((i) => i.id === recBtn.dataset.toggleRec);
      if (item) {
        item.recommended = !item.recommended;
        persist();
        renderItemsList();
        showToast(item.recommended ? `ตั้ง "${item.nameTh}" เป็นเมนูแนะนำแล้ว` : `นำ "${item.nameTh}" ออกจากเมนูแนะนำแล้ว`);
      }
      return;
    }

    const editBtn = e.target.closest("[data-edit-item]");
    if (editBtn) {
      openEditDishModal(editBtn.dataset.editItem);
      return;
    }

    const delBtn = e.target.closest("[data-delete-item]");
    if (delBtn) {
      const item = data.items.find((i) => i.id === delBtn.dataset.deleteItem);
      if (item && confirm(`ยืนยันการลบเมนู "${item.nameTh}" หรือไม่?`)) {
        data.items = data.items.filter((i) => i.id !== item.id);
        persist();
        renderItemsList();
        showToast("ลบเมนูเรียบร้อยแล้ว");
      }
    }
  });

  // ---------- Add / Edit Dish Modal ----------
  function openEditDishModal(itemId) {
    populateCatSelects();
    const item = itemId ? data.items.find((i) => i.id === itemId) : null;

    $("editDishModalTitle").textContent = item ? "แก้ไขเมนูอาหาร" : "เพิ่มเมนูใหม่";
    $("dishId").value = item ? item.id : "";
    $("dishNameTh").value = item ? item.nameTh : "";
    $("dishNameEn").value = item ? item.nameEn || "" : "";
    $("dishCat").value = item ? item.categoryId : (data.categories[0] ? data.categories[0].id : "");
    $("dishPrice").value = item ? item.price : "";
    $("dishDescTh").value = item ? item.descTh || "" : "";
    $("dishDescEn").value = item ? item.descEn || "" : "";
    $("dishHasSpecial").checked = !!(item && item.hasSpecial);
    $("dishSpecialLabelTh").value = item ? item.specialLabelTh || "พิเศษ" : "พิเศษ";
    $("dishSpecialLabelEn").value = item ? item.specialLabelEn || "Special" : "Special";
    $("dishSpecialPrice").value = item && item.specialPrice ? item.specialPrice : "";
    $("specialFields").classList.toggle("hidden", !$("dishHasSpecial").checked);
    $("dishHasSpice").checked = !!(item && item.hasSpice);
    $("dishSpiceLevel").value = item ? String(item.spiceLevel || 0) : "0";
    $("dishRecommended").checked = !!(item && item.recommended);
    $("dishSoldOut").checked = !!(item && item.soldOut);
    $("dishImage").value = item ? item.image || "" : "";
    updateImgPreview(item ? item.image || "" : "");

    $("editDishModal").classList.remove("hidden");
  }

  function closeEditDishModal() {
    $("editDishModal").classList.add("hidden");
  }

  function updateImgPreview(src) {
    const img = $("dishImgPreview");
    if (src) {
      img.src = src;
      img.style.visibility = "visible";
    } else {
      img.removeAttribute("src");
      img.style.visibility = "hidden";
    }
  }

  $("addDishBtn").addEventListener("click", () => openEditDishModal(null));
  $("closeEditDishModal").addEventListener("click", closeEditDishModal);
  $("cancelEditDishBtn").addEventListener("click", closeEditDishModal);
  $("editDishModal").addEventListener("click", (e) => {
    if (e.target === $("editDishModal")) closeEditDishModal();
  });

  $("dishHasSpecial").addEventListener("change", (e) => {
    $("specialFields").classList.toggle("hidden", !e.target.checked);
  });

  $("dishImage").addEventListener("input", (e) => updateImgPreview(e.target.value.trim()));
  $("clearDishImgBtn").addEventListener("click", () => {
    $("dishImage").value = "";
    updateImgPreview("");
  });

  // Compress uploaded photo to lightweight JPEG Data URL
  $("dishImageFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      const img = new Image();
      img.onload = function () {
        const MAX = 520;
        let w = img.width;
        let h = img.height;
        if (w > h && w > MAX) {
          h = Math.round((h * MAX) / w);
          w = MAX;
        } else if (h > MAX) {
          w = Math.round((w * MAX) / h);
          h = MAX;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL("image/jpeg", 0.78);
        $("dishImage").value = compressed;
        updateImgPreview(compressed);
        showToast("ย่อขนาดและแนบรูปเรียบร้อยแล้ว");
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  });

  $("editDishForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = $("dishId").value || "dish-" + Date.now();
    const hasSpecial = $("dishHasSpecial").checked;
    const specialPriceVal = Number($("dishSpecialPrice").value);

    const payload = {
      id,
      categoryId: $("dishCat").value,
      nameTh: $("dishNameTh").value.trim(),
      nameEn: $("dishNameEn").value.trim(),
      descTh: $("dishDescTh").value.trim(),
      descEn: $("dishDescEn").value.trim(),
      price: Number($("dishPrice").value) || 0,
      hasSpecial: hasSpecial && specialPriceVal > 0,
      specialLabelTh: $("dishSpecialLabelTh").value.trim() || "พิเศษ",
      specialLabelEn: $("dishSpecialLabelEn").value.trim() || "Special",
      specialPrice: hasSpecial && specialPriceVal > 0 ? specialPriceVal : null,
      hasSpice: $("dishHasSpice").checked,
      defaultSpice: "medium",
      spiceLevel: Number($("dishSpiceLevel").value) || 0,
      recommended: $("dishRecommended").checked,
      soldOut: $("dishSoldOut").checked,
      image: $("dishImage").value.trim()
    };

    const idx = data.items.findIndex((i) => i.id === id);
    if (idx >= 0) {
      data.items[idx] = payload;
      showToast(`บันทึกการแก้ไข "${payload.nameTh}" แล้ว`);
    } else {
      data.items.unshift(payload);
      showToast(`เพิ่มเมนู "${payload.nameTh}" เรียบร้อยแล้ว`);
    }

    persist();
    renderItemsList();
    closeEditDishModal();
  });

  // ---------- Categories Tab ----------
  function renderCatsList() {
    const container = $("adminCatsList");
    container.innerHTML = data.categories
      .map((cat, idx) => {
        const count = data.items.filter((i) => i.categoryId === cat.id).length;
        return `
          <div class="admin-list-row">
            <div>
              <strong>${escapeHtml(cat.nameTh)}</strong>
              <span style="color:var(--ink-muted);font-size:13px;margin-left:6px;">${escapeHtml(cat.nameEn || "")}</span>
              <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:2px;">มีทั้งหมด ${count} เมนู</div>
            </div>
            <div class="admin-item-actions">
              <button type="button" class="btn btn-sm btn-outline" data-cat-up="${idx}" ${idx === 0 ? "disabled" : ""}>เลื่อนขึ้น</button>
              <button type="button" class="btn btn-sm btn-outline" data-cat-down="${idx}" ${idx === data.categories.length - 1 ? "disabled" : ""}>เลื่อนลง</button>
              <button type="button" class="btn btn-sm btn-danger-soft" data-cat-del="${escapeHtml(cat.id)}">ลบหมวด</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  $("addCatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const nameTh = $("newCatTh").value.trim();
    const nameEn = $("newCatEn").value.trim();
    if (!nameTh) return;
    const id = "cat-" + Date.now();
    data.categories.push({ id, nameTh, nameEn: nameEn || nameTh });
    $("newCatTh").value = "";
    $("newCatEn").value = "";
    persist();
    populateCatSelects();
    renderCatsList();
    showToast(`เพิ่มหมวด "${nameTh}" แล้ว`);
  });

  $("adminCatsList").addEventListener("click", (e) => {
    const up = e.target.closest("[data-cat-up]");
    if (up) {
      const idx = Number(up.dataset.catUp);
      if (idx > 0) {
        const tmp = data.categories[idx - 1];
        data.categories[idx - 1] = data.categories[idx];
        data.categories[idx] = tmp;
        persist();
        populateCatSelects();
        renderCatsList();
      }
      return;
    }
    const down = e.target.closest("[data-cat-down]");
    if (down) {
      const idx = Number(down.dataset.catDown);
      if (idx < data.categories.length - 1) {
        const tmp = data.categories[idx + 1];
        data.categories[idx + 1] = data.categories[idx];
        data.categories[idx] = tmp;
        persist();
        populateCatSelects();
        renderCatsList();
      }
      return;
    }
    const del = e.target.closest("[data-cat-del]");
    if (del) {
      const id = del.dataset.catDel;
      const inUse = data.items.filter((i) => i.categoryId === id).length;
      if (inUse > 0) {
        alert(`ไม่สามารถลบหมวดนี้ได้ เพราะยังมีอาหารอยู่ในหมวด ${inUse} รายการ กรุณาย้ายหรือลบรายการอาหารก่อน`);
        return;
      }
      if (confirm("ยืนยันการลบหมวดหมู่นี้หรือไม่?")) {
        data.categories = data.categories.filter((c) => c.id !== id);
        persist();
        populateCatSelects();
        renderCatsList();
        showToast("ลบหมวดหมู่แล้ว");
      }
    }
  });

  // ---------- Settings & Export Tab ----------
  function populateSettingsForm() {
    const s = data.shop;
    $("setShopNameTh").value = s.nameTh || "";
    $("setShopNameEn").value = s.nameEn || "";
    $("setTaglineTh").value = s.taglineTh || "";
    $("setTaglineEn").value = s.taglineEn || "";
    $("setHoursTh").value = s.hoursTh || "";
    $("setHoursEn").value = s.hoursEn || "";
    $("setPhone").value = s.phone || "";
    $("setLineId").value = s.lineId || "";
    $("setNoticeTh").value = s.noticeTh || "";
    $("setNoticeEn").value = s.noticeEn || "";
    $("setAdminPin").value = s.adminPin || "1234";
  }

  $("shopSettingsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    data.shop.nameTh = $("setShopNameTh").value.trim() || "ครัวคุณดาว";
    data.shop.nameEn = $("setShopNameEn").value.trim();
    data.shop.taglineTh = $("setTaglineTh").value.trim();
    data.shop.taglineEn = $("setTaglineEn").value.trim();
    data.shop.hoursTh = $("setHoursTh").value.trim();
    data.shop.hoursEn = $("setHoursEn").value.trim();
    data.shop.phone = $("setPhone").value.trim();
    data.shop.lineId = $("setLineId").value.trim();
    data.shop.noticeTh = $("setNoticeTh").value.trim();
    data.shop.noticeEn = $("setNoticeEn").value.trim();
    data.shop.adminPin = $("setAdminPin").value.trim() || "1234";
    persist();
    showToast("บันทึกข้อมูลร้านเรียบร้อยแล้ว");
  });

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  $("exportDataJsBtn").addEventListener("click", () => {
    downloadFile("data.js", Store.generateDataJsFile(data), "application/javascript;charset=utf-8");
    showToast("ดาวน์โหลด data.js แล้ว นำไปวางแทนที่ไฟล์ js/data.js ได้เลย");
  });

  $("exportJsonBtn").addEventListener("click", () => {
    downloadFile("krua-khun-dao-backup.json", JSON.stringify(data, null, 2), "application/json;charset=utf-8");
    showToast("ดาวน์โหลดไฟล์สำรองข้อมูลแล้ว");
  });

  $("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed || !parsed.shop || !Array.isArray(parsed.categories) || !Array.isArray(parsed.items)) {
          throw new Error("Invalid format");
        }
        data = parsed;
        persist();
        populateCatSelects();
        renderItemsList();
        renderCatsList();
        populateSettingsForm();
        showToast("นำเข้าข้อมูลเมนูสำเร็จแล้ว");
      } catch (err) {
        alert("ไฟล์สำรองไม่ถูกต้อง กรุณาเลือกไฟล์ .json ที่ส่งออกจากระบบนี้");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  $("resetDefaultBtn").addEventListener("click", () => {
    if (confirm("ต้องการล้างการแก้ไขในเครื่องนี้ และกลับไปใช้เมนูตัวอย่างเริ่มต้นหรือไม่?")) {
      data = Store.resetData();
      persist();
      populateCatSelects();
      renderItemsList();
      renderCatsList();
      populateSettingsForm();
      showToast("รีเซ็ตกลับเป็นเมนูเริ่มต้นแล้ว");
    }
  });

  checkPinSession();
})();
