import requests

def get_comp_stats(comp_id):
    r = requests.get(f'https://api-hc.metatft.com/tft-comps-api/comp_details?comp={429000+comp_id}&cluster_id=429', timeout=5)
    return r.json()
