"""Aggregate early-game opener stats from the raw MetaTFT JSON dumps and emit a
self-contained data.js for the static GitHub Pages site (docs/).

Usage:
    python generate_site.py

Reads data/stats_*.json, aggregates the `early_options` combos per level across
all comps, normalizes unit names, and writes docs/data.js as window.TFT_DATA.
"""
import json
import glob
import os
import re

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
    print(f'  champions: {len(seen_units)}')
    print(f'  combos: {sum(len(l["combos"]) for l in levels)}')
    print(f'  games: {total_games}')
    print(f'  updated: {payload["updated"]}')


if __name__ == '__main__':
    main()