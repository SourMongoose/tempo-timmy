"""Aggregate early-game opener stats from the raw MetaTFT JSON dumps and emit a
self-contained data.js for the static GitHub Pages site (docs/).

Usage:
    python generate_site.py            # use cached icons/costs if present
    python generate_site.py --refresh-icons   # rebuild icon/cost maps from MetaTFT

Reads data/stats_*.json, aggregates the `early_options` combos per level across
all comps, normalizes unit names, resolves champion icons + costs, and writes
docs/data.js as window.TFT_DATA.
"""
import json
import glob
import os
import re
import sys

CODENAMES = {
    'GnarSmall': 'Gnar',
    'Demonvision_InfernalIdol': 'Rock Idol',
    'AkaliKDA': 'Akali (K/DA)',
    'SeraphineRisingStar': 'Seraphine',
    'SeraphineIndie': 'Seraphine',
    'Seraphine_Indie': 'Seraphine',
    'SeraphineSuperstar': 'Seraphine',
    '3StarPyke_InfernalIdol': 'Rock Idol',
    'Nidalee18_AP': 'Nidalee',
    'TrainingDummy': 'Training Dummy',
}

SET_MARKER = re.compile(r'^(18_|19_)|(18|19)$')
"""Matches set-number markers that decorate TFT unit API names (prefix or suffix)."""

# --- Champion info resolution (MetaTFT lookups + CDN) -----------------------
#
# MetaTFT publishes its Set 19 unit data (apiName, characterName, cost, ...) at
# data.metatft.com/lookups/TFTSet19_latest_en_us.json, and serves each unit's
# square icon from their CDN keyed by the API name (lowercased), e.g.
# DA_Elise19 -> champions/da_elise19.png — the same sources their site uses.

LOOKUPS_URL = 'https://data.metatft.com/lookups/TFTSet19_latest_en_us.json'
METATFT_CDN = 'https://cdn.metatft.com/file/metatft/champions/'
TRAIT_CDN = 'https://cdn.metatft.com/file/metatft/traits/'
ICONS_CACHE = 'data/champion_icons.json'
COSTS_CACHE = 'data/champion_costs.json'
TRAITS_CACHE = 'data/champion_traits.json'

# Boards below this many aggregated games are hidden from the opener views and
# board lists, but still contribute to the Unit and Trait aggregate stats.
MIN_GAMES = 50

# The Set 19 lookups ship Beach Pop as a validation placeholder with a single
# minUnits=0 effect. Riot lists its real breakpoints as 3 / 5 / 7.
TRAIT_BREAKPOINT_OVERRIDES = {'Beach Pop': [3, 5, 7]}


def _finalize_traits(traits):
    for name, breaks in TRAIT_BREAKPOINT_OVERRIDES.items():
        if name in traits:
            traits[name]['minUnits'] = list(breaks)
    return traits


def _traits_have_icons(traits):
    return bool(traits) and all(t.get('icon') for t in traits.values())


def _token_rank(tok):
    """Rank a raw unit token so we prefer its Set 19 variant for display."""
    if tok.endswith('19'):
        return 3
    if '19' in tok:
        return 2
    if '18' in tok:
        return 1
    return 0


