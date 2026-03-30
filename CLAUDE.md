# Rewriter Admin

A browser-based prompt rewriter tool with admin dashboard, built with Next.js.

## Tech Stack
- **Framework**: Next.js (App Router)
- **Database**: SQLite via better-sqlite3
- **AI**: Anthropic Claude API (Sonnet for rewrites, Opus for test evaluation)
- **API Key**: Stored in `.env.local` as `ANTHROPIC_API_KEY`
- **Styling**: Tailwind CSS

## Architecture
- `/` — Main rewriter UI (text input, side-by-side output, thumbs up/down, copy-to-clipboard button on rewritten output)
- `/admin` — Admin dashboard (no auth, separate route)
  - Prompt editor (single prompt or chain of sequential prompts, versioned with live/draft/archived)
  - Usage dashboard (use count, recent rewrites, feedback stats)
  - Feedback analyser (upload CSV/TXT/MD/DOCX/XLSX, pattern analysis, recommendations)
  - Test suite (generate/manage test inputs, run through prompt chain, LLM-as-judge evaluation, regression set management)
  - Automation (scheduled pipeline: analyse feedback → create draft prompts → test → compare → auto-promote)

## Database
- SQLite file at `data/rewriter.db`
- Tables: prompts, rewrites, feedback, test_inputs, test_runs, test_results, prompt_versions, regression_sets, automation_config, automation_runs, automation_updates

### Key tables

**prompt_versions** — Versioned prompt chains (live/draft/archived). `prompts_json` stores the chain as a JSON array of strings.

**regression_sets** — Versioned regression test sets (live/draft/archived). `inputs_json` stores a self-contained snapshot of `{ input_text, category }` objects. Version labels use `rs-v1`, `rs-v2`, etc. Supports cloning, editing, promoting, and archiving. The automation pipeline uses the live regression set.

**automation_config** — Singleton config row for pipeline scheduling (frequency, tolerance).

**automation_runs** — Log of each pipeline execution with status, scores, comparison data, and outcome.

**automation_updates** — History of successful auto-promotions with full downloadable reports.

## API Routes
All under `/api/`:
- `rewrite` — Run text through prompt chain
- `prompts` — CRUD for rewrite prompts (legacy)
- `prompt-versions` — CRUD for versioned prompt chains
- `prompt-versions/promote` — Promote draft to live
- `prompt-versions/implement` — Apply feedback recommendation to create draft
- `feedback` — Log thumbs up/down
- `usage` — Dashboard stats
- `feedback-analysis` — Analyse uploaded feedback
- `test-suite/generate` — Generate test inputs with Sonnet
- `test-suite/run` — Run test inputs through prompt chain
- `test-suite/evaluate` — LLM-as-judge evaluation with Opus
- `test-suite/inputs` — CRUD for test inputs
- `test-suite/inputs/regression` — Bulk toggle is_regression flag (legacy)
- `test-suite/results` — Fetch test results and runs
- `regression-sets` — CRUD for versioned regression sets (GET/POST/PUT/DELETE)
- `regression-sets/promote` — Promote draft regression set to live
- `regression-sets/import` — Import test inputs (is_regression=1) as draft regression set
- `automation/config` — GET/PUT automation schedule and tolerance settings
- `automation/run` — POST to trigger the automation pipeline
- `automation/runs` — GET pipeline run history
- `automation/updates` — GET update (promotion) history
- `automation/updates/[id]/report` — Download full JSON report for an update

## Automation Pipeline

The automation pipeline (`src/lib/automation.ts`) runs either manually or on schedule (checked on admin page load). Steps:

1. **Analyse feedback** — Gather unanalysed feedback (with comments), call `analyseFeedback()`, mark as analysed
2. **Create draft prompts** — Combine recommendations, call `applyImplementationPrompt()`, create new draft prompt version
3. **Test draft** — Run live regression set inputs through draft prompt chain
4. **Evaluate** — LLM-as-judge scoring with Opus
5. **Baseline** — Ensure live prompts have been tested against the same regression set; if not, run + evaluate
6. **Compare** — Check no individual score regressed beyond tolerance, and average improved
7. **Promote or skip** — If passing, auto-promote draft to live; if not, keep as draft for manual review
8. **Log** — Record run outcome, generate improvement summary, store full report

Schedule options: disabled, daily, weekly, fortnightly, monthly. Tolerance is configurable (default 5 points).

## Models
- **Sonnet** (`claude-sonnet-4-6`): Rewrites, feedback analysis, test input generation, improvement summaries
- **Opus** (`claude-opus-4-6`): Test evaluation (LLM-as-judge)

## Key Libraries
- `src/lib/db.ts` — SQLite setup, schema, migrations, seeding
- `src/lib/claude.ts` — All Claude API calls (rewrite, analyse, generate, evaluate, summarise)
- `src/lib/automation.ts` — Pipeline orchestration logic
- `src/lib/file-parsers.ts` — Parse uploaded feedback files (CSV, TXT, MD, DOCX, XLSX)

## Commands
```bash
npm run dev      # Start dev server
npm run build    # Production build
npm run start    # Start production server
```
