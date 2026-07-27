# SafeRoute

AI-based disaster evacuation route simulator built with HTML, CSS, JavaScript, Leaflet, and OpenStreetMap.

## Why the map did not appear

Do not open `index.html` by double-clicking it (`file://`). Browsers restrict module and JSON requests from local files, so the application must run through an HTTP server. The map also needs an internet connection because Leaflet and Carto map tiles are CDN services.

## Run locally

From this folder, run one of the following, then open the displayed `http://localhost:...` URL.

```powershell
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

The project uses relative asset paths, so it works correctly for both a repository Pages URL and a custom domain.
