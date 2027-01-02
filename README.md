# Crab Track

A lightweight, self-hosted web app for tracking **Home Assets**, **Tech Assets**, and **Monthly Bills**.

> **Current version: 1.6.2.** Version 1.0.0 was the completed baseline; further changes are tracked as new versions in [CHANGELOG.md](CHANGELOG.md).

- **Frontend:** React + Vite (SPA)
- **Backend:** FastAPI (Python)
- **Database:** SQLite (file-based, persisted in a Docker volume)
- **Deployment:** single-container `docker-compose`
- **Auth:** none (intended for trusted/LAN use)

## Features

### Home Assets
- Required: **Name, Category, Location**
- Fields: Make, Model, Style, Serial Number, Purchased From, Purchase Price (USD), Purchase Date, Lifetime Warranty, Warranty Expires (hidden when lifetime is checked), Warranty Details, URL, Notes
- **Photos** (image uploads) and **Attachments** (any file type)
- List columns: **Name, Category, Location** (default sort: Name)
- Archive / Unarchive, Delete (permanent), CSV export

### Tech Assets
- Required: **Hostname, Category, Location**
- Fields: Make, Model, Serial Number, IP Address, Internal DNS, Tailscale IP, Tailscale DNS, MAC Address, OS, CPU, RAM, Disk, Notes
- **Attachments** (any file type)
- List columns: **Hostname, Category, Location, Network** (IP Address, Internal DNS, Tailscale DNS)
- Archive / Unarchive, Delete (permanent), CSV export

### Bills (recurring catalog only)
- Required: **Name, Category, Amount**
- Fields: Due Day (1-31), Renewal Date, Frequency, Autopay, Notes
- List columns: **Name, Category, Amount, Frequency, Autopay** (default sort: Name)
- Archive / Unarchive, Delete (permanent), CSV export

### Settings (Customization)
- Open **Settings** from the left sidebar (gear icon) to expand its sub-pages: **Customization** and **Backup & Restore**
- **Customization** lets you manage **Categories** (Home, Tech, Bills), **Location names** (Home, Tech), and **pill colors**
- Each category/location card uses a **pick list (dropdown)** with the same options as the item forms: pick one to see its live preview and edit its name or pill color (swatches, custom color picker, **Default** reset), or use the compact row below to **Add** a new one
  - **Rename** also updates existing items using that value (logged in item History); **Remove** only removes the dropdown option and leaves existing records untouched
  - Custom values added via item forms or CSV import appear automatically in the pick lists
- **Other Pill Colors** uses a dropdown to pick Status, Autopay, Frequency, or Dashboard Type pills and customize their color (with a live preview), and **Reset All Colors** in the page header restores all default pill colors at once

### Backup & Restore
- **Settings → Backup & Restore** saves or restores the entire app in a single `.zip` file — ideal for moving to a new instance or disaster recovery
- **Download Backup (.zip)** bundles a consistent SQLite snapshot (`app.db`) plus `uploads/` and a `manifest.json` (row counts, app version, SHA-256 checksum): all Home/Tech Assets, Bills, photos, attachments, History, archived items, and Settings lists/colors
- **Restore Backup** performs a **full replace** after confirmation in a modal (type `RESTORE`):
  - The zip is validated and extracted safely in staging (path/zip-slip checks, size limits, manifest format check, SHA-256 and SQLite integrity checks) before touching live data
  - Attachment paths are rebased to the current `UPLOAD_DIR`, so backups restore cleanly to a fresh instance
  - A pre-restore safety copy of the previous data is saved on the server (`pre-restore-latest.zip` next to `app.db`, keeping the most recent one) and can be downloaded from the Backup & Restore card
  - API requests pause briefly during the final file swap; on success the page reloads automatically

