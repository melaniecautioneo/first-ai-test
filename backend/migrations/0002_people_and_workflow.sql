-- Suivi de projets : personnes assignées + statuts de workflow.
--
-- Note sur les statuts : la colonne `status` reste du TEXT libre côté SQL.
-- Les anciennes valeurs ('todo', 'in_progress', 'done') restent valides,
-- on en ajoute simplement de nouvelles — aucune donnée à réécrire.

CREATE TABLE people (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL,
    color      TEXT    NOT NULL DEFAULT '#570df8',
    archived   INTEGER NOT NULL DEFAULT 0,
    position   REAL    NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL
);

ALTER TABLE tasks ADD COLUMN assignee_id INTEGER REFERENCES people(id) ON DELETE SET NULL;

CREATE INDEX idx_tasks_assignee ON tasks(assignee_id);
