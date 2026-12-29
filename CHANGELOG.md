# Changelog

## 1.4.3
- Made detail view/edit buttons consistent: removed the bottom **Back** button in view mode; in edit/create mode **Archive** and **Delete** are hidden and **Cancel**/**Save** move to the top-right action area; no bottom footer actions while locked/viewing
- Standardized detail action button sizing (including the top-left **Back**) and aligned related small-action buttons (file picker, creatable-select, CSV import modal)

## 1.4.2
- Fixed History so `created` entries (from the detail form and CSV import) record diffs for **every populated field**, not just the required/key fields; updates already diff all fields

## 1.4.1
- Moved bulk **Archive / Unarchive / Delete / Clear** buttons into the toolbar row next to the item count (removed the separate bulk-action bar), so selecting a checkbox no longer shifts the table down
- Only show input placeholder help text (e.g. `e.g. 192.168.1.10`, `https://...`) on Home and Tech detail forms when in edit/create mode, not view mode
- Added a crab favicon (`frontend/public/favicon.svg`) matching the sidebar brand icon
- Table styling tweaks: Location shown as rounded gray pills matching Category typography (`600` weight, `2px 9px` padding); Status and Frequency as gray rectangle pills and Autopay as a green rectangle pill with the same typography; Name (and Tech Hostname) bolded across tables; pill text bolded in Dashboard Recently Updated

## 1.4.0
- Mobile optimization: Home Assets, Tech Assets, Bills, and Dashboard Recently Updated tables now render as stacked cards on narrow screens (no horizontal scrolling), keeping sort controls, select-all/check-boxes, and row-click detail views
- Mobile-only navigation toolbar: compact sticky top bar with app version and a collapsible hamburger menu; tighter toolbar, bulk-action, dashboard card, modal, and detail spacing on phones
- Fixed mobile card rows overflowing the right edge of the table/panel

## 1.3.3
- Home Asset photo thumbnails now open a larger in-app preview (lightbox) with a **Download** button and ESC/click-outside to close
- Removed underline styling from anchor-styled buttons (lightbox Download, About GitHub)
- Changed the About modal link button from Codeberg to **GitHub** (https://github.com/kbart0/crabtrack)

## 1.3.2
- Added an **About Crab Track** modal when clicking the version number in the lower-left sidebar, showing app version, component versions, AGPLv3 license, and diagnostics (API health, start time/uptime, database path/size, uploads dir)
- Added `GET /api/about` reporting the app version and installed component versions (Python, FastAPI, Uvicorn, SQLModel, SQLAlchemy, Pydantic, Starlette, python-multipart, SQLite, React, Vite)
- Added a **Codeberg** button linking to https://codeberg.org/kbart/crabtrack in a new tab
- Added `LICENSE` (AGPLv3 notice)

## 1.3.1
- Added color-coded category pills in Home Assets, Tech Assets, Bills, and Dashboard Recently Updated tables (distinct color per category option, including custom values)
- Colored the Add buttons: Home orange, Tech blue, Bills green
- Colored Recently Updated type pills (Home orange, Tech blue, Bills green) and matching Dashboard count/dollar values

## 1.3.0
- Reworked navigation into a left sidebar for **Crab Track** with icon-labeled **Dashboard**, **Assets** (sub-entries **Home** and **Tech**), and **Bills**, plus the app version at the bottom
- Clicking a Recently Updated row or **View/Edit** now loads an inline detail/edit page in the main content area instead of opening a modal
- Styled **Choose File** buttons to match the rest of the app's buttons; enlarged the **Data** menu down arrow
- Applied a code/monospace font to IP addresses, DNS names, hostnames, MAC/serial numbers, and inline value editing/diffs

## 1.2.0
- Added multi-row selection in Home/Tech/Bills tables with bulk **Archive**, **Unarchive**, and **Delete** actions
- Removed per-row Archive button from table rows (Archive/Unarchive remains in the item modal)
- Added “select all (visible)” checkbox and selection bulk-action bar

## 1.1.1
- Added **Renewal Date** (date picker) to Bills and updated the Bills modal field layout
- Added lightweight SQLite startup migration for the new `bills.renewal_date` column (existing DBs)

## 1.1.0
- Added CSV import for Home Assets, Tech Assets, and Bills (`POST /api/{module}/import`)
- Replaced the `Export CSV` button on each module page with a `Data` menu containing `Import CSV` and `Export CSV`
- Import modal shows imported/skipped counts and per-row error reasons; custom Category/Location values and exported CSV column headers are supported

## 1.0.0 — Completed

Initial complete release of Home Asset Tracker. Further changes will be released under new versions.

### Included
- Single-container Docker Compose deployment (`docker-compose.yml`, `Dockerfile`), React + Vite SPA, FastAPI backend, SQLite on named volume `app_data`, served on port `10000`
- **Home Assets** with all requested fields, photos, attachments, creatable Category/Location selects, URL link, and warranty expiry conditional on Lifetime Warranty
- **Tech Assets** with all requested fields, network/spec fields, attachments, and creatable Category/Location selects
- **Bills** as a recurring catalog only: Name, Category, Amount (USD), Due Day, Frequency, Autopay, Notes
- Active / Archived / All filter, search, sortable column headers, CSV export, archive/unarchive, permanent delete with confirmation
- Modal view/edit/create flow with read-only view mode, collapsible field-diff History with local browser timestamps
- Dashboard with counts, monthly bills total, and Recently Updated rows that open the corresponding item's modal once

### Fixes included before 1.0.0
- Restored editable fields in Add/Create modals and fixed blank Home Assets page
- Fixed Vite/esbuild JSX build errors and dashboard modal re-opening after navigation
- Removed Payment Method and URL fields from Bills
