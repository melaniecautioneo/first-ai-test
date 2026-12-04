#!/usr/bin/env python3
"""
Convertit l'export PDF de la TO DO TECH (Google Docs) en fichier d'import
pour l'application.

    python3 scripts/import_todo_tech.py "TO DO - TECH.pdf" -o import.json

Puis, dans l'application : Réglages → Données → « Importer (JSON) ».

Pourquoi un script plutôt qu'un copier-coller ? La TO DO bouge chaque semaine.
Réexporter le document en PDF et relancer cette commande prend dix secondes.

ATTENTION — le fichier produit contient des données internes (liens Slack,
Google Docs, tableau de bord d'administration). Il n'a pas vocation à être
versionné : il est ignoré par git et reste dans votre navigateur.
"""

from __future__ import annotations

import argparse
import calendar
import json
import re
import sys
from datetime import datetime, timedelta, timezone

# --- Onglets repris. « Petits sujets à prioriser » et « Chantiers fermés »
#     sont volontairement ignorés. -------------------------------------------
SECTIONS: list[tuple[str, str, str]] = [
    # (titre repéré dans le PDF, nom du projet, emoji)
    ("TO DO TECH", "Chantiers prioritaires", "🚀"),
    ("OCR Contrôles", "OCR & contrôles", "🔍"),
    ("TO DO Marketing", "Marketing", "📣"),
    ("CHANTIERS 2027", "Chantiers 2027", "🏗️"),
]
STOP_SECTION = "Chantiers fermés"

PEOPLE = {
    "Cyril Lepagnot": "#570df8",
    "Mélanie Foulon": "#22c55e",
    "Julien CHENET": "#f59e0b",
    "David EDERY": "#06b6d4",
}

# --- Déduction de l'étape à partir du vocabulaire de la TO DO --------------
# L'ordre compte : la première règle qui s'applique gagne.
STATUS_RULES: list[tuple[str, str]] = [
    (r"en\s+attente|attente\s+d|bloqué|pas\s+prio", "BLOCKED"),
    (r"mettre\s+en\s+ligne|mis\s+en\s+ligne|en\s+recette|à\s+tester", "REVIEW"),
    (r"spec\s+(?:prête|prêt)|[-–]\s*prêt\b", "READY"),
    (r"spec\s+à\s+écrire|\bSPEC\b|maquettes?\b", "SPEC"),
    (r"en\s+cours|avance\s+bien", "IN_PROGRESS"),
]

PRIORITY_RULES: list[tuple[str, str]] = [
    (r"⭐⭐⭐", "URGENT"),
    (r"⭐⭐", "HIGH"),
    (r"⭐|au\s+plus\s+tard|avant\s+le\s+\d|prioritaire", "HIGH"),
]

# Le titre ne garde que l'ACTION. Tout ce qui est déjà rendu par une colonne
# du kanban (l'avancement) ou par le champ échéance (la date) en est retiré :
# le relire dans le titre alourdit la lecture sans rien apprendre.
TITLE_STOP = re.compile(
    r"\s+(?:spec\s|SPEC\b|mettre\s+en\s+ligne|mis\s+en\s+ligne|en\s+attente"
    r"|attente\s+d|maquettes?\b|ticket\b|https?://|\d{4}-\d{2}-\d{2}|⭐)",
    re.IGNORECASE,
)

# Les mêmes expressions, à EFFACER cette fois (quand couper laisserait un
# titre d'un ou deux mots : « Optin », « Manda », « GL »).
NOISE = re.compile(
    r"\s*(?:spec\s+(?:technique\s+)?(?:prête|prêt|à\s+écrire)?|SPEC\b"
    r"|mettre\s+en\s+ligne|mis\s+en\s+ligne|en\s+attente|attente\s+d[eu’']\w*"
    r"|maquettes?\b|inté\b|pas\s+prio\s*:?|prioritaire"
    r"|ticket\s+\w+\s+\d{4}|https?://\S+|\d{4}-\d{2}-\d{2}|⭐+)\s*",
    re.IGNORECASE,
)

MONTHS = {
    "janvier": 1, "février": 2, "fevrier": 2, "mars": 3, "avril": 4, "mai": 5,
    "juin": 6, "juillet": 7, "août": 8, "aout": 8, "septembre": 9, "sept": 9,
    "octobre": 10, "oct": 10, "novembre": 11, "nov": 11, "décembre": 12,
    "decembre": 12, "dec": 12, "déc": 12,
}
_MONTH = "|".join(sorted(MONTHS, key=len, reverse=True))
_WEEKDAY = r"lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche"

