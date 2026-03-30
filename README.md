# Rewriter Admin

AI-powered text rewriter with a self-improving admin dashboard. Manages prompt chains, analyses user feedback, runs automated tests, and autonomously improves rewriting quality through a scheduled pipeline.

## Quick Start

```bash
npm install
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## User Guide

### Main Rewriter (`/`)

The home page is the text rewriting interface.

1. **Enter text** in the large textarea
2. Click **Rewrite** to process it through the current prompt chain
3. The result appears **side-by-side**: original on the left, rewritten on the right
4. Click the **Copy** button next to the "Rewritten" heading to copy the output to your clipboard
5. Click **thumbs up** or **thumbs down** to rate the quality
6. Optionally leave a **comment** explaining what you liked or didn't like — these comments feed the automation pipeline
7. Click **Admin Dashboard** (top right) to manage the system

### Admin Dashboard (`/admin`)

The admin area has five sections, accessible via the sidebar.

---

#### Usage (`/admin/usage`)

Real-time statistics about the rewriter.

- **Total Rewrites**: Count of all rewrites performed
- **Thumbs Up / Thumbs Down**: Feedback counts with percentages
- **Feedback bar**: Visual green/red bar showing the positive/negative ratio
- **Recent Rewrites**: Table of the last 20 rewrites showing truncated input, output, and timestamp

---

#### Prompts (`/admin/prompts`)

The prompt chain editor controls how text is rewritten. Prompts are versioned with live/draft/archived states.

**Live tab:**
- View the active prompt chain
- See source metadata (manual edit, feedback implementation, or automation)
- Click "Create Draft from Live" to start editing

**Draft tab:**
- Edit prompt text in each step's textarea
- Add, remove, and reorder steps
- Save draft changes
- **Run Tests on Draft** — test against all test inputs
- **Promote to Live** — make this the active prompt chain (previous live becomes archived)
- **Discard Draft** — archive without promoting

**Archive tab:**
- Browse previous prompt versions
- View their content and test scores
- Restore any archived version as a new draft

When text is rewritten, it passes through each prompt step sequentially. The output of step 1 becomes the input to step 2, and so on.

---

#### Feedback (`/admin/feedback`)

Analyse user feedback to discover patterns and generate improvement recommendations.

**Browsing feedback:**
- View all feedback from the database in a filterable table
- Filter by type (positive/negative) and date range
- Click any row to expand and see the original and rewritten text side-by-side

**Analysing feedback:**

1. Paste feedback text directly, or upload a file (CSV, TXT, MD, DOCX, XLSX)
2. Click "Analyse Feedback"
3. Claude analyses the feedback against your current prompt chain
4. Results appear as expandable recommendation cards

Each recommendation includes:
- **Title**: Short summary of the finding
- **Description**: Detailed explanation and suggested change
- **Implementation Prompt**: Instructions for modifying the prompt chain
- **Implement button**: One-click draft creation with the recommendation applied

---

#### Test Suite (`/admin/tests`)

Automated testing with LLM-as-judge evaluation and versioned regression sets.

**Generating test inputs:**
- Set the count (1-500, default 100) and optional persona/context
- Click "Generate N Inputs" to create diverse test cases using Claude Sonnet
- Inputs span categories: email, essay, technical, creative, business, social, casual, formal
- Manually add or delete individual inputs

**Running tests:**
1. Click **Run Tests** to process all inputs through the current prompt chain
2. Select a test run from the run selector buttons
3. Click **Evaluate (Opus)** to score all input/output pairs with Claude Opus as judge
4. View results: average adherence score, pass count, and per-input scores with reasoning

**Regression Set management:**

The regression set is a versioned, self-contained collection of test inputs used by the automation pipeline to validate prompt changes.

- **Live tab**: View the active regression set (read-only). Shows version label, input count, creation date, and all inputs.
- **Draft tab**: Edit a draft regression set. Add, edit, or remove individual inputs. Choose a category for each input.
- **Archive tab**: Browse archived regression set versions. Expand to view contents. Restore any archived version as a new draft.

**Actions:**
- **Create Draft from Live** — clone the live set for editing
- **Import from Test Inputs** — create a draft from test inputs flagged in the table
- **Add Selected to Regression Set** — select test inputs with checkboxes and add them to the current draft
- **Promote to Live** — make the draft the active regression set
- **Discard Draft** — archive without promoting

Regression set versions use labels like `rs-v1`, `rs-v2`, etc. Each version is a self-contained snapshot — editing a draft does not affect the live set.

---

#### Automation (`/admin/automation`)

Configure and monitor the self-improving pipeline.

**Schedule Configuration:**
- **Frequency**: Disabled, Daily, Weekly, Fortnightly, or Monthly
- **Score Tolerance**: Maximum allowed individual score regression (slider, 0-20, default 5 points)
- **Run Now**: Manually trigger the pipeline at any time

**How it works:** When a scheduled run is due (checked on any admin page load), the pipeline executes automatically:

1. **Analyse feedback** — gathers all user feedback that hasn't been analysed yet (comments from thumbs up/down), sends them to Claude for pattern analysis
2. **Create improved prompts** — combines all recommendations and generates a new draft prompt chain
3. **Test** — runs the live regression set through the draft prompts
4. **Evaluate** — Claude Opus scores each input/output pair
5. **Baseline** — ensures the live prompts have also been tested against the same regression set (runs if missing)
6. **Compare** — checks that no individual input score dropped more than the tolerance, and the average improved
7. **Promote or skip** — if all checks pass, the draft automatically becomes the live prompt chain. If not, it's kept as a draft for manual review.
8. **Log** — full run details, recommendations, and score comparisons are recorded

**Regression Test Set Status:**
- Shows the active regression set version, input count, and creation date
- Warns if no regression set is defined
- Links to the Test Suite page for management

**Pipeline Run History:**
- Table of all automation runs with date, status, feedback count, outcome, and scores
- Expandable rows showing recommendations applied, per-input score comparison, and outcome reason
- Color-coded outcomes: green (promoted), yellow (skipped), red (failed)

**Update History:**
- Table of successful auto-promotions with version change and score improvement
- Expandable rows with improvement summary and recommendations applied
- **Download Report** button for each update — full JSON report with all details

**Improvement Modal:**
- When a new promotion has occurred since your last visit, a modal appears automatically
- Shows what changed, why, and the statistical evidence
- Download the full report or dismiss

---

## Architecture

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Database | SQLite via better-sqlite3 |
| AI | Anthropic Claude API (Sonnet + Opus) |
| Styling | Tailwind CSS 4 |
| File parsing | papaparse (CSV), mammoth (DOCX), exceljs (XLSX) |

### AI Models

| Model | Used For | Why |
|-------|----------|-----|
| Claude Sonnet (`claude-sonnet-4-20250514`) | Rewrites, feedback analysis, test input generation, prompt improvement, improvement summaries | Fast, cost-effective for high-volume operations |
| Claude Opus (`claude-opus-4-20250514`) | Test evaluation (LLM-as-judge) | Higher reasoning capability for nuanced quality assessment |

### Project Structure

```
src/
├── app/
│   ├── layout.tsx                          # Root layout with Tailwind
│   ├── page.tsx                            # Main rewriter UI
│   ├── globals.css                         # Tailwind import
│   ├── admin/
│   │   ├── layout.tsx                      # Admin sidebar + automation schedule check
│   │   ├── page.tsx                        # Redirect to /admin/usage
│   │   ├── usage/page.tsx                  # Usage dashboard
│   │   ├── prompts/page.tsx                # Prompt version editor (live/draft/archive)
│   │   ├── feedback/page.tsx               # Feedback browser + analyser
│   │   ├── tests/page.tsx                  # Test suite + regression set management
│   │   └── automation/page.tsx             # Automation config + pipeline history
│   └── api/
│       ├── rewrite/route.ts                # Rewrite text through prompt chain
│       ├── prompts/route.ts                # Legacy prompt CRUD
│       ├── prompt-versions/
│       │   ├── route.ts                    # Versioned prompt CRUD (GET/POST/PUT)
│       │   ├── promote/route.ts            # Promote draft to live
│       │   └── implement/route.ts          # Apply recommendation as draft
│       ├── feedback/route.ts               # Log feedback
│       ├── usage/route.ts                  # Usage statistics
│       ├── feedback-analysis/route.ts      # AI feedback analysis
│       ├── test-suite/
│       │   ├── inputs/
│       │   │   ├── route.ts                # CRUD for test inputs
│       │   │   └── regression/route.ts     # Bulk toggle is_regression flag
│       │   ├── generate/route.ts           # Generate test inputs with AI
│       │   ├── run/route.ts                # Run tests through prompt chain
│       │   ├── evaluate/route.ts           # LLM-as-judge evaluation
│       │   └── results/route.ts            # Fetch test results and runs
│       ├── regression-sets/
│       │   ├── route.ts                    # CRUD for regression sets (GET/POST/PUT/DELETE)
│       │   ├── promote/route.ts            # Promote draft to live
│       │   └── import/route.ts             # Import from is_regression flags
│       └── automation/
│           ├── config/route.ts             # GET/PUT schedule and tolerance
│           ├── run/route.ts                # POST trigger pipeline
│           ├── runs/route.ts               # GET pipeline run history
│           └── updates/
│               ├── route.ts                # GET promotion history
│               └── [id]/report/route.ts    # Download full JSON report
├── lib/
│   ├── db.ts                               # SQLite setup, schema, migrations, seeding
│   ├── claude.ts                           # All Claude API calls
│   ├── automation.ts                       # Pipeline orchestration logic
│   └── file-parsers.ts                     # Parse CSV, DOCX, XLSX, TXT, MD files
data/
└── rewriter.db                             # SQLite database (created at runtime)
```

### Database Schema

```
prompts                                     # Active prompt chain (synced from live version)
├── id              INTEGER PRIMARY KEY
├── content         TEXT
├── position        INTEGER                 # Order in chain (0-based)
├── created_at      TEXT
└── updated_at      TEXT

