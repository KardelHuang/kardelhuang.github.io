/* 瑪奇M 任務看板：不碰 DOM 的純函式（每週重置、狀態正規化、匯出入、計數）。
 * 瀏覽器中掛在 window.BoardCore；Node 中以 require() 載入供單元測試使用。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BoardCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var VERSION = 1;
  var STORAGE_KEY = "mabinogi-m.quest-board";
  var APP_ID = "mabinogi-m-quest-board";
  var MAX_CHARACTERS = 20;
  var MAX_NAME_LENGTH = 30;

  var HOUR = 3600 * 1000;
  var DAY = 24 * HOUR;
  var WEEK = 7 * DAY;
  /* 台服每週重置：週一 06:00 Asia/Taipei。台灣無日光節約時間，固定 UTC+8。 */
  var TZ_OFFSET = 8 * HOUR;
  var RESET_HOUR = 6;

  var ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  var CHAR_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

  /* 回傳 nowMs 所在重置週期的起點（UTC 毫秒），即最近一次（含當下）的週一 06:00 台北時間。
   * 只用毫秒運算，不依賴執行環境的時區。 */
  function periodStart(nowMs) {
    if (typeof nowMs !== "number" || !isFinite(nowMs)) throw new TypeError("nowMs 必須是有限數字");
    // 平移到「台北時間 06:00 = 當日 00:00」的座標，再找週一
    var shift = TZ_OFFSET - RESET_HOUR * HOUR;
    var shifted = nowMs + shift;
    var days = Math.floor(shifted / DAY);
    var dow = ((days + 4) % 7 + 7) % 7; // 1970-01-01 是週四；0 = 週日
    var sinceMonday = (dow + 6) % 7;
    return (days - sinceMonday) * DAY - shift;
  }

  function nextReset(nowMs) {
    return periodStart(nowMs) + WEEK;
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* 以台北時間格式化，例如「2026-12-21（一）06:00」 */
  function formatTaipei(ms) {
    var d = new Date(ms + TZ_OFFSET);
    var w = "日一二三四五六".charAt(d.getUTCDay());
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) +
      "（" + w + "）" + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
  }

  function defaultState(nowMs) {
    return {
      version: VERSION,
      periodStart: periodStart(nowMs),
      characters: [],
      progress: {},
      hidden: [],
      ui: { region: "all", onlyIncomplete: false, showHidden: false }
    };
  }

  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }

  function cleanName(v) {
    return typeof v === "string" ? v.trim().slice(0, MAX_NAME_LENGTH) : "";
  }

  /* 寬鬆正規化：把任何輸入轉成合法狀態，丟掉壞掉的部分，絕不拋例外。
   * 用於讀取 localStorage；格式完全不對時回傳預設狀態。 */
  function normalizeState(raw, nowMs) {
    var s = defaultState(nowMs);
    if (!isObj(raw) || raw.version !== VERSION) return s;

    if (typeof raw.periodStart === "number" && isFinite(raw.periodStart)) s.periodStart = raw.periodStart;

    var seen = {};
    (Array.isArray(raw.characters) ? raw.characters : []).forEach(function (c) {
      if (!isObj(c) || typeof c.id !== "string" || !CHAR_ID_RE.test(c.id) || seen[c.id]) return;
      var name = cleanName(c.name);
      if (!name || s.characters.length >= MAX_CHARACTERS) return;
      seen[c.id] = true;
      s.characters.push({ id: c.id, name: name, classId: typeof c.classId === "string" && ID_RE.test(c.classId) ? c.classId : "" });
    });

    if (isObj(raw.progress)) {
      Object.keys(raw.progress).forEach(function (scrollId) {
        var row = raw.progress[scrollId];
        if (!ID_RE.test(scrollId) || !isObj(row)) return;
        var out = {};
        Object.keys(row).forEach(function (charId) {
          var n = row[charId];
          if (seen[charId] && typeof n === "number" && isFinite(n) && n >= 1) out[charId] = Math.min(Math.floor(n), 99);
        });
        if (Object.keys(out).length) s.progress[scrollId] = out;
      });
    }

    var hidden = {};
    (Array.isArray(raw.hidden) ? raw.hidden : []).forEach(function (id) {
      if (typeof id === "string" && ID_RE.test(id) && !hidden[id]) {
        hidden[id] = true;
        s.hidden.push(id);
      }
    });

    if (isObj(raw.ui)) {
      if (typeof raw.ui.region === "string" && (raw.ui.region === "all" || ID_RE.test(raw.ui.region))) s.ui.region = raw.ui.region;
      s.ui.onlyIncomplete = raw.ui.onlyIncomplete === true;
      s.ui.showHidden = raw.ui.showHidden === true;
    }
    return s;
  }

  /* 跨過重置點（或週期不一致）就清空勾選；角色、隱藏清單、介面設定保留。不修改輸入。 */
  function applyWeeklyReset(state, nowMs) {
    var current = periodStart(nowMs);
    if (state.periodStart === current) return { state: state, didReset: false };
    var next = clone(state);
    next.periodStart = current;
    next.progress = {};
    return { state: next, didReset: true };
  }

  /* 從 localStorage 字串載入：解析失敗或格式錯誤不拋例外。 */
  function loadState(text, nowMs) {
    var raw = null, corrupt = false;
    if (typeof text === "string" && text) {
      try { raw = JSON.parse(text); } catch (e) { corrupt = true; }
      if (!corrupt && (!isObj(raw) || raw.version !== VERSION)) corrupt = true;
    }
    var r = applyWeeklyReset(normalizeState(raw, nowMs), nowMs);
    return { state: r.state, didReset: r.didReset && !!raw && !corrupt, corrupt: corrupt };
  }

  function serialize(state) {
    return JSON.stringify(state);
  }

  function exportState(state, nowMs) {
    var out = { app: APP_ID, exportedAt: new Date(nowMs).toISOString() };
    Object.keys(state).forEach(function (k) { out[k] = state[k]; });
    return JSON.stringify(out, null, 2);
  }

  /* 嚴格驗證匯入檔：回傳 { ok, errors, state, summary }。通過後再正規化並套用重置。 */
  function parseImport(text, nowMs) {
    var errors = [];
    var raw;
    try { raw = JSON.parse(text); } catch (e) {
      return { ok: false, errors: ["不是有效的 JSON 檔"] };
    }
    if (!isObj(raw)) return { ok: false, errors: ["檔案內容不是物件"] };
    if (raw.app !== undefined && raw.app !== APP_ID) errors.push("不是任務看板的匯出檔（app 不符）");
    if (raw.version !== VERSION) errors.push("不支援的版本：" + String(raw.version) + "（目前支援 " + VERSION + "）");
    if (!Array.isArray(raw.characters)) errors.push("缺少 characters 陣列");
    else {
      if (raw.characters.length > MAX_CHARACTERS) errors.push("角色數超過上限 " + MAX_CHARACTERS);
      var ids = {};
      raw.characters.forEach(function (c, i) {
        if (!isObj(c) || typeof c.id !== "string" || !CHAR_ID_RE.test(c.id)) errors.push("第 " + (i + 1) + " 個角色的 id 無效");
        else if (ids[c.id]) errors.push("角色 id 重複：" + c.id);
        else ids[c.id] = true;
        if (!isObj(c) || !cleanName(c.name)) errors.push("第 " + (i + 1) + " 個角色缺少名稱");
      });
    }
    if (raw.progress !== undefined && !isObj(raw.progress)) errors.push("progress 格式錯誤");
    if (raw.hidden !== undefined && !Array.isArray(raw.hidden)) errors.push("hidden 格式錯誤");
    if (raw.periodStart !== undefined && (typeof raw.periodStart !== "number" || !isFinite(raw.periodStart))) errors.push("periodStart 格式錯誤");
    if (errors.length) return { ok: false, errors: errors };

    var r = applyWeeklyReset(normalizeState(raw, nowMs), nowMs);
    return { ok: true, errors: [], state: r.state, staleProgress: r.didReset };
  }

  function getCount(state, scrollId, charId) {
    var row = state.progress[scrollId];
    return row && row[charId] ? row[charId] : 0;
  }

  /* 設定次數，夾在 0..limit。回傳新狀態，不修改輸入。 */
  function setCount(state, scrollId, charId, n, limit) {
    var next = clone(state);
    var max = Math.max(1, Math.floor(limit) || 1);
    var v = Math.max(0, Math.min(max, Math.floor(Number(n)) || 0));
    var row = next.progress[scrollId] || {};
    if (v === 0) delete row[charId];
    else row[charId] = v;
    if (Object.keys(row).length) next.progress[scrollId] = row;
    else delete next.progress[scrollId];
    return next;
  }

  function isHidden(state, scrollId) {
    return state.hidden.indexOf(scrollId) !== -1;
  }

  function setHidden(state, scrollId, hide) {
    var next = clone(state);
    next.hidden = next.hidden.filter(function (id) { return id !== scrollId; });
    if (hide) next.hidden.push(scrollId);
    return next;
  }

  function remainingFor(state, scroll, charId) {
    return Math.max(0, scroll.weeklyLimit - getCount(state, scroll.id, charId));
  }

  /* 每個角色本週剩餘：未隱藏卷軸中，剩餘次數總和與未完成卷軸數。 */
  function remainingSummary(state, scrolls) {
    var visible = scrolls.filter(function (s) { return !isHidden(state, s.id); });
    return state.characters.map(function (c) {
      var times = 0, open = 0;
      visible.forEach(function (s) {
        var r = remainingFor(state, s, c.id);
        times += r;
        if (r > 0) open++;
      });
      return { charId: c.id, remainingTimes: times, openScrolls: open, total: visible.length };
    });
  }

  function isScrollIncomplete(state, scroll) {
    return state.characters.some(function (c) { return remainingFor(state, scroll, c.id) > 0; });
  }

  function newCharId(nowMs, rand) {
    var r = typeof rand === "number" ? rand : Math.random();
    return "c" + Math.floor(nowMs).toString(36) + Math.floor(r * 1e9).toString(36);
  }

  function addCharacter(state, name, classId, id) {
    var n = cleanName(name);
    if (!n) throw new Error("請輸入角色名稱");
    if (state.characters.length >= MAX_CHARACTERS) throw new Error("角色數已達上限 " + MAX_CHARACTERS);
    var next = clone(state);
    next.characters.push({ id: id, name: n, classId: classId || "" });
    return next;
  }

  function updateCharacter(state, id, name, classId) {
    var n = cleanName(name);
    if (!n) throw new Error("請輸入角色名稱");
    var next = clone(state);
    next.characters = next.characters.map(function (c) {
      return c.id === id ? { id: id, name: n, classId: classId || "" } : c;
    });
    return next;
  }

  function removeCharacter(state, id) {
    var next = clone(state);
    next.characters = next.characters.filter(function (c) { return c.id !== id; });
    Object.keys(next.progress).forEach(function (sid) {
      delete next.progress[sid][id];
      if (!Object.keys(next.progress[sid]).length) delete next.progress[sid];
    });
    return next;
  }

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  // 價格顯示：null（來源未列出價格）顯示「價格待確認」，不顯示 0。
  function formatPrice(price, currency) {
    if (typeof price !== "number" || !isFinite(price)) return "價格待確認";
    return price + " " + (currency || "");
  }

  return {
    VERSION: VERSION,
    STORAGE_KEY: STORAGE_KEY,
    APP_ID: APP_ID,
    MAX_CHARACTERS: MAX_CHARACTERS,
    WEEK: WEEK,
    periodStart: periodStart,
    nextReset: nextReset,
    formatTaipei: formatTaipei,
    defaultState: defaultState,
    normalizeState: normalizeState,
    applyWeeklyReset: applyWeeklyReset,
    loadState: loadState,
    serialize: serialize,
    exportState: exportState,
    parseImport: parseImport,
    getCount: getCount,
    setCount: setCount,
    isHidden: isHidden,
    setHidden: setHidden,
    remainingFor: remainingFor,
    remainingSummary: remainingSummary,
    isScrollIncomplete: isScrollIncomplete,
    newCharId: newCharId,
    addCharacter: addCharacter,
    updateCharacter: updateCharacter,
    removeCharacter: removeCharacter,
    formatPrice: formatPrice
  };
});