# Ordre important : la forme la plus précise d'abord.
# Le `(?!\s*\d{4})` écarte « sept 2026 », qui désigne un vieux ticket et non
# une échéance.
DATE_RES = [
    re.compile(
        rf"\s*(?:au\s+plus\s+tard\s+|avant\s+le\s+|pour\s+le\s+|d['’]ici\s+|dès\s+)?"
        rf"(?:{_WEEKDAY})?\s*(?P<day>\d{{1,2}})\s+(?P<month>{_MONTH})\b(?!\s*\d{{4}})\s*",
        re.IGNORECASE,
    ),
    re.compile(
        rf"\s*(?:pour\s+(?:la\s+saison\s+en\s+)?|en\s+|dès\s+|[-–]\s*)"
        # Un mois suivi d'un chiffre (« oct 26 », « sept 2026 ») nomme un
        # document, pas une échéance.
        rf"(?P<month>{_MONTH})(?:\s*/\s*(?:{_MONTH}))?\b(?!\s*\d)\s*",
        re.IGNORECASE,
    ),
    re.compile(
        rf"\s*\b(?P<month>{_MONTH})\s*/\s*(?:{_MONTH})\b(?!\s*\d{{4}})\s*", re.IGNORECASE
    ),
]


def extract_due(text: str, today: datetime) -> tuple[str | None, str]:
    """Retourne (échéance ISO, texte sans l'expression de date).

    « au plus tard lundi 30 nov » devient une vraie date dans le champ
    échéance ; le titre, lui, n'a plus à la porter.
    """
    for pattern in DATE_RES:
        match = pattern.search(text)
        if not match:
            continue
        month = MONTHS[match.group("month").lower()]
        day = int(match.groupdict().get("day") or 1)
        # « 31 novembre » n'existe pas : on retombe sur le dernier jour du mois
        # plutôt que de perdre l'échéance.
        day = max(1, min(day, calendar.monthrange(today.year, month)[1]))
        due = datetime(today.year, month, day, 17, 0, tzinfo=timezone.utc)
        # Une date de plus de six mois dans le passé vise l'année suivante.
        if due < today - timedelta(days=180):
            due = due.replace(year=today.year + 1)
        cleaned = (text[: match.start()] + " " + text[match.end():]).strip()
        return due.isoformat().replace("+00:00", "Z"), re.sub(r"\s+", " ", cleaned)
    return None, text


def make_title(body: str) -> str:
    """L'action à mener, en 80 caractères, sans date ni état d'avancement.

    On garde les préfixes de catégorie (« GLI : mettre la CB… ») : couper au
    deux-points donnerait des cartes intitulées « GLI », « GL », « Dash ».
    """
    head = re.split(r"\s*[●○•]\s*|\s{3,}", body[:220])[0]
    stop = TITLE_STOP.search(head)
    title = (head[: stop.start()] if stop else head).strip(" -–:,")
    if len(title) < 20:
        # Couper laisserait un ou deux mots : on efface le bruit sur place.
        title = re.sub(r"\s+", " ", NOISE.sub(" ", head)).strip(" -–:,")
    if len(title) > 80:
        title = title[:80].rsplit(" ", 1)[0] + "…"
    return title



def read_pdf(path: str) -> list[str]:
    try:
        from pypdf import PdfReader
    except ImportError:  # pragma: no cover
        sys.exit("Installez d'abord pypdf :  pip install pypdf")
    return [(p.extract_text() or "") for p in PdfReader(path).pages]


def normalise(page: str) -> str:
    """pypdf sort un mot par ligne : on recolle les mots isolés."""
    page = page.replace("\u00a0", " ")
    page = re.sub(r"\n[ \t]*\n", "\n", page)
    out: list[str] = []
    buf: list[str] = []
    for line in page.split("\n"):
        token = line.strip()
        if not token:
            continue
        if len(token.split()) == 1 and not token.endswith(("…", ":")) and len(token) < 40:
            buf.append(token)
        else:
            if buf:
                out.append(" ".join(buf))
                buf = []
            out.append(token)
    if buf:
        out.append(" ".join(buf))
    return "\n".join(out)


def split_sections(pages: list[str]) -> dict[str, str]:
    """Associe à chaque onglet repris le texte qui le suit, jusqu'au suivant."""
    starts: list[tuple[int, str]] = []
    for i, page in enumerate(pages):
        for needle, project, _ in SECTIONS:
            if needle in page and project not in [s[1] for s in starts]:
                starts.append((i, project))
        if STOP_SECTION in page:
            starts.append((i, STOP_SECTION))
            break
    starts.sort()
    result: dict[str, str] = {}
    for (start, name), (end, _) in zip(starts, starts[1:] + [(len(pages), "")]):
        if name == STOP_SECTION:
            continue
        result[name] = "\n".join(pages[start:end])
    return result


def clean(text: str) -> str:
    """Retire ce qui n'a pas sa place dans un suivi de projet."""
    # Liens vers une fiche précise du back-office (identifiants techniques).
    # Attention : le PDF coupe les URL en plein milieu, il faut donc aussi
    # balayer les morceaux d'UUID restés orphelins.
    text = re.sub(r"https?://dash\.cautioneo\.com/admin/\S+", "[lien back-office]", text)
    text = re.sub(
        r"\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b|\b(?:[0-9a-f]{4}-){2,}[0-9a-f]{4,12}\b",
        "",
        text,
    )
    # Listes brutes de numéros de contrat.
    text = re.sub(r"(?:\b\d{6}(?:/[A-Z]{2})?\b[\s,]*){2,}", "[liste de contrats] ", text)
    return re.sub(r"\s+", " ", text).strip()