prompt_versions                             # Versioned prompt chains
├── id              INTEGER PRIMARY KEY
├── version_label   TEXT                    # e.g. "v1", "v2"
├── status          TEXT                    # 'live' | 'draft' | 'archived'
├── prompts_json    TEXT                    # JSON array of prompt strings
├── source          TEXT                    # 'manual' | 'feedback-implementation' | 'automation'
├── source_description TEXT
├── created_at      TEXT
└── archived_at     TEXT

rewrites                                    # All rewrite history
├── id              INTEGER PRIMARY KEY
├── original_text   TEXT
├── rewritten_text  TEXT
├── prompt_chain_snapshot TEXT              # JSON snapshot of prompts used
└── created_at      TEXT

feedback                                    # User feedback
├── id              INTEGER PRIMARY KEY
├── rewrite_id      INTEGER → rewrites.id
├── type            TEXT                    # 'up' | 'down'
├── comment         TEXT                    # Optional user comment
├── analysed_at     TEXT                    # Set when consumed by automation
└── created_at      TEXT

test_inputs                                 # Individual test inputs
├── id              INTEGER PRIMARY KEY
├── input_text      TEXT
├── category        TEXT                    # e.g. 'email', 'essay', 'technical'
├── is_default      INTEGER
├── is_regression   INTEGER                # Legacy flag for regression set
└── created_at      TEXT

