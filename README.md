# StreetCount Audits

A concept prototype of a phone app for volunteer bike and pedestrian counts, made by
PBL EcoAction Consulting for Ecology Action. **Not an official Ecology Action app.**

Volunteers find a count site on a map, claim a time slot, check in, answer a short set of
setup questions, and tap tiles to count walkers, cyclists and other people passing by.
Supervisors can review requests and results. Counts are copied as spreadsheet rows.

## Try it

Open the site on a phone and use one of the demo codes on the sign-in screen
(`EA-1001` Level 1, `EA-2001` Level 2, `SUP-0001` supervisor).

**Install it like an app:** on iPhone, open the site in Safari, tap Share, then
*Add to Home Screen*. On Android, open it in Chrome and tap *Install app* (or the ⋮ menu,
then *Add to Home screen*). It then opens full screen and works with no signal.

## Good to know

- All data stays on the phone it was entered on (browser storage). There is no shared
  database yet; use the **Copy counts** buttons and paste into a spreadsheet.
- Sites, time slots and demo codes are sample data in `data.js`.
- The map covers central Santa Cruz and is drawn from OpenStreetMap data
  (© OpenStreetMap contributors, ODbL), stored in `streets.json`.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | The app |
| `data.js` | Sample sites, questions, demo codes |
| `icons.js` | Icon drawings |
| `streets.json` | The street map (see `tools/make-streets.pl` to rebuild it) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and home-screen install |
| `build.sh` → `StreetCount.html` | Optional single-file copy of the whole app |

**After changing any file**, raise `VERSION` in `sw.js` (for example `v1` → `v2`) so installed
copies pick up the change on their next launch.

No build step is needed: GitHub Pages serves this folder as it is.
