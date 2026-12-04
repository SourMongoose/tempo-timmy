/* Tempo Timmy — static visualization of best early-game TFT combos. */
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
  var MIN_GAMES = DATA.minGames || 50;
  // Data arrives sorted by win rate. Only boards with enough aggregated games
  // are ranked and shown in the opener views; smaller samples still contribute
  // to the Unit and Trait aggregate stats.
  LEVELS.forEach(function (lv) {
    var rank = 0;
    lv.combos.forEach(function (c) {
      if (c.count >= MIN_GAMES) c.rank = ++rank;
    });
  });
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
    if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
    return n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n);
  }

  /* ---------------- unit icon rendering ---------------- */

  function initialFallback(name) {
    return el("span", "unit-ico-fallback", name.charAt(0).toUpperCase());
  }

  // Trait icons come from MetaTFT's trait CDN, keyed by the trait's icon asset.
  function traitIconFragment(name) {
    var ico = el("span", "unit-ico trait-ico");
    var def = DATA.traits && DATA.traits[name];
    var url = def && def.icon;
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
    LEVELS.forEach(function (lv) {
      lv.combos.forEach(function (c) { totalGames += c.count; });
    });
    var stats = [
      { value: DATA.set, label: "Set" },
      { value: fmtCount(totalGames), label: "Games analyzed" },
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
        renderPills();
        renderCostFilter();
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

  function qualifiedCombos(combos) {
    return combos.filter(function (c) { return c.count >= MIN_GAMES; });
  }

  // Unit filter bar grouped by champion cost (1/2/3), icon-only chips.
  var FILTER_COSTS = [1, 2, 3];

  function renderCostFilter() {
    champBar.innerHTML = "";
    var byCost = {};
    qualifiedCombos(levelCombos()).forEach(function (c) {
      c.units.forEach(function (name) {
        var cost = DATA.costs && DATA.costs[name];
        if (FILTER_COSTS.indexOf(cost) !== -1) byCost[name] = cost;
      });
    });

    // Keep active filters visible even if the selected champion is not part of
    // the current level, so they can still be toggled off.
    var costsToShow = FILTER_COSTS.slice();
    Object.keys(filterSet).forEach(function (name) {
      var cost = DATA.costs && DATA.costs[name];
      if (cost == null) return;
      byCost[name] = cost;
      if (costsToShow.indexOf(cost) === -1) costsToShow.push(cost);
    });
    costsToShow.sort(function (a, b) { return a - b; });

    var names = Object.keys(byCost).sort(function (a, b) { return a.localeCompare(b); });

    costsToShow.forEach(function (cost) {
      var section = el("div", "cost-section");
      section.appendChild(el("span", "cost-label", cost + "-cost"));
      var row = el("div", "cost-champs");
      names.forEach(function (name) {
        if (byCost[name] !== cost) return;
        var btn = el("button", "champ" + (filterSet[name] ? " active" : "") + " cost-" + cost);
        btn.title = name;
        btn.setAttribute("aria-label", name);
        btn.appendChild(iconFragment(name));
        btn.addEventListener("click", function () {
          if (filterSet[name]) delete filterSet[name];
          else filterSet[name] = true;
          renderCostFilter();
          renderTable();
        });
        row.appendChild(btn);
      });
      section.appendChild(row);
      champBar.appendChild(section);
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

  function costRank(name) {
    var cost = DATA.costs && DATA.costs[name];
    return cost == null || cost === 0 ? Infinity : cost;
  }

  // Order each board by cost (1→5), with 0-cost/special units on the right.
  function unitsByCost(units) {
    return units.slice().sort(function (a, b) {
      var diff = costRank(a) - costRank(b);
      return diff || a.localeCompare(b);
    });
  }

  function renderHeader() {
    theadEl.innerHTML = "";
    COLUMNS.forEach(function (col) {
      var sortable = col.key !== "none";
      var th = el("th", sortable ? null : "no-sort", col.label);
      th.setAttribute("data-key", col.key);
      if (!sortable) {
        theadEl.appendChild(th);
        return;
      }
      if (sortKey === col.key) th.appendChild(el("span", "caret", sortAsc ? "▲" : "▼"));
      th.addEventListener("click", function () {
        sortAsc = sortKey === col.key
          ? !sortAsc
          : (col.key === "avg" || col.key === "rank");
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
    else if (sortKey === "rank") cmp = function (a, b) { return (a.rank - b.rank) * mult; };
    else cmp = function () { return 0; };
    return sorted.sort(cmp);
  }

  function renderTable() {
    var sorted = sortCombos(qualifiedCombos(levelCombos()).filter(matchesFilter));
    tbodyEl.innerHTML = "";
    emptyEl.hidden = sorted.length > 0;

    sorted.forEach(function (c, idx) {
      var row = el("tr");

      row.appendChild(el("td", "rank" + (c.rank <= 3 ? " top" : ""), String(c.rank)));

      var unitTd = el("td");
      var wrap = el("div", "unit-chips");
      unitsByCost(c.units).forEach(function (name) {
        var cost = DATA.costs && DATA.costs[name];
        var chip = el("span", "unit-chip" + (filterSet[name] ? " focus" : "") + (cost != null ? " cost-" + cost : ""));
        chip.appendChild(iconFragment(name));
        chip.appendChild(document.createTextNode(name));
        chip.title = filterSet[name] ? "Clear " + name + " filter" : "Filter by " + name;
        chip.addEventListener("click", function () {
          if (filterSet[name]) {
            delete filterSet[name];
          } else {
            filterSet = {};
            filterSet[name] = true;
          }
          renderCostFilter();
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
      var pct = Math.max(0, Math.min(1, c.win));
      fill.style.width = Math.round(pct * 100) + "%";
      // Red at 0% through orange/yellow to green at 100%. The gamma curve keeps
      // typical sub-40% win rates clearly red instead of yellow.
      var tone = Math.pow(pct, 1.8);
      fill.style.background = "hsl(" + Math.round(tone * 140) + ", 66%, 45%)";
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

  /* ---------------- tabs ---------------- */

  var TABS = [
    { key: "openers", label: "Openers", view: "openers-view" },
    { key: "units", label: "Units", view: "units-view" },
    { key: "traits", label: "Traits", view: "traits-view" },
  ];
  var currentTab = "openers";
  var tabsEl = document.getElementById("tabs");

  // The Units and Traits views always use the level 4 board data.
  var L4_COMBOS = (function () {
    for (var i = 0; i < LEVELS.length; i++) {
      if (LEVELS[i].level === 4) return LEVELS[i].combos;
    }
    return [];
  })();

  function renderTabs() {
    tabsEl.innerHTML = "";
    TABS.forEach(function (tab) {
      var btn = el("button", "tab" + (tab.key === currentTab ? " active" : ""), tab.label);
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", tab.key === currentTab ? "true" : "false");
      btn.addEventListener("click", function () { showTab(tab.key); });
      tabsEl.appendChild(btn);
    });
  }

  function showTab(key) {
    currentTab = key;
    TABS.forEach(function (tab) {
      document.getElementById(tab.view).hidden = tab.key !== key;
    });
    updateHero(key);
    renderTabs();
    if (key === "units") renderUnits();
    else if (key === "traits") renderTraits();
  }

  var HERO = {
    openers: {
      title: "Best Openers",
      sub: "Highest win-rate early boards, aggregated across the meta comp tier list. Click a champion to focus combos containing it.",
    },
    units: {
      title: "Unit Stats",
      sub: "Every 1, 2, and 3 cost unit on level 4 boards, with games and win rates. Click a unit to see its top boards.",
    },
    traits: {
      title: "Traits",
      sub: "Traits you can activate on level 4 boards, with the boards that use them. Click a trait to see its top boards.",
    },
  };

  function updateHero(key) {
    var hero = HERO[key] || HERO.openers;
    var titleEl = document.getElementById("hero-title");
    var subEl = document.getElementById("hero-sub");
    if (titleEl) titleEl.textContent = hero.title;
    if (subEl) subEl.textContent = hero.sub;
  }

  function bindRowToggle(tr, expanded, toggle) {
    tr.tabIndex = 0;
    tr.setAttribute("aria-expanded", expanded ? "true" : "false");
    tr.addEventListener("click", toggle);
    tr.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
  }

  /* ---------------- shared sort / board helpers ---------------- */

  function compareRows(a, b, key, asc) {
    var mult = asc ? 1 : -1;
    if (key === "name") return a.name.localeCompare(b.name) * mult;
    if (key === "breaks") {
      if (a.minUnits !== b.minUnits) return (a.minUnits - b.minUnits) * mult;
      return a.name.localeCompare(b.name);
    }
    var av = a[key];
    var bv = b[key];
    if (av == null && bv == null) return a.name.localeCompare(b.name);
    if (av == null) return 1; // rows without data always sort last
    if (bv == null) return -1;
    return (av - bv) * mult;
  }

  function winCell(win) {
    var td = el("td", "num win-cell");
    var barWrap = el("div", "win-bar-wrap");
    var bar = el("div", "win-bar");
    var fill = el("i", null);
    var pct = Math.max(0, Math.min(1, win));
    fill.style.width = Math.round(pct * 100) + "%";
    var tone = Math.pow(pct, 1.8);
    fill.style.background = "hsl(" + Math.round(tone * 140) + ", 66%, 45%)";
    bar.appendChild(fill);
    barWrap.appendChild(bar);
    barWrap.appendChild(el("span", "win-pct", (win * 100).toFixed(1) + "%"));
    td.appendChild(barWrap);
    return td;
  }

  function topBoards(combos) {
    var eligible = qualifiedCombos(combos);
    var popular = eligible.slice().sort(function (a, b) {
      return b.count - a.count || b.win - a.win;
    }).slice(0, 5);
    var best = eligible.slice().sort(function (a, b) {
      return b.win - a.win || b.count - a.count;
    }).slice(0, 5);
    return { popular: popular, best: best };
  }

  function boardItem(c) {
    var item = el("div", "board-item");
    var units = el("div", "board-units");
    unitsByCost(c.units).forEach(function (name) {
      var ico = iconFragment(name);
      var cost = DATA.costs && DATA.costs[name];
      ico.classList.add("board-ico");
      if (cost != null) ico.classList.add("cost-" + cost);
      ico.title = name;
      units.appendChild(ico);
    });
    item.appendChild(units);
    var meta = el("div", "board-meta");
    meta.appendChild(el("span", "board-rank", "#" + c.rank));
    meta.appendChild(el("span", "board-win", (c.win * 100).toFixed(1) + "%"));
    meta.appendChild(el("span", "board-games", fmtCount(c.count) + " games"));
    item.appendChild(meta);
    return item;
  }

  function detailRow(combos, colspan) {
    var row = el("tr", "detail-row");
    var td = el("td");
    td.colSpan = colspan;
    var panel = el("div", "detail-panel");
    var top = topBoards(combos);

    if (!top.popular.length) {
      td.appendChild(el("p", "detail-empty", "No level 4 boards with " + MIN_GAMES + "+ games."));
      row.appendChild(td);
      return row;
    }
    [
      { title: "Most popular", items: top.popular },
      { title: "Top win rate", items: top.best },
    ].forEach(function (group) {
      var col = el("div", "detail-col");
      col.appendChild(el("h4", null, group.title));
      var list = el("div", "board-list");
      group.items.forEach(function (c) { list.appendChild(boardItem(c)); });
      col.appendChild(list);
      panel.appendChild(col);
    });

    td.appendChild(panel);
    row.appendChild(td);
    return row;
  }

  /* ---------------- units view ---------------- */

  function buildUnitRows() {
    var map = {};
    Object.keys(DATA.costs || {}).forEach(function (name) {
      var cost = DATA.costs[name];
      if (cost !== 1 && cost !== 2 && cost !== 3) return;
      map[name] = { name: name, cost: cost, count: 0, winSum: 0, avgSum: 0, combos: [] };
    });

    L4_COMBOS.forEach(function (c) {
      var seen = {};
      c.units.forEach(function (name) {
        if (seen[name] || !map[name]) return;
        seen[name] = true;
        var row = map[name];
        row.count += c.count;
        row.winSum += c.win * c.count;
        row.avgSum += c.avg * c.count;
        row.combos.push(c);
      });
    });

    return Object.keys(map).map(function (name) {
      var row = map[name];
      row.win = row.count ? row.winSum / row.count : null;
      row.avg = row.count ? row.avgSum / row.count : null;
      return row;
    });
  }

  var unitRows = buildUnitRows();
  var UNIT_COLUMNS = [
    { key: "name", label: "Unit" },
    { key: "cost", label: "Cost" },
    { key: "count", label: "Games" },
    { key: "win", label: "Win rate" },
    { key: "avg", label: "Avg place" },
  ];
  var unitSortKey = "win";
  var unitSortAsc = false;
  var expandedUnit = null;
  var unitCosts = { 1: false, 2: false, 3: false };
  var unitSearchEl = document.getElementById("unit-search");
  var unitCostFiltersEl = document.getElementById("unit-cost-filters");
  var unitsThead = document.getElementById("units-thead");
  var unitsTbody = document.getElementById("units-tbody");
  var unitsEmpty = document.getElementById("units-empty");

  function renderUnitCostFilters() {
    unitCostFiltersEl.innerHTML = "";
    [1, 2, 3].forEach(function (cost) {
      var btn = el("button", "cost-pill cost-" + cost + (unitCosts[cost] ? " active" : ""), cost + "-cost");
      btn.type = "button";
      btn.setAttribute("aria-pressed", unitCosts[cost] ? "true" : "false");
      btn.title = unitCosts[cost]
        ? "Remove the " + cost + "-cost filter"
        : "Show only " + cost + "-cost units";
      btn.addEventListener("click", function () {
        unitCosts[cost] = !unitCosts[cost];
        renderUnitCostFilters();
        renderUnits();
      });
      unitCostFiltersEl.appendChild(btn);
    });
  }

  function renderUnitHeader() {
    unitsThead.innerHTML = "";
    UNIT_COLUMNS.forEach(function (col) {
      var th = el("th", null, col.label);
      if (unitSortKey === col.key) th.appendChild(el("span", "caret", unitSortAsc ? "▲" : "▼"));
      th.addEventListener("click", function () {
        if (unitSortKey === col.key) {
          unitSortAsc = !unitSortAsc;
        } else {
          unitSortKey = col.key;
          unitSortAsc = col.key === "name" || col.key === "cost";
        }
        renderUnitHeader();
        renderUnits();
      });
      unitsThead.appendChild(th);
    });
  }

  function renderUnits() {
    var q = unitSearchEl.value.trim().toLowerCase();
    var anyCost = unitCosts[1] || unitCosts[2] || unitCosts[3];
    var rows = unitRows.filter(function (r) {
      if (anyCost && !unitCosts[r.cost]) return false;
      return !q || r.name.toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      return compareRows(a, b, unitSortKey, unitSortAsc);
    });

    unitsTbody.innerHTML = "";
    unitsEmpty.hidden = rows.length > 0;

    rows.forEach(function (r) {
      var tr = el("tr", "clickable" + (expandedUnit === r.name ? " expanded" : ""));
      tr.title = "Show top level 4 boards with " + r.name;

      var nameTd = el("td");
      var nameWrap = el("span", "unit-name-cell");
      nameWrap.appendChild(el("span", "row-caret", expandedUnit === r.name ? "▾" : "▸"));
      var ico = iconFragment(r.name);
      ico.classList.add("row-ico", "cost-" + r.cost);
      nameWrap.appendChild(ico);
      nameWrap.appendChild(el("span", "unit-name", r.name));
      nameTd.appendChild(nameWrap);
      tr.appendChild(nameTd);

      var costTd = el("td");
      costTd.appendChild(el("span", "cost-badge cost-" + r.cost, String(r.cost)));
      tr.appendChild(costTd);
      tr.appendChild(el("td", "num", fmtCount(r.count)));

      if (r.win == null) {
        tr.appendChild(el("td", "num", "—"));
        tr.appendChild(el("td", "num", "—"));
      } else {
        tr.appendChild(winCell(r.win));
        tr.appendChild(el("td", "num", r.avg.toFixed(2)));
      }

      bindRowToggle(tr, expandedUnit === r.name, function () {
        expandedUnit = expandedUnit === r.name ? null : r.name;
        renderUnits();
      });
      unitsTbody.appendChild(tr);

      if (expandedUnit === r.name) {
        unitsTbody.appendChild(detailRow(r.combos, UNIT_COLUMNS.length));
      }
    });
  }

  /* ---------------- traits view ---------------- */

  function traitMinUnits(name) {
    var def = DATA.traits && DATA.traits[name];
    if (!def || !def.minUnits || !def.minUnits.length) return null;
    var values = def.minUnits.filter(function (n) { return n != null && n > 0; });
    if (!values.length) values = [0];
    return Math.max(1, Math.min.apply(null, values));
  }

  function buildTraitRows() {
    var map = {};
    var available = {};

    // A trait is possible on a level 4 board when enough 1-3 cost units share it.
    Object.keys(DATA.costs || {}).forEach(function (name) {
      var cost = DATA.costs[name];
      if (cost !== 1 && cost !== 2 && cost !== 3) return;
      (DATA.unit_traits[name] || []).forEach(function (t) {
        available[t] = (available[t] || 0) + 1;
      });
    });

    Object.keys(DATA.traits || {}).forEach(function (name) {
      var min = traitMinUnits(name);
      if (min == null || (available[name] || 0) < min) return;
      map[name] = {
        name: name,
        minUnits: min,
        breaks: DATA.traits[name].minUnits,
        count: 0, winSum: 0, avgSum: 0, combos: [],
      };
    });

    L4_COMBOS.forEach(function (c) {
      var counts = {};
      c.units.forEach(function (name) {
        (DATA.unit_traits[name] || []).forEach(function (t) {
          counts[t] = (counts[t] || 0) + 1;
        });
      });
      Object.keys(counts).forEach(function (t) {
        var row = map[t];
        if (!row || counts[t] < row.minUnits) return;
        row.count += c.count;
        row.winSum += c.win * c.count;
        row.avgSum += c.avg * c.count;
        row.combos.push(c);
      });
    });

    return Object.keys(map).map(function (name) {
      var row = map[name];
      row.win = row.count ? row.winSum / row.count : null;
      row.avg = row.count ? row.avgSum / row.count : null;
      return row;
    });
  }

  var traitRows = buildTraitRows();
  var TRAIT_COLUMNS = [
    { key: "name", label: "Trait" },
    { key: "breaks", label: "Activates at" },
    { key: "count", label: "Games" },
    { key: "win", label: "Win rate" },
    { key: "avg", label: "Avg place" },
  ];
  var traitSortKey = "win";
  var traitSortAsc = false;
  var expandedTrait = null;
  var traitSearchEl = document.getElementById("trait-search");
  var traitsThead = document.getElementById("traits-thead");
  var traitsTbody = document.getElementById("traits-tbody");
  var traitsEmpty = document.getElementById("traits-empty");

  function renderTraitHeader() {
    traitsThead.innerHTML = "";
    TRAIT_COLUMNS.forEach(function (col) {
      var th = el("th", null, col.label);
      if (traitSortKey === col.key) th.appendChild(el("span", "caret", traitSortAsc ? "▲" : "▼"));
      th.addEventListener("click", function () {
        if (traitSortKey === col.key) {
          traitSortAsc = !traitSortAsc;
        } else {
          traitSortKey = col.key;
          traitSortAsc = col.key === "name" || col.key === "breaks";
        }
        renderTraitHeader();
        renderTraits();
      });
      traitsThead.appendChild(th);
    });
  }

  function renderTraits() {
    var q = traitSearchEl.value.trim().toLowerCase();
    var rows = traitRows.filter(function (r) {
      return !q || r.name.toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      return compareRows(a, b, traitSortKey, traitSortAsc);
    });

    traitsTbody.innerHTML = "";
    traitsEmpty.hidden = rows.length > 0;

    rows.forEach(function (r) {
      var tr = el("tr", "clickable" + (expandedTrait === r.name ? " expanded" : ""));
      tr.title = "Show top level 4 boards with " + r.name + " active";

      var nameTd = el("td");
      var nameWrap = el("span", "unit-name-cell");
      nameWrap.appendChild(el("span", "row-caret", expandedTrait === r.name ? "▾" : "▸"));
      var traitIco = traitIconFragment(r.name);
      traitIco.classList.add("row-ico");
      nameWrap.appendChild(traitIco);
      nameWrap.appendChild(el("span", "trait-name", r.name));
      nameTd.appendChild(nameWrap);
      tr.appendChild(nameTd);

      tr.appendChild(el("td", "breaks", r.breaks.join(" / ")));
      tr.appendChild(el("td", "num", fmtCount(r.count)));

      if (r.win == null) {
        tr.appendChild(el("td", "num", "—"));
        tr.appendChild(el("td", "num", "—"));
      } else {
        tr.appendChild(winCell(r.win));
        tr.appendChild(el("td", "num", r.avg.toFixed(2)));
      }

      bindRowToggle(tr, expandedTrait === r.name, function () {
        expandedTrait = expandedTrait === r.name ? null : r.name;
        renderTraits();
      });
      traitsTbody.appendChild(tr);

      if (expandedTrait === r.name) {
        traitsTbody.appendChild(detailRow(r.combos, TRAIT_COLUMNS.length));
      }
    });
  }

  /* ---------------- init ---------------- */

  searchEl.addEventListener("input", renderTable);
  unitSearchEl.addEventListener("input", renderUnits);
  traitSearchEl.addEventListener("input", renderTraits);

  renderMeta();
  renderPills();
  renderCostFilter();
  renderHeader();
  renderTable();
  renderTabs();
  renderUnitCostFilters();
  renderUnitHeader();
  renderUnits();
  renderTraitHeader();
  renderTraits();
})();
