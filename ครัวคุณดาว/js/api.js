// ตัวเชื่อมต่อ API แบบเรียลไทม์ (Server + SSE) และเสียงแจ้งเตือนในตัว — ครัวคุณดาว
window.KruaApi = (function () {
  function isServerMode() {
    return window.location.protocol === "http:" || window.location.protocol === "https:";
  }

  async function request(path, options) {
    const opts = Object.assign({ headers: {} }, options || {});
    if (opts.body && typeof opts.body !== "string") {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  async function fetchLiveMenu() {
    if (!isServerMode()) return null;
    try {
      return await request("/api/menu", { cache: "no-store" });
    } catch (e) {
      return null;
    }
  }

  async function saveLiveMenu(menuData) {
    if (!isServerMode()) return false;
    await request("/api/menu", { method: "PUT", body: menuData });
    return true;
  }

  async function fetchServerInfo() {
    if (!isServerMode()) return null;
    try {
      return await request("/api/info", { cache: "no-store" });
    } catch (e) {
      return null;
    }
  }

  async function createOrder(payload) {
    return request("/api/orders", { method: "POST", body: payload });
  }

  async function fetchOrders() {
    const res = await request("/api/orders", { cache: "no-store" });
    return res.orders || [];
  }

  async function fetchOrderById(id) {
    return request(`/api/orders?id=${encodeURIComponent(id)}`, { cache: "no-store" });
  }

  async function updateOrderStatus(orderId, status) {
    return request(`/api/orders/${encodeURIComponent(orderId)}/status`, {
      method: "PATCH",
      body: { status }
    });
  }

  async function updateKitchenItems(lineIds, kitchenStatus, batchId) {
    return request("/api/kitchen/items-status", {
      method: "POST",
      body: { lineIds, kitchenStatus, batchId: batchId || null }
    });
  }

  async function payBill(payload) {
    return request("/api/billing/pay", {
      method: "POST",
      body: payload
    });
  }

  async function clearOrderHistory() {
    return request("/api/orders/history", { method: "DELETE" });
  }

  function subscribeEvents(handlers) {
    if (!isServerMode() || typeof EventSource === "undefined") return null;
    let es = null;
    let closed = false;

    function connect() {
      if (closed) return;
      es = new EventSource("/api/events");
      es.addEventListener("connected", () => {
        if (handlers.onConnect) handlers.onConnect();
      });
      ["order_created", "order_updated", "kitchen_updated", "billing_updated", "menu_updated", "orders_cleared"].forEach((evt) => {
        es.addEventListener(evt, (e) => {
          let payload = {};
          try {
            payload = JSON.parse(e.data);
          } catch (err) {
            // ignore
          }
          if (handlers[evt]) handlers[evt](payload);
          if (handlers.onAny) handlers.onAny(evt, payload);
        });
      });
      es.onerror = () => {
        if (handlers.onDisconnect) handlers.onDisconnect();
        try {
          es.close();
        } catch (err) {
          // ignore
        }
        if (!closed) {
          setTimeout(connect, 3000);
        }
      };
    }

    connect();
    return {
      close() {
        closed = true;
        if (es) es.close();
      }
    };
  }

  // Web Audio pleasant chime ("ติ๊ง-ต่อง!") — works without external MP3
  let audioCtx = null;
  function playDing(type) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const notes = type === "kitchen" ? [659.25, 880, 1046.5] : [783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.13);
        gain.gain.setValueAtTime(0.001, now + idx * 0.13);
        gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.13 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.13 + 0.35);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.13);
        osc.stop(now + idx * 0.13 + 0.38);
      });
    } catch (e) {
      // Browser may require first user tap to unlock audio
    }
  }

  function formatTime(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
  }

  function minutesAgo(isoStr) {
    if (!isoStr) return 0;
    const diff = Date.now() - new Date(isoStr).getTime();
    return Math.max(0, Math.floor(diff / 60000));
  }

  return {
    isServerMode,
    fetchLiveMenu,
    saveLiveMenu,
    fetchServerInfo,
    createOrder,
    fetchOrders,
    fetchOrderById,
    updateOrderStatus,
    updateKitchenItems,
    payBill,
    clearOrderHistory,
    subscribeEvents,
    playDing,
    formatTime,
    minutesAgo
  };
})();
