// ระบบล็อกรหัส PIN สำหรับทุกหน้าหลังร้าน (แอดมิน/พนักงานเท่านั้น ลูกค้าไม่สามารถเข้าดูหน้าอื่นได้)
(function () {
  const SESSION_KEY = "krua_admin_unlocked";

  function isUnlocked() {
    try {
      return sessionStorage.getItem(SESSION_KEY) === "1";
    } catch (e) {
      return false;
    }
  }

  // ถ้าหน้านั้นมี pinScreen ในตัวอยู่แล้ว (admin.html / settings.html) ไม่ต้องสร้างซ้ำ
  if (document.getElementById("pinScreen")) return;
  if (isUnlocked()) return;

  // ซ่อนเนื้อหาหน้าทั้งหมดไว้ก่อนจนกว่าจะใส่ PIN ถูกต้อง
  const overlay = document.createElement("div");
  overlay.id = "globalStaffPinGate";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:var(--bg,#fafaf8);display:flex;align-items:center;justify-content:center;padding:20px;";
  overlay.innerHTML = `
    <div class="pin-card">
      <div class="brand-mark" style="margin:0 auto 14px;width:52px;height:52px;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      </div>
      <h2 style="margin:0;font-size:20px;">เฉพาะแอดมิน / พนักงานร้าน</h2>
      <p style="margin:6px 0 0;font-size:13.5px;color:var(--ink-secondary);">กรุณากรอกรหัส PIN ร้านเพื่อเข้าสู่ระบบจัดการ</p>
      <form id="globalPinForm">
        <input type="password" inputmode="numeric" id="globalPinInput" class="text-input pin-input" placeholder="••••" maxlength="12" autocomplete="off">
        <div id="globalPinError" style="color:var(--danger);font-size:13px;margin-bottom:10px;min-height:18px;"></div>
        <button type="submit" class="btn btn-primary btn-block">ปลดล็อกระบบร้าน</button>
      </form>
      <p style="margin:14px 0 0;font-size:12.5px;color:var(--ink-muted);">รหัส PIN เริ่มต้นคือ <strong>1234</strong> (เปลี่ยนได้ในหน้าตั้งค่าร้าน)</p>
    </div>
  `;
  document.body.appendChild(overlay);
  document.body.style.overflow = "hidden";

  setTimeout(() => {
    const inp = document.getElementById("globalPinInput");
    if (inp) inp.focus();
  }, 50);

  document.getElementById("globalPinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    let expected = "1234";
    try {
      const localData = window.KruaStore ? window.KruaStore.loadData() : null;
      if (localData && localData.shop && localData.shop.adminPin) {
        expected = String(localData.shop.adminPin).trim();
      }
      if (window.KruaApi && window.KruaApi.isServerMode()) {
        const live = await window.KruaApi.fetchLiveMenu();
        if (live && live.shop && live.shop.adminPin) {
          expected = String(live.shop.adminPin).trim();
        }
      }
    } catch (err) {
      // fallback to local PIN
    }

    const entered = document.getElementById("globalPinInput").value.trim();
    if (entered === expected) {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch (err) {
        // ignore
      }
      document.body.style.overflow = "";
      overlay.remove();
    } else {
      document.getElementById("globalPinError").textContent = "รหัส PIN ไม่ถูกต้อง";
      document.getElementById("globalPinInput").select();
    }
  });
})();
