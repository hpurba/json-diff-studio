# Architecture

JSON Diff Studio compares two in-memory snapshots. A source location is a sequence of property names or array indexes. The grid, map, list and inspector all resolve their selections to those locations. A relation between database records plays no part in the comparison.

## Data flow

| Layer | Input | Output and responsibility |
| --- | --- | --- |
| `src/core` | Two unknown JavaScript values | Validate both, then produce one canonical `DiffResult` and an index of its events. |
| `src/projection` | A `DiffResult` and a `ProjectionSpec` | Map a chosen object to rows and fields. Compute cell state, table counts and repeat patterns. |
| `src/viewer` | Snapshots or a projected model | Coordinate source selections, filters, section choice and pane state. Present the grid, overview, change list and inspector. |
| `src/demo` | A fixture choice or local JSON files | Supply snapshots, filenames, import controls and examples to the reusable viewer. |

Core and projection modules have no React, AG Grid, browser or demo dependencies. An application that only needs canonical events can import directly from `src/core`.

## What makes a change

For corresponding objects the engine examines the union of their own property names. For arrays it visits numeric indexes in order. It emits an `added` or `removed` event at the first one-sided subtree, `typeChanged` at a replacement, or `modified` at a changed scalar. Each event keeps complete Before and After slots. An absent slot has `present: false`. Present slots can hold any supported JSON value, including `null`, `false`, zero and the empty string.

For example, deleting the entire `/inventory/North Depot` object produces one event even if that row has fifty fields. Editing two properties inside `/inventory/South Depot/details` produces two events. The default projection shows one changed Details cell with both events.

Strings compare exactly, including case, whitespace, Unicode code units and embedded commas. Numbers use finite IEEE 754 binary64 values from JavaScript. Equivalent numeric spellings and the two signs of zero compare equal. A large integer may round during parsing. Numeric strings preserve their exact spelling. Text files use the browser's JSON parser, so repeated names in the same object resolve to the last member and source formatting is discarded. Arrays compare by position, so inserting an early element may change several later indexes. Moving or renaming a named property yields a removal and an addition. [JSON format](https://www.rfc-editor.org/rfc/rfc8259)

Both snapshots are read-only inputs to every layer. Canonical events retain references to the validated values. Integrators should pass a new snapshot reference when their data changes. Validation rejects unsupported values, including non-finite numbers, undefined, cycles, accessors, sparse arrays and non-plain objects. Repeated references to a valid plain object are allowed at independent paths.

## Paths and the index

