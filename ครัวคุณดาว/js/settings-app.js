// แอปพลิเคชันหน้าตั้งค่าร้านอาหาร (ชื่อร้าน เวลาเปิด-ปิด เบอร์โทร สถานะเปิดร้าน ลิงก์ QR) — ครัวคุณดาว
(function () {
  const Store = window.KruaStore;
  const Api = window.KruaApi;
  const $ = (id) => document.getElementById(id);

  let data = Store.loadData();
  let toastTimer = null;

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function updateStatusLabel() {
    const isOpen = $("setIsOpen").checked;
    const lbl = $("shopStatusLabel");
    if (isOpen) {
      lbl.textContent = "🟢 ร้านเปิดรับออเดอร์ปกติ";
      lbl.style.color = "var(--accent)";
    } else {
      lbl.textContent = "🔴 ปิดร้าน / งดรับออเดอร์ชั่วคราว";
      lbl.style.color = "var(--danger)";
    }
  }

  function populateForm() {
    const s = data.shop;
    $("settingsHeaderTitle").textContent = `ตั้งค่าร้าน — ${s.nameTh || "ครัวคุณดาว"}`;
    $("setIsOpen").checked = s.isOpen !== false;
    updateStatusLabel();
    $("setClosedMsgTh").value = s.closedMessageTh || "ขณะนี้ร้านปิดให้บริการชั่วคราว สามารถดูเมนูและราคาไว้ล่วงหน้าได้ครับ";
    $("setClosedMsgEn").value = s.closedMessageEn || "We are currently closed for online orders. Feel free to browse our menu!";
    $("setShopNameTh").value = s.nameTh || "";
    $("setShopNameEn").value = s.nameEn || "";
    $("setTaglineTh").value = s.taglineTh || "";
    $("setTaglineEn").value = s.taglineEn || "";
    $("setHoursTh").value = s.hoursTh || "";
    $("setHoursEn").value = s.hoursEn || "";
    $("setPhone").value = s.phone || "";
    $("setLineId").value = s.lineId || "";
    $("setAddressTh").value = s.addressTh || "";
    $("setMapsUrl").value = s.mapsUrl || "";
    $("setNoticeTh").value = s.noticeTh || "";
    $("setNoticeEn").value = s.noticeEn || "";
    $("setBankInfoTh").value = s.bankInfoTh || "";
    updatePromptPayPreview(s.promptPayQr || "");
    $("setPublicUrl").value =
      s.publicUrl ||
      (window.location.protocol === "https:" ? window.location.origin + "/" : "");
    $("setAdminPin").value = s.adminPin || "1234";
  }

  function updatePromptPayPreview(src) {
    const img = $("promptPayPreviewImg");
    const emptyTxt = $("promptPayEmptyText");
    if (src) {
      img.src = src;
      img.classList.remove("hidden");
      emptyTxt.classList.add("hidden");
    } else {
      img.removeAttribute("src");
      img.classList.add("hidden");
      emptyTxt.classList.remove("hidden");
    }
  }

  async function saveAll() {
    Store.saveData(data);
    if (Api && Api.isServerMode()) {
      await Api.saveLiveMenu(data);
    }
  }

  async function unlockSettings() {
    if (Api && Api.isServerMode()) {
      const live = await Api.fetchLiveMenu();
      if (live && live.shop && Array.isArray(live.items)) {
        data = live;
        Store.saveData(data);
      }
    }
    $("pinScreen").classList.add("hidden");
    $("settingsMain").classList.remove("hidden");
    populateForm();
  }

  function checkPinSession() {
    try {
      if (sessionStorage.getItem("krua_admin_unlocked") === "1") {
        unlockSettings();
        return;
      }
    } catch (e) {
      // ignore
    }
    $("pinInput").focus();
  }

  $("pinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (Api && Api.isServerMode()) {
      const live = await Api.fetchLiveMenu();
      if (live && live.shop) data = live;
    }
    const entered = $("pinInput").value.trim();
    const expected = (data.shop.adminPin || "1234").trim();
    if (entered === expected) {
      try {
        sessionStorage.setItem("krua_admin_unlocked", "1");
      } catch (err) {
        // ignore
      }
      $("pinError").textContent = "";
      unlockSettings();
    } else {
      $("pinError").textContent = "รหัส PIN ไม่ถูกต้อง ลองใหม่อีกครั้ง";
      $("pinInput").select();
    }
  });

  $("setIsOpen").addEventListener("change", async () => {
    updateStatusLabel();
    data.shop.isOpen = $("setIsOpen").checked;
    try {
      await saveAll();
      showToast(data.shop.isOpen ? "เปิดรับออเดอร์ปกติแล้ว" : "ปิดรับออเดอร์ชั่วคราวแล้ว");
    } catch (e) {
      showToast("บันทึกในเครื่องนี้แล้ว");
    }
  });

  $("shopSettingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    data.shop.isOpen = $("setIsOpen").checked;
    data.shop.closedMessageTh = $("setClosedMsgTh").value.trim();
    data.shop.closedMessageEn = $("setClosedMsgEn").value.trim();
    data.shop.nameTh = $("setShopNameTh").value.trim() || "ครัวคุณดาว";
    data.shop.nameEn = $("setShopNameEn").value.trim();
    data.shop.taglineTh = $("setTaglineTh").value.trim();
    data.shop.taglineEn = $("setTaglineEn").value.trim();
    data.shop.hoursTh = $("setHoursTh").value.trim();
    data.shop.hoursEn = $("setHoursEn").value.trim();
    data.shop.phone = $("setPhone").value.trim();
    data.shop.lineId = $("setLineId").value.trim();
    data.shop.addressTh = $("setAddressTh").value.trim();
    data.shop.mapsUrl = $("setMapsUrl").value.trim();
    data.shop.noticeTh = $("setNoticeTh").value.trim();
    data.shop.noticeEn = $("setNoticeEn").value.trim();
    data.shop.bankInfoTh = $("setBankInfoTh").value.trim();
    data.shop.publicUrl = $("setPublicUrl").value.trim();
    data.shop.adminPin = $("setAdminPin").value.trim() || "1234";

    try {
      await saveAll();
      populateForm();
      showToast("บันทึกการตั้งค่าร้านเรียบร้อย! อัปเดตหน้าเมนูลูกค้าทันที");
    } catch (err) {
      showToast("บันทึกการตั้งค่าแล้ว");
    }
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

  $("exportJsonBtn").addEventListener("click", () => {
    downloadFile("krua-khun-dao-backup.json", JSON.stringify(data, null, 2), "application/json;charset=utf-8");
    showToast("ดาวน์โหลดไฟล์สำรองแล้ว");
  });

  $("exportDataJsBtn").addEventListener("click", () => {
    downloadFile("data.js", Store.generateDataJsFile(data), "application/javascript;charset=utf-8");
    showToast("ดาวน์โหลดไฟล์ data.js แล้ว");
  });

  $("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async function (ev) {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (!parsed || !parsed.shop || !Array.isArray(parsed.categories) || !Array.isArray(parsed.items)) {
          throw new Error("Invalid format");
        }
        data = parsed;
        await saveAll();
        populateForm();
        showToast("นำเข้าข้อมูลร้านเรียบร้อยแล้ว");
      } catch (err) {
        alert("ไฟล์สำรองไม่ถูกต้อง");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  $("promptPayFileInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (ev) {
      const img = new Image();
      img.onload = async function () {
        // Keep PromptPay QR razor sharp (up to 720px) so banking apps scan instantly
        const MAX = 720;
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
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const qrDataUrl = canvas.toDataURL("image/jpeg", 0.9);
        data.shop.promptPayQr = qrDataUrl;
        updatePromptPayPreview(qrDataUrl);
        try {
          await saveAll();
          showToast("อัปโหลดและบันทึกรูป QR พร้อมเพย์เรียบร้อยแล้ว");
        } catch (err) {
          showToast("แนบรูป QR พร้อมเพย์แล้ว กดบันทึกด้านล่าง");
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  });

  $("clearPromptPayBtn").addEventListener("click", async () => {
    data.shop.promptPayQr = "";
    updatePromptPayPreview("");
    try {
      await saveAll();
    } catch (e) {
      // ignore
    }
    showToast("ลบรูป QR พร้อมเพย์แล้ว");
  });

  checkPinSession();
})();
