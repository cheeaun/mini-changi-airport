# Project instructions

## Write

- Use ASD-STE100 Simplified Technical English for all new and revised text. Apply it to UI text, documentation, comments and messages.
- Use short sentences and active voice. Give one instruction per sentence.
- Use one term for each concept. Keep official names, UI labels and legal text intact.

## Edit

- Run commands from the repository root. Read [the model notes](docs/model.md) before you change geometry or data.
- Start with `index.html` and `src/main.js`. Keep browser code and styles in `src/`. Keep the Vite configuration in `vite.config.js`.
- Keep model data in `data/`, static files in `public/` and tests in `tests/`.
- Use `scripts/` to rebuild generated data. Review the differences before you replace a saved map. Identify estimates separately from source measurements.
- Keep source credits and license files. Exclude credentials, local caches and build output from Git.

## Check

- Run `npm test` and `npm run build`. Add a regression test for each bug fix.
- Run `npm run test:interactions:quick` after each change. Run `npm run test:interactions` before commit when rendering changes. The test fails when frame pacing or cached floor response slows down. Use `--report` only to measure a known regression.
- Run each script that you change. Use a temporary copy if the script replaces data.
- For map changes, run `npm run test:map` and `npm run map -- verify`. Report deferred changes.
- For visual changes, run `npm run test:browser`. Inspect the app at phone and desktop widths. Check the controls that you changed.
- Report failed or skipped checks. State whether you tested live data.
