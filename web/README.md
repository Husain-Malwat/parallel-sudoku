# Sudoku Solver — website

A static website (GitHub Pages) that solves a Sudoku from a **photo** or from **typed / pasted** input. 

- **Stack:** Svelte 5 + TypeScript + Vite. Grid detection uses OpenCV.js; digit reading uses Tesseract.js. Both are self-hosted.

---

## Contents

1. [What the site does](#1-what-the-site-does)
2. [How it works](#2-how-it-works)
3. [Folder structure](#3-folder-structure)
4. [Errors, logging and loading states](#4-errors-logging-and-loading-states)
5. [Extending: new solvers and pipelines](#5-extending-new-solvers-and-pipelines)

---

## 1. What the site does

| Step | What the user does | What happens |
|---|---|---|
| **Input** | Uploads or drops a photo, takes a photo (mobile), pastes an image or text with Ctrl/⌘+V, types into the grid, or loads a sample | The photo is decoded and downscaled locally. Text is parsed strictly. |
| **Review** | Checks the grid and fixes mistakes | Low-confidence cells get an amber outline and auto-corrected cells a blue dot. Conflicts are highlighted live. Undo/redo is available. The 4 corners of the detected grid can be dragged, followed by **Re-read grid**. |
| **Solve** | Picks a solver and presses **Solve** | The solver runs in a Web Worker. Its answer is verified before it is shown. The user can copy the result, download a `.txt` (same format as `../puzzles/*.txt`), or copy a share link (`#p=…`). |

**Keyboard:**
- Arrows move between cells.
- `1–9` sets a digit.
- `0` / Backspace / Delete clears it.
- `Tab` jumps to the next cell to check.
- Ctrl/⌘+Z undoes, Ctrl/⌘+Shift+Z redoes.

---

## 2. How it works

### 2.1 Architecture

```
                    ┌──────────────────────── Browser tab ────────────────────────┐
                    │                                                             │
 photo / text ───▶  │  UI (Svelte)          src/App.svelte, src/ui/*              │
                    │    │  only talks to services + registries                   │
                    │    ▼                                                        │
                    │  extraction/service.ts ──▶ pipeline (lazy-loaded chunk)     │
                    │    │                        opencv-tesseract.ts             │
                    │    │                          │            │                │
                    │    │              ┌───────────▼──┐   ┌─────▼─────────────┐  │
                    │    │              │ OpenCV worker│   │ Tesseract worker  │  │
                    │    │              │ cv-worker.ts │   │ (vendor/tesseract)│  │
                    │    │              └──────────────┘   └───────────────────┘  │
                    │    ▼                                                        │
                    │  solvers/service.ts ──▶ Solver worker (solvers/worker.ts)   │
                    │                          runs the engine chosen by id       │
                    └─────────────────────────────────────────────────────────────┘
```

- **The UI never imports an algorithm directly.** It uses four entry points:
  - `extraction/registry.ts` and `extraction/service.ts`;
  - `solvers/registry.ts` and `solvers/service.ts`.
- **Heavy work runs in Web Workers**, so the page never freezes. `shared/rpc.ts` is a small request/response layer with timeouts. A crashed or hung worker is terminated and recreated on the next call.
- **Nothing heavy is in the first page load.** The main bundle is about 38 KB gzipped. The pipeline code, OpenCV (about 10 MB) and Tesseract (about 4 MB core + 3 MB model) load only when the user starts using photos. Loading starts early, when the pointer hovers the drop zone or the Photo tab is opened. After that the browser caches them.

### 2.2 Photo → grid (`opencv-tesseract` pipeline)

| Stage | Where | What happens |
|---|---|---|
| Open photo | `extraction/image.ts` | Checks it's an image of at most 25 MB. Decodes it with EXIF rotation applied, then downscales to ≤1200 px. A HEIC photo the browser can't decode gets a friendly message. |
| Load engines | `opencv-tesseract.ts` | Loads OpenCV in its worker (fetched, then evaluated) and starts Tesseract. This happens once, and is retried on failure. |
| Find the grid | `cv-worker.ts` | Grayscale, blur, adaptive threshold, then contours. Each 4-corner shape is checked by `geometry.ts`: convex, angles 55–125°, opposite sides within 1.6×, area ≥ 12% of the photo. |
| Verify the grid | `cv-worker.ts` | Each candidate is warped to 576×576 and the **10 horizontal + 10 vertical lines** are searched for near their expected positions. The first candidate whose lines verify is chosen, so a page border or photo frame is never mistaken for the puzzle. Cells are cut at the **detected** lines rather than a naive 1/9 split. This prevents digits landing in the wrong cells. |
| Empty or digit? | `cv-worker.ts` | Per cell: inset 10%, check contrast, Otsu threshold, then connected components. A digit must be roughly centred, 35–95% of the cell height, and not a grid-line remnant. Digits are normalised to 48×48 tiles. |
| Read digits | `ocr.ts` | All tiles are placed on one strip and read in a single Tesseract pass (whitelist `1–9`). Missing or low-confidence tiles are re-read one by one. |
| Check | `repair.ts` | If two readings conflict, low-confidence cells try their alternative reading, but only when that reduces conflicts. Confident readings are never changed silently. |
| Validate | `extraction/service.ts` | The result's shape is checked (81 cells, values 0–9, confidence 0–1, corners inside the image) before the UI sees it. |

If no grid is found, the user sees four draggable corners. **Re-read grid** sends those corners and skips the "find" stage.

### 2.3 Solving

- `solvers/service.ts`:
  1. checks the puzzle (repeated digits block solving, and the cells are highlighted);
  2. sends it to the worker;
  3. applies a **10 s timeout** (the user can also **Cancel**);
  4. **verifies the answer**: it must be 81 digits, keep every given and break no Sudoku rule.

  An engine that returns rubbish, such as the `dummy` engine, is rejected with a clear message.
- `bitmask` uses row/column/box bitmasks and branches on the cell with the fewest candidates (MRV). It stops after finding 2 solutions, which tells the UI whether the solution is **unique**. All 150 repo puzzles take under 3 ms each.

### 2.4 Parsing typed or pasted text (`core/parse.ts`)

- Accepts an 81-character string, 9 lines of 9 (the repo format), or pretty grids with `| - + ─ ┼` separators.
- `0 . _ * x ?` mean an empty cell.
- Any other character is an error with its **line and column**. A wrong count is reported as "Found 79 cells, expected 81". The parser never guesses.

### 2.5 Privacy

- A Content-Security-Policy in `index.html` restricts the page to its own origin (`connect-src 'self'`). Even a bug could not upload a photo.
- Images are only ever held in memory and in `blob:` URLs. Only the chosen solver is saved, in `localStorage`.

---

## 3. Folder structure

```
web/
├── index.html               page shell + CSP
├── package.json             scripts + exact dependency versions
├── package-lock.json        locked dependency tree (commit this)
├── vite.config.ts           base './', ES-module workers
├── svelte.config.js, tsconfig.json
├── .npmrc                   keeps the npm cache inside web/
├── .gitignore               node_modules, .npm-cache, dist, public/vendor
├── scripts/
│   └── copy-vendor.mjs      copies OpenCV/Tesseract assets → public/vendor
└── src/
    ├── main.ts, App.svelte, app.css      app shell, photo flow, theme tokens
    ├── core/                pure logic, no DOM
    │   ├── grid.ts          Grid = Uint8Array(81), peers, helpers
    │   ├── parse.ts         strict text → grid parser
    │   ├── format.ts        grid → 81-char / 9-line text / share hash
    │   └── validate.ts      conflicts, complete/valid, givens preserved
    ├── shared/
    │   ├── errors.ts        AppError, logError, friendly messages, reporter hook
    │   └── rpc.ts           worker RPC with timeouts / crash recovery
    ├── solvers/
    │   ├── types.ts         SolverEngine contract, SolveOutcome
    │   ├── registry.ts      list of solvers ← add new ones here
    │   ├── bitmask.ts       fast backtracking solver
    │   ├── dummy.ts         placeholder (returns zeros)
    │   ├── worker.ts        runs engines off the main thread
    │   └── service.ts       validation, timeout, cancel, output checks
    ├── extraction/
    │   ├── types.ts         ExtractionPipeline contract, ExtractionResult, Stage
    │   ├── registry.ts      list of pipelines ← add new ones here
    │   ├── service.ts       runs a pipeline, validates its result
    │   ├── image.ts         file → downscaled image
    │   ├── geometry.ts      corner ordering + shape checks
    │   ├── cv-worker.ts     OpenCV worker (find, verify, cut cells)
    │   ├── cv-types.ts      types shared with the worker
    │   ├── ocr.ts           Tesseract digit reading
    │   ├── repair.ts        conflict repair
    │   └── opencv-tesseract.ts   the pipeline that ties these together
    └── ui/
        ├── state.svelte.ts  puzzle state, undo/redo, settings
        ├── SudokuGrid.svelte, NumberPad.svelte
        ├── InputPanel.svelte, ImageReview.svelte, SolvePanel.svelte
        ├── Spinner.svelte, StatusIcon.svelte, ProcessSteps.svelte, Notice.svelte
        └── samples.ts       loads ../puzzles/*.txt as samples
```

Sample puzzles are read from the repo's `../puzzles/` folder at build time, so they aren't duplicated.

---

## 4. Errors, logging and loading states

### What the user sees

- **Photo processing** shows a step list with a circular loader on the active step: *Opening photo → Loading photo reader → Finding the grid → Reading digits → Checking for mistakes*. A spinner also covers the photo while it's being read.
  - On success it turns into a short summary: "Read 30 digits · 2 to check", with timings available.
  - On failure the step that failed turns red, and a card shows a **plain-language message**, a **Try again** button and a collapsed **Technical details** section with a **Copy details** button.
- **Solving** shows a spinner in the button. After 150 ms a "Solving with …" loader appears, and after 600 ms a **Cancel** button.
  - Each kind of failure has its own friendly card: conflicts, no solution, timeout, invalid solver output (with a "Use Bitmask" fix-it button), and unexpected error (with retry).
- **Photo reader preloading** shows its own status under the drop zone: *Preparing… / ready ✓ / will retry*.
- **Unexpected errors** anywhere are caught globally and logged. The user sees a calm toast.

---

## 5. Extending: new solvers and pipelines

### Add a solver

1. Create `src/solvers/my-solver.ts`:

   ```ts
   import type { SolverEngine } from './types';

   export const mySolver: SolverEngine = {
     meta: { id: 'my-solver', name: 'My solver', description: 'One line for the dropdown.' },
     // optional: async init() { … load a WASM binary … },
     solve(puzzle /* Uint8Array(81), 0 = empty */, { maxSolutions }) {
       // return null grid for "no solution"
       return { grid: solvedArrayOf81, solutions: 1, stats: { nodes: 1234 } };
     },
   };
   ```

2. Add it to `SOLVERS` in `src/solvers/registry.ts`. It appears in the dropdown automatically. The service verifies its answers, so a buggy engine can never show a wrong solution.

### Adding C/C++ solver (WebAssembly)

- Expose a C ABI, for example `extern "C" int sudoku_solve(uint8_t* grid81, int max_solutions)`. Use the same layout as `Uint8Array(81)`: row-major, 0 = empty.
- Build with Emscripten, for example `emcc -O3 -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=worker -sEXPORTED_FUNCTIONS=_sudoku_solve,_malloc,_free`. Put the output in `public/vendor/` or `src/solvers/`.
- Write a small engine whose `init()` loads the module and whose `solve()` copies the grid into WASM memory, calls the function and copies it back.
- `fork()`/shared memory don't exist in browsers. A parallel version would use several Web Workers (one per first-cell value, like `h=1`), or Emscripten pthreads. Pthreads need COOP/COEP headers, which GitHub Pages can't set without a service-worker shim.

### Add an extraction pipeline

1. Implement `ExtractionPipeline` (see `src/extraction/types.ts`): `prepare()` (optional) and `extract(image, { corners }, onProgress)`. Call `onProgress('engines' | 'detect' | 'read' | 'check')` so the step loader works.
2. Add `{ meta, load: () => import('./my-pipeline').then(m => m.myPipeline) }` to `src/extraction/registry.ts`. The default pipeline is the first entry.

---