A path is a readonly array of string segments. `toPointer([])` is the empty string and `toPointer([''])` is `/`. A literal field `a/b` becomes `/a~1b`. A literal `~1` becomes `/~01`. The parent node determines whether a numeric segment refers to an object member or an array index. Arrays accept canonical unsigned indexes, while objects can have literal keys such as `01`. [JSON Pointer](https://www.rfc-editor.org/rfc/rfc6901)

An explicit traversal stack validates and compares the snapshots. Canonical traversal sorts object names by UTF-16 code-unit order, visits array indexes numerically, and ends a branch as soon as it emits a structural event. Maps hold indexes for arbitrary keys, including `__proto__`. The index retains event references at each path prefix. `byPointer` gives the exact event at a pointer. `eventsAt(path)` follows the segment trie to the descendants at that path or to an enclosing structural event. Lookup cost follows the depth of the path.

## Tables and counts

A specification selects a container by its source path. Its row names come from the union of the two objects' immediate properties. Row handles are absolute pointers. Column handles are relative pointers, so the literal field `a.b` and the nested path `['a','b']` address different cells. Configured columns appear first, followed by the other immediate fields observed on either side. A formatter controls only the displayed text.

A cell owns its two slots, source path, derived status and references to its associated events. Two existing object-valued slots can be modified even when the individual events below them are additions and removals. An absent intersection has two missing slots and no cell events. Entirely added or removed rows propagate their status to existing values under them. Those values point back to the same row event. A container or row replaced by a scalar retains its complete structural detail.

| Quantity | Definition |
| --- | --- |
| Global events | Canonical source events across both snapshots, counted once each. |
| Changed rows | Named rows with a difference at the row or within it. Includes added and removed rows. |
| Modified cells | Projected cells with two present, unequal values. Includes type replacements. |
| Added or removed cells | Projected cells present on only one side, including the effects of structural row changes. |
| Added or removed columns | Relative fields present in at least one row on one side and in zero rows on the other. |
| Row and column badges | Counts of changed projected intersections on that row or field, including structural effects. |
| Visible rows and fields | Row and data-column handles remaining after current table visibility choices. |
| Matching events | Canonical events within the selected list scope, search and kind filters. |

Each number answers a separate question. For example, removing a field from eight rows can yield eight canonical events and one removed column. Specifying both a structured column and one of its nested leaves creates two display addresses that can represent the same event.

Inference ranks candidate object containers using the number of record-like children, shared field names and the structure of their values. It inspects both snapshots. The section picker also allows manual choice of an object branch. Explicit specifications are appropriate when a host knows its schema.

Repeat patterns group canonical events by complete relative field path and exact typed Before/After slots within one table. A group requires at least two distinct named rows. Canonicalization handles object-property permutations inside transitions. The original events remain available for inspection.

## Selection, scope and rendering

`ViewerSelection` records the projection path, row path, relative field path and optional canonical event ID. The ID is the exact JSON Pointer, including the empty string for a root event. An aggregate cell selection retains its list of events. A canonical selection retains its exact member even when several events resolve to the same grid cell. The most specific configured column containing an event takes precedence when projected fields overlap.

The full list covers the complete comparison. The table scope uses that projection's events. The list search and kind filters define what Previous/Next traverses. Global navigation uses canonical traversal order. Table navigation ranks displayed rows and fields by grid order, places hidden axes after visible axes and breaks ties by pointer. Navigation wraps through the matching events, once per cycle. Table focus and field visibility affect the grid and map. Hidden selections retain their detail and support explicit reveal and view restoration.

`DiffGrid` paints a loading indicator before it mounts AG Grid Community for a new comparison or section. It keeps the grid hidden and inert until `firstDataRendered`. Empty views finish at `gridReady` because they have no first row. Pagination, row and column virtualization, and the default rendered-row limit are disabled. The full table stays mounted while scrolling. Memory use grows with the number of rows times the number of fields.

AG Grid Community handles cell layout, sorting, column movement and scrolling. Its adapter supplies `getRowId`, explicit `colId` values, lookup-based getters and persistent cell-class rules. The row and count gutters have reserved UI handles. An embedded host may supply its own renderer or formatter while retaining raw diff state. [AG Grid row IDs](https://www.ag-grid.com/react-data-grid/row-ids/) · [AG Grid cell styles](https://www.ag-grid.com/react-data-grid/cell-styles/)

The Canvas overview reads the sorted, displayed row and data-column handles from the grid. A click resolves fractional map coordinates against those handles. The selection overlay identifies a cell or row and is independent of the base raster. The map covers the complete displayed scope, including offscreen rows and fields. Resize and pixel-density changes redraw the canvas. Motion handles surrounding panels and details. The grid reveals all rows together. The loader stays still when reduced motion is enabled. [Motion reduced motion](https://motion.dev/docs/react-use-reduced-motion)

Theme, table zoom, and panel width use namespaced local-storage keys. The theme defaults to dark when there is no valid stored choice. Imported snapshots, event payloads and search text stay in browser memory. The demo and reusable viewer operate without a server-side comparison service.

## Measuring the data pipeline

Run `npm run benchmark` for a reproducible measurement of parsing, validation/comparison, projection and repeat grouping. It measures the generated 300-row fixture with real structured values and both snapshot versions, skips three warmups, and reports the median and range across fifteen runs. Timings cover the pure data pipeline. Browser tests separately exercise rendering, navigation and map hit testing. The current implementation computes comparison once per new pair of snapshot references and builds the projected cells once per active model. Scrolling and resizing use the existing indexes.

On the development Mac (arm64, Node 26.10.0), the 300 × 50 fixture produced 79 canonical events and eight repeat groups. The medians for both files combined were 0.94 ms for parsing, 7.83 ms for validation and comparison, 3.33 ms for projection, and 0.10 ms for repeat grouping. Exact results vary with hardware and runtime load.
