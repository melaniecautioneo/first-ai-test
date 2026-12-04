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

# Le titre s'arrête dès que le texte bascule dans le détail : état d'avancement,
# lien, date… Sans cela, toutes les cartes se ressemblent dans le kanban.
TITLE_STOP = re.compile(
    r"\s+(?:spec\s|SPEC\b|mettre\s+en\s+ligne|mis\s+en\s+ligne|en\s+attente"
    r"|attente\s+d|maquettes?\b|ticket\b|https?://|\d{4}-\d{2}-\d{2}|⭐)",
    re.IGNORECASE,
)


def make_title(body: str) -> str:
    """Première idée de la ligne, coupée proprement à 80 caractères.

    On garde les préfixes de catégorie (« GLI : mettre la CB… ») : couper au
    deux-points donnerait des cartes intitulées « GLI », « GL », « Dash ».
    """
    head = re.split(r"\s*[●○•]\s*|\s{3,}", body[:220])[0]
    stop = TITLE_STOP.search(head)
    title = (head[: stop.start()] if stop else head).strip(" -–:,")
    if len(title) < 20:  # coupe trop agressive : on reprend la ligne entière
        title = head.strip(" -–:,")
    if len(title) > 80:
        title = title[:80].rsplit(" ", 1)[0] + "…"
    return title

MONTHS = {
    "janvier": 1, "février": 2, "fevrier": 2, "mars": 3, "avril": 4, "mai": 5,
    "juin": 6, "juillet": 7, "août": 8, "aout": 8, "septembre": 9,
    "octobre": 10, "novembre": 11, "nov": 11, "décembre": 12, "decembre": 12,
    "dec": 12, "déc": 12,
}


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


def guess_due(text: str, today: datetime) -> str | None:
    """Repère « lundi 7 dec », « 31 décembre », « Février »… Prudent par défaut."""
    m = re.search(r"\b(\d{1,2})\s+(" + "|".join(MONTHS) + r")\b", text, re.IGNORECASE)
    if not m:
        return None
    day, month = int(m.group(1)), MONTHS[m.group(2).lower()]
    year = today.year
    # Une échéance plus de 6 mois dans le passé désigne l'année suivante.
    guess_date = datetime(year, month, min(day, 28), 17, 0, tzinfo=timezone.utc)
    if guess_date < today - timedelta(days=180):
        guess_date = guess_date.replace(year=year + 1)
    return guess_date.isoformat().replace("+00:00", "Z")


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

    state: dict = {
        "version": 2,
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
            title = make_title(body)
            # L'état d'avancement est écrit dans l'en-tête de la ligne, pas au
            # fond de la note : on ne devine le statut que sur le début.
            head = body[:200]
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
                "status": guess(STATUS_RULES, head, "TODO"),
                "priority": guess(PRIORITY_RULES, head, "MEDIUM"),
                "dueAt": guess_due(head, now),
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
