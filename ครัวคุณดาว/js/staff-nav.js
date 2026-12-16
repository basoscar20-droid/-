// แถบเมนูล่างสำหรับระบบร้านบนมือถือ (ใช้ร่วมกันทั้ง 5 หน้า: ออเดอร์ / ครัว / เมนู / ตั้งค่าร้าน / ป้าย QR)
(function () {
  const page = (window.location.pathname.split("/").pop() || "orders.html").toLowerCase();
  const items = [
    {
      href: "orders.html",
      key: "orders.html",
      label: "ออเดอร์",
      badgeId: "navPendingBadge",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/></svg>`
    },
    {
      href: "kitchen.html",
      key: "kitchen.html",
      label: "หน้าครัว",
      badgeId: "navKitchenBadge",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16M6 12a6 6 0 0 0 12 0M8 7c0-1 .8-2 1.5-2S11 6 11 7M13 6c0-1 .8-2 1.5-2S16 5 16 6"/><line x1="6" y1="20" x2="18" y2="20"/></svg>`
    },
    {
      href: "admin.html",
      key: "admin.html",
      label: "เมนู",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`
    },
    {
      href: "settings.html",
      key: "settings.html",
      label: "ตั้งค่าร้าน",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`
    },
    {
      href: "qr.html",
      key: "qr.html",
      label: "ป้าย QR",
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM19 19h2v2h-2zM14 20h2M20 14h1"/></svg>`
    }
  ];

  document.body.classList.add("staff-page-body");

  const nav = document.createElement("nav");
  nav.className = "mobile-staff-nav no-print";
  nav.setAttribute("aria-label", "เมนูหลักของร้าน");
  nav.innerHTML = items
    .map((it) => {
      const active = page === it.key ? "active" : "";
      const badge = it.badgeId ? `<span class="mobile-nav-badge hidden" id="${it.badgeId}">0</span>` : "";
      return `<a href="${it.href}" class="mobile-nav-item ${active}">${it.icon}<span>${it.label}</span>${badge}</a>`;
    })
    .join("");
  document.body.appendChild(nav);

  // Live badge updater across all staff screens
  async function updateBadges() {
    if (!window.KruaApi || !window.KruaApi.isServerMode()) return;
    try {
      const orders = await window.KruaApi.fetchOrders();
      const pending = orders.filter((o) => o.status === "pending").length;
      const cooking = orders.filter((o) => o.status === "confirmed" || o.status === "cooking").length;

      const pb = document.getElementById("navPendingBadge");
      if (pb) {
        pb.textContent = pending;
        pb.classList.toggle("hidden", pending === 0);
      }
      const kb = document.getElementById("navKitchenBadge");
      if (kb) {
        kb.textContent = cooking;
        kb.classList.toggle("hidden", cooking === 0);
        kb.style.background = "#164234";
      }
    } catch (e) {
      // ignore
    }
  }

  updateBadges();
  setInterval(updateBadges, 10000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateBadges();
  });
})();
