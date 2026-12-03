"""Aggregate early-game opener stats from the raw MetaTFT JSON dumps and emit a
self-contained data.js for the static GitHub Pages site (docs/).

Usage:
    python generate_site.py            # use cached champion icons if present
    python generate_site.py --refresh-icons   # rebuild icon map from CommunityDragon

Reads data/stats_*.json, aggregates the `early_options` combos per level across
all comps, normalizes unit names, resolves champion icon URLs, and writes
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
    '3StarPyke_InfernalIdol': 'Pyke',
    'TrainingDummy': 'Training Dummy',
}

SET_MARKER = re.compile(r'^(18_|19_)|(18|19)$')
"""Matches set-number markers that decorate TFT unit API names (prefix or suffix)."""

# --- Champion icon resolution (CommunityDragon TFT squares) -----------------

CDRAGON_URL = 'https://raw.communitydragon.org/latest/cdragon/tft/en_us.json'
CDRAGON_CDN = 'https://raw.communitydragon.org/latest/game/'
DD_DRAGON_TILES = 'https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/'
ICONS_CACHE = 'data/champion_icons.json'

# Champion variants whose display name does not match the art-name lookup.
ICON_ALIASES = {
    'Akali (K/DA)': 'Akali',
}


def _norm(s):
    return re.sub(r'[^a-zA-Z0-9]', '', s or '').lower()


def _tex_to_png(path):
    return path.replace('.tex', '.png')


def build_icon_map(refresh=False):
    """Return {champion_name: icon_url}. Uses a cached JSON when available."""
    if not refresh and os.path.exists(ICONS_CACHE):
        with open(ICONS_CACHE, 'r', encoding='utf-8') as f:
            return json.load(f)

    import requests
    print('Fetching CommunityDragon data to build icon map…')
    r = requests.get(CDRAGON_URL, timeout=120)
    r.raise_for_status()
    data = r.json()

    # name(normalized) -> (set_number, tex_path), preferring the newest set.
    best = {}
    for s in data.get('setData', []):
        num = s.get('number') or 0
        for ch in s.get('champions', []):
            name = ch.get('name')
            icon = ch.get('tileIcon') or ch.get('squareIcon')
            if not name or not icon:
                continue
            key = _norm(name)
            if key not in best or num >= best[key][0]:
                best[key] = (num, icon)

    def resolve(champ):
        key = _norm(ICON_ALIASES.get(champ, champ))
        hit = best.get(key)
        if hit:
            return CDRAGON_CDN + _tex_to_png(hit[1])
        # Fallback: LoL Data Dragon champion tile (for LoL champions missing
        # from CDragon, e.g. Karthus). Only kept if the URL actually serves.
        dd = DD_DRAGON_TILES + champ + '_0.jpg'
        try:
            if requests.get(dd, timeout=10).status_code == 200:
                return dd
        except requests.RequestException:
            pass
        return None

    # Resolve icons for every champion referenced in the stats.
    champions = set()
    for path in glob.glob('data/stats_*.json'):
        with open(path, 'r', encoding='utf-8') as f:
            data_raw = json.load(f)
        early = (data_raw.get('results') or {}).get('early_options') or {}
        for entries in early.values():
            for comp in entries:
                if comp.get('count', 0) >= 50:
                    champions.update(convert(u) for u in comp['unit_list'].split('&'))

    icons = {}
    missing = []
    for champ in sorted(champions):
        url = resolve(champ)
        if url:
            icons[champ] = url
        else:
            missing.append(champ)

    os.makedirs(os.path.dirname(ICONS_CACHE), exist_ok=True)
    with open(ICONS_CACHE, 'w', encoding='utf-8') as f:
        json.dump(icons, f, ensure_ascii=False, indent=1)

    print(f'  icons resolved: {len(icons)}/{len(champions)}  (no icon: {missing})')
    return icons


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

    aggregated = {}
    updated = 0
    seen_units = set()

    files = sorted(glob.glob('data/stats_*.json'))
    if not files:
        raise SystemExit('No data/stats_*.json files found. Run get_stats.py first.')

    for path in files:
        with open(path, 'r', encoding='utf-8') as f:
            data = json.load(f)

        if data.get('updated'):
            updated = max(updated, int(data['updated']))

        early = (data.get('results') or {}).get('early_options') or {}
        for level, entries in early.items():
            bucket = aggregated.setdefault(int(level), {})  # key -> [units, count, winsum, avgsum]
            for comp in entries:
                count = comp.get('count', 0)
                if count < 50:
                    continue
                win = comp.get('win', 0)
                avg = comp.get('avg', 0)
                raw = comp.get('unit_list', '')
                tokens = sorted(raw.split('&'))
                key = '&'.join(tokens)
                if key not in bucket:
                    bucket[key] = [tokens, 0, 0.0, 0.0]
                bucket[key][1] += count
                bucket[key][2] += count * win
                bucket[key][3] += count * avg

    # Build the ordered output structure.
    levels = []
    for level in sorted(aggregated.keys()):
        combos = []
        for _, (tokens, count, winsum, avgsum) in aggregated[level].items():
            units = [convert(u) for u in tokens]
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

    payload = {
        'set': 'TFTSet19',
        'updated': updated,
        'total_champions': len(seen_units),
        'champions': sorted(seen_units),
        'icons': {c: icons[c] for c in seen_units if c in icons},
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
    print(f'  champions: {len(seen_units)} (icons: {sum(1 for c in seen_units if c in icons)})')
    print(f'  combos: {sum(len(l["combos"]) for l in levels)}')
    print(f'  games: {total_games}')
    print(f'  updated: {payload["updated"]}')


if __name__ == '__main__':
    main()