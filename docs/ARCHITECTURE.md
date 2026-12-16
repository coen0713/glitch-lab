# Architecture

Glitch Lab is a static site: React and TypeScript, built by Vite, with no server. The main rule is that **the logic knows nothing about the screen**.

```
src/
  engine/     Pure functions. No React, no browser, no randomness, no clock.
  state/      The document being edited, examples, share links, validation.
  ui/         React pages and components, plus diagram layout.
  utils/      File downloads and image export.
tests/
  unit/       Engine, layout and share links (Vitest).
  property/   Random checks (fast-check).
  e2e/        The production build in real browsers (Playwright).
```

ESLint enforces the rule: files in `src/engine` cannot import React, the store or the UI, and cannot use `Math.random`, `Date.now` or `window`.

## Engine

| Folder     | Responsibility                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `boolean`  | Parser, truth tables, Quine–McCluskey with Petrick's method, K-map layout, static hazard analysis, step-by-step explanations |
| `netlist`  | Gates and flip-flops, two-level synthesis, path tracing, checks, editor drawing to netlist                                   |
| `sim`      | Event-driven simulator, stimulus text format, glitch detection                                                               |
| `fsm`      | State machine model, minimization, state assignment, synthesis, verification, circuit analysis, counters                     |
| `timing`   | Setup and hold checks, critical path                                                                                         |
| `export`   | Verilog and CSV text                                                                                                         |
| `problems` | Seeded practice problems and answer checking                                                                                 |
| `examples` | State machines shared by the app and the tests                                                                               |

### The path of one function

1. `parseExpr` turns text into an expression tree, and `funcFromExpr` turns that into a `BoolFunc`: variable names plus one cell (0, 1 or X) per row.
2. `minimize` returns prime implicants, essential ones and every minimal cover it lists.
3. `synthesize` turns a cover into a `Netlist`.
4. `simulate` runs a netlist against a `Stimulus` and returns one list of changes per signal.
5. `detectGlitches` reads those changes. `staticHazards` reads the cover. They are independent, so the tests compare them.

`BoolFunc` is the only form a function is stored in. Expressions, term lists, K-maps and tables are views of it, so they cannot disagree.

### The simulator

Time is an integer. Events at the same time are applied together, then each affected gate is evaluated once. Transport delay passes every pulse. Inertial delay cancels a pending change when a pulse is shorter than the gate delay. Flip-flops sample the values from just before the clock edge. Simulation stops at a limit and reports oscillation when feedback never settles.

### State machines

`Fsm` is a complete table: each state holds one entry per input combination. The diagram is drawn from the table, so editing either one changes both. `synthesizeFsm` uses the same minimizer and the same netlist type as Part 1, and `runAndVerify` uses the same simulator as Part 2 to compare the circuit with the table.

## State

`state/store.ts` holds one Zustand store. Everything worth saving is in `doc`, which is plain JSON. Results such as covers, netlists and waveforms are never stored. Pages compute them with `useMemo`.

Share links are `doc` compressed with lz-string after `#s=`. The part after `#` is not sent to the web server. `state/validate.ts` checks every field of a link or file before loading it, because either can be edited or damaged.

## Drawing

All diagrams are SVG. Geometry lives in `ui/layout` as pure functions, so it can be tested without a browser:

- `schematic.ts` places gates in columns by depth and gives each net its own vertical track, so different nets never overlap.
- `routeWires.ts` routes the wires of the free-form editor around parts and other nets.
- `stateDiagram.ts` bends arcs around states and finds free space for labels.

Image export copies the computed styles into the SVG, so a saved file looks the same without the page's stylesheet.

## Adding things

- **An example:** add an entry to `state/examples.ts`. The browser tests and share-link tests pick it up.
- **A practice problem:** add a generator and a checker to `engine/problems/problems.ts`, its name to `PROBLEM_KINDS`, and a view to `ui/pages/PracticePage.tsx`.
- **A field in the document:** add it to `LabDoc`, `defaultDoc` and `validate.ts`. TypeScript reports any you miss. If old files can no longer be read, raise `VERSION` in `share.ts`.
