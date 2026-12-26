# Support My Local Community (SMLC)

Free community portal for Clay County, Illinois: local events, news, gas prices, weather and businesses for Clay City, Flora, Louisville, Sailor Springs and Xenia. All times on the site are Central.

- Live site: https://supportmylocalcommunity.com/
- GitHub Pages copy: https://werewolf3788.github.io/SMLC/
- Contact: info@supportmylocalcommunity.com

It is a static site (plain HTML, CSS and JavaScript, no build step). Data comes from Firebase and is refreshed by scheduled GitHub Actions and Google Apps Script.

## Pages

| Page | What it is |
|------|------------|
| `index.html` | County home: events, news, partners and business directory |
| `clay-city.html`, `flora.html`, `louisville.html`, `sailor-springs.html`, `xenia.html` | One page per town (each has its own `.css`); `full/` holds full-width versions |
| `directory.html` | Clay County Business Directory, rebuilt hourly from Firestore |
| `update-gas.html` | See and post local fuel prices |
| `alerts/` | Daily Community Alerts for all of Clay County; posts clear at midnight Central Time |
| `gas-screen.html` | Live gas price board for iframes and digital signs (see below) |
| `gallery.html`, `share-photos.html` | Photo gallery and photo submissions |
| `install.html` | Install SMLC as an app (PWA: `manifest.webmanifest`, `sw.js`) |
| `inventory/` | Free Home Inventory app: barcode scanning in and out, expiration dates, shopping list, household sharing by invite code, works offline |
| `BILLBOARD.html` | Billboard player |
| `tct.html` | Traveling Computer Tech page (with `PC-Health-Report.ps1` and `Run-Report.bat`) |

All links open in a new tab (`smlc-new-tab.js`), except inside the installed app window, where site links stay in the app. `?redirect=` links only allow `http(s)` targets.

### Shared scripts

`smlc-app.js` (app install and offline), `smlc-stations.js` (gas station list), `smlc-directory-render.js`, `smlc-offers.js` (business offer pop-up), `smlc-community.js`, `smlc-pulse.js`, `smlc-bookmarks.js`, `smlc-device-prefs.js`, `smlc-coffee.js` (support button), `smlc-amazon-tag.js`, `smlc-photos-config.js`, `universaltown.js`. Site content lives in `json/` (menus, partners, links, maps, articles and so on).

## Admin pages (`admin/`)

| Page | What it is |
|------|------------|
| `embed.html` | **Put SMLC on Your Site**: copy-paste embed code and downloads for partner sites and signs |
| `site-pulse.html` | Visits and search ranking (fed by `apps-script/SeoPulse.gs`) |
| `seo-setup.html` | Search engine setup |
| `ads-guide.html` | Ads and partners guide |
| `images.html`, `team.html` | Image uploader |

## Gas price screen embed kit

`gas-screen.html` is a live gas price board meant for other websites and digital signs (built for S & K Ventures). Prices are read live, so it updates itself and keeps showing the last prices if the connection drops.

- Easiest: copy the ready-made code from [`admin/embed.html`](https://werewolf3788.github.io/SMLC/admin/embed.html).
- Self-hosted: download `downloads/smlc-gas-screen.zip` (`gas-screen.html` + `smlc-stations.js`, keep them in the same folder) and use

  ```html
  <iframe src="gas-screen.html" style="width:100%;aspect-ratio:2/1;border:0;"></iframe>
  ```
- On a sign or TV, open `gas-screen.html` in its browser in full screen.

Options (add to the address, combine with `&`):

| Option | Meaning |
|--------|---------|
| `?town=flora` | One town only: `flora`, `louisville`, `clay-city`, `xenia` |
| `?seconds=8` | Seconds each station stays up (default 6) |
| `?brand=0` | Hide the S & K Ventures bars |

## WordPress plugin (`wordpress/`)

**SMLC Connect** shows the SMLC pages inside WordPress / Divi. Put `[smlc page="flora"]` on a page (`home`, the town names, `directory`, `gallery`, and so on). GitHub stays the master copy and WordPress refreshes it automatically. It also adds the SMLC app and the business offer pop-up.

Install by uploading `wordpress/smlc-connect.zip` in WordPress under Plugins, Add New, Upload.

## Rebuilding the downloads

`wordpress/smlc-connect.zip` and `downloads/smlc-gas-screen.zip` are built from the source files. Rebuild them and commit the result whenever `wordpress/smlc-connect/` or `gas-screen.html` / `smlc-stations.js` change:

```sh
bash scripts/build-downloads.sh
```

## Automation

GitHub Actions (`.github/workflows/`):

| Workflow | When | What it does |
|----------|------|--------------|
| `build-directory.yml` | Hourly | `scripts/build-directory.mjs` rebuilds the business directory (falls back to `data/directory.json`) |
| `news-scraper.yml` | Hourly | `local-news/News.js` pulls local RSS news into Firebase |
| `sync-events.yml` | Every 12 hours | `events/sync-ical.js` syncs the SMLC calendar (iCal) to Firestore |
| `site-pages.yml` | On push | `scripts/site-pages.py` writes `data/site-pages.json` for Quick Links |
| `indexnow.yml` | On push to `main` (HTML / sitemap) | Pings search engines through IndexNow |

Google Apps Script (`apps-script/`): `Code.gs` (portal sheet to Firebase Realtime Database sync), `BusinessFinder.gs` (business directory sheet tools), `ProductLookup.gs` (barcode lookup web app for the inventory app), `SeoPulse.gs` (daily search ranking for Site Pulse). `events/calendar-sync.gs` is the calendar side of the event sync.

## Setup

Nothing to build for the site itself: serve the folder with any static server, for example

```sh
python3 -m http.server 8000
```

To run the scripts locally, use Node 18+ and `npm install`.

### Keys and secrets

- The `AIza...` Firebase web key in the pages is public by design. Access is controlled by Firebase security rules (see `inventory/firestore.rules`).
- Never commit real secrets. The event sync needs the GitHub Actions secrets `PRIVATE_KEY` and `PRIVATE_KEY_ID` (Firebase service account). Apps Script keys go in Script Properties.
- Keep the master copy of every API key and secret code outside this repository.