test_runs                                   # Test execution records
├── id              INTEGER PRIMARY KEY
├── prompt_chain_snapshot TEXT
├── status          TEXT                    # 'pending' | 'running' | 'completed' | 'evaluated'
├── version_id      INTEGER → prompt_versions.id
├── regression_set_id INTEGER → regression_sets.id
└── created_at      TEXT

test_results                                # Per-input test results
├── id              INTEGER PRIMARY KEY
├── run_id          INTEGER → test_runs.id
├── input_id        INTEGER
├── input_text      TEXT
├── output_text     TEXT
├── adherence_score REAL                    # 0-100, set during evaluation
├── judge_reasoning TEXT                    # Opus explanation
└── created_at      TEXT

regression_sets                             # Versioned regression test sets
├── id              INTEGER PRIMARY KEY
├── version_label   TEXT                    # e.g. "rs-v1", "rs-v2"
├── status          TEXT                    # 'live' | 'draft' | 'archived'
├── inputs_json     TEXT                    # JSON array of {input_text, category}
├── source          TEXT                    # 'manual' | 'import' | 'cloned' | 'automation'
├── source_description TEXT
├── created_at      TEXT
└── archived_at     TEXT

automation_config                           # Singleton config row
├── id              INTEGER (always 1)
├── frequency       TEXT                    # 'disabled' | 'daily' | 'weekly' | 'fortnightly' | 'monthly'
├── tolerance       INTEGER                # Max individual score regression (default 5)
├── last_run_at     TEXT
├── next_run_at     TEXT
├── created_at      TEXT
└── updated_at      TEXT

automation_runs                             # Pipeline execution log
├── id              INTEGER PRIMARY KEY
├── status          TEXT                    # Pipeline step status
├── feedback_count  INTEGER
├── draft_version_id INTEGER → prompt_versions.id
├── draft_run_id    INTEGER → test_runs.id
├── live_run_id     INTEGER → test_runs.id
├── regression_set_id INTEGER → regression_sets.id
├── draft_avg_score REAL
├── live_avg_score  REAL
├── comparison_summary TEXT                # JSON per-input score comparison
├── recommendations_json TEXT              # JSON recommendations applied
├── outcome         TEXT                    # 'promoted' | 'not_promoted' | 'no_feedback' | 'failed'
├── outcome_reason  TEXT
├── error_message   TEXT
├── started_at      TEXT
└── completed_at    TEXT

