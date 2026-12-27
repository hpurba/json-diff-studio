# JSON Diff Studio

Compare two JSON snapshots in a read-only browser workspace. JSON Diff Studio matches properties by their full paths, highlights changes in a table, and shows the original and updated values for each selection. Your files stay in the tab.

The workspace opens in **dark mode** and remembers your theme choice. A spinner appears while the table is prepared. Every row and field in the current view is ready when the table appears, including cells offscreen. Scrolling in either direction requires no pagination or additional loading.

![Dark-mode inventory comparison with Alder Bay selected, the change map on the left, and the inspector showing Pending changing to Active on the right](docs/workspace.png)

## See it in action

Preview a unit cost, click to inspect the difference, then use **Focus changes** and **Patterns** to isolate the 13 rows that switched from Pending to Active.

![Walkthrough of a unit-cost comparison, filtering to changed rows, and exploring a repeated status change](docs/walkthrough.gif)

## Run locally

Use Node 24 LTS with npm. The lockfile also supports Node 22.12+ in the 22.x line and Node 26+. Development and verification used Node 26.10.0 on macOS arm64.

```sh
git clone https://github.com/hpurba/json-diff-studio.git
cd json-diff-studio
npm ci
npm run dev
```

Open the address Vite prints, normally [http://127.0.0.1:5173](http://127.0.0.1:5173/). The server binds to loopback. The app opens directly to an inventory comparison with Alder Bay’s status selected. Setup requires downloading dependencies. Installed builds use local JavaScript, fonts and assets.

## Compare snapshots

1. Select **Import snapshots**. Choose or drop Before and After files independently. Each valid file immediately updates its side of the comparison. A filename and validation message identify which side needs attention. **Reset to demo** restores the mixed fixture.
2. Choose a table in the section picker. Imported data is scanned for objects with named records. **Browse every object branch** lets you choose another path. Metadata, scalar roots and changes outside a table are available in the explorer.
3. Click a cell or use the grid arrow keys and press **Enter**. Hover or keyboard focus shows a brief preview. **Escape** dismisses it. The persistent inspector offers complete values, exact text and path copying, numeric deltas, text highlighting and visible whitespace.
4. Use **Focus changes** for changed rows and fields, or adjust them separately using its chevron. Use **Fields** to hide individual columns. Click a header to sort. Drag a data header, or focus it and press **Shift + Left/Right**, to move it. Header edges resize columns. Use **−** and **+** in the table header to zoom from 70% to 150%. Click the percentage to return to 100%.
5. Search paths or values from either snapshot. Choose **All changes** or **Current table** and filter by change kind. Previous/Next wraps through matching canonical events. A hidden selection keeps its inspector. **Clear filters and reveal** can be reversed with **Restore previous view**.
6. The overview covers every displayed row and field, including offscreen cells, in current grid order. Click the map or focus it and use its arrow keys. The marker identifies the selected cell or row. At narrow widths, the overview button and **Changes** open their respective drawers.
7. Open **Patterns** for repeated, exactly typed field transitions. Expand a group to inspect its members or focus its rows. Resize the explorer by dragging the divider or focusing it and pressing Left/Right.

The top badge counts canonical events across both complete snapshots. The overview counts rows and projected cells in the active table. The list reports its matching scope. Removing one named row can color its entire table row and produce a single event in the top badge.

## Sample data

The preset picker includes mixed, identical, reordered-only, dense, edge-case and benchmark snapshots. The mixed fixtures each contain 260 named inventory rows, with two additions and two removals producing a 262-row union. The 50-field projection includes nested structures, strings, numerics, booleans, nulls, and fields found on only one side. Suppliers and metadata provide separate source branches.

| Files | Use |
| --- | --- |
| `public/examples/tiny-{before,after}.json` | Small, hand-readable pair for integration examples. |
| `public/examples/inventory-{before,after}.json` | Full mixed pair. Download either file in the import dialog. |
| `public/examples/benchmark-{before,after}.json` | 300 named rows × 50 projected fields for reproducible measurements. |
| `src/demo/fixtures.ts` | Deterministic generator and preset definitions. |

Use `npm run fixtures` to regenerate the raw examples after changing their generator. To try an edited raw example, load it using the import dialog.

## Verify and build

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
npm run build
npm run preview
```

The preview normally opens at [http://127.0.0.1:4173](http://127.0.0.1:4173/). Browser tests manage a separate Vite server and dependency cache on port 4183. If that port already serves an unrelated application, stop that application's server or change the test port in `playwright.config.ts`. To use an installed Google Chrome with the suite, run `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`.

Vitest covers validation, RFC 6901 escaping, missing values, structural events, array order, immutability, projections, and exact repeated transitions. Playwright checks the first visible frame of the table, a 525-row import, grid/list/map synchronization, sort/move/resize, focus/visibility and restoration, navigation, imports, clipboard contents, large change lists, keyboard operation, reduced motion, light/dark themes, responsive layouts and a separate controlled React host.

Run `npm run benchmark` for local medians over fifteen measurements. Results and definitions are in [ARCHITECTURE.md](./ARCHITECTURE.md).

## Comparison limits

- Property names, strings and array positions are exact. A rename or move creates a removal and addition. Arrays compare by index. A leading insertion can change several indexed values.
- Standard finite JavaScript numbers are used. Numeric spelling is lost during parsing, and integers outside the safe range can round. Numeric strings preserve their exact text. Duplicate names in a parsed object resolve to their last value.
- The viewer holds both snapshots in memory and renders every cell in the current table. Very large tables can take longer to open and use more memory. The benchmark fixture has 300 rows and 50 fields. Structural JSON and text differences open on demand. Expensive text highlighting has a time/edit budget, with full raw values available for reading and copying.
- Theme, table zoom, and panel width are stored as presentation preferences. Imported data is discarded when the tab reloads. Clipboard actions require the browser's clipboard permission and a secure context such as localhost.

## Reuse

[INTEGRATION.md](./INTEGRATION.md) documents the public APIs and examples for using the engine alone, embedding the complete viewer, adapting an existing AG Grid, and reusing the change panel or overview independently. [ARCHITECTURE.md](./ARCHITECTURE.md) defines identity, event and projection metrics, selection, navigation and rendering ownership.
