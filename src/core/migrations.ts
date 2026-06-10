// Ordered schema migrations. Each entry runs once, in order, inside a
// transaction. To evolve the schema, append a new entry — never edit an
// applied one.

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "core_schema",
    sql: /* sql */ `
      -- Raw archive: original source records. The evidence layer.
      CREATE TABLE sources (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        source_type TEXT NOT NULL,
        uri         TEXT,
        title       TEXT,
        content     TEXT,
        excerpt     TEXT,
        hash        TEXT,
        timestamp   TEXT,
        project     TEXT,
        created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE INDEX idx_sources_project ON sources(project);
      CREATE INDEX idx_sources_hash ON sources(hash);

      -- Distilled, curated memories.
      CREATE TABLE memories (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        type          TEXT NOT NULL,
        text          TEXT NOT NULL,
        project       TEXT,
        confidence    REAL NOT NULL DEFAULT 0.6,
        freshness     TEXT NOT NULL DEFAULT 'current',
        status        TEXT NOT NULL DEFAULT 'active',
        pinned        INTEGER NOT NULL DEFAULT 0,
        superseded_by INTEGER REFERENCES memories(id) ON DELETE SET NULL,
        created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE INDEX idx_memories_project ON memories(project);
      CREATE INDEX idx_memories_status ON memories(status);
      CREATE INDEX idx_memories_type ON memories(type);

      -- Evidence links: which sources back which memory (many-to-many).
      CREATE TABLE memory_sources (
        memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
        source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
        excerpt   TEXT,
        PRIMARY KEY (memory_id, source_id)
      );

      -- Knowledge graph: nodes.
      CREATE TABLE entities (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        kind    TEXT NOT NULL,
        name    TEXT NOT NULL,
        project TEXT,
        UNIQUE (kind, name, project)
      );

      CREATE TABLE memory_entities (
        memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
        entity_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        PRIMARY KEY (memory_id, entity_id)
      );

      -- Knowledge graph: typed edges.
      CREATE TABLE relationships (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        src_entity INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        rel_type   TEXT NOT NULL,
        dst_entity INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
        source_id  INTEGER REFERENCES sources(id) ON DELETE SET NULL
      );

      -- Full-text search mirrors (external-content FTS5, kept in sync by triggers).
      CREATE VIRTUAL TABLE memories_fts USING fts5(
        text,
        content='memories',
        content_rowid='id'
      );
      CREATE VIRTUAL TABLE sources_fts USING fts5(
        content,
        title,
        content='sources',
        content_rowid='id'
      );

      CREATE TRIGGER memories_ai AFTER INSERT ON memories BEGIN
        INSERT INTO memories_fts(rowid, text) VALUES (new.id, new.text);
      END;
      CREATE TRIGGER memories_ad AFTER DELETE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, text) VALUES ('delete', old.id, old.text);
      END;
      CREATE TRIGGER memories_au AFTER UPDATE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, text) VALUES ('delete', old.id, old.text);
        INSERT INTO memories_fts(rowid, text) VALUES (new.id, new.text);
      END;

      CREATE TRIGGER sources_ai AFTER INSERT ON sources BEGIN
        INSERT INTO sources_fts(rowid, content, title) VALUES (new.id, new.content, new.title);
      END;
      CREATE TRIGGER sources_ad AFTER DELETE ON sources BEGIN
        INSERT INTO sources_fts(sources_fts, rowid, content, title) VALUES ('delete', old.id, old.content, old.title);
      END;
      CREATE TRIGGER sources_au AFTER UPDATE ON sources BEGIN
        INSERT INTO sources_fts(sources_fts, rowid, content, title) VALUES ('delete', old.id, old.content, old.title);
        INSERT INTO sources_fts(rowid, content, title) VALUES (new.id, new.content, new.title);
      END;
    `,
  },
  {
    version: 2,
    name: "distillation",
    sql: /* sql */ `
      -- Whether a raw source has been run through the extractor (idempotent distill).
      ALTER TABLE sources ADD COLUMN distilled INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX idx_sources_distilled ON sources(distilled);

      -- How a memory was extracted, shown during review (NULL for manual memories).
      ALTER TABLE memories ADD COLUMN extractor TEXT;
      ALTER TABLE memories ADD COLUMN rationale TEXT;
    `,
  },
];
