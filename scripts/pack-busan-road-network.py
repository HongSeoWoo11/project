"""Convert the development JSON road graph into a compact browser asset."""

import json
import struct
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "data" / "busan-road-network.json"
TARGET = ROOT / "data" / "busan-road-network.bin"
MAGIC = b"SRBN"
VERSION = 1


def main():
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    if data.get("format") != 1:
        raise ValueError("Unsupported source road-network format")

    source_nodes = data["nodes"]
    node_index = {str(node_id): index for index, (node_id, _, _) in enumerate(source_nodes)}
    nodes = [(float(lat), float(lng)) for _, lat, lng in source_nodes]
    edges = []
    for from_id, to_id, distance in data["edges"]:
        try:
            edges.append((node_index[str(from_id)], node_index[str(to_id)], float(distance)))
        except KeyError:
            continue

    with TARGET.open("wb") as output:
        output.write(struct.pack("<4sIII", MAGIC, VERSION, len(nodes), len(edges)))
        for lat, lng in nodes:
            output.write(struct.pack("<ff", lat, lng))
        for from_index, to_index, distance in edges:
            output.write(struct.pack("<IIf", from_index, to_index, distance))

    print(f"Wrote {TARGET}: {len(nodes):,} nodes, {len(edges):,} edges, {TARGET.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
