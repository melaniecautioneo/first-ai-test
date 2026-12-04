-- Pièces jointes et liens d'une tâche.
--
-- Choix : une colonne JSON plutôt qu'une table dédiée. Une pièce jointe n'a
-- aucune vie propre (on ne la cherche jamais sans sa tâche), et la colonne
-- traverse la synchronisation hors ligne sans code supplémentaire.
--
-- Forme : [{"name": "Spec GLI", "url": "https://…", "kind": "LINK"}]

ALTER TABLE tasks ADD COLUMN attachments TEXT NOT NULL DEFAULT '[]';
