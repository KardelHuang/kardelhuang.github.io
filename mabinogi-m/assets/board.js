/* 瑪奇M 任務看板：畫面與 localStorage。邏輯在 board-core.js（純函式、有單元測試）。
 * 所有文字皆以 textContent 寫入，避免資料或使用者輸入被當成 HTML 執行。 */
(function () {
  "use strict";

  var C = window.BoardCore;
  var app = document.getElementById("app");
  var KEY = C.STORAGE_KEY;

  var state;
  var data;          // quest-scrolls.json
  var classIndex;    // classes/index.json（失敗時為空清單）
  var editingId = null;
  var flash = null;  // { text, kind }
  var storageWarned = false;

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === "text") node.textContent = v;
        else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
        else if (k === "checked" || k === "selected" || k === "value") node[k] = v;
        else node.setAttribute(k, v === true ? "" : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function fetchJson(path) {
    return fetch(path, { cache: "no-cache" }).then(function (res) {
      if (!res.ok) throw new Error(path + "（HTTP " + res.status + "）");
      return res.json();
    });
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(url || "") ? url : null;
  }

  /* ---------- localStorage ---------- */

  function readStorage() {
    try { return window.localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function save() {
    try {
      window.localStorage.setItem(KEY, C.serialize(state));
    } catch (e) {
      if (!storageWarned) {
        storageWarned = true;
        flash = { kind: "error", text: "無法寫入瀏覽器儲存空間（可能是無痕模式或空間已滿），重新整理後進度會遺失。" };
      }
    }
  }

  function loadFromStorage() {
    var text = readStorage();
    var r = C.loadState(text, Date.now());
    state = r.state;
    if (r.corrupt) {
      try { window.localStorage.setItem(KEY + ".corrupt-backup", text); } catch (e) { /* 忽略 */ }
      flash = { kind: "error", text: "先前儲存的進度格式錯誤，已改用空白看板（原始資料備份在 localStorage 的「" + KEY + ".corrupt-backup」）。" };
    } else if (r.didReset) {
      flash = { kind: "info", text: "已過每週重置時間，本週勾選已清空（角色與隱藏設定保留）。" };
    }
    save();
  }

  /* 開著分頁跨過重置點時，下一次操作或回到分頁時清空 */
  function ensureCurrentPeriod() {
    var r = C.applyWeeklyReset(state, Date.now());
    if (!r.didReset) return false;
    state = r.state;
    flash = { kind: "info", text: "已過每週重置時間，本週勾選已清空（角色與隱藏設定保留）。" };
    save();
    return true;
  }

  function commit(fn, focusKey) {
    ensureCurrentPeriod();
    try {
      state = fn(state);
    } catch (e) {
      flash = { kind: "error", text: e.message };
    }
    save();
    render(focusKey);
  }

  /* ---------- 資料查詢 ---------- */

  function className(id) {
    var c = (classIndex.classes || []).filter(function (x) { return x.id === id; })[0];
    return c ? c.name : "";
  }

  function regionList() {
    return data.regions || [];
  }

  function scrollsOf(regionId) {
    return (data.scrolls || []).filter(function (s) { return s.region === regionId; });
  }

  /* ---------- 畫面 ---------- */

  function render(focusKey) {
    var nowMs = Date.now();
    var children = [
      el("nav", { class: "breadcrumb" }, [el("a", { href: "./", text: "職業列表" }), " / 任務看板"]),
      el("h1", { text: "每週任務卷軸看板" }),
      el("p", { class: "meta", text: "資料基準：台服　卷軸資料更新：" + data.updatedAt +
        "　每週一 06:00（台北時間）重置　下次重置：" + C.formatTaipei(C.nextReset(nowMs)) }),
      data.isSample ? el("p", { class: "notice", text: "⚠ 目前的卷軸清單是示範用假資料，僅用來展示看板功能。" }) : null,
      flash ? el("p", { class: flash.kind === "error" ? "error" : "notice", role: flash.kind === "error" ? "alert" : "status", text: flash.text }) : null,
      renderCharacters(),
      renderToolbar(),
      renderSummary(),
      renderBoard()
    ].filter(Boolean);
    app.replaceChildren.apply(app, children);
    flash = null;
    if (focusKey) {
      var target = app.querySelector('[data-focus="' + focusKey + '"]');
      if (target) target.focus();
    }
  }

  function classSelect(selected) {
    var sel = el("select", { id: "char-class", name: "classId" }, [el("option", { value: "", text: "（未選）" })]);
    var byCat = {};
    (classIndex.classes || []).forEach(function (c) {
      (byCat[c.category || ""] = byCat[c.category || ""] || []).push(c);
    });
    var cats = (classIndex.categories || []).concat([{ id: "", name: "其他" }]);
    cats.forEach(function (cat) {
      var list = byCat[cat.id];
      if (!list) return;
      sel.appendChild(el("optgroup", { label: cat.name }, list.map(function (c) {
        return el("option", { value: c.id, text: c.name, selected: c.id === selected });
      })));
    });
    return sel;
  }

  function renderCharacters() {
    var editing = editingId && state.characters.filter(function (c) { return c.id === editingId; })[0];
    if (editingId && !editing) editingId = null;
    var full = !editing && state.characters.length >= C.MAX_CHARACTERS;

    var nameInput = el("input", {
      id: "char-name", name: "name", type: "text", maxlength: "30", required: true,
      placeholder: "角色名稱", autocomplete: "off", value: editing ? editing.name : "", "data-focus": "char-name"
    });
    var classSel = classSelect(editing ? editing.classId : "");

    var form = el("form", {
      class: "char-form",
      onsubmit: function (ev) {
        ev.preventDefault();
        var name = nameInput.value, classId = classSel.value;
        if (editing) {
          var id = editing.id;
          editingId = null;
          commit(function (s) { return C.updateCharacter(s, id, name, classId); }, "edit-" + id);
        } else {
          commit(function (s) { return C.addCharacter(s, name, classId, C.newCharId(Date.now())); }, "char-name");
        }
      }
    }, [
      el("label", { for: "char-name", text: "名稱" }), nameInput,
      el("label", { for: "char-class", text: "職業" }), classSel,
      el("button", { type: "submit", class: "btn primary", disabled: full, text: editing ? "儲存變更" : "新增角色" }),
      editing ? el("button", { type: "button", class: "btn", text: "取消", onclick: function () { editingId = null; render("char-name"); } }) : null
    ]);

    var list = el("ul", { class: "char-list" }, state.characters.map(function (c, i) {
      var cls = className(c.classId);
      return el("li", { class: c.id === editingId ? "editing" : null }, [
        el("span", { class: "char-name", text: c.name }),
        cls ? el("span", { class: "muted", text: cls }) : null,
        el("span", { class: "char-actions" }, [
          el("button", { type: "button", class: "btn small", "aria-label": "左移 " + c.name, title: "左移", disabled: i === 0, text: "←",
            onclick: function () { commit(function (s) { return move(s, c.id, -1); }, "left-" + c.id); }, "data-focus": "left-" + c.id }),
          el("button", { type: "button", class: "btn small", "aria-label": "右移 " + c.name, title: "右移", disabled: i === state.characters.length - 1, text: "→",
            onclick: function () { commit(function (s) { return move(s, c.id, 1); }, "right-" + c.id); }, "data-focus": "right-" + c.id }),
          el("button", { type: "button", class: "btn small", "data-focus": "edit-" + c.id, text: "編輯",
            onclick: function () { editingId = c.id; render("char-name"); } }),
          el("button", { type: "button", class: "btn small danger", text: "刪除",
            onclick: function () {
              if (!window.confirm("確定刪除角色「" + c.name + "」？此角色本週的勾選也會一併刪除。")) return;
              if (editingId === c.id) editingId = null;
              commit(function (s) { return C.removeCharacter(s, c.id); }, "char-name");
            } })
        ])
      ]);
    }));

    return el("section", { class: "chars" }, [
      el("h2", { text: "角色（" + state.characters.length + "／" + C.MAX_CHARACTERS + "）" }),
      state.characters.length ? list : el("p", { class: "status", text: "還沒有角色，先新增你的角色（例如 6 個）。" }),
      full ? el("p", { class: "muted", text: "已達角色上限。" }) : null,
      form
    ]);
  }

  function move(s, id, delta) {
    var next = JSON.parse(JSON.stringify(s));
    var i = next.characters.map(function (c) { return c.id; }).indexOf(id);
    var j = i + delta;
    if (i < 0 || j < 0 || j >= next.characters.length) return s;
    var tmp = next.characters[i];
    next.characters[i] = next.characters[j];
    next.characters[j] = tmp;
    return next;
  }

  function setUi(key, value, focusKey) {
    commit(function (s) {
      var next = JSON.parse(JSON.stringify(s));
      next.ui[key] = value;
      return next;
    }, focusKey);
  }

  function renderToolbar() {
    var regions = regionList();
    var regionValue = state.ui.region;
    if (regionValue !== "all" && !regions.some(function (r) { return r.id === regionValue; })) regionValue = "all";

    var fileInput = el("input", {
      type: "file", accept: ".json,application/json", class: "visually-hidden", tabindex: "-1", "aria-hidden": "true",
      onchange: function (ev) {
        var file = ev.target.files && ev.target.files[0];
        if (file) importFile(file);
        ev.target.value = "";
      }
    });

    return el("section", { class: "toolbar", "aria-label": "篩選與備份" }, [
      el("label", {}, [
        "地區 ",
        el("select", {
          "data-focus": "region",
          onchange: function (ev) { setUi("region", ev.target.value, "region"); }
        }, [el("option", { value: "all", text: "全部地區", selected: regionValue === "all" })].concat(regions.map(function (r) {
          return el("option", { value: r.id, text: r.name, selected: regionValue === r.id });
        })))
      ]),
      el("label", { class: "check" }, [
        el("input", { type: "checkbox", checked: state.ui.onlyIncomplete, "data-focus": "only-incomplete",
          onchange: function (ev) { setUi("onlyIncomplete", ev.target.checked, "only-incomplete"); } }),
        " 只看未完成"
      ]),
      el("label", { class: "check" }, [
        el("input", { type: "checkbox", checked: state.ui.showHidden, "data-focus": "show-hidden",
          onchange: function (ev) { setUi("showHidden", ev.target.checked, "show-hidden"); } }),
        " 顯示已隱藏（" + state.hidden.filter(function (id) { return (data.scrolls || []).some(function (s) { return s.id === id; }); }).length + "）"
      ]),
      el("span", { class: "toolbar-actions" }, [
        el("button", { type: "button", class: "btn", text: "匯出 JSON", onclick: exportFile }),
        el("button", { type: "button", class: "btn", text: "匯入 JSON", onclick: function () { fileInput.click(); } }),
        fileInput
      ])
    ]);
  }

  function renderSummary() {
    if (!state.characters.length) return null;
    var rows = C.remainingSummary(state, data.scrolls || []);
    return el("section", { class: "summary", "aria-label": "本週剩餘" }, [
      el("h2", { text: "本週剩餘" }),
      el("p", { class: "muted", text: "全部地區、不含已隱藏卷軸。" }),
      el("ul", { class: "summary-list" }, rows.map(function (r, i) {
        var c = state.characters[i];
        return el("li", { class: r.remainingTimes === 0 ? "all-done" : null }, [
          el("span", { class: "char-name", text: c.name }),
          el("strong", { text: r.remainingTimes === 0 ? "全部完成" : "剩 " + r.remainingTimes + " 次" }),
          el("span", { class: "muted", text: "未完成 " + r.openScrolls + "／" + r.total + " 張" })
        ]);
      }))
    ]);
  }

  function renderBoard() {
    if (!state.characters.length) return null;
    var regions = regionList();
    var selected = state.ui.region;
    if (selected !== "all") regions = regions.filter(function (r) { return r.id === selected; });
    if (!regions.length) regions = regionList();

    var sections = regions.map(function (region) {
      var rows = scrollsOf(region.id).filter(function (s) {
        if (C.isHidden(state, s.id) && !state.ui.showHidden) return false;
        if (state.ui.onlyIncomplete && !C.isScrollIncomplete(state, s)) return false;
        return true;
      });
      var body = rows.length
        ? boardTable(rows)
        : el("p", { class: "status", text: state.ui.onlyIncomplete ? "這個地區的卷軸本週都完成了。" : "這個地區沒有可顯示的卷軸。" });
      return el("section", { class: "region" }, [el("h2", { text: region.name }), body]);
    });
    return el("div", { class: "board" }, sections);
  }

  function boardTable(scrolls) {
    var headers = ["卷軸"].concat(state.characters.map(function (c) { return c.name; }));
    var thead = el("thead", {}, [el("tr", {}, headers.map(function (h) { return el("th", { scope: "col", text: h }); }))]);
    var tbody = el("tbody", {}, scrolls.map(function (s) {
      var hidden = C.isHidden(state, s.id);
      var cells = [el("th", { scope: "row", "data-label": "卷軸", class: "scroll-cell" }, [scrollInfo(s, hidden)])];
      state.characters.forEach(function (c) {
        cells.push(el("td", { "data-label": c.name, class: "check-cell" }, [progressControl(s, c)]));
      });
      return el("tr", { class: [hidden ? "is-hidden" : "", C.isScrollIncomplete(state, s) ? "" : "is-done"].join(" ").trim() || null }, cells);
    }));
    return el("div", { class: "table-wrap" }, [el("table", { class: "board-table" }, [thead, tbody])]);
  }

  function scrollInfo(s, hidden) {
    var sources = el("ul", { class: "sources" }, (s.sources || []).map(function (src) {
      var href = safeUrl(src.url);
      var link = href
        ? el("a", { href: href, target: "_blank", rel: "noopener noreferrer", text: src.title })
        : el("span", { text: src.title });
      return el("li", {}, [link, el("span", { class: "muted", text: "（查詢 " + src.accessedAt + "）" })]);
    }));
    return el("div", {}, [
      el("strong", { class: "scroll-name", text: s.name }),
      hidden ? el("span", { class: "tag", text: "已隱藏" }) : null,
      el("div", { class: "muted small", text: s.npc + "・" + C.formatPrice(s.price, s.currency) + "・每週 " + s.weeklyLimit + " 次" }),
      el("details", {}, [
        el("summary", { text: "任務內容與獎勵" }),
        el("p", { text: s.objective }),
        el("p", { text: "獎勵：" + (s.rewards || []).join("、") }),
        s.note ? el("p", { class: "muted", text: s.note }) : null,
        sources
      ]),
      el("button", {
        type: "button", class: "btn small", "data-focus": "hide-" + s.id,
        text: hidden ? "取消隱藏" : "隱藏",
        title: hidden ? "重新列入看板與剩餘數量" : "不打算做這張卷軸：從看板與剩餘數量中排除",
        onclick: function () {
          // 隱藏後該列會消失（未勾「顯示已隱藏」時），焦點移到該勾選框
          var focusKey = !hidden && !state.ui.showHidden ? "show-hidden" : "hide-" + s.id;
          commit(function (st) { return C.setHidden(st, s.id, !hidden); }, focusKey);
        }
      })
    ]);
  }

  function progressControl(s, c) {
    var count = C.getCount(state, s.id, c.id);
    var key = "p-" + s.id + "-" + c.id;
    var label = c.name + "：" + s.name + " 本週已完成";
    if (s.weeklyLimit <= 1) {
      return el("input", {
        type: "checkbox", checked: count >= 1, "aria-label": label, "data-focus": key,
        onchange: function (ev) {
          var v = ev.target.checked ? 1 : 0;
          commit(function (st) { return C.setCount(st, s.id, c.id, v, s.weeklyLimit); }, key);
        }
      });
    }
    var opts = [];
    for (var i = 0; i <= s.weeklyLimit; i++) {
      opts.push(el("option", { value: String(i), text: i + "／" + s.weeklyLimit, selected: i === count }));
    }
    return el("select", {
      class: count >= s.weeklyLimit ? "count done" : "count", "aria-label": label + "次數", "data-focus": key,
      onchange: function (ev) {
        var v = Number(ev.target.value);
        commit(function (st) { return C.setCount(st, s.id, c.id, v, s.weeklyLimit); }, key);
      }
    }, opts);
  }

  /* ---------- 匯出／匯入 ---------- */

  function exportFile() {
    ensureCurrentPeriod();
    var now = Date.now();
    var blob = new Blob([C.exportState(state, now)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var stamp = C.formatTaipei(now).replace(/[^0-9]/g, "").slice(0, 12);
    var a = el("a", { href: url, download: "mabinogi-m-quest-board-" + stamp + ".json" });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function importFile(file) {
    if (file.size > 1024 * 1024) {
      flash = { kind: "error", text: "匯入失敗：檔案過大（上限 1 MB）。" };
      render();
      return;
    }
    file.text().then(function (text) {
      var r = C.parseImport(text, Date.now());
      if (!r.ok) {
        flash = { kind: "error", text: "匯入失敗：" + r.errors.slice(0, 5).join("；") };
        render();
        return;
      }
      var msg = "匯入會覆蓋目前的看板資料：\n" +
        "目前 " + state.characters.length + " 個角色 → 匯入 " + r.state.characters.length + " 個角色。" +
        (r.staleProgress ? "\n匯入檔的勾選屬於已重置的週期，將不會還原勾選。" : "") +
        "\n\n確定要匯入嗎？";
      if (!window.confirm(msg)) return;
      state = r.state;
      editingId = null;
      flash = { kind: "info", text: "已匯入 " + state.characters.length + " 個角色。" };
      save();
      render();
    }).catch(function () {
      flash = { kind: "error", text: "匯入失敗：無法讀取檔案。" };
      render();
    });
  }

  /* ---------- 啟動 ---------- */

  function onExternalChange() {
    // 其他分頁改了進度，或回到分頁時已跨過重置點
    loadFromStorage();
    render();
  }

  loadFromStorage();

  Promise.all([
    fetchJson("data/quest-scrolls.json"),
    fetchJson("data/classes/index.json").catch(function () { return { categories: [], classes: [] }; })
  ]).then(function (r) {
    data = r[0];
    classIndex = r[1];
    render();
    window.addEventListener("storage", function (ev) {
      if (ev.key === KEY) onExternalChange();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && ensureCurrentPeriod()) render();
    });
    setInterval(function () { if (ensureCurrentPeriod()) render(); }, 60 * 1000);
  }).catch(function (e) {
    app.replaceChildren(el("div", { class: "error", role: "alert" }, [
      el("p", { text: "任務卷軸資料載入失敗：" + e.message }),
      el("p", {}, [el("a", { href: "./", text: "← 回職業列表" })])
    ]));
  });
})();
