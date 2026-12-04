//! Les "formes" de données partagées entre SQLite et GraphQL.
//!
//! Chaque struct sert deux fois :
//!   - `sqlx::FromRow` : comment lire une ligne SQLite
//!   - `async_graphql::SimpleObject` : comment l'exposer en GraphQL

use async_graphql::{Enum, InputObject, SimpleObject};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

// ---------------------------------------------------------------------------
// Énumérations
// ---------------------------------------------------------------------------

/// Étapes du suivi de projet, dans l'ordre du tableau kanban.
/// Stocké en TEXT ('in_progress'), exposé en GraphQL (IN_PROGRESS).
///
/// Pour adapter le workflow : ajoutez une variante ici, puis la traduction
/// dans `locales/fr.json` et `locales/en.json` (clé `status.*`). Le reste
/// de l'application — filtres, kanban, statistiques — suit tout seul.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Enum, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub enum TaskStatus {
    /// À planifier (sortie de la boîte à idées).
    Todo,
    /// Spécification à écrire.
    Spec,
    /// Spec prête, prêt à être développé.
    Ready,
    /// En cours de réalisation.
    InProgress,
    /// En attente d'un tiers (assureur, partenaire, validation…).
    Blocked,
    /// En recette / à tester.
    Review,
    /// Mis en ligne.
    Done,
}

impl TaskStatus {
    /// Ordre d'affichage des colonnes du kanban.
    pub fn board_order() -> [TaskStatus; 7] {
        [
            TaskStatus::Todo,
            TaskStatus::Spec,
            TaskStatus::Ready,
            TaskStatus::InProgress,
            TaskStatus::Blocked,
            TaskStatus::Review,
            TaskStatus::Done,
        ]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Enum, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "snake_case")]
pub enum Priority {
    Low,
    Medium,
    High,
    Urgent,
}

/// Ordre de tri demandé par le client.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Enum)]
pub enum TaskSort {
    CreatedDesc,
    CreatedAsc,
    DueAsc,
    DueDesc,
    PriorityDesc,
    TitleAsc,
    Manual,
}

impl TaskSort {
    /// Fragment SQL correspondant. Jamais construit depuis une saisie
    /// utilisateur libre -> pas d'injection SQL possible.
    pub fn to_sql(self) -> &'static str {
        match self {
            TaskSort::CreatedDesc => "t.created_at DESC",
            TaskSort::CreatedAsc => "t.created_at ASC",
            TaskSort::DueAsc => "t.due_at IS NULL, t.due_at ASC",
            TaskSort::DueDesc => "t.due_at IS NULL, t.due_at DESC",
            TaskSort::PriorityDesc => {
                "CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 \
                 WHEN 'medium' THEN 2 ELSE 3 END ASC, t.due_at IS NULL, t.due_at ASC"
            }
            TaskSort::TitleAsc => "t.title COLLATE NOCASE ASC",
            TaskSort::Manual => "t.position ASC, t.id ASC",
        }
    }
}

// ---------------------------------------------------------------------------
// Entités
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Project {
    pub id: i64,
    pub name: String,
    pub color: String,
    pub emoji: String,
    pub archived: bool,
    pub position: f64,
    pub created_at: DateTime<Utc>,
}

/// Nature d'une pièce jointe : un lien externe, ou un fichier déposé dans
/// le navigateur (stocké en data URL tant qu'il n'y a pas de stockage objet).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Enum, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum AttachmentKind {
    Link,
    File,
}

/// Un lien vers une spec, un document, ou un fichier joint.
#[derive(Debug, Clone, SimpleObject, InputObject, Serialize, Deserialize)]
#[graphql(input_name = "AttachmentInput")]
pub struct Attachment {
    pub name: String,
    pub url: String,
    pub kind: AttachmentKind,
}

/// Une personne à qui l'on peut confier une tâche (membre de l'équipe).
#[derive(Debug, Clone, SimpleObject, sqlx::FromRow)]
pub struct Person {
    pub id: i64,
    pub name: String,
    pub color: String,
    pub archived: bool,
    pub position: f64,
}

