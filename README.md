# TFT Openers

A simple static [GitHub Pages](https://pages.github.com/) site that visualizes the best **early-game "opener" units and combos** in Teamfight Tactics, built from [MetaTFT](https://www.metatft.com) statistics.

![TFT Openers preview](docs/preview.png)

## How it works

```text
get_stats.py           Pulls per-comp JSON stats from the MetaTFT API  →  data/stats_*.json
generate_site.py       Aggregates `early_options` across all comps    →  docs/data.js
docs/*                 Static page (index.html + styles.css + app.js) that renders the data
```

1. **`api.py` / `get_stats.py`** — hit the MetaTFT `comp_details` endpoint and dump one JSON file per comp into `data/`.
2. **`generate_site.py`** — for each board level (4/5/6/7), merges every `early_options` entry with ≥50 games across all 48 comps, normalizes unit names (`DA_18_Ezreal` / `DA_Ezreal19` → `Ezreal`), resolves each champion's Set 19 square icon and cost from MetaTFT's CDN/lookups (cached in `data/champion_icons.json` and `data/champion_costs.json`), and writes `docs/data.js` as `window.TFT_DATA = {…}`.
3. **`docs/`** — a framework-free page. Level tabs, a cost-grouped champion filter bar (1/2/3-cost icon sections), a search box, sortable columns (win rate / avg place / games), and clickable unit chips with champion icons.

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

Push to the `main` branch — the included [GitHub Actions workflow](.github/workflows/deploy.yml)
regenerates `docs/data.js` and deploys the `docs/` directory automatically.

<details>
<summary>Manual setup (no Action)</summary>

1. Push this repo to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, pick **Deploy from a branch**, choose
   `main` and the `/docs` folder, then hit **Save**.
</details>

## Data notes

- `win` is the weighted win rate (i.e. share of games that ended in a winning
  result) of players who ran that exact opener board, aggregated across the meta comps.
- `avg` is the average final placement (lower is better).
- Combos with fewer than 50 total plays are dropped to reduce noise.
- `updated` (shown on the page footer) is the newest `updated` timestamp across the stats files.
- Champion icons are served from MetaTFT's CDN (`cdn.metatft.com/file/metatft/champions/`),
  keyed by the unit's API name — the same source MetaTFT's own site uses, so the
  art matches the exact Set 19 units. To refresh the icon map (e.g. after a new
  patch), run `python generate_site.py --refresh-icons`.
