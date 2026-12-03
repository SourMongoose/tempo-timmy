# Tempo Timmy

A simple static [GitHub Pages](https://pages.github.com/) site that visualizes the best **early-game "opener" units and combos**, plus level 4 **unit stats** and **traits**, in Teamfight Tactics, built from [MetaTFT](https://www.metatft.com) statistics.

![Tempo Timmy preview](docs/preview.png)

## How it works

```text
get_stats.py           Pulls per-comp JSON stats from the MetaTFT API  →  data/stats_*.json
generate_site.py       Aggregates `early_options` across all comps    →  docs/data.js
docs/*                 Static page (index.html + styles.css + app.js) that renders the data
```

1. **`api.py` / `get_stats.py`** — hit the MetaTFT `comp_details` endpoint and dump one JSON file per comp into `data/`.
2. **`generate_site.py`** — for each board level (4/5/6/7), merges every `early_options` entry across all 48 comps, normalizes unit names (`DA_18_Ezreal` / `DA_Ezreal19` → `Ezreal`), resolves each champion's Set 19 square icon and cost from MetaTFT's CDN/lookups (cached in `data/champion_icons.json` and `data/champion_costs.json`), maps units to their traits (cached in `data/champion_traits.json`), and writes `docs/data.js` as `window.TFT_DATA = {…}`. Boards below the 50-game threshold stay in the data for the Unit/Trait aggregates but are hidden from the opener table and board lists.
3. **`docs/`** — a framework-free page with three tabs. **Openers** shows level tabs, a cost-grouped champion filter bar (1/2/3-cost icon sections), a search box, and sortable columns. Clicking a unit chip in the Openers table focuses boards containing that unit; clicking it again clears the filter. **Units** lists every 1/2/3-cost unit on level 4 boards, with 1/2/3-cost toggle filters (none selected shows all), search, and sortable stats. **Traits** lists every trait that can be active on a level 4 board, with search and sortable stats. Clicking a row in either expands the 5 most popular and 5 highest win-rate boards.

## Running locally

```bash
# 1. (re)build the site data from the raw stat dumps
python generate_site.py

# 2. serve the site folder and open it in a browser
cd docs
python -m http.server 8000
# → http://localhost:8000
```

Refreshing the underlying data (requires an internet connection):

```bash
python get_stats.py   # re-pulls data/stats_*.json, then re-run generate_site.py
```

## Deploying to GitHub Pages

Push to the `main` or `master` branch — the included [GitHub Actions workflow](.github/workflows/deploy.yml)
regenerates `docs/data.js` and deploys the `docs/` directory automatically.

<details>
<summary>Manual setup (no Action)</summary>

1. Push this repo to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, pick **Deploy from a branch**, choose
   `main` (or `master`) and the `/docs` folder, then hit **Save**.
</details>

## Data notes

- `win` is the weighted win rate (i.e. share of games that ended in a winning
  result) of players who ran that exact opener board, aggregated across the meta comps.
- `avg` is the average final placement (lower is better).
- Boards with fewer than 50 total plays are hidden from the Openers table and board
  lists to reduce noise, but still contribute to the Unit and Trait aggregate stats.
  The threshold is applied to a board's aggregated games across all comps.
- `updated` (shown on the page footer) is the newest `updated` timestamp across the stats files.
- Trait rows aggregate only boards where the trait is active at its first breakpoint.
  The Set 19 lookups ship Beach Pop as a `minUnits: 0` placeholder, so its
  breakpoints are overridden to `3 / 5 / 7` in `generate_site.py`.
- Champion icons are served from MetaTFT's CDN (`cdn.metatft.com/file/metatft/champions/`),
  keyed by the unit's API name — the same source MetaTFT's own site uses, so the
  art matches the exact Set 19 units. Trait icons use the matching trait CDN
  (`cdn.metatft.com/file/metatft/traits/`). To refresh the icon/cost/trait maps
  (e.g. after a new patch), run `python generate_site.py --refresh-icons`.
