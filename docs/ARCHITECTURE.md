# Architecture

## Process boundaries

Jingxu uses Tauri 2. One native window hosts a React 19 + TypeScript front end
compiled by Vite. Privileged operations live in Rust and are exposed through
typed Tauri commands and events; the front end never constructs shell commands.

- Front end: `.` (`src/`, `src/styles.css`)
- Rust backend: `src-tauri/src/`
- Application shell and bundle: `src-tauri/tauri.conf.json`
- Capability: only `core:default` and `dialog:default`; no filesystem, HTTP or
  shell permission is granted to the webview.
- Media sidecars are invoked from Rust through Tauri's sidecar API with argument
  arrays (no shell string interpolation).

## Rust modules

| Module | Responsibility |
| --- | --- |
| `workspace.rs` | Validate project names, create/open a folder workspace, database metadata, hidden `.mvo`, cache directories, integrity check |
| `db.rs` | SQLite schema, migrations/backups, tags, tag groups, assets, batch tagging; journaling configured for removable media |
| `media.rs` | FFprobe JSON parsing, timestamp parsing/priority resolution, thumbnail frame extraction |
| `scanner.rs` | Recursive discovery, quick content fingerprints, incremental probing, rename detection, missing state, scan progress events |
| `timeline.rs` | Pure greedy interval-partitioning lane assignment with tests |
| `snapshot.rs` | Build the DTOs consumed by the front end, including lane indexes and availability |
| `recents.rs` | Global recent-project list in app data; workspace metadata remains inside the workspace |
| `lib.rs` | Tauri state, commands, file watcher, opener/file-manager reveal, thumbnail data URL |

## Workspace data

Everything required to reopen a project travels with the folder:

```
My Trip/
  Day 1/...
  Day 2/...
  .mvo/
    workspace.db3        SQLite metadata, authoritative
    cache/thumbs/*.jpg   disposable cache, one frame per readable video
    backups/             created before a schema upgrade
```

SQLite runs with `journal_mode=DELETE`, `synchronous=FULL`, and foreign keys
enabled. WAL is intentionally avoided because it relies on shared memory files
that are fragile on removable filesystems. Tag mutations run in a transaction.

### Tables

- `meta` — workspace id, display name, creation time, last scan time.
- `tag_groups` — id, unique name, colour, order.
- `tags` — id, nullable group id (deleting a group sets it to null), unique
  name, colour.
- `assets` — UUID, workspace-relative POSIX-style path, sampled content
  fingerprint, size, mtime, capture instant/raw text/timezone inference, time
  source, duration, dimensions, codec, state (`ready` / `missing` / `invalid`),
  last error, update timestamp.
- `asset_tags` — many-to-many join with cascade on tag/asset database deletion.

Assets deliberately have no delete command in v1. Files removed from the disk
are marked `missing`, preserving tags; restoring them revives the record.

### Time resolution

1. Embedded `creation_time` / QuickTime creationdate / date tags.
2. Filesystem creation/birth time.
3. Filesystem modification time.
4. Unknown — listed and taggable, but excluded from the timeline.

Explicit offsets are preserved as instants. Naive camera timestamps are
interpreted once in the machine's current local timezone, stored with the
offset used, and flagged as inferred in the UI. Clear placeholder dates (for
example all-zero dates) are rejected. Timezone-inferred values are marked in
the asset inspector, not silently presented as exact.

### Scanning and identity

The scan is incremental: a ready asset with unchanged size and mtime is not
re-probed. New or changed files are probed on the Rust side through the bundled
FFprobe sidecar. Thumbnails are generated with the bundled FFmpeg sidecar only
for the workspace cache; the original is never modified.

For rename/move detection, a cheap signature hashes size plus up to three
64KiB samples (start, middle, end). If exactly one missing asset has the same
signature and size, the path is updated while id, tags, and cached thumbnail are
kept. If multiple identical candidates exist, no association is guessed. A
different file that replaces the same path keeps that path's tags and is
re-probed.

### Timeline grouping

Only `ready` assets with capture time and duration > 0 participate. Fill order
is `(start, end, id)`. Each interval goes to the lowest-numbered lane whose
last end is ≤ its start. This is first-fit on interval graphs, producing the
minimum lane count. Touching intervals can share a lane; overlapping ones
cannot. Filters never change this assignment. The lane index is computed by
Rust when building a snapshot and is not stored in SQLite.

## Front-end structure

- `src/views/HomeView.tsx` — project hub, recent projects, new/open actions.
- `src/views/WorkspaceView.tsx` — workspace composition and global status.
- `src/components/TagSidebar.tsx` — filters, grouped tags, tag/group
  management.
- `src/components/AssetBrowser.tsx` — toolbar, virtualised grid/list,
  selection semantics, empty and scanning states.
- `src/components/Inspector.tsx` — overview, single asset metadata, shared tag
  picker, batch tag editing.
- `src/components/TimelinePanel.tsx` — metadata-only time geometry, virtualised
  lanes/clips, zoom and resize.
- `src/store.ts` — Zustand UI state/actions and Tauri API coordination.
- `src/lib/api.ts` — the only IPC boundary. The browser preview and tests use
  `src/lib/mock.ts`; Tauri uses `invoke` and `listen`.
- `src/lib/filtering.ts`, `timelineMath.ts`, `format.ts` — pure functions with
  unit tests.

Development builds expose the store on `window.__JINGXU_STORE__` for the native
WebView test scripts. The guard uses `import.meta.env.DEV` and is removed from
production output.

## Privacy and failure behavior

- No accounts, network calls, telemetry, or cloud service.
- No arbitrary shell command from the webview; only indexed paths can be opened
  or revealed.
- Database writes occur under a single backend state lock. A generation counter
  cancels a scan if the workspace is switched or closed. Concurrent double
  scans are rejected with an internal busy code and retried by the UI.
- A disconnected workspace surfaces an action error; missing files stay in
  their project. `workspace.db3` integrity is checked on open, and a schema
  upgrade runs only after making a timestamped backup.
- Window reload in development recovers the still-open backend workspace via
  `current_snapshot`; after a normal restart the home screen lists recent
  projects.
