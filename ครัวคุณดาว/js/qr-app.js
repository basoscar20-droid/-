// แอปพลิเคชันสร้างและพิมพ์ป้าย QR Code 4 แบบ + บันทึกรูป PNG ลงมือถือ — ครัวคุณดาว
(function () {
  const Store = window.KruaStore;
  const Api = window.KruaApi;
  const QR = window.KruaQR;
  const $ = (id) => document.getElementById(id);

  let data = Store.loadData();
  let currentCards = [];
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
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function isLocalOrPrivateUrl(urlStr) {
    if (!urlStr) return true;
    try {
      const u = new URL(urlStr);
      if (u.protocol !== "http:" && u.protocol !== "https:") return true;
      const h = u.hostname.toLowerCase();
      if (h === "localhost" || h === "127.0.0.1" || h === "0.0.0.0") return true;
      if (/^192\.168\./.test(h) || /^10\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
      return false;
    } catch (e) {
      return true;
    }
  }

  function normalizeBaseUrl(raw) {
    let val = (raw || "").trim();
    if (!val) return "";
    if (!/^https?:\/\//i.test(val)) {
      val = "https://" + val;
    }
    try {
      const u = new URL(val);
      // Clean trailing index.html or qr.html so links stay short & crisp
      let path = u.pathname.replace(/\/(index|qr|orders|kitchen|admin|settings)\.html$/i, "/");
      if (!path.endsWith("/")) path += "/";
      return `${u.origin}${path}`;
    } catch (e) {
      return val;
    }
  }

  function updateUrlStatusBox(urlStr) {
    const box = $("urlStatusBox");
    if (!urlStr) {
      box.innerHTML = `<div class="url-warning-box">กรุณากรอกลิงก์เว็บสาธารณะของร้าน (เช่น <code>https://kruakhundao.onrender.com/</code>) เพื่อให้ลูกค้าที่ใช้เน็ต 4G/5G สแกนเข้าหน้าโต๊ะใครโต๊ะมันได้ทันทีครับ</div>`;
      return;
    }
    if (isLocalOrPrivateUrl(urlStr)) {
      box.innerHTML = `
        <div class="url-warning-box">
          <strong>⚠️ ลิงก์นี้ยังเป็นลิงก์ในเครื่อง/วง Wi-Fi (${escapeHtml(urlStr)}):</strong><br>
          ลูกค้าที่ใช้เน็ตมือถือ 4G/5G ของตัวเองจะยังเปิดไม่ได้ครับ — เมื่อนำโฟลเดอร์นี้ขึ้นเว็บออนไลน์ฟรี (เช่น Render.com ตามขั้นตอนในคู่มือ) แล้วเปิดหน้านี้จากลิงก์ <code>https://...</code> ป้าย QR จะใช้กับเน็ต 4G/5G ได้ทันทีและไม่ต้องเปิดคอมพิวเตอร์ที่ร้านเลยครับ
        </div>
      `;
    } else {
      box.innerHTML = `
        <div class="url-ok-box">
          ✅ <strong>พร้อมใช้งานกับเน็ต 4G/5G ของลูกค้าทุกคนแล้ว!</strong> ลูกค้าสแกนป้ายโต๊ะไหนจะเข้าหน้าโต๊ะนั้นทันที โดยไม่ต้องต่อ Wi-Fi ร้านและไม่ต้องล็อกอินครับ
        </div>
      `;
    }
  }

  function toggleModeFields() {
    const isTables = $("qrModeSelect").value === "tables";
    $("tableStartWrap").classList.toggle("hidden", !isTables);
    $("tableEndWrap").classList.toggle("hidden", !isTables);
    $("tablePrefixWrap").classList.toggle("hidden", !isTables);
  }

  function buildUrl(baseUrl, queryStr) {
    const cleanBase = normalizeBaseUrl(baseUrl) || "https://kruakhundao.onrender.com/";
    if (!queryStr) return cleanBase;
    const sep = cleanBase.includes("?") ? "&" : "?";
    return `${cleanBase}${sep}${queryStr}`;
  }

  function renderCards() {
    const rawUrl = $("baseUrlInput").value.trim();
    const baseUrl = normalizeBaseUrl(rawUrl);
    updateUrlStatusBox(baseUrl);

    const mode = $("qrModeSelect").value;
    const layout = $("qrLayoutSelect").value;
    const grid = $("qrGrid");

    grid.className = `qr-grid ${layout}`;

    const cards = [];
    const defaultCount = layout === "layout-6" ? 6 : 4;

    if (mode === "tables") {
      let start = Math.max(1, parseInt($("tableStartInput").value, 10) || 1);
      let end = Math.max(start, parseInt($("tableEndInput").value, 10) || start);
      if (end - start > 60) end = start + 60;
      const prefix = $("tablePrefixInput").value.trim();

      for (let n = start; n <= end; n++) {
        const code = prefix ? `${prefix}${n}` : String(n);
        cards.push({
          fileLabel: `โต๊ะ-${code}`,
          tag: `โต๊ะ ${code} • Table ${code}`,
          cta: "สแกนเพื่อดูเมนูและสั่งอาหาร / Scan to Order",
          url: buildUrl(baseUrl, `table=${encodeURIComponent(code)}`),
          tagBg: "#164234"
        });
      }
    } else if (mode === "takeaway") {
      for (let i = 0; i < defaultCount; i++) {
        cards.push({
          fileLabel: `สั่งกลับบ้าน-${i + 1}`,
          tag: "🛍 สั่งกลับบ้านล่วงหน้า • Takeaway",
          cta: "สแกนสั่งไว้ก่อนแล้วค่อยมารับตามเวลาที่สะดวก",
          url: buildUrl(baseUrl, "mode=takeaway"),
          tagBg: "#181c1a"
        });
      }
    } else if (mode === "browse") {
      for (let i = 0; i < defaultCount; i++) {
        cards.push({
          fileLabel: `ช่วยคิดเมนู-${i + 1}`,
          tag: "✨ คิดเมนูไม่ออก? ดูเมนูแนะนำ",
          cta: "สแกนดูเมนูเด็ด + สุ่มช่วยเลือกอาหารได้เลย!",
          url: buildUrl(baseUrl, "mode=browse"),
          tagBg: "#164234"
        });
      }
    } else {
      for (let i = 0; i < defaultCount; i++) {
        cards.push({
          fileLabel: `เมนูกลาง-${i + 1}`,
          tag: "เมนูอาหารออนไลน์ • Digital Menu",
          cta: "สแกนเพื่อดูเมนูและสั่งอาหาร / Scan for Menu",
          url: buildUrl(baseUrl, "mode=menu"),
          tagBg: "#164234"
        });
      }
    }

    currentCards = cards;
    const shopNameTh = data.shop.nameTh || "ครัวคุณดาว";
    const shopNameEn = data.shop.nameEn || "Krua Khun Dao";

    grid.innerHTML = cards
      .map((card, idx) => {
        const svg = QR.toSvg(card.url, { quiet: 2, fg: "#121513", bg: "#ffffff" });
        // Test link opens relative local page if previewing offline, or exact target URL if online
        const testHref =
          window.location.protocol === "http:" || window.location.protocol === "https:"
            ? (card.url.includes("?") ? "index.html?" + card.url.split("?")[1] : "index.html")
            : (card.url.includes("?") ? "index.html?" + card.url.split("?")[1] : "index.html");

        return `
          <article class="qr-card">
            <div class="qr-card-brand">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5l2.4 5.9 6.1.6-4.7 4 1.4 6-5.2-3.2-5.2 3.2 1.4-6-4.7-4 6.1-.6L12 2.5z"/></svg>
              <span>${escapeHtml(shopNameTh)}</span>
            </div>
            <div class="qr-card-sub">${escapeHtml(shopNameEn)}</div>
            <div class="qr-code-box">${svg}</div>
            <div class="qr-table-tag" style="background:${card.tagBg};">${escapeHtml(card.tag)}</div>
            <div class="qr-card-cta">${escapeHtml(card.cta)}</div>
            <div class="qr-card-url">${escapeHtml(card.url)}</div>
            <div class="qr-card-actions no-print">
              <a href="${escapeHtml(testHref)}" target="_blank" class="btn btn-outline">ทดสอบเปิด</a>
              <button type="button" class="btn btn-primary" data-download-qr="${idx}">บันทึกรูป PNG</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  // Render crisp high-res PNG standee card directly on phone/PC for easy sending to print shops via LINE
  function downloadCardPng(idx) {
    const card = currentCards[idx];
    if (!card) return;

    const shopNameTh = data.shop.nameTh || "ครัวคุณดาว";
    const shopNameEn = data.shop.nameEn || "Krua Khun Dao";
    const qr = QR.encode(card.url);

    const W = 680;
    const H = 880;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // White card background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // Outer minimalist border
    ctx.strokeStyle = "#164234";
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // Shop Name
    ctx.fillStyle = "#164234";
    ctx.textAlign = "center";
    ctx.font = '700 44px "Prompt", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(`★ ${shopNameTh}`, W / 2, 108);

    ctx.fillStyle = "#525b55";
    ctx.font = '500 22px "Prompt", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(shopNameEn, W / 2, 146);

    // Draw crisp QR matrix
    const qrArea = 420;
    const quiet = 2;
    const totalMods = qr.size + quiet * 2;
    const cell = Math.floor(qrArea / totalMods);
    const drawSize = cell * totalMods;
    const startX = Math.floor((W - drawSize) / 2);
    const startY = 185;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(startX - 14, startY - 14, drawSize + 28, drawSize + 28);
    ctx.strokeStyle = "#e6e9e4";
    ctx.lineWidth = 3;
    ctx.strokeRect(startX - 14, startY - 14, drawSize + 28, drawSize + 28);

    ctx.fillStyle = "#121513";
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          ctx.fillRect(startX + (c + quiet) * cell, startY + (r + quiet) * cell, cell, cell);
        }
      }
    }

    // Table Pill Badge
    const pillY = startY + drawSize + 44;
    const pillW = 460;
    const pillH = 64;
    const pillX = (W - pillW) / 2;
    ctx.fillStyle = card.tagBg || "#164234";
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(pillX, pillY, pillW, pillH, 32);
    } else {
      ctx.rect(pillX, pillY, pillW, pillH);
    }
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = '700 28px "Prompt", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(card.tag, W / 2, pillY + 42);

    // CTA text
    ctx.fillStyle = "#121513";
    ctx.font = '600 22px "Prompt", "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(card.cta, W / 2, pillY + 110);

    // Small URL footer
    ctx.fillStyle = "#808983";
    ctx.font = '400 16px "Segoe UI", Tahoma, sans-serif';
    ctx.fillText(card.url.slice(0, 62), W / 2, pillY + 148);

    const pngUrl = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = `QR-${shopNameTh}-${card.fileLabel}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast(`บันทึกรูปป้าย "${card.tag}" แล้ว`);
  }

  async function savePublicUrl() {
    const clean = normalizeBaseUrl($("baseUrlInput").value);
    if (!clean) return;
    $("baseUrlInput").value = clean;
    data.shop.publicUrl = clean;
    Store.saveData(data);
    if (Api && Api.isServerMode()) {
      try {
        await Api.saveLiveMenu(data);
      } catch (e) {
        // ignore
      }
    }
    renderCards();
    showToast("บันทึกลิงก์สำหรับป้าย QR เรียบร้อยแล้ว");
  }

  async function init() {
    if (Api && Api.isServerMode()) {
      const liveMenu = await Api.fetchLiveMenu();
      if (liveMenu && liveMenu.shop) {
        data = liveMenu;
        Store.saveData(data);
      }
    }

    $("qrPageTitle").textContent = `สร้างป้าย QR Code — ${data.shop.nameTh || "ครัวคุณดาว"}`;

    // Priority 1: Live public HTTPS origin
    if (window.location.protocol === "https:" && !isLocalOrPrivateUrl(window.location.href)) {
      $("baseUrlInput").value = normalizeBaseUrl(window.location.href);
    }
    // Priority 2: Saved shop.publicUrl from settings
    else if (data.shop.publicUrl && data.shop.publicUrl.trim()) {
      $("baseUrlInput").value = normalizeBaseUrl(data.shop.publicUrl);
    }
    // Priority 3: Local server suggested URL (or current origin)
    else if (Api && Api.isServerMode()) {
      const info = await Api.fetchServerInfo();
      $("baseUrlInput").value = (info && info.suggestedUrl) || normalizeBaseUrl(window.location.href);
    } else {
      $("baseUrlInput").value = "https://kruakhundao.onrender.com/";
    }

    toggleModeFields();
    renderCards();
  }

  // Live instant updates as user types or switches options!
  $("baseUrlInput").addEventListener("input", renderCards);
  $("qrModeSelect").addEventListener("change", () => {
    toggleModeFields();
    renderCards();
  });
  $("qrLayoutSelect").addEventListener("change", renderCards);
  $("tableStartInput").addEventListener("input", renderCards);
  $("tableEndInput").addEventListener("input", renderCards);
  $("tablePrefixInput").addEventListener("input", renderCards);
  $("savePublicUrlBtn").addEventListener("click", savePublicUrl);
  $("printQrBtn").addEventListener("click", () => window.print());
  $("qrGrid").addEventListener("click", (e) => {
    const dl = e.target.closest("[data-download-qr]");
    if (dl) downloadCardPng(Number(dl.dataset.downloadQr));
  });

  init();
})();
