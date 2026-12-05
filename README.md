# CutLoop

**Circular 2D sheet-cutting optimizer, persistent offcut ledger, and embodied-carbon auditor.**

CutLoop helps school makerspaces, robotics teams, community woodshops, and small fabricators cut virgin sheet consumption (plywood, MDF, cast acrylic, aluminum sheet, corrugated cardboard) and embodied greenhouse-gas emissions by reusing cataloged offcuts **before** opening virgin stock and eliminating wasteful tail sheets.

100% client-side, deterministic, and offline-capable after initial load — no backend, no accounts, no analytics, no paid APIs, and no LLM calls at runtime.

---

## Key Features

1. **Offcut-First 2D Multi-Stock Nesting Engine (`src/engine/`)**
   - Multi-heuristic 2D packing combining **MaxRects** (Best Short Side Fit, Best Area Fit, Best Long Side Fit) and **Guillotine** (Short Axis Split, Long Axis Split) across four sorting orders.
   - Respects saw/laser **kerf width (mm)** and per-part **grain-direction locks** (`rotate: true/false`).
   - Automatically matches parts into compatible available scraps from the **Offcut Ledger** before allocating full virgin sheets.
   - Runtime **Automated Geometry Verifier** enforces zero overlaps, strict sheet boundary containment, kerf clearance, grain compliance, and exact conservation of area (`parts + salvaged offcuts + kerf + unrecoverable scrap = stock consumed`).

2. **Interactive Cut-Sheet Blueprint & 3-Way Baseline Comparator**
   - Instant toggle between **Naive Strip Layout**, **Nested Virgin-Only**, and **CutLoop Circular (Offcut-First)**.
   - Color-coded SVG blueprint: Cobalt Blue = placed parts, Emerald = salvageable offcuts with traceable IDs (e.g. `PLY18-004`), Crimson hatch = unrecoverable scrap/kerf. Reused offcut sheets appear first, tagged `REUSED OFFCUT`.
   - Synchronized hover inspection between the parts table and SVG sheets, plus inline CSV part-list import.

3. **Save-a-Sheet Sensitivity Advisor**
   - Automatically triggers whenever the final virgin sheet has utilization below 35%.
   - Runs bounded deterministic simulations proposing 1-click **grain-unlock** or **≤4% dimensional trims** on `trimmable` parts to eliminate the entire tail virgin sheet, showing exact virgin sheets, kg material, and kg CO₂e saved.

4. **Persistent Offcut Ledger (`localStorage`) & Commit Workflow**
   - Stored under versioned key `cutloop_state_v1` with schema validation and safe fallback reset if corrupted.
   - **Commit Cut to Ledger** deducts consumed scraps, catalogs newly generated salvageable remnants (≥200×200 mm by default) with auto-incremented IDs, and logs audited savings.
   - *Post-commit preview behavior:* Committing only records remnants left by the committed layout (tightly packed runs — such as the Save-a-Sheet trimmed Robotics Cart at 83–99% fill — legitimately leave 0 remnants ≥200×200 mm). Immediately after commit, Cut Planner re-solves the active job against the updated ledger as a fresh *uncommitted preview* for a hypothetical next run, so any emerald preview IDs shown afterward belong to that new preview until committed.
   - Includes manual add/remove, proportional mini-thumbnails, printable **Scrap Labels (SVG)**, JSON backup/restore, and **Reset to Demo State**.

5. **Multi-Job Workshop Simulator**
   - Runs three transparent **synthetic benchmark queues** sequentially from an empty ledger to demonstrate compounding circular savings over time:
     - *School Robotics & FabLab Season* (12 jobs — Birch Plywood 18mm, Cast Acrylic 5mm, Aluminum 2mm)
     - *Community Woodshop Furniture Queue* (10 jobs — Birch Plywood 18mm & MDF 12mm)
     - *Indie Packaging & Signage Batch* (10 jobs — Corrugated Cardboard 4mm & Cast Acrylic 5mm)
   - Displays cumulative SVG charts, step-by-step audit tables, and downloadable Audit CSVs.

6. **Printable & Auditable Exports**
   - Printable **Cut-Sheet Plan (SVG)**
   - Printable **Workshop Scrap Labels (SVG)**
   - **Environmental Audit Report (CSV & JSON)** and **Multi-Job Simulator Audit (CSV)**

---

## Local Development, Tests & Build

Requires Node.js 18+ (tested on Node 24).

```bash
# Install dependencies
npm install

# Start local dev server
npm run dev

# Run the Vitest geometry, packing, advisor, simulator & state test suite (61 tests)
npm test

# Type-check and build production bundle to dist/
npm run build

# Preview the production build locally
npm run preview
```

---

## Data Sources & Algorithm Attributions

All bundled emission factors come strictly from openly licensed government datasets — no commercial or restricted spreadsheets are bundled:

- **US EPA Waste Reduction Model (WARM) v16** (December 2023) — *US Federal Public Domain*
  - Tables referenced: Dimensional Lumber/Wood Products, Medium-Density Fiberboard, Rigid/Mixed Plastics, Aluminum, Corrugated Containers (source reduction & landfilling factors).
  - URL: <https://www.epa.gov/warm/versions-waste-reduction-model-warm#16>
- **UK DESNZ / DEFRA Greenhouse Gas Reporting: Conversion Factors 2024** — *Open Government Licence v3.0 (OGL v3.0)*
  - Tables referenced: Material Use (Wood, Plastics, Metal — Aluminium, Paper & Board) and Waste Disposal to Landfill.
  - URL: <https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024>
- **2D Packing Algorithms**: Implemented cleanly from scratch in TypeScript following textbook bin-packing literature — Jukka Jylänki (2010), *"A Thousand Ways to Pack the Bin — A Practical Approach to Two-Dimensional Rectangle Bin Packing"* (MaxRects BSSF/BAF/BLSF and Guillotine SAS/LAS heuristics).
- **Synthetic Benchmark Queues**: The three Multi-Job Simulator queues are original synthetic benchmark scenarios authored for CutLoop to model realistic workshop part mixes, not metered commercial factory logs.

---

## Honest Scope & Limitations

- **Physical shop discipline:** Real-world savings require labeling, shelving, and checking physical offcuts before cutting virgin sheets. CutLoop generates printable SVG scrap tags to assist, but cannot enforce physical rack habits.
- **Rectangular geometry:** Parts and salvaged remnants are modeled as axis-aligned rectangles; irregular polygon nesting is out of scope in v1.
- **System boundary:** Carbon accounting covers cradle-to-gate material production and avoided landfill disposal across Low / Central / High uncertainty bands; transport freight and shop machine electricity are excluded.

---

## AI Tools Used

- Built with AI-assisted software engineering (Gemini / Antigravity coding assistant) for TypeScript architecture, packing engine implementation, UI styling, and test authoring.
- All geometric invariants, conservation-of-area equations, emission-factor citations, and simulator outputs are deterministic and verified locally via automated Vitest assertions (`npm test`). CutLoop uses **zero AI/LLM calls at runtime**.

---

## License

Licensed under the **MIT License**. See [`LICENSE`](./LICENSE) for details.
