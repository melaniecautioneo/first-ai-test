#!/usr/bin/env python3
"""
Convertit l'export PDF de la TO DO TECH (Google Docs) en fichier d'import
pour l'application.

    python3 scripts/import_todo_tech.py "TO DO - TECH.pdf" -o import.json

Puis, dans l'application : Réglages → Données → « Importer (JSON) ».

Ce que le script récupère, pour chaque ligne numérotée du document :
  - le titre, débarrassé de l'avancement et de la date ;
  - la personne citée → personne assignée ;
  - « spec prête », « en attente »… → étape du kanban ;
  - « au plus tard lundi 30 nov » → échéance ;
  - le texte écrit SOUS le titre → description de la fiche ;
  - les LIENS du document (Google Docs, Slack…) → pièces jointes, et liens
    cliquables dans la description.

Les liens ne figurent pas dans le texte du PDF mais dans ses annotations :
on les rattache à la ligne qui se trouve à la même hauteur sur la page.
C'est aussi pour cela qu'on reconstruit les lignes à partir des positions
plutôt que de se fier au texte brut, que pypdf rend mot par mot.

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

ITEM_RE = re.compile(r"(?:^|\s)(\d{1,2})\.\s+")
BULLET_RE = re.compile(r"^\s*[●○•▪·-]\s*")

# Lignes de décor du document, inutiles dans une fiche de tâche.
SKIP_LINE = re.compile(
    r"^(?:TO DO|CHANTIERS|OCR Contrôles|- 20\d\d -|Planning\b|Numéro de contrat)", re.IGNORECASE
)


# ---------------------------------------------------------------------------
# Lecture du PDF : vraies lignes + liens
# ---------------------------------------------------------------------------

def read_pages(path: str) -> list[dict]:
    """Rend, pour chaque page, ses lignes (avec leur hauteur) et ses liens.

    pypdf livre les mots un par un : on les regroupe par hauteur pour
    reconstituer les lignes. C'est cette hauteur qui permet ensuite de savoir
    à quelle ligne appartient chaque lien.
    """
    try:
        from pypdf import PdfReader
    except ImportError:  # pragma: no cover
        sys.exit("Installez d'abord pypdf :  pip install pypdf")

    pages: list[dict] = []
    for page in PdfReader(path).pages:
        chunks: list[tuple[float, float, str]] = []

        def visitor(text, cm, tm, *_):
            if not text.strip():
                return
            # Position réelle = matrice du texte composée avec celle du bloc.
            x = tm[4] * cm[0] + tm[5] * cm[2] + cm[4]
            y = tm[4] * cm[1] + tm[5] * cm[3] + cm[5]
            chunks.append((y, x, text.strip()))

        page.extract_text(visitor_text=visitor)
        chunks.sort(key=lambda c: (-c[0], c[1]))

        lines: list[tuple[float, str]] = []
        current: float | None = None
        buffer: list[str] = []
        for y, _x, text in chunks:
            if current is None or abs(y - current) > 3.0:
                if buffer:
                    lines.append((current or 0.0, " ".join(buffer)))
                current, buffer = y, [text]
            else:
                buffer.append(text)
        if buffer:
            lines.append((current or 0.0, " ".join(buffer)))

        links: list[tuple[float, str]] = []
        for annot in page.get("/Annots") or []:
            obj = annot.get_object()
            uri = obj.get("/A", {}).get("/URI")
            # Un lien vers une fiche précise du back-office ne dit rien à
            # l'équipe et transporte un identifiant d'enregistrement.
            if uri and str(uri).startswith("http") and "/admin/" not in str(uri):
                _, y0, _, y1 = (float(v) for v in obj["/Rect"])
                links.append(((y0 + y1) / 2, str(uri)))

        pages.append(
            {
                "lines": [(y, re.sub(r"\s+", " ", t).strip()) for y, t in lines if t.strip()],
                "links": links,
            }
        )
    return pages


def page_entries(page: dict) -> list[dict]:
    """Lignes de la page, chacune avec le lien qu'elle portait s'il y en a un.

    Les adresses e-mail sont écartées en amont : elles désignent l'auteur
    d'un commentaire, pas une spec.
    """
    entries = []
    for y, text in page["lines"]:
        uri = next((u for ly, u in page["links"] if abs(ly - y) <= 9.0), None)
        entries.append({"text": text, "uri": uri})
    return entries


# ---------------------------------------------------------------------------
# Nettoyage
# ---------------------------------------------------------------------------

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


def strip_people(text: str) -> tuple[str, list[str]]:
    """Sort les noms de personnes du texte et les rend à part."""
    found = [name for name in PEOPLE if name in text]
    for name in PEOPLE:
        text = text.replace(name, " ")
    return re.sub(r"\s+", " ", text).strip(), found


def guess(rules: list[tuple[str, str]], text: str, default: str) -> str:
    for pattern, value in rules:
        if re.search(pattern, text, re.IGNORECASE):
            return value
    return default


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


# ---------------------------------------------------------------------------
# Découpage en tâches
# ---------------------------------------------------------------------------

def split_sections(pages: list[dict]) -> dict[str, list[dict]]:
    """Associe à chaque onglet repris les entrées qui le suivent."""
    starts: list[tuple[int, str]] = []
    seen: set[str] = set()
    for index, page in enumerate(pages):
        text = " ".join(t for _, t in page["lines"])
        for needle, project, _ in SECTIONS:
            if needle in text and project not in seen:
                starts.append((index, project))
                seen.add(project)
        if STOP_SECTION in text:
            starts.append((index, STOP_SECTION))
            break
    starts.sort()

    result: dict[str, list[dict]] = {}
    for (start, name), (end, _) in zip(starts, starts[1:] + [(len(pages), "")]):
        if name == STOP_SECTION:
            continue
        entries: list[dict] = []
        for page in pages[start:end]:
            entries.extend(page_entries(page))
        result[name] = entries
    return result


def build_items(entries: list[dict]) -> list[dict]:
    """Groupe les entrées par ligne numérotée.

    Une tâche = sa ligne « 3. … » plus tout ce qui la suit jusqu'à la
    suivante. Ce « tout ce qui suit », c'est exactement le texte écrit sous
    le titre dans le document : il devient la description de la fiche.
    """
    items: list[dict] = []
    for entry in entries:
        text = entry["text"]
        match = ITEM_RE.search(text)
        if match and match.start() < 40:
            # Ce qui précède le numéro appartient encore à la tâche d'avant
            # (typiquement un nom de personne collé en début de ligne).
            before = text[: match.start()].strip()
            if before and items:
                items[-1]["lines"].append({"text": before, "uri": entry["uri"]})
            items.append(
                {
                    "head": text[match.end():].strip(),
                    "head_uri": None if before else entry["uri"],
                    "lines": [],
                }
            )
        elif items:
            items[-1]["lines"].append(entry)

    for item in items:
        absorb_wrapped_head(item)
    return items


def absorb_wrapped_head(item: dict) -> None:
    """Recolle un titre coupé en deux par la mise en page.

    Le document écrit « Transfert GLI IAS Insor vers SADA - au plus tard »
    puis « lundi 30 nov » sur la ligne suivante. Sans recollage, l'échéance
    reste bloquée dans la description et le titre s'arrête en plein milieu.
    Une ligne qui commence par une minuscule (ou un chiffre) est la suite de
    la précédente ; deux au maximum, pour ne pas avaler tout le paragraphe.
    """
    for _ in range(2):
        if not item["lines"]:
            return
        nxt = item["lines"][0]["text"].strip()
        wraps = bool(re.match(r"^[a-zà-ÿ0-9]", nxt)) and not BULLET_RE.match(nxt)
        if not wraps or item["lines"][0]["uri"] or len(item["head"]) > 110:
            return
        item["head"] = f"{item['head']} {nxt}".strip()
        item["lines"].pop(0)


def build_notes(item: dict, title: str) -> tuple[str, list[dict]]:
    """Rend (description en Markdown, pièces jointes) d'une tâche.

    Les lignes qui portaient un lien dans le PDF redeviennent des liens
    cliquables dans la description, et sont aussi listées en pièces jointes
    pour être atteignables sans tout relire.
    """
    notes: list[str] = []
    attachments: list[dict] = []
    seen: set[str] = set()

    def register(label: str, uri: str) -> None:
        if uri in seen or len(attachments) >= 10:
            return
        seen.add(uri)
        attachments.append({"name": (label[:60] or uri), "url": uri, "kind": "LINK"})

    if item.get("head_uri"):
        register(title, item["head_uri"])

    for line in item["lines"]:
        text, _ = strip_people(clean(line["text"]))
        if not text or SKIP_LINE.match(text):
            continue
        bullet = bool(BULLET_RE.match(text))
        text = BULLET_RE.sub("", text).strip()
        if not text:
            continue
        if line["uri"]:
            register(text, line["uri"])
            text = f"[{text}]({line['uri']})"
        notes.append(f"- {text}" if bullet else text)

    return "\n".join(notes), attachments


# ---------------------------------------------------------------------------
# Construction du fichier d'import
# ---------------------------------------------------------------------------

def build(pdf_path: str, now: datetime) -> dict:
    pages = read_pages(pdf_path)
    sections = split_sections(pages)
    emoji = {project: emo for _, project, emo in SECTIONS}
    stamp = now.isoformat().replace("+00:00", "Z")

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
        state["outbox"].append(
            {
                "opId": f"import-{abs(entity_id)}",
                "ts": stamp,
                "kind": kind,
                "entityId": entity_id,
                "payload": payload,
            }
        )

    for position, (name, color) in enumerate(PEOPLE.items()):
        person_id = take_id()
        state["people"].append(
            {"id": person_id, "name": name, "color": color, "archived": False, "position": position}
        )
        queue("person.create", person_id, {"name": name, "color": color})
    by_name = {p["name"]: p["id"] for p in state["people"]}

    for project_name, entries in sections.items():
        project_id = take_id()
        items = [i for i in build_items(entries) if len(i["head"]) >= 8]
        state["projects"].append(
            {
                "id": project_id,
                "name": project_name,
                "color": "#570df8",
                "emoji": emoji.get(project_name, "📁"),
                "archived": False,
                "taskCount": len(items),
                "doneCount": 0,
            }
        )
        queue(
            "project.create",
            project_id,
            {"name": project_name, "color": "#570df8", "emoji": emoji.get(project_name, "📁")},
        )

        for order, item in enumerate(items):
            task_id = take_id()
            head, who = strip_people(clean(item["head"]))
            # L'avancement et les étoiles sont souvent dans la colonne de
            # droite du tableau, donc sur les lignes JUSTE sous le titre et
            # pas sur le titre lui-même. On lit les trois premières — au-delà
            # on attraperait un « en attente » perdu au fond d'un paragraphe.
            signal = " ".join([head] + [l["text"] for l in item["lines"][:3]])
            status = guess(STATUS_RULES, signal, "TODO")
            priority = guess(PRIORITY_RULES, signal, "MEDIUM")
            due, head = extract_due(head, now)
            title = make_title(head)

            # Un titre d'un seul mot (« Manda », « Depozen ») ne dit rien :
            # on lui adjoint la première ligne de la description.
            if len(title) < 22 and item["lines"]:
                extra = make_title(strip_people(clean(item["lines"][0]["text"]))[0])
                if extra:
                    title = f"{title} : {extra}"[:80].rstrip(" :")

            # Une personne peut n'être citée que sous le titre.
            if not who:
                for line in item["lines"][:3]:
                    _, found = strip_people(line["text"])
                    if found:
                        who = found
                        break

            notes, attachments = build_notes(item, title)
            task = {
                "id": task_id,
                "projectId": project_id,
                "parentId": None,
                "assigneeId": by_name[who[0]] if who else None,
                "title": title or head[:60],
                "notes": notes[:2500] or None,
                "attachments": attachments,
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
            queue(
                "task.create",
                task_id,
                {
                    "title": task["title"],
                    "notes": task["notes"],
                    "attachments": attachments,
                    "projectId": project_id,
                    "parentId": None,
                    "assigneeId": task["assigneeId"],
                    "status": status,
                    "priority": priority,
                    "dueAt": due,
                    "tagIds": [],
                },
            )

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

    links = sum(len(t["attachments"]) for t in state["tasks"])
    described = sum(1 for t in state["tasks"] if t["notes"])
    print(
        f"{args.out} : {len(state['projects'])} projets, "
        f"{len(state['people'])} personnes, {len(state['tasks'])} tâches "
        f"({described} décrites), {links} liens, "
        f"{len(state['outbox'])} opérations à synchroniser."
    )


if __name__ == "__main__":
    main()
