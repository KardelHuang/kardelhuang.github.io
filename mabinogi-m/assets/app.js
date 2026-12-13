/* 瑪奇M 職業推薦資料：純靜態前端，讀取 data/classes/*.json 後渲染。
 * 所有文字皆以 textContent 寫入，避免資料內容被當成 HTML 執行。 */
(function () {
  "use strict";

  var DATA_DIR = "data/classes/";
  var ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  var app = document.getElementById("app");

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "text") node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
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

  function showError(message) {
    app.replaceChildren(
      el("div", { class: "error", role: "alert" }, [
        el("p", { text: message }),
        el("p", {}, [el("a", { href: "./", text: "← 回職業列表" })])
      ])
    );
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(url || "") ? url : null;
  }

  function sourceList(sources) {
    var ul = el("ul", { class: "sources" });
    (sources || []).forEach(function (s) {
      var href = safeUrl(s.url);
      var link = href
        ? el("a", { href: href, target: "_blank", rel: "noopener noreferrer", text: s.title })
        : el("span", { text: s.title });
      ul.appendChild(el("li", {}, [link, el("span", { class: "muted", text: "（查詢 " + s.accessedAt + "）" })]));
    });
    return ul;
  }

  function table(headers, rows) {
    var thead = el("thead", {}, [el("tr", {}, headers.map(function (h) { return el("th", { scope: "col", text: h }); }))]);
    var tbody = el("tbody", {}, rows.map(function (cells) {
      return el("tr", {}, cells.map(function (c, i) {
        // data-label 供手機版卡片式排版顯示欄位名稱
        return el("td", { "data-label": headers[i] }, [c]);
      }));
    }));
    return el("div", { class: "table-wrap" }, [el("table", {}, [thead, tbody])]);
  }

  function sampleNotice() {
    return el("p", { class: "notice", text: "⚠ 此為示範用假資料，僅用來展示版面，內容不代表遊戲實際推薦。" });
  }

  /* ---------- 首頁：職業列表，依系別分組 ---------- */
  function renderIndex(index) {
    var groups = (index.categories || []).map(function (c) {
      return { id: c.id, name: c.name, classes: [] };
    });
    var byId = {};
    groups.forEach(function (g) { byId[g.id] = g; });
    var other = { id: "", name: "其他", classes: [] };
    (index.classes || []).forEach(function (c) {
      (byId[c.category] || other).classes.push(c);
    });
    if (other.classes.length) groups.push(other);

    var children = [
      el("h1", { text: "職業列表" }),
      el("p", { class: "meta", text: "資料基準：台服　最後更新：" + index.updatedAt })
    ];
    groups.forEach(function (g) {
      if (!g.classes.length) return;
      children.push(el("section", { class: "category" }, [
        el("h2", { text: g.name }),
        el("ul", { class: "class-grid" }, g.classes.map(function (c) {
          return el("li", {}, [el("a", { class: "class-card", href: "class.html?id=" + encodeURIComponent(c.id), text: c.name })]);
        }))
      ]));
    });
    if (children.length === 2) children.push(el("p", { class: "status", text: "目前尚無職業資料。" }));
    app.replaceChildren.apply(app, children);
  }

  /* ---------- 職業頁 ---------- */
  function renderClass(data, index) {
    document.title = data.name + " 推薦符文與技能強化 - 瑪奇M（台服）";
    var category = (index.categories || []).filter(function (c) { return c.id === data.category; })[0];

    var runes = (data.runes || []).map(function (r) {
      var alts = (r.alternatives || []).length
        ? el("ul", { class: "plain" }, r.alternatives.map(function (a) {
            return el("li", {}, [a.name, a.note ? el("span", { class: "muted", text: "：" + a.note }) : null]);
          }))
        : el("span", { class: "muted", text: "—" });
      return [
        el("span", { text: r.slot }),
        el("strong", { text: r.name }),
        el("span", { text: r.reason }),
        alts,
        sourceList(r.sources)
      ];
    });

    var skills = (data.skillEnhancements || []).slice().sort(function (a, b) {
      return a.priority - b.priority;
    }).map(function (s) {
      return [
        el("span", { text: String(s.priority) }),
        el("strong", { text: s.skill }),
        el("ol", { class: "plain-ol" }, s.items.map(function (it) { return el("li", { text: it }); })),
        el("span", { text: s.reason }),
        sourceList(s.sources)
      ];
    });

    var children = [
      el("nav", { class: "breadcrumb" }, [el("a", { href: "./", text: "職業列表" }), " / ", category ? category.name : "", category ? " / " : "", data.name]),
      el("h1", { text: data.name }),
      el("p", { class: "meta", text: "台服版本：" + data.gameVersion + "　資料更新：" + data.updatedAt }),
      data.isSample ? sampleNotice() : null,
      data.summary ? el("p", { text: data.summary }) : null,
      el("section", {}, [
        el("h2", { text: "推薦符文" }),
        runes.length ? table(["部位／槽位", "符文", "推薦理由", "替代選項", "來源"], runes) : el("p", { class: "status", text: "尚無資料。" })
      ]),
      el("section", {}, [
        el("h2", { text: "技能強化" }),
        skills.length ? table(["順序", "技能", "強化項目（依序）", "推薦理由", "來源"], skills) : el("p", { class: "status", text: "尚無資料。" })
      ])
    ].filter(Boolean);
    app.replaceChildren.apply(app, children);
  }

  var page = app.getAttribute("data-page");
  var indexPromise = fetchJson(DATA_DIR + "index.json");

  if (page === "index") {
    indexPromise.then(renderIndex).catch(function (e) {
      showError("職業列表載入失敗：" + e.message);
    });
  } else if (page === "class") {
    var id = new URLSearchParams(location.search).get("id") || "";
    if (!ID_RE.test(id)) {
      showError("找不到這個職業。");
      return;
    }
    Promise.all([fetchJson(DATA_DIR + id + ".json"), indexPromise]).then(function (r) {
      renderClass(r[0], r[1]);
    }).catch(function () {
      showError("找不到職業「" + id + "」的資料。");
    });
  }
})();