### UI behavior
- Left sidebar navigation for **Crab Track**: **Dashboard**, **Assets** (**Home** / **Tech**), **Bills**, and **Settings** (**Customization** / **Backup & Restore**), with icons and the current version at the bottom
- Color accents: Home orange, Tech blue, Bills green (Add buttons, dashboard counts/totals, Recently Updated type pills); category values render as color-coded pills (customizable in **Settings**)
- Index pages show list/table with search/filter text, sortable column headers, and `Active | Archived | All` filter
- Row click opens an inline detail/edit page (same as Dashboard Recently Updated rows); select rows via checkboxes for bulk **Archive/Unarchive/Delete** (per-row Archive removed)
- Detail view mode: top buttons `← Back`, `Edit`, `Archive/Unarchive`, `Delete`
- Detail edit/create mode: top-right `Cancel` / `Save` (Archive/Delete hidden; no bottom action bar)
- Collapsible **History** section in the detail page shows field-level diffs (`old -> new`) with local browser timestamps
- URL fields open in a new tab; IP/DNS/hostname/MAC/serial values and inputs use a code font
- **Data** menu (Import CSV / Export CSV) on each module page: CSV import adds valid rows and reports skipped rows with reasons; exported CSV provides a ready-made template
- Clicking the version in the lower-left sidebar opens **About Crab Track** (app + component versions, GitHub link)
- **Mobile layout**: compact sticky navigation toolbar with collapsible menu; tables switch to stacked cards (no horizontal scrolling) while keeping sorting, selection, and row-click detail views

## Project structure

```text
.
├── docker-compose.yml
├── Dockerfile
├── README.md
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py
│       ├── db.py
│       ├── models.py
│       ├── schemas.py
│       ├── routers/
│       └── services/
└── frontend/
    ├── package.json
    └── src/
```

## Run with Docker Compose (recommended)

### Prerequisites
- Docker + Docker Compose

### Start
```bash
docker compose up --build -d
```

Then open:
- App: http://localhost:10000
- Health check: http://localhost:10000/health

### Stop
```bash
docker compose down
```

Data is persisted in the named Docker volume `app_data` (SQLite DB + uploaded files).

## Data persistence & backups

The app stores:
- SQLite DB: `/data/app.db`
- Uploads: `/data/uploads/...`

Both live in the `app_data` Docker volume.

### Recommended: in-app Backup & Restore (zip)
- Open **Settings → Backup & Restore** and click **Download Backup (.zip)**. This produces one portable file with a consistent database snapshot, all uploads, and a manifest — no downtime required.
- To restore onto a new instance: start the new container with an empty `app_data` volume, open **Settings → Backup & Restore**, choose the `.zip`, click **Restore Backup...**, type `RESTORE`, and confirm. All items, IDs, attachments, History, and Settings come back with their original links intact.

### Alternative: manual volume file copies (CLI)
You can also copy the volume files directly with Docker:

```bash
# Stop the app first so the SQLite file is consistent
docker compose stop app
docker compose cp app:/data/app.db ./backup-app.db
docker compose cp app:/data/uploads ./backup-uploads
docker compose start app
```

Manual restore:

```bash
docker compose stop app
docker compose cp ./backup-app.db app:/data/app.db
docker compose cp ./backup-uploads/. app:/data/uploads
docker compose start app
```

> Prefer the in-app zip backup/restore when possible: plain `cp` of a running SQLite DB can capture an inconsistent state, and manual file copies do not rebase `stored_path` if `UPLOAD_DIR` changes.

## Local development (optional)

If you want to run without Docker:

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
$env:DATABASE_URL="sqlite:///./dev.db"   # PowerShell example
$env:UPLOAD_DIR="./uploads"
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Vite dev server proxies `/api` and `/health` to `http://localhost:8000` (see `frontend/vite.config.ts`).

## Configuration

Environment variables (set in `docker-compose.yml`):
- `DATABASE_URL` (default `sqlite:////data/app.db`)
- `UPLOAD_DIR` (default `/data/uploads`)
- `STATIC_DIR` (default `/app/static`)
- `TZ` (optional, defaults to `UTC`)

## License

Licensed under the **GNU Affero General Public License v3.0 (AGPLv3)** — see [LICENSE](LICENSE) and <https://www.gnu.org/licenses/agpl-3.0.html>.

## Notes / limitations
- No authentication (by design for this version)
- SQLite is single-file and ideal for lightweight personal/home use
- Bills are a **catalog only** (no "mark as paid" / payment history)
- Network fields (IP/FQDN/MAC) use light validation when provided
- History is recorded for create/update/archive/unarchive actions (field-level diffs on updates)