def raw_tokens():
    """All unit API tokens seen across the stats."""
    toks = set()
    for path in glob.glob('data/stats_*.json'):
        with open(path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        if not isinstance(data, dict):
            continue
        early = (data.get('results') or {}).get('early_options') or {}
        for entries in early.values():
            for comp in entries:
                toks.update(comp['unit_list'].split('&'))
    return toks


def build_icon_map(refresh=False):
    """Return {champion_name: icon_url}. Uses a cached JSON when available."""
    if not refresh and os.path.exists(ICONS_CACHE):
        with open(ICONS_CACHE, 'r', encoding='utf-8') as f:
            return json.load(f)

    import requests

    def url_for(token):
        return METATFT_CDN + token.lower() + '.png'

    # Validate the CDN URL for every token; keep the ones that serve.
    valid = set()
    for token in sorted(raw_tokens()):
        try:
            if requests.get(url_for(token), timeout=10).status_code == 200:
                valid.add(token)
        except requests.RequestException:
            pass

    # Map display name -> best (highest-rank) valid token URL.
    icons = {}
    for token in sorted(valid):
        name = convert(token)
        if name not in icons or _token_rank(token) > _token_rank(icons[name][0]):
            icons[name] = (token, url_for(token))

    missing = sorted(set(convert(t) for t in raw_tokens()) - set(icons.keys()))
    icons = {name: url for name, (tok, url) in icons.items()}

    os.makedirs(os.path.dirname(ICONS_CACHE), exist_ok=True)
    with open(ICONS_CACHE, 'w', encoding='utf-8') as f:
        json.dump(icons, f, ensure_ascii=False, indent=1)

    print(f'  icons resolved: {len(icons)}  (no icon: {missing})')
    return icons


def _core_name(s):
    """Reduce an API/character name to its core, e.g. 'DA_Demonvision19_InfernalIdol'
    and 'TFT19_Demonvision_InfernalIdol' both -> 'demonvision_infernalidol'."""
    s = s.replace('DA_', '').replace('TFT', '').replace('19_', '_')
    s = SET_MARKER.sub('', s)
    return re.sub(r'[^a-zA-Z0-9]', '', s).lower()


def build_cost_map(refresh=False):
    """Return {champion_name: cost} from MetaTFT's Set 19 unit lookups."""
    if not refresh and os.path.exists(COSTS_CACHE):
        with open(COSTS_CACHE, 'r', encoding='utf-8') as f:
            return json.load(f)

    import requests
    r = requests.get(LOOKUPS_URL, timeout=60)
    r.raise_for_status()
    lookups = r.json()

    # cost by apiName / characterName / core name
    by_api = {u['apiName']: u.get('cost') for u in lookups['units']}
    by_char = {u['characterName']: u.get('cost') for u in lookups['units']}
    by_core = {_core_name(u['apiName']): u.get('cost') for u in lookups['units']}

    def cost_for(token):
        if token in by_api:
            return by_api[token]
        if token in by_char:
            return by_char[token]
        return by_core.get(_core_name(token))

    # Map display name -> cost, preferring the highest-rank (Set 19) token.
    costs = {}
    for token in sorted(raw_tokens()):
        name = convert(token)
        cost = cost_for(token)
        if cost is None:
            continue
        if name not in costs or _token_rank(token) > _token_rank(costs[name][0]):
            costs[name] = (token, cost)

    missing = sorted(set(convert(t) for t in raw_tokens()) - set(costs.keys()))
    costs = {name: cost for name, (tok, cost) in costs.items()}

    os.makedirs(os.path.dirname(COSTS_CACHE), exist_ok=True)
    with open(COSTS_CACHE, 'w', encoding='utf-8') as f:
        json.dump(costs, f, ensure_ascii=False, indent=1)

    print(f'  costs resolved: {len(costs)}  (no cost: {missing})')
    return costs


def build_trait_map(refresh=False):
    """Return (unit_traits, traits) from MetaTFT's Set 19 lookups.

    unit_traits: {champion_name: [trait_name, ...]}
    traits:      {trait_name: {'minUnits': [...], 'type': str, 'icon': url}}
    """
    if not refresh and os.path.exists(TRAITS_CACHE):
        with open(TRAITS_CACHE, 'r', encoding='utf-8') as f:
            cached = json.load(f)
        if _traits_have_icons(cached['traits']):
            return cached['unit_traits'], _finalize_traits(cached['traits'])

    import requests
    r = requests.get(LOOKUPS_URL, timeout=60)
    r.raise_for_status()
    lookups = r.json()

    unit_traits = {}
    for u in lookups.get('units', []):
        name = convert(u['apiName'])
        found = set(u.get('traits') or [])
        if found:
            unit_traits.setdefault(name, set()).update(found)

    traits = {}
    for t in lookups.get('traits', []):
        name = t.get('name')
        if not name:
            continue
        breakpoints = sorted({
            e.get('minUnits')
            for e in (t.get('effects') or [])
            if e.get('minUnits') is not None
        })
        if not breakpoints:
            continue
        icon = t.get('icon')
        traits[name] = {
            'minUnits': breakpoints,
            'type': t.get('type') or 'trait',
            'icon': TRAIT_CDN + icon.lower() + '.png' if icon else None,
        }

    traits = _finalize_traits(traits)
    unit_traits = {name: sorted(found) for name, found in unit_traits.items()}

    os.makedirs(os.path.dirname(TRAITS_CACHE), exist_ok=True)
    with open(TRAITS_CACHE, 'w', encoding='utf-8') as f:
        json.dump({'unit_traits': unit_traits, 'traits': traits},
                  f, ensure_ascii=False, indent=1, sort_keys=True)

    print(f'  traits resolved: {len(traits)}  (units mapped: {len(unit_traits)})')
    return unit_traits, traits


def convert(name):
    """Turn an API unit string like 'DA_18_Ezreal' / 'DA_Ezreal19' into a
    human-readable champion name."""
    if name.startswith('DA_'):
        name = name[3:]
    # Remove leading and trailing set markers: 'DA_18_Ahri' -> 'Ahri',
    # 'DA_Amumu18' -> 'Amumu'.
    name = SET_MARKER.sub('', name)
    # Embedded marker, e.g. 'Demonvision19_InfernalIdol' / 'Seraphine19_Indie'.
    name = name.replace('19_', '_')
    return CODENAMES.get(name, name)


def main():
    refresh_icons = '--refresh-icons' in sys.argv
    icons = build_icon_map(refresh=refresh_icons)
    costs = build_cost_map(refresh=refresh_icons)
    unit_traits, traits = build_trait_map(refresh=refresh_icons)

    aggregated = {}
    updated = 0
    seen_units = set()

    files = sorted(glob.glob('data/stats_*.json'))
    if not files:
        raise SystemExit('No data/stats_*.json files found. Run get_stats.py first.')

    for path in files:
        with open(path, 'r', encoding='utf-8') as f:
            data = json.load(f)

        if not isinstance(data, dict):
            print(f'  skipping empty stats file: {path}')
            continue

        if data.get('updated'):
            updated = max(updated, int(data['updated']))

        early = (data.get('results') or {}).get('early_options') or {}
        for level, entries in early.items():
            bucket = aggregated.setdefault(int(level), {})  # key -> [units, count, winsum, avgsum]
            for comp in entries:
                count = comp.get('count', 0)
                win = comp.get('win', 0)
                avg = comp.get('avg', 0)
                raw = comp.get('unit_list', '')
                # Group by display names rather than raw API tokens: the same
                # board can appear with different set-variant spellings across
                # comps (e.g. DA_18_Gnar vs DA_Gnar19) and must merge.
                units = sorted(convert(u) for u in raw.split('&'))
                key = '&'.join(units)
                if key not in bucket:
                    bucket[key] = [units, 0, 0.0, 0.0]
                bucket[key][1] += count
                bucket[key][2] += count * win
                bucket[key][3] += count * avg

    # Build the ordered output structure.
    levels = []
    for level in sorted(aggregated.keys()):
        combos = []
        for _, (units, count, winsum, avgsum) in aggregated[level].items():
            seen_units.update(units)
            combos.append({
                'units': units,
                'count': count,
                'avg': round(avgsum / count, 2),
                'win': round(winsum / count, 4),
            })
        # Rank by win rate (best opener first).
        combos.sort(key=lambda c: -c['win'])
        levels.append({
            'level': level,
            'combos': combos,
        })

    used_traits = {t for name in seen_units for t in unit_traits.get(name, [])}
    payload = {
        'set': 'Set 19',
        'updated': updated,
        'minGames': MIN_GAMES,
        'icons': {c: icons[c] for c in sorted(seen_units) if c in icons},
        'costs': {c: costs[c] for c in sorted(seen_units) if c in costs},
        'unit_traits': {
            c: unit_traits[c] for c in sorted(seen_units) if c in unit_traits
        },
        'traits': {
            t: traits[t] for t in sorted(used_traits) if t in traits
        },
        'levels': levels,
    }

    out = 'docs/data.js'
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8') as f:
        f.write('window.TFT_DATA = ')
        json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')

    total_games = sum(
        combo['count'] for level in levels for combo in level['combos']
    )
    print(f'Wrote {out}')
    print(f'  levels: {[l["level"] for l in levels]}')
    print(f'  champions: {len(seen_units)} (icons: {sum(1 for c in seen_units if c in icons)}, costs: {sum(1 for c in seen_units if c in costs)})')
    print(f'  traits: {len(used_traits)}')
    print(f'  combos: {sum(len(l["combos"]) for l in levels)}')
    print(f'  games: {total_games}')
    print(f'  updated: {payload["updated"]}')


if __name__ == '__main__':
    main()