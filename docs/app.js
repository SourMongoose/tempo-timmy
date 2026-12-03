/* TFT Openers — static visualization of best early-game combos. */
(function () {
  "use strict";

  var DATA = window.TFT_DATA;
  if (!DATA) {
    document.body.innerHTML =
      '<p style="padding:40px;color:#93a0b4">Data file not found. Run ' +
      "<code>python generate_site.py</code> to build <code>docs/data.js</code>.</p>";
    return;
  }

  var levelsEl = document.getElementById("level-pills");
  var champBar = document.getElementById("champion-bar");
  var theadEl = document.getElementById("thead");
  var tbodyEl = document.getElementById("tbody");
  var emptyEl = document.getElementById("empty");
  var searchEl = document.getElementById("search");

  var LEVELS = DATA.levels; // [{level, combos:[...]}] ascending
  var currentLevel = LEVELS[0].level;
  var filterSet = {}; // champion name -> true (active filter)
  var sortKey = "win"; // 'win' | 'avg' | 'count' | 'rank'
  var sortAsc = false;

  /* ---------------- helpers ---------------- */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function fmtDate(ms) {
    return new Date(ms).toLocaleString(undefined, {
      year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  }

  function fmtCount(n) {
    return n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n);
  }

  /* ---------------- unit icon rendering ---------------- */

  function initialFallback(name) {
    return el("span", "unit-ico-fallback", name.charAt(0).toUpperCase());
  }

  // Returns a <span class="unit-ico"> containing the champion's square icon,
  // or an initial-letter placeholder when no icon is available / fails to load.
  function iconFragment(name) {
    var ico = el("span", "unit-ico");
    var url = DATA.icons && DATA.icons[name];
    if (url) {
      var img = document.createElement("img");
      img.src = url;
      img.alt = name;
      img.loading = "lazy";
      img.addEventListener("error", function () {
        ico.innerHTML = "";
        ico.appendChild(initialFallback(name));
      });
      ico.appendChild(img);
    } else {
      ico.appendChild(initialFallback(name));
    }
    return ico;
  }

  /* ---------------- header ---------------- */

  function renderMeta() {
    var wrap = document.getElementById("meta-stats");
    var totalGames = 0;
    var totalCombos = 0;
    LEVELS.forEach(function (lv) {
      lv.combos.forEach(function (c) { totalGames += c.count; });
      totalCombos += lv.combos.length;
    });
    var stats = [
      { value: DATA.set, label: "Set" },
      { value: fmtCount(totalGames), label: "Games analyzed" },
      { value: DATA.total_champions, label: "Champions" },
      { value: fmtCount(totalCombos), label: "Opener combos" },
    ];
    stats.forEach(function (s) {
      var div = el("div", "stat");
      div.appendChild(el("b", null, String(s.value)));
      div.appendChild(el("span", null, s.label));
      wrap.appendChild(div);
    });
    document.getElementById("footer-updated").textContent =
      "Last updated " + fmtDate(DATA.updated) + ".";
  }

  /* ---------------- level pills ---------------- */

  function renderPills() {
    levelsEl.innerHTML = "";
    LEVELS.forEach(function (lv) {
      var btn = el("button", "pill" + (lv.level === currentLevel ? " active" : ""), "Lvl " + lv.level);
      btn.setAttribute("role", "tab");
      btn.addEventListener("click", function () {
        currentLevel = lv.level;
        filterSet = {};
        searchEl.value = "";
        renderPills();
        renderChampionBar();
        renderTable();
      });
      levelsEl.appendChild(btn);
    });
  }

  /* ---------------- champion quick filter bar ---------------- */

  function levelCombos() {
    for (var i = 0; i < LEVELS.length; i++) {
      if (LEVELS[i].level === currentLevel) return LEVELS[i].combos;
    }
    return [];
  }

  function topChampions(combos, n) {
    var freq = {};
    combos.forEach(function (c) {
      c.units.forEach(function (u) { freq[u] = (freq[u] || 0) + c.count; });
    });
    return Object.keys(freq)
      .sort(function (a, b) { return freq[b] - freq[a] || a.localeCompare(b); })
      .slice(0, n);
  }

  function renderChampionBar() {
    champBar.innerHTML = "";
    topChampions(levelCombos(), 12).forEach(function (name) {
      var btn = el("button", "champ");
      btn.appendChild(iconFragment(name));
      btn.appendChild(document.createTextNode(name));
      if (filterSet[name]) btn.classList.add("active");
      btn.addEventListener("click", function () {
        if (filterSet[name]) delete filterSet[name];
        else filterSet[name] = true;
        renderChampionBar();
        renderTable();
      });
      champBar.appendChild(btn);
    });
  }

  /* ---------------- table ---------------- */

  var COLUMNS = [
    { key: "rank", label: "Rank" },
    { key: "none", label: "Openers" },
    { key: "win", label: "Win rate" },
    { key: "avg", label: "Avg place" },
    { key: "count", label: "Games" },
  ];

  function matchesFilter(c) {
    for (var u in filterSet) if (c.units.indexOf(u) === -1) return false;
    var q = searchEl.value.trim().toLowerCase();
    if (q) return c.units.some(function (n) { return n.toLowerCase().indexOf(q) !== -1; });
    return true;
  }

  function renderHeader() {
    theadEl.innerHTML = "";
    COLUMNS.forEach(function (col) {
      var th = el("th", null, col.label);
      th.setAttribute("data-key", col.key);
      if (sortKey === col.key) th.appendChild(el("span", "caret", sortAsc ? "▲" : "▼"));
      th.addEventListener("click", function () {
        sortAsc = sortKey === col.key ? !sortAsc : col.key === "avg";
        sortKey = col.key;
        renderHeader();
        renderTable();
      });
      theadEl.appendChild(th);
    });
  }

  function sortCombos(combos) {
    var sorted = combos.slice();
    var mult = sortAsc ? 1 : -1;
    var cmp;
    if (sortKey === "win") cmp = function (a, b) { return (a.win - b.win) * mult; };
    else if (sortKey === "avg") cmp = function (a, b) { return (a.avg - b.avg) * mult; };
    else if (sortKey === "count") cmp = function (a, b) { return (a.count - b.count) * mult; };
    else cmp = function () { return 0; };
    return sorted.sort(cmp);
  }

  function renderTable() {
    var sorted = sortCombos(levelCombos().filter(matchesFilter));
    tbodyEl.innerHTML = "";
    emptyEl.hidden = sorted.length > 0;

    sorted.forEach(function (c, idx) {
      var row = el("tr");

      row.appendChild(el("td", "rank" + (idx < 3 ? " top" : ""), String(idx + 1)));

      var unitTd = el("td");
      var wrap = el("div", "unit-chips");
      c.units.forEach(function (name) {
        var chip = el("span", "unit-chip" + (filterSet[name] ? " focus" : ""));
        chip.appendChild(iconFragment(name));
        chip.appendChild(document.createTextNode(name));
        chip.addEventListener("click", function () {
          filterSet = {};
          filterSet[name] = true;
          renderChampionBar();
          renderTable();
        });
        wrap.appendChild(chip);
      });
      unitTd.appendChild(wrap);
      row.appendChild(unitTd);

      var winTd = el("td", "num win-cell");
      var barWrap = el("div", "win-bar-wrap");
      var bar = el("div", "win-bar");
      var fill = el("i", null);
      fill.style.width = Math.round(c.win * 100) + "%";
      bar.appendChild(fill);
      barWrap.appendChild(bar);
      barWrap.appendChild(el("span", "win-pct", (c.win * 100).toFixed(1) + "%"));
      winTd.appendChild(barWrap);
      row.appendChild(winTd);

      row.appendChild(el("td", "num", c.avg.toFixed(2)));

      var gamesTd = el("td", "num games");
      gamesTd.innerHTML = fmtCount(c.count) + ' <span class="games">(' + c.count.toLocaleString() + ")</span>";
      row.appendChild(gamesTd);

      tbodyEl.appendChild(row);
    });
  }

  /* ---------------- init ---------------- */

  searchEl.addEventListener("input", renderTable);

  renderMeta();
  renderPills();
  renderChampionBar();
  renderHeader();
  renderTable();
})();
