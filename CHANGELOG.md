# Changelog

## 1.7.0
- Rolled out the card-section detail layout (Homebox-inspired structure with Crab Track's existing buttons, theme, and pill styles) to **Home Assets**, **Tech Assets**, and **Bills**:
  - Top navigation bar keeps the existing `← Back` button on the left (with module label) and `Edit`, `Archive`/`Unarchive`, `Delete` (view) or `Cancel`, `Save` (edit/create) on the right, all `btn-small` with standard Crab Track styling
  - Title card shows a module-colored eyebrow label (orange for Home, blue for Tech, green for Bills), the asset/hostname/bill name, **Created** and **Updated** dates and times (`MM/DD/YYYY, h:mm AM/PM`), and the Active/Archived status pill on the right
  - Separate collapsible cards (expanded by default; click the header title/chevron to collapse or expand):
    - **Home Assets**: **Details** (Name, Category, Location, Make, Model, Style, Serial Number, Notes), **Purchase** (Purchased From, Purchase Price, Purchase Date, URL), **Warranty** (Lifetime Warranty, Warranty Expires when not lifetime, Warranty Details), **Photos**, **Attachments**, **History**
    - **Tech Assets**: **Details** (Hostname, Category, Location, Make, Model, Serial Number, Notes), **Network** (IP Address, Internal DNS, Tailscale IP, Tailscale DNS, MAC Address), **Hardware / OS** (OS, CPU, RAM, Disk), **Attachments**, **History**
    - **Bills**: **Details** (Name, Category, Amount, Notes), **Billing Schedule** (Frequency, Due Day, Renewal Date, Autopay), **History** (Bills do not use attachments)
  - Pills in view mode: Category (`CategoryPill`), Location (`LocationPill`), Frequency (`FrequencyPill`), Autopay (`AutopayPill`), and Status (`StatusPill`) — all honoring custom colors from Customization settings
  - View mode uses clean label-left / value-right rows instead of disabled input boxes, with dates formatted `MM/DD/YYYY` so no `mm/dd/yyyy` browser helper text or calendar icons appear in view mode
  - Edit/create mode keeps inputs, dropdowns (`CreatableSelect`), checkboxes, and edit-only placeholders in the same aligned left/right rows
  - **History** card shows an entry count in its header (or `Loading...`) with the full change history expanded inside

## 1.6.2
- Split **Settings** into two sidebar sub-pages (like Assets): **Customization** and **Backup & Restore**
- **Customization** (`Settings → Customization`) keeps the category/location pick lists, rename/remove controls, pill color customization, and **Reset All Colors** (no backup/restore UI)
- **Backup & Restore** (`Settings → Backup & Restore`) is now a dedicated page containing only the full-app backup download and restore workflow
- Added Settings sub-navigation icons and active-state handling for the new sub-pages; mobile sidebar behavior reuses the existing collapsible group styling; Settings sub-menu starts collapsed by default

## 1.6.1
- Fixed a layout overflow bug that caused extra white space / horizontal overflow to the right of the screen (most noticeable on the Settings page)
- Root cause: `.page` (the main content area) was a flex-row item with `width: 100%` but no `flex`/`min-width: 0`, so it resolved to the full container width instead of the remaining space beside the 240px sidebar and pushed the layout wider than the viewport; `.page` is now `flex: 1 1 0%; min-width: 0; overflow-x: clip`
- Also constrained Settings controls that can have large intrinsic widths (native `<select>` option text and the hidden file input wrapper) with `min-width: 0` / positioned clipping so they shrink within the grid instead of forcing overflow

## 1.6.0
- Added whole-app **Backup & Restore** as a full-width **Backup & Restore** card at the top of **Settings** (independent of the pill-option lists so restores still work even if Settings lists fail to load)
- **Download Backup (.zip)** creates one zip archive containing:
  - `manifest.json` (backup format, app version, timestamp, row counts, upload file count/bytes, and `app.db` SHA-256 checksum)
  - `app.db`, a consistent point-in-time snapshot made with SQLite's online backup API (`PRAGMA integrity_check` verified, standalone rollback journal mode)
  - `uploads/` with all uploaded photos and file attachments
  - Together this preserves Home/Tech Assets, Bills, archived items, attachment ownership/links, full History, custom categories/locations, and all pill colors (unlike per-module CSV export/import). The zip is streamed from disk and its temporary files are deleted after download
- **Restore from a backup (Full Replace)** via a confirmation modal requiring typing `RESTORE` (also verified server-side):
  - Uploads and validates the zip in a staging folder *before* interrupting normal app usage: zip-slip/absolute-path/backslash/duplicate/symlink protection, compressed and uncompressed size limits, manifest format compatibility check (rejects backups from a newer format), SHA-256 checksum, and SQLite `integrity_check` + required-table verification
  - Rebases `attachments.stored_path` to the target instance's `UPLOAD_DIR` so photos and files work even when restoring to a different upload path
  - Writes an atomic **pre-restore safety snapshot** on the server (`pre-restore-latest.zip` alongside the database, keeping the latest one; downloadable from Settings or `GET /api/backup/pre-restore`) before replacing anything
  - Briefly pauses `/api` requests during the swap (`503` with `Retry-After` while restoring; `/health` stays up), waits for in-flight requests to drain, checkpoints WAL, disposes pooled SQLAlchemy connections, swaps `app.db` and `uploads/` with automatic rollback to the previous data on failure, then runs `init_db()` to migrate older backups forward (without re-adding removed default options because the `options_seeded` flag is preserved)
  - On success, shows restored row counts and automatically reloads the browser so every page loads the restored state
- New endpoints: `GET /api/backup/export`, `POST /api/backup/restore`, `GET /api/backup/status`, `GET /api/backup/pre-restore`. Uses only Python standard library modules (`zipfile`, `sqlite3`) — no new dependencies

## 1.5.3
- Refined Home Assets date view-mode behavior (supersedes 1.5.2): **Purchase Date** and **Warranty Expires** remain visible date input boxes in view mode (still showing saved dates), while the browser `mm/dd/yyyy` helper/format hint is only shown in edit/create mode (hidden in view mode when empty, matching placeholder behavior on Tech Assets fields like Internal DNS)

## 1.5.2
- Home Assets detail **view mode**: **Purchase Date** and **Warranty Expires** now render as plain read-only values (`YYYY-MM-DD`, or `-` when empty) instead of disabled date inputs, removing the browser `mm/dd/yyyy` placeholder/helper text and calendar icon; edit/create mode date pickers are unchanged

## 1.5.1
- Cleaned up the **Settings** page layout: options are no longer all listed expanded on the page
- Each Category and Location card now has a **pick list (dropdown)** containing the exact same options (and alphabetical order) as the dropdowns on Home Assets, Tech Assets, and Bills; choosing one shows a single compact editor with live pill preview, name (with **Rename** / **Cancel** and **Remove**), and pill color controls, plus a compact **Add new** row below
- **Other Pill Colors** now uses a **pill-type dropdown** (marking customized types with `(custom)` and showing a customized count) with one live preview and color editor instead of listing all pill types at once
- Moved **Reset All Colors** to the page header (it resets custom colors on all categories, locations, and other pills), replaced the large help box with a concise subtitle, and added colored accent dots per section; renaming or deleting now keeps or advances the dropdown selection sensibly, and newly added options are auto-selected

## 1.5.0
- Added a **Settings** page (sidebar gear entry, also in the mobile menu) to customize **Categories**, **Location names**, and **pill colors**
- Categories (Home Assets, Tech Assets, Bills) and Locations (Home, Tech) can be **added**, **renamed**, and **removed** in Settings:
  - **Rename** also updates existing items in that section using the old value and logs the field diff in each item's History
  - **Remove** takes the option out of dropdown choices without modifying existing items (items keep their current value, and `CreatableSelect` still displays it)
  - Custom values entered via `+ Custom value...` or CSV import (and any custom values already in the database on upgrade) are seeded into and automatically registered in the Settings lists
- Category and Location rows each have a live pill preview and per-pill color customization (preset swatches, custom hex color picker, and **Default** reset); defaults preserve the original colors (category hues / gray location pills)
- New **Other Pill Colors** section customizes Status (Active/Archived), Autopay (Yes/No), Bills Frequency, and Dashboard Type pill colors, plus a **Reset All Pill Colors** action
- Backend: new `pill_options` and `app_settings` SQLite tables (auto-created and seeded on startup), `/api/settings` CRUD endpoints (`GET/POST /api/settings/options`, `PUT/DELETE /api/settings/options/{id}`, `PUT /api/settings/pill-colors`, `POST /api/settings/reset-colors`), and `/api/meta/options` now returns configured category/location lists plus color maps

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
