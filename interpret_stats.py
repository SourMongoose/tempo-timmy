import json

comps = {}

def convert(name):
    if name.startswith('DA_'):
        name = name[3:]

    name = name.strip('189_')

    codenames = {
        'GnarSmall': 'Gnar',
        'Demonvision19_InfernalIdol': 'Rock Idol',
        'AkaliKDA': 'Akali (K/DA)',
        'SeraphineRisingStar': 'Seraphine',
        'SeraphineIndie': 'Seraphine',
    }
    return codenames[name] if name in codenames else name

for comp_id in range(48):
    with open(f'data/stats_{comp_id:02}.json', 'r') as f:
        data = json.load(f)

    for team_size in data['results']['early_options']:
        if team_size not in comps:
            comps[team_size] = {}
        for comp in data['results']['early_options'][team_size]:
            if comp["count"] < 50:
                continue

            if comp['unit_list'] not in comps[team_size]:
                comps[team_size][comp['unit_list']] = [0, 0]
            comps[team_size][comp['unit_list']][0] += comp["count"]
            comps[team_size][comp['unit_list']][1] += comp["count"] * comp["win"]

for team_size in comps:
    print(f'Level {team_size}\n----------')
    unit_lists = list(comps[team_size].keys())
    unit_lists.sort(key=lambda c: -comps[team_size][c][1] / comps[team_size][c][0])
    for j in range(min(200, len(unit_lists))):
        units = unit_lists[j]
        comp = comps[team_size][units]
        units_split = ', '.join(convert(unit) for unit in units.split('&'))
        print(f'{units_split}: {comp[1]/comp[0]*100:.1f}% ({comp[0]} played)')

