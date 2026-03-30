import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_PATH = path.join(process.cwd(), "data", "rewriter.db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS prompts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      content TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rewrites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      original_text TEXT NOT NULL,
      rewritten_text TEXT NOT NULL,
      prompt_chain_snapshot TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rewrite_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('up', 'down')),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (rewrite_id) REFERENCES rewrites(id)
    );

    CREATE TABLE IF NOT EXISTS test_inputs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      input_text TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS test_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prompt_chain_snapshot TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS test_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      input_id INTEGER,
      input_text TEXT NOT NULL,
      output_text TEXT NOT NULL DEFAULT '',
      adherence_score REAL,
      judge_reasoning TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (run_id) REFERENCES test_runs(id)
    );

    CREATE TABLE IF NOT EXISTS prompt_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('live', 'draft', 'archived')),
      prompts_json TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL DEFAULT 'manual',
      source_description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS automation_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      frequency TEXT NOT NULL DEFAULT 'disabled' CHECK (frequency IN ('disabled', 'daily', 'weekly', 'fortnightly', 'monthly')),
      tolerance INTEGER NOT NULL DEFAULT 5,
      last_run_at TEXT,
      next_run_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS automation_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      status TEXT NOT NULL DEFAULT 'pending',
      feedback_count INTEGER NOT NULL DEFAULT 0,
      draft_version_id INTEGER REFERENCES prompt_versions(id),
      draft_run_id INTEGER REFERENCES test_runs(id),
      live_run_id INTEGER REFERENCES test_runs(id),
      draft_avg_score REAL,
      live_avg_score REAL,
      comparison_summary TEXT NOT NULL DEFAULT '{}',
      recommendations_json TEXT NOT NULL DEFAULT '[]',
      outcome TEXT,
      outcome_reason TEXT,
      error_message TEXT,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS regression_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('live', 'draft', 'archived')),
      inputs_json TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL DEFAULT 'manual',
      source_description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      archived_at TEXT
    );

    CREATE TABLE IF NOT EXISTS automation_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      automation_run_id INTEGER NOT NULL REFERENCES automation_runs(id),
      old_version_id INTEGER NOT NULL,
      new_version_id INTEGER NOT NULL,
      old_avg_score REAL NOT NULL,
      new_avg_score REAL NOT NULL,
      improvements_summary TEXT NOT NULL DEFAULT '{}',
      full_report TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Migrate: add comment column if missing
  const feedbackCols = db.prepare("PRAGMA table_info(feedback)").all() as Array<{ name: string }>;
  if (!feedbackCols.some((c) => c.name === "comment")) {
    db.exec("ALTER TABLE feedback ADD COLUMN comment TEXT NOT NULL DEFAULT ''");
  }

  // Migrate: add version_id column to test_runs if missing
  const testRunCols = db.prepare("PRAGMA table_info(test_runs)").all() as Array<{ name: string }>;
  if (!testRunCols.some((c) => c.name === "version_id")) {
    db.exec("ALTER TABLE test_runs ADD COLUMN version_id INTEGER REFERENCES prompt_versions(id)");
  }

  // Migrate: add analysed_at column to feedback if missing
  const feedbackCols2 = db.prepare("PRAGMA table_info(feedback)").all() as Array<{ name: string }>;
  if (!feedbackCols2.some((c) => c.name === "analysed_at")) {
    db.exec("ALTER TABLE feedback ADD COLUMN analysed_at TEXT");
  }

  // Migrate: add is_regression column to test_inputs if missing
  const testInputCols = db.prepare("PRAGMA table_info(test_inputs)").all() as Array<{ name: string }>;
  if (!testInputCols.some((c) => c.name === "is_regression")) {
    db.exec("ALTER TABLE test_inputs ADD COLUMN is_regression INTEGER NOT NULL DEFAULT 0");
  }

  // Migrate: add regression_set_id column to test_runs if missing
  const testRunCols2 = db.prepare("PRAGMA table_info(test_runs)").all() as Array<{ name: string }>;
  if (!testRunCols2.some((c) => c.name === "regression_set_id")) {
    db.exec("ALTER TABLE test_runs ADD COLUMN regression_set_id INTEGER REFERENCES regression_sets(id)");
  }

  // Migrate: add regression_set_id column to automation_runs if missing
  const autoRunCols = db.prepare("PRAGMA table_info(automation_runs)").all() as Array<{ name: string }>;
  if (!autoRunCols.some((c) => c.name === "regression_set_id")) {
    db.exec("ALTER TABLE automation_runs ADD COLUMN regression_set_id INTEGER REFERENCES regression_sets(id)");
  }

  // Seed automation_config if empty
  const configCount = db.prepare("SELECT COUNT(*) as c FROM automation_config").get() as { c: number };
  if (configCount.c === 0) {
    db.prepare("INSERT INTO automation_config (id, frequency) VALUES (1, 'disabled')").run();
  }

  // Seed a default prompt if none exist
  const count = db.prepare("SELECT COUNT(*) as c FROM prompts").get() as { c: number };
  if (count.c === 0) {
    db.prepare("INSERT INTO prompts (content, position) VALUES (?, ?)").run(
      "You are a professional rewriter. Rewrite the following text to be clearer, more concise, and more engaging while preserving the original meaning. Only output the rewritten text, nothing else.",
      0
    );
  }

  // Seed prompt_versions from existing prompts if no versions exist
  const versionCount = db.prepare("SELECT COUNT(*) as c FROM prompt_versions").get() as { c: number };
  if (versionCount.c === 0) {
    const allPrompts = db.prepare("SELECT content FROM prompts ORDER BY position ASC").all() as { content: string }[];
    const chain = allPrompts.map((p) => p.content);
    db.prepare(
      "INSERT INTO prompt_versions (version_label, status, prompts_json, source, source_description) VALUES (?, 'live', ?, 'manual', 'Initial prompt chain')"
    ).run("v1", JSON.stringify(chain));
  }

  // Seed regression_sets from existing is_regression inputs if no sets exist
  const rsCount = db.prepare("SELECT COUNT(*) as c FROM regression_sets").get() as { c: number };
  if (rsCount.c === 0) {
    const regInputs = db.prepare(
      "SELECT input_text, category FROM test_inputs WHERE is_regression = 1 ORDER BY id ASC"
    ).all() as Array<{ input_text: string; category: string }>;
    if (regInputs.length > 0) {
      db.prepare(
        "INSERT INTO regression_sets (version_label, status, inputs_json, source, source_description) VALUES (?, 'live', ?, 'import', 'Migrated from is_regression flags')"
      ).run("rs-v1", JSON.stringify(regInputs));
    }
  }

  return db;
}
