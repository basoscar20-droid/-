// ศูนย์กลางจัดการข้อมูลเมนู (LocalStorage + Default Data) และตะกร้ารายการสั่ง
window.KruaStore = (function () {
  const DATA_KEY = "krua_khun_dao_menu_v1";
  const CART_KEY = "krua_khun_dao_cart_v1";
  const LANG_KEY = "krua_khun_dao_lang_v1";
  const TABLE_KEY = "krua_khun_dao_table_v1";

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadData() {
    try {
      const saved = localStorage.getItem(DATA_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.shop && Array.isArray(parsed.categories) && Array.isArray(parsed.items)) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Unable to read saved menu data:", e);
    }
    return deepClone(window.KRUA_DEFAULT_DATA);
  }

  function saveData(data) {
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      console.error("Failed to save menu data:", e);
      return false;
    }
  }

  function resetData() {
    try {
      localStorage.removeItem(DATA_KEY);
    } catch (e) {
      // ignore
    }
    return deepClone(window.KRUA_DEFAULT_DATA);
  }

  function hasCustomLocalData() {
    try {
      return !!localStorage.getItem(DATA_KEY);
    } catch (e) {
      return false;
    }
  }

  function loadCart() {
    try {
      const saved = localStorage.getItem(CART_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      // ignore
    }
    return [];
  }

  function saveCart(cart) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (e) {
      // ignore
    }
  }

  function loadLang() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlLang = urlParams.get("lang");
      if (urlLang === "en" || urlLang === "th") {
        localStorage.setItem(LANG_KEY, urlLang);
        return urlLang;
      }
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === "en" || saved === "th") return saved;
    } catch (e) {
      // ignore
    }
    return "th";
  }

  function saveLang(lang) {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch (e) {
      // ignore
    }
  }

  function loadTable() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlTable = urlParams.get("table");
      if (urlTable && urlTable.trim()) {
        const clean = urlTable.trim().slice(0, 20);
        sessionStorage.setItem(TABLE_KEY, clean);
        return clean;
      }
      const saved = sessionStorage.getItem(TABLE_KEY);
      if (saved) return saved;
    } catch (e) {
      // ignore
    }
    return "";
  }

  function saveTable(tableNo) {
    try {
      const clean = (tableNo || "").trim().slice(0, 20);
      if (clean) {
        sessionStorage.setItem(TABLE_KEY, clean);
      } else {
        sessionStorage.removeItem(TABLE_KEY);
      }
    } catch (e) {
      // ignore
    }
  }

  function formatPrice(amount, currency) {
    const num = Number(amount) || 0;
    const formatted = num.toLocaleString("th-TH");
    return (currency || "฿") + formatted;
  }

  function generateDataJsFile(data) {
    const header =
      "// ข้อมูลร้านและรายการเมนูอาหาร — ครัวคุณดาว\n" +
      "// สร้างเมื่อ: " + new Date().toLocaleString("th-TH") + "\n" +
      "// นำไฟล์นี้ไปแทนที่ไฟล์ js/data.js เดิม เพื่ออัปเดตเมนูให้ลูกค้าทุกคนเห็นตรงกัน\n";
    return header + "window.KRUA_DEFAULT_DATA = " + JSON.stringify(data, null, 2) + ";\n";
  }

  return {
    loadData,
    saveData,
    resetData,
    hasCustomLocalData,
    loadCart,
    saveCart,
    loadLang,
    saveLang,
    loadTable,
    saveTable,
    formatPrice,
    generateDataJsFile
  };
})();