#[derive(Debug, Clone, SimpleObject, sqlx::FromRow)]
pub struct Tag {
    pub id: i64,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Task {
    pub id: i64,
    pub project_id: Option<i64>,
    pub parent_id: Option<i64>,
    pub assignee_id: Option<i64>,
    pub title: String,
    pub notes: Option<String>,
    /// Stocké en JSON dans SQLite, exposé en liste typée côté GraphQL.
    pub attachments: String,
    pub status: TaskStatus,
    pub priority: Priority,
    pub due_at: Option<DateTime<Utc>>,
    pub position: f64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

/// Compteurs affichés sur le tableau de bord.
#[derive(Debug, Clone, SimpleObject)]
pub struct Stats {
    pub total: i64,
    pub todo: i64,
    pub in_progress: i64,
    pub blocked: i64,
    pub done: i64,
    pub overdue: i64,
    pub due_today: i64,
    pub completed_this_week: i64,
}

// ---------------------------------------------------------------------------
// Entrées (arguments de mutations)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, InputObject)]
pub struct PersonInput {
    pub name: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, InputObject)]
pub struct PersonPatch {
    pub name: Option<String>,
    pub color: Option<String>,
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, InputObject)]
pub struct ProjectInput {
    pub name: String,
    pub color: Option<String>,
    pub emoji: Option<String>,
}

#[derive(Debug, Clone, Default, InputObject)]
pub struct ProjectPatch {
    pub name: Option<String>,
    pub color: Option<String>,
    pub emoji: Option<String>,
    pub archived: Option<bool>,
}

#[derive(Debug, Clone, InputObject)]
pub struct TaskInput {
    pub title: String,
    pub notes: Option<String>,
    pub project_id: Option<i64>,
    pub parent_id: Option<i64>,
    pub assignee_id: Option<i64>,
    pub attachments: Option<Vec<Attachment>>,
    pub priority: Option<Priority>,
    pub status: Option<TaskStatus>,
    pub due_at: Option<DateTime<Utc>>,
    #[graphql(default)]
    pub tag_ids: Vec<i64>,
}

/// Mise à jour partielle : chaque champ absent = "ne change pas".
/// `due_at` utilise une sémantique explicite via `clear_due_at`.
#[derive(Debug, Clone, Default, InputObject)]
pub struct TaskPatch {
    pub title: Option<String>,
    pub notes: Option<String>,
    pub project_id: Option<i64>,
    pub priority: Option<Priority>,
    pub status: Option<TaskStatus>,
    pub due_at: Option<DateTime<Utc>>,
    pub assignee_id: Option<i64>,
    pub attachments: Option<Vec<Attachment>>,
    /// Position manuelle (utilisée par la synchronisation hors ligne).
    pub position: Option<f64>,
    #[graphql(default)]
    pub clear_due_at: bool,
    #[graphql(default)]
    pub clear_project: bool,
    #[graphql(default)]
    pub clear_assignee: bool,
    pub tag_ids: Option<Vec<i64>>,
}

/// Filtres de la requête `tasks`.
#[derive(Debug, Clone, Default, InputObject)]
pub struct TaskFilter {
    pub project_id: Option<i64>,
    #[graphql(default)]
    pub no_project: bool,
    pub status: Option<Vec<TaskStatus>>,
    pub priority: Option<Vec<Priority>>,
    pub tag_ids: Option<Vec<i64>>,
    pub assignee_ids: Option<Vec<i64>>,
    /// `true` = uniquement les tâches sans personne assignée.
    #[graphql(default)]
    pub unassigned: bool,
    /// Recherche plein texte simple sur le titre et les notes.
    pub search: Option<String>,
    pub due_before: Option<DateTime<Utc>>,
    #[graphql(default)]
    pub overdue_only: bool,
    /// `true` = uniquement les tâches racines (sans parent).
    #[graphql(default = true)]
    pub roots_only: bool,
}