automation_updates                          # Successful auto-promotion history
├── id              INTEGER PRIMARY KEY
├── automation_run_id INTEGER → automation_runs.id
├── old_version_id  INTEGER
├── new_version_id  INTEGER
├── old_avg_score   REAL
├── new_avg_score   REAL
├── improvements_summary TEXT              # JSON summary + recommendations
├── full_report     TEXT                    # Full JSON report (downloadable)
└── created_at      TEXT
```

### Data Flows

#### Rewriting

```
User enters text → POST /api/rewrite
    ↓
Load prompt chain from DB (ordered by position)
    ↓
For each prompt in chain:
    Send to Claude Sonnet: "{prompt}\n\n---\n\n{current_text}"
    Replace current_text with response
    ↓
Save to rewrites table (with prompt_chain_snapshot)
    ↓
Return { id, original, rewritten } → display side-by-side
```

#### Feedback Collection

```
User clicks thumbs up/down → modal for optional comment
    ↓
POST /api/feedback { rewrite_id, type, comment }
    ↓
Insert into feedback table (analysed_at = NULL)
    ↓
Aggregated in GET /api/usage for dashboard stats
    ↓
Available for automation pipeline (until analysed_at is set)
```

#### Feedback Analysis (Manual)

```
User pastes text or uploads file → POST /api/feedback-analysis
    ↓
Parse file → plain text (via file-parsers.ts)
    ↓
Load current prompts from DB
    ↓
Send to Claude Sonnet with analysis instructions
    ↓
Parse JSON response → { recommendations: [{ title, description, implementationPrompt }] }
    ↓
Display as expandable cards → user clicks "Implement"
    ↓
POST /api/prompt-versions/implement { implementationPrompt }
    ↓
Claude generates modified prompt chain → saved as new draft version
```

#### Test Suite

```
1. Generate: POST /api/test-suite/generate { count, persona }
   → Claude Sonnet generates diverse inputs → saved to test_inputs

2. Run: POST /api/test-suite/run { versionId? }
   → Load test_inputs → create test_run
   → For each input (batches of 5): rewrite through prompt chain
   → Save results → update status to 'completed'

3. Evaluate: POST /api/test-suite/evaluate { runId }
   → Load results → send to Claude Opus (batches of 10)
   → Opus scores 0-100 with reasoning → update results
   → Update status to 'evaluated'
```

#### Regression Set Versioning

```
Create: POST /api/regression-sets { fromSetId? }
    → Archive existing draft → auto-increment rs-vN label
    → Clone from source or create empty → status = 'draft'

Edit: PUT /api/regression-sets { id, inputs_json }
    → Update draft's inputs_json (only drafts editable)

Promote: POST /api/regression-sets/promote { setId }
    → Archive current live set → promote draft to live

Import: POST /api/regression-sets/import
    → Query test_inputs WHERE is_regression = 1
    → Create draft with those inputs as snapshot
```

#### Automation Pipeline

```
Trigger: admin page load (if next_run_at has passed) or manual "Run Now"
    ↓
POST /api/automation/run → runAutomationPipeline()
    ↓
Step 1: Query unanalysed feedback (analysed_at IS NULL, comment != '')
    → If none: outcome = 'no_feedback', exit
    ↓
Step 2: Format feedback text → analyseFeedback() via Sonnet
    → Mark all consumed feedback: analysed_at = now()
    → If no recommendations: exit
    ↓
Step 3: Combine recommendations → applyImplementationPrompt() via Sonnet
    → Create new draft prompt_version (source = 'automation')
    ↓
Step 4: Load live regression set inputs
    → Run through draft prompts (batches of 5) → save test_run + test_results
    ↓
Step 5: evaluateWithJudge() via Opus → score all results
    ↓
Step 6: Check if live prompts have a test run against this regression set
    → If not: run + evaluate live too
    ↓
Step 7: Compare scores positionally:
    → Any individual score dropped > tolerance? → FAIL
    → Draft average <= live average? → FAIL
    → Otherwise → PASS
    ↓
Step 8a (PASS): Promote draft to live
    → Archive old live, update prompts table
    → generateImprovementSummary() via Sonnet
    → Save automation_update with full report
    → outcome = 'promoted'
    ↓
