"""Build the static road graph served by SafeRoute.

Run this only when refreshing OpenStreetMap data. The website never calls
Overpass: it loads the generated data/busan-road-network.json instead.
"""

import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SHELTERS_PATH = ROOT / "data" / "shelters.json"
OUTPUT_PATH = ROOT / "data" / "busan-road-network.json"
ENDPOINTS = (
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
)
ROWS = 8
COLUMNS = 10
PADDING = 0.015
HIGHWAYS = "motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service"


def cells(bounds):
    for row in range(ROWS):
        for column in range(COLUMNS):
            south = bounds["south"] + (bounds["north"] - bounds["south"]) * row / ROWS
            north = bounds["south"] + (bounds["north"] - bounds["south"]) * (row + 1) / ROWS
            west = bounds["west"] + (bounds["east"] - bounds["west"]) * column / COLUMNS
            east = bounds["west"] + (bounds["east"] - bounds["west"]) * (column + 1) / COLUMNS
            yield south, west, north, east


def download(cell):
    south, west, north, east = cell
    query = (
        f'[out:json][timeout:90];way["highway"~"{HIGHWAYS}"]'
        f'({south},{west},{north},{east});out body;'
        f'node(w);out skel qt;'
    )
    for attempt in range(3):
        for endpoint in ENDPOINTS:
            request = urllib.request.Request(
                endpoint,
                data=urllib.parse.urlencode({"data": query}).encode("utf-8"),
                headers={"User-Agent": "SafeRoute-network-generator/1.0", "Content-Type": "application/x-www-form-urlencoded"},
            )
            try:
                with urllib.request.urlopen(request, timeout=180) as response:
                    payload = json.load(response)
                # Island and coastal cells legitimately contain no road ways.
                return payload.get("elements", [])
            except Exception as error:
                print(f"  {endpoint} attempt {attempt + 1} failed: {error}")
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"Could not download road cell {cell}")


def meters(a, b):
    lat1, lng1 = math.radians(a[0]), math.radians(a[1])
    lat2, lng2 = math.radians(b[0]), math.radians(b[1])
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return round(6371000 * 2 * math.atan2(math.sqrt(h), math.sqrt(1 - h)), 1)


def main():
    shelters = json.loads(SHELTERS_PATH.read_text(encoding="utf-8"))
    bounds = {
        "south": min(site["lat"] for site in shelters) - PADDING,
        "north": max(site["lat"] for site in shelters) + PADDING,
        "west": min(site["lng"] for site in shelters) - PADDING,
        "east": max(site["lng"] for site in shelters) + PADDING,
    }
    elements = []
    all_cells = list(cells(bounds))
    for index, cell in enumerate(all_cells, start=1):
        print(f"Downloading road cell {index}/{len(all_cells)}")
        elements.extend(download(cell))

    nodes = {}
    ways = {}
    for element in elements:
        if element["type"] == "node":
            nodes[element["id"]] = (element["lat"], element["lon"])
        elif element["type"] == "way" and len(element.get("nodes", [])) > 1:
            ways[element["id"]] = element

    edges = set()
    used_nodes = set()
    for way in ways.values():
        tags = way.get("tags", {})
        oneway = tags.get("oneway") in ("yes", "1", "true") or tags.get("junction") == "roundabout"
        reverse_only = tags.get("oneway") == "-1"
        for start, end in zip(way["nodes"], way["nodes"][1:]):
            if start not in nodes or end not in nodes:
                continue
            distance = meters(nodes[start], nodes[end])
            if reverse_only:
                edges.add((end, start, distance))
            else:
                edges.add((start, end, distance))
                if not oneway:
                    edges.add((end, start, distance))
            used_nodes.update((start, end))

    network = {
        "format": 1,
        "source": "OpenStreetMap via Overpass, generated offline",
        "bounds": bounds,
        "nodes": [[node_id, *nodes[node_id]] for node_id in sorted(used_nodes)],
        "edges": [list(edge) for edge in sorted(edges)],
    }
    OUTPUT_PATH.write_text(json.dumps(network, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {OUTPUT_PATH}: {len(network['nodes']):,} nodes, {len(network['edges']):,} directed edges")


if __name__ == "__main__":
    main()