def guess(rules: list[tuple[str, str]], text: str, default: str) -> str:
    for pattern, value in rules:
        if re.search(pattern, text, re.IGNORECASE):
            return value
    return default


def extract_items(text: str) -> list[tuple[list[str], str]]:
    """Découpe sur les numéros « 1. », « 2. »… et récupère les noms cités."""
    parts = re.split(r"(?:(?<=^)|(?<=[\s\n]))\d{1,2}\.\s+", text)[1:]
    items: list[tuple[list[str], str]] = []
    for body in parts:
        who = [name for name in PEOPLE if name in body]
        for name in PEOPLE:
            body = body.replace(name, " ")
        body = clean(body)
        if len(body) < 8:
            continue
        items.append((who, body))
    return items


def build(pdf_path: str, now: datetime) -> dict:
    pages = [normalise(p) for p in read_pdf(pdf_path)]
    sections = split_sections(pages)
    emoji = {project: emo for _, project, emo in SECTIONS}

    # Doit suivre STATE_VERSION / STORAGE_KEY côté frontend
    # (frontend/lib/offline/state.ts).
    state: dict = {
        "version": 3,
        "projects": [],
        "tags": [],
        "people": [],
        "tasks": [],
        "outbox": [],
        "nextLocalId": -1,
        "lastSyncAt": None,
    }
    next_id = -1

    def take_id() -> int:
        nonlocal next_id
        current = next_id
        next_id -= 1
        return current

    def queue(kind: str, entity_id: int, payload: dict) -> None:
        """Met l'entité dans la file d'attente de synchronisation.

        Sans cela, l'import resterait prisonnier du navigateur : le jour où un
        backend est branché, ces opérations lui seront rejouées telles quelles.
        """
        state["outbox"].append({
            "opId": f"import-{abs(entity_id)}",
            "ts": now.isoformat().replace("+00:00", "Z"),
            "kind": kind,
            "entityId": entity_id,
            "payload": payload,
        })

    for position, (name, color) in enumerate(PEOPLE.items()):
        person_id = take_id()
        state["people"].append(
            {"id": person_id, "name": name, "color": color,
             "archived": False, "position": position}
        )
        queue("person.create", person_id, {"name": name, "color": color})
    by_name = {p["name"]: p["id"] for p in state["people"]}

    stamp = now.isoformat().replace("+00:00", "Z")
    for position, (project_name, text) in enumerate(sections.items()):
        project_id = take_id()
        items = extract_items(text)
        state["projects"].append({
            "id": project_id,
            "name": project_name,
            "color": "#570df8",
            "emoji": emoji.get(project_name, "📁"),
            "archived": False,
            "taskCount": len(items),
            "doneCount": 0,
        })
        queue("project.create", project_id, {
            "name": project_name, "color": "#570df8",
            "emoji": emoji.get(project_name, "📁"),
        })
        for order, (who, body) in enumerate(items):
            task_id = take_id()
            # L'état d'avancement est écrit dans l'en-tête de la ligne, pas au
            # fond de la note : on ne devine le statut que sur le début, et
            # AVANT de nettoyer le texte.
            head = body[:200]
            status = guess(STATUS_RULES, head, "TODO")
            priority = guess(PRIORITY_RULES, head, "MEDIUM")
            # La date part dans le champ échéance et quitte le texte.
            due, body = extract_due(body, now)
            title = make_title(body)
            # La note ne répète pas le titre quand celui-ci reprend la ligne
            # entière. Si le titre a été tronqué (« … »), on garde le texte
            # complet : couper au milieu d'un mot rendrait la note illisible.
            detail = body
            if not title.endswith("…") and body.startswith(title):
                detail = body[len(title):].strip(" -–:,")
            task = {
                "id": task_id,
                "projectId": project_id,
                "parentId": None,
                "assigneeId": by_name[who[0]] if who else None,
                "title": title or body[:60],
                "notes": detail[:900] or None,
                "attachments": [],
                "status": status,
                "priority": priority,
                "dueAt": due,
                "position": float(order),
                "createdAt": stamp,
                "updatedAt": stamp,
                "completedAt": None,
                "tagIds": [],
            }
            state["tasks"].append(task)
            queue("task.create", task_id, {
                "title": task["title"],
                "notes": task["notes"],
                "projectId": project_id,
                "parentId": None,
                "assigneeId": task["assigneeId"],
                "status": task["status"],
                "priority": task["priority"],
                "dueAt": task["dueAt"],
                "tagIds": [],
            })

    state["nextLocalId"] = next_id
    return state


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", help="export PDF de la TO DO TECH")
    parser.add_argument("-o", "--out", default="import-todo-tech.json")
    args = parser.parse_args()

    state = build(args.pdf, datetime.now(timezone.utc))
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(state, handle, ensure_ascii=False, indent=1)

    print(f"{args.out} : {len(state['projects'])} projets, "
          f"{len(state['people'])} personnes, {len(state['tasks'])} tâches, "
          f"{len(state['outbox'])} opérations à synchroniser.")


if __name__ == "__main__":
    main()