Step 8b (FAIL): Keep draft for manual review
    → Log reason in automation_runs
    → outcome = 'not_promoted'
    ↓
Update schedule: set last_run_at = now(), calculate next_run_at
```

### API Reference

#### Core

| Endpoint | Method | Description | Body | Response |
|----------|--------|-------------|------|----------|
| `/api/rewrite` | POST | Rewrite text | `{ text }` | `{ id, original, rewritten }` |
| `/api/feedback` | POST | Log feedback | `{ rewrite_id, type, comment? }` | `{ success }` |
| `/api/usage` | GET | Dashboard stats | — | `{ totalRewrites, recentRewrites, feedback }` |

#### Prompts

| Endpoint | Method | Description | Body | Response |
|----------|--------|-------------|------|----------|
| `/api/prompt-versions` | GET | List all versions | — | `PromptVersion[]` |
| `/api/prompt-versions` | POST | Create draft | `{ fromVersionId? }` | `PromptVersion` |
| `/api/prompt-versions` | PUT | Update draft | `{ id, prompts_json }` | `PromptVersion` |
| `/api/prompt-versions/promote` | POST | Promote draft to live | `{ versionId }` | `{ success }` |
| `/api/prompt-versions/implement` | POST | Apply recommendation | `{ implementationPrompt, recommendationTitle? }` | `PromptVersion` |

#### Feedback Analysis

| Endpoint | Method | Description | Body | Response |
|----------|--------|-------------|------|----------|
| `/api/feedback-analysis` | POST | Analyse feedback | FormData: `file` or `text` | `{ recommendations }` |

#### Test Suite

| Endpoint | Method | Description | Body | Response |
|----------|--------|-------------|------|----------|
| `/api/test-suite/inputs` | GET | List test inputs | — | `TestInput[]` |
| `/api/test-suite/inputs` | POST | Add input | `{ input_text, category? }` | `{ id }` |
| `/api/test-suite/inputs` | DELETE | Remove input | `{ id }` | `{ success }` |
| `/api/test-suite/inputs/regression` | PUT | Toggle regression flag | `{ ids, value }` | `{ success }` |
| `/api/test-suite/generate` | POST | Generate inputs | `{ count?, persona? }` | `{ count }` |
| `/api/test-suite/run` | POST | Run tests | `{ versionId? }` | `{ runId }` |
| `/api/test-suite/evaluate` | POST | Evaluate run | `{ runId }` | `{ success }` |
| `/api/test-suite/results` | GET | Get results | `?runId=N` | `{ runs }` or `{ results }` |

#### Regression Sets

| Endpoint | Method | Description | Body | Response |
|----------|--------|-------------|------|----------|
| `/api/regression-sets` | GET | List sets | `?status=live` (optional) | `RegressionSet[]` |
| `/api/regression-sets` | POST | Create draft | `{ fromSetId? }` | `RegressionSet` |
| `/api/regression-sets` | PUT | Update draft | `{ id, inputs_json }` | `RegressionSet` |
| `/api/regression-sets` | DELETE | Archive draft | `{ id }` | `{ success }` |
| `/api/regression-sets/promote` | POST | Promote to live | `{ setId }` | `{ success }` |
| `/api/regression-sets/import` | POST | Import from flags | — | `RegressionSet` |

#### Automation

| Endpoint | Method | Description | Body | Response |
|----------|--------|-------------|------|----------|
| `/api/automation/config` | GET | Get config | — | `AutomationConfig` |
| `/api/automation/config` | PUT | Update config | `{ frequency?, tolerance? }` | `AutomationConfig` |
| `/api/automation/run` | POST | Trigger pipeline | — | `{ runId, outcome, outcomeReason }` |
| `/api/automation/runs` | GET | Run history | — | `AutomationRun[]` |
| `/api/automation/updates` | GET | Update history | — | `AutomationUpdate[]` |
| `/api/automation/updates/[id]/report` | GET | Download report | — | JSON file download |

### Configuration

| Variable | File | Description |
|----------|------|-------------|
| `ANTHROPIC_API_KEY` | `.env.local` | Your Anthropic API key |

### Commands

```bash
npm run dev      # Start development server (port 3000)
npm run build    # Production build
npm run start    # Start production server
npm run lint     # Run ESLint
```

### Supported File Formats (Feedback Upload)

| Format | Extension | Parser |
|--------|-----------|--------|
| CSV | .csv | papaparse |
| Plain text | .txt | UTF-8 read |
| Markdown | .md | UTF-8 read |
| Word | .docx | mammoth |
| Excel | .xlsx, .xls | exceljs |
