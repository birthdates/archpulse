# ArchPulse

**Interactive Codebase Architecture Analyzer, Circular-Dependency Detector, Blast-Radius Simulator, and CI Boundary Gate.**

ArchPulse statically analyzes **JavaScript / TypeScript**, **Python**, and **Rust** codebases to build a full directed dependency graph, detect circular dependency clusters via **Tarjan's Strongly Connected Components ($O(V + E)$)**, compute **Robert C. Martin's Instability / Abstractness / Distance ($I, A, D$)** and **PageRank centrality**, simulate **What-If edge removals**, enforce **layering boundary rules** in CI, and launch an **interactive zero-build Web UI workbench**.

---

## Visual Preview

### Auto-Generated Architecture Map (`archpulse analyze . --format svg`)

![ArchPulse Self-Analysis Architecture Map](docs/archpulse-graph.svg)

### Terminal Report Example (`archpulse check .`)

```text
  ╔══════════════════════════════════════════════════════════════╗
  ║               ARCHPULSE ARCHITECTURE REPORT                  ║
  ╚══════════════════════════════════════════════════════════════╝

  Health Score:  ████████████████████░░░░  85/100
  Modules:       33 files (2,716 LOC)   Internal Edges: 52   External Pkgs: 2
  Cycles (SCC):  0   Rule Violations: 0   Avg Dist (D): 0.614

  ── Top Architectural Hotspots (by Centrality & Blast Radius) ──
  Module                                    In   Out  Blast  I     D     Zone
  src/utils/glob.js                         3    0    15     0.00  1.00  PAIN
  src/graph/index.js                        5    4    10     0.44  0.56  OK
  src/utils/fsWalker.js                     3    1    12     0.25  0.75  OK
  src/analyzer/index.js                     4    2    6      0.33  0.67  OK
  src/reporters/index.js                    4    5    6      0.56  0.44  OK

  ✔ No circular dependencies detected.

  GATE PASSED — All architectural thresholds and rules satisfied.
```

### Blast-Radius Analysis (`archpulse blast src/utils/glob.js`)

```text
  Blast Radius for src/utils/glob.js
  Direct dependents: 3   Total impacted: 15 (47% of codebase)

  Hop 1 (3):
    ├─ src/analyzer/diffAnalyzer.js
    ├─ src/rules/ruleEngine.js
    ├─ src/utils/fsWalker.js
  Hop 2 (4):
    ├─ src/analyzer/analyzeProject.js
    ├─ src/analyzer/index.js
    ├─ src/parsers/jsParser.js
    ├─ src/rules/index.js
```

---

## Core Capabilities

- **Multi-Language Static Parsers**:
  - **JS / TS** (`.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.mts`, `.cts`, `.tsx`): ESM `import`/`export ... from`, `import type`, `require()`, dynamic `import()`, `tsconfig.json` `paths` aliases, and comment-aware stripping.
  - **Python** (`.py`): `import`, `from ... import`, relative `.` / `..` imports, and `__init__.py` package resolution.
  - **Rust** (`.rs`): `mod` declarations, `crate::`, `super::`, `self::`, and `std::` vs external crate classification.
- **Graph & Coupling Engine**:
  - **Tarjan's SCC Cycle Detector** with ranked **Cycle-Breaking Cut Suggestions** (preferring type-only or low-fan-in edges).
  - **Martin Metrics**: Fan-in ($C_a$), Fan-out ($C_e$), Instability ($I = \frac{C_e}{C_a + C_e}$), Abstractness ($A$), Distance from Main Sequence ($D = |A + I - 1|$), and **Zone of Pain / Uselessness** classification.
  - **PageRank Centrality** to surface true structural bottlenecks.
  - **Transitive Blast-Radius BFS** & **What-If Edge Removal Simulator**.
- **Architecture Rule Engine & CI Gate**:
  - Declarative `.archpulserc.json` rules (`forbid`, `allowOnly`, `forbidExternal`) and thresholds (`minHealthScore`, `maxCycles`).
  - **Git-Aware Architectural Diff** (`archpulse diff main`) using in-memory `git ls-tree` / `git show` snapshots without touching your working tree.
- **Multiple Output Formats**:
  - Terminal ANSI Dashboard, JSON, **SARIF 2.1.0** (GitHub Code Scanning), **Mermaid**, and **Standalone Dark-Mode SVG**.
- **Interactive Web Workbench (`archpulse serve`)**:
  - Force-directed HTML5 Canvas with pan/zoom/drag, live Blast-Radius highlighting, What-If Edge Simulator, and Main Sequence ($I$ vs $A$) SVG scatter plot.

---

## Quick Start

Requires **Node.js >= 20** (zero external runtime dependencies).

```bash
git clone https://github.com/birthdates/archpulse.git
cd archpulse

# Run unit & integration tests
npm test

# Run ArchPulse's own architecture gate
npm run check:arch

# Launch the interactive Web UI workbench
npm run serve
```

### CLI Reference

```bash
archpulse analyze [dir] [--format terminal|json|sarif|mermaid|svg] [--out file] [--config file]
archpulse check   [dir] [--config file]
archpulse blast   <file> [dir] [--format terminal|json]
archpulse diff    [baseRef] [dir] [--format terminal|json] [--fail-on-regression]
archpulse serve   [dir] [--port 4173] [--config file]
archpulse init    [dir]
```

---

## Architecture Overview

```mermaid
flowchart LR
  CLI["src/cli/cli.js"] --> Analyzer["src/analyzer/"]
  Server["src/server/server.js"] --> Analyzer
  Analyzer --> Parsers["src/parsers/"]
  Analyzer --> Graph["src/graph/"]
  Analyzer --> Rules["src/rules/"]
  Rules --> Graph
  Parsers --> Utils["src/utils/"]
  Graph --> Utils
  Reporters["src/reporters/"] --> Utils
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed module responsibilities and design decisions.

---

## Configuration (`.archpulserc.json`)

```json
{
  "ignore": ["node_modules/**", "dist/**", "coverage/**"],
  "thresholds": {
    "minHealthScore": 70,
    "maxCycles": 0
  },
  "rules": [
    {
      "name": "domain-pure",
      "description": "Domain layer must not import infrastructure",
      "from": "src/domain/**",
      "forbid": ["src/infra/**"],
      "forbidExternal": ["express", "pg"]
    }
  ]
}
```

---

## License

Licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see [LICENSE](LICENSE).
