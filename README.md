# SafeRoute

AI-based disaster evacuation route simulator built with HTML, CSS, JavaScript, Leaflet, and OpenStreetMap.

## Evacuation data and routing

The bundled `data/shelters.json` contains all 57 Busan city-listed earthquake-and-tsunami emergency evacuation sites, including their coordinates, address, capacity, evacuation district, site type, elevation, and distance from the coast. The official source does not provide live occupancy, so the interface displays the published capacity rather than inventing an availability value.

Source: [Busan Metropolitan City - Earthquake and Tsunami Emergency Evacuation Sites (2025-11-19)](https://www.data.go.kr/data/15153720/fileData.do). The source is citywide, but it is specifically the earthquake-and-tsunami emergency-site category; confirm conditions with local authorities during an actual emergency.

The site bundles `data/busan-road-network.bin`, a compact pre-generated Busan-only OpenStreetMap road graph covering the listed emergency sites and Busan City Hall. It selects the 12 closest listed shelters as destination candidates. Every road node is a graph vertex and every legal road segment is a directed, weighted edge. The binary format avoids expanding the full graph into hundreds of thousands of JavaScript objects during startup. The application uses Dijkstra's algorithm to select the route with the lowest accumulated edge cost:

```
edge cost = road segment distance (m) + risk score x 45
```

Blocked-zone edges are removed from the graph. Fire and flood exposure increase an edge's cost, so the selected route favors safe detours when available. The browser loads the bundled graph once and then rebuilds edge costs locally whenever a disaster changes. It never calls Overpass, OSRM, or another external routing API at runtime.

To refresh the bundled road data during development, run `python scripts/generate-busan-road-network.py` followed by `python scripts/pack-busan-road-network.py`. These are build-time tasks; do not run them from the website or expose them to visitors. The graph generator downloads only the Busan coverage bounds derived from the shelter dataset, filters to drivable road classes, and preserves OSM one-way directions. OpenStreetMap data is licensed under ODbL.

## Why the map did not appear

Do not open `index.html` by double-clicking it (`file://`). Browsers restrict module and JSON requests from local files, so the application must run through an HTTP server. Leaflet and a simplified Busan fallback map are bundled in this project, so the interface and local map work even when external map tiles are unavailable. Internet is only needed for the detailed OpenStreetMap tile layer.

## Run locally

From this folder, run one of the following, then open the displayed `http://localhost:...` URL.

```powershell
py -m http.server 8080
```

If the browser shows `Directory listing for /` with folders such as `Desktop` and `Documents`, the server was started from your Windows user folder instead of this project folder. Stop it with `Ctrl+C`, then either double-click `run-local-server.bat` or run the command below exactly:

```powershell
cd "C:\Users\USER\Desktop\프로젝트"
py -m http.server 8080
```

```powershell
npx serve .
```

## Deploy to GitHub Pages

1. Create an empty GitHub repository and push this project to its `main` branch.
2. In GitHub, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. The included workflow at `.github/workflows/deploy-pages.yml` deploys on every push to `main`.
4. Open the Pages URL shown in the workflow run, usually `https://YOUR_GITHUB_ID.github.io/REPOSITORY_NAME/`.

The project uses relative asset paths, so it works correctly for both a repository Pages URL and a custom domain. It starts on a detailed live OpenStreetMap view of Busan with a game-style visual filter. If external tiles repeatedly fail, the application keeps the bundled Busan fallback map visible.

## Deploy to Netlify

This is a plain static site: it needs no build command or environment variables. The included `netlify.toml` publishes the project root and sets appropriate headers for the bundled road-network asset.

1. Push this project to a GitHub repository.
2. In Netlify, select **Add new site > Import an existing project** and connect that repository.
3. Leave the build command empty. Netlify reads the publish directory (`.`) from `netlify.toml`.
4. Select **Deploy site**. Netlify serves the local JSON and binary route data automatically.

For drag-and-drop deployment, upload the complete project folder contents, including `data/busan-road-network.bin`, to Netlify Drop. Do not upload only `index.html` because the application also fetches its local map, shelter, and road-network assets.
