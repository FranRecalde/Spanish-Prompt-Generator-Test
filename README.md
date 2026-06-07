# Spanish Prompt Generator

Static client-side app for generating Spanish teaching prompts from bundled CSV prompt templates.

## Run Locally

Serve this folder with any static web server, then open the local URL in a browser.

Example:

```powershell
python -m http.server 4173
```

The app uses `fetch()` to load CSV files from `data/`, so opening `index.html` directly with `file://` is not recommended.

## Required CSV Files

Place these files in `data/`:

- `Listening_Progression_Framework_Subskills_and_Prompts.csv`
- `Reading_Sub_Skills.csv`
- `Speaking_Sub_Skills.csv`
- `Writing_Sub_Skills.csv`

All four CSV files are currently bundled. The app reports missing CSV files clearly on load and disables skills whose data is not available.

## Vocabulary JSON

The app reads structured vocabulary from:

- `data/vocab-data.json`

When the source vocabulary Excel files are updated, rerun the converter:

```powershell
node scripts/build-vocab-json.js "C:\path\to\Vocabulary"
```

The script reads all `.xlsx` files recursively from the input folder and overwrites `data/vocab-data.json`.
