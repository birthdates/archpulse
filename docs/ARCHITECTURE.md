# ArchPulse Architecture

ArchPulse is structured as a strict, acyclic layered pipeline enforced by its own `.archpulserc.json` rules:

1. **`src/utils/`** — Pure, zero-dependency utilities (`glob.js`, `fsWalker.js`, `ansi.js`). No internal dependencies.
2. **`src/parsers/`** — Language-specific static import & symbol extractors (`jsParser.js`, `pythonParser.js`, `rustParser.js`). Depends only on `src/utils/`.
3. **`src/graph/`** — `DependencyGraph` model, Tarjan's SCC cycle detector (`tarjan.js`), Martin/PageRank metrics (`metrics.js`), and BFS blast-radius + What-If simulator (`blastRadius.js`). Depends only on `src/utils/`.
4. **`src/rules/`** — `.archpulserc.json` loader (`configLoader.js`) and glob-based boundary & threshold evaluator (`ruleEngine.js`).
5. **`src/analyzer/`** — Orchestrates file walking, parsing, graph construction, rule evaluation, and git-ref architectural diffing (`analyzeProject.js`, `diffAnalyzer.js`).
6. **`src/reporters/`** — Pure formatters for Terminal ANSI, JSON, SARIF 2.1.0, Mermaid, and SVG.
7. **`src/server/` & `src/web/`** — Zero-build HTTP server and interactive HTML5 Canvas + SVG workbench.
8. **`src/cli/` & `bin/archpulse.js`** — Command-line entrypoint and argument dispatcher.
