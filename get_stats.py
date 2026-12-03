import api
import json
from time import sleep

if True:
    for comp_id in range(48):
        print(comp_id)
        stats = None
        for _ in range(5):
            try:
                stats = api.get_comp_stats(comp_id)
            except:
                pass
            if stats is not None:
                break

        if stats is None:
            print(f'  failed to fetch comp {comp_id}, skipping')
            continue

        with open(f'data/stats_{comp_id:02}.json', 'w') as f:
            json.dump(stats, f)
        sleep(2)
