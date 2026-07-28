# SafeRoute Project Context

## Current goal

Build a Busan evacuation-route website that finds the lowest-cost safe route to a shelter with Dijkstra's algorithm.

## Confirmed decisions

- Use the 57 Busan city-listed earthquake-and-tsunami emergency evacuation sites in `data/shelters.json`.
- Model the road network as a graph: road/intersection coordinates are vertices and road segments are directed edges.
- Run Dijkstra over the graph, not over a small set of routes precomputed by an external routing service.
- Edge cost is `road distance in metres + risk score x 45`.
- Fire and flood increase an edge's risk cost so Dijkstra can choose a safer detour.
- A blocked-zone intersection removes that edge from the graph.
- Keep the route animation, shelter capacity display, and disaster-placement controls.

## Website delivery requirement

- This is a website, so visitors must not install or manually download a road-network file.
- Ship a pre-generated road-network asset with the site as `data/busan-road-network.bin`.
- The browser should fetch that asset automatically like any other static website resource.
- Do not depend on OSRM or public Overpass API at runtime for route calculation.
- Cache the loaded network in browser memory; when disasters change, rebuild edge costs locally and rerun Dijkstra.

## Current implementation status

- `data/busan-road-network.bin` is the bundled Busan-only road graph. Generate its source JSON with `scripts/generate-busan-road-network.py`, then pack it with `scripts/pack-busan-road-network.py`.
- `script.js` loads that local asset and does not call Overpass or another routing API at runtime.
- The bundled graph covers the current Busan emergency-site dataset and the Busan City Hall default starting location.

## Validation expectations

- The app must run from a local HTTP server or static host, not `file://`.
- Adding fire or flood must still produce a route when connected roads exist, with a higher cost for exposed edges.
- Adding a blocked zone must remove only intersecting edges and trigger a fresh Dijkstra search.
- The app should report a genuine no-safe-route result only when the graph is disconnected by blocked edges.
