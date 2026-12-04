/**
 * Vue kanban : une colonne par étape du workflow.
 *
 * Le glisser-déposer utilise l'API native du navigateur (HTML5 drag & drop),
 * sans librairie : on transporte l'id de la tâche, et déposer sur une colonne
 * change son statut.
 *
 * Accessibilité : chaque carte propose aussi un menu « Déplacer vers »,
 * utilisable au clavier et au doigt — le glisser-déposer n'est jamais le
 * seul moyen d'avancer une tâche.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Task, TaskStatus } from '../lib/api'
import { useTodos } from '../lib/store'
import { DueDate, PersonAvatar, PriorityDot, STATUS_ACCENT, STATUSES, TagPill } from './ui'

/** Type MIME maison : il distingue le déplacement d'une COLONNE de celui
 *  d'une carte, les deux se lâchant au même endroit. */
const COLUMN_TYPE = 'application/x-kanban-column'

function Card({
  task,
  onEdit,
  onMove
}: {
  task: Task
  onEdit: (t: Task) => void
  onMove: (t: Task, s: TaskStatus) => void
}) {
  const { t } = useTranslation()
  const { projects } = useTodos()
  const project = projects.find((p) => p.id === task.projectId)
  const done = task.status === 'DONE'

  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', String(task.id))
        e.dataTransfer.effectAllowed = 'move'
      }}
      className="task-enter cursor-grab rounded-box bg-base-100 p-2 shadow-sm transition hover:shadow-md active:cursor-grabbing"
    >
      <div className="flex items-start gap-2">
        <button
          className={`min-w-0 flex-1 text-left text-sm font-medium break-words hover:underline ${
            done ? 'task-done-title' : ''
          }`}
          onClick={() => onEdit(task)}
        >
          {task.title}
        </button>
        {task.assignee && <PersonAvatar person={task.assignee} size="xs" />}
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs opacity-70">
        <PriorityDot priority={task.priority} />
        {project && (
          <span className="truncate">
            {project.emoji} {project.name}
          </span>
        )}
        {task.attachments.length > 0 && (
          <span title={t('attach.title')}>🔗 {task.attachments.length}</span>
        )}
        {task.tags.map((g) => (
          <TagPill key={g.id} tag={g} />
        ))}
      </div>

      {/* L'échéance a sa propre ligne, en pastille : sur un tableau kanban
          c'est elle qu'on cherche en premier, pas le projet. */}
      {task.dueAt && (
        <div className="mt-1.5">
          <DueDate dueAt={task.dueAt} overdue={task.overdue} done={done} size="md" />
        </div>
      )}

      {/* Alternative au glisser-déposer : au clavier et sur mobile. */}
      <div className="mt-1 flex justify-end">
        <select
          className="select select-xs w-auto max-w-full opacity-60 focus:opacity-100"
          value={task.status}
          aria-label={t('kanban.move')}
          onChange={(e) => onMove(task, e.target.value as TaskStatus)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
      </div>
    </li>
  )
}

/** Clé de rangement de l'ordre des colonnes, propre à chaque navigateur. */
const ORDER_KEY = 'todo.boardOrder'

/** Relit l'ordre enregistré en se protégeant d'un stockage abîmé. */
function readOrder(): TaskStatus[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(ORDER_KEY) ?? 'null')
    if (!Array.isArray(raw)) return STATUSES
    const kept = raw.filter((s): s is TaskStatus => STATUSES.includes(s as TaskStatus))
    // On réinjecte les étapes absentes du stockage (ajoutées depuis).
    return [...kept, ...STATUSES.filter((s) => !kept.includes(s))]
  } catch {
    return STATUSES
  }
}

export function KanbanBoard({ onEdit }: { onEdit: (t: Task) => void }) {
  const { t } = useTranslation()
  const { allTasks, updateTask } = useTodos()
  const [over, setOver] = useState<TaskStatus | null>(null)
  const [dragged, setDragged] = useState<TaskStatus | null>(null)
  // L'ordre n'est relu qu'APRÈS le montage : le rendu serveur et le premier
  // rendu client doivent être identiques, sinon React se plaint.
  const [order, setOrder] = useState<TaskStatus[]>(STATUSES)

  useEffect(() => setOrder(readOrder()), [])

  const saveOrder = (next: TaskStatus[]) => {
    setOrder(next)
    window.localStorage.setItem(ORDER_KEY, JSON.stringify(next))
  }

  /** Déplace une colonne devant une autre. */
  const moveColumn = (from: TaskStatus, to: TaskStatus) => {
    if (from === to) return
    const next = order.filter((s) => s !== from)
    next.splice(next.indexOf(to), 0, from)
    saveOrder(next)
  }

  /** Décalage d'un cran — l'équivalent clavier du glisser-déposer. */
  const shift = (status: TaskStatus, delta: -1 | 1) => {
    const from = order.indexOf(status)
    const to = from + delta
    if (to < 0 || to >= order.length) return
    const next = [...order]
    next.splice(to, 0, next.splice(from, 1)[0]!)
    saveOrder(next)
  }

  const move = (task: Task, status: TaskStatus) => {
    if (task.status === status) return
    void updateTask(task.id, { status })
  }

  const drop = (status: TaskStatus) => (e: React.DragEvent) => {
    e.preventDefault()
    setOver(null)
    // Deux choses peuvent être lâchées ici : une colonne ou une tâche.
    const column = e.dataTransfer.getData(COLUMN_TYPE)
    if (column) {
      moveColumn(column as TaskStatus, status)
      setDragged(null)
      return
    }
    const id = Number(e.dataTransfer.getData('text/plain'))
    const task = allTasks.find((x) => x.id === id)
    if (task) move(task, status)
  }

  return (
    <>
      <p className="px-1 text-xs opacity-50">{t('kanban.hint')}</p>
      <div className="flex gap-3 overflow-x-auto pb-4">
        {order.map((status, index) => {
          const items = allTasks.filter((x) => x.status === status)
          return (
            <section
              key={status}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(status)
              }}
              onDragLeave={() => setOver((s) => (s === status ? null : s))}
              onDrop={drop(status)}
              className={`group/col flex w-64 shrink-0 flex-col rounded-box bg-base-200/70 p-2 transition ${
                over === status ? 'ring-2 ring-primary' : ''
              } ${dragged === status ? 'opacity-40' : ''}`}
            >
              <header
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(COLUMN_TYPE, status)
                  e.dataTransfer.effectAllowed = 'move'
                  setDragged(status)
                }}
                onDragEnd={() => setDragged(null)}
                className="mb-2 flex cursor-grab items-center gap-1.5 rounded px-1 py-0.5 hover:bg-base-300/60 active:cursor-grabbing"
                title={t('kanban.reorder')}
              >
                <span aria-hidden className="text-xs opacity-0 group-hover/col:opacity-40">
                  ⠿
                </span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_ACCENT[status]}`} />
                <h2 className="flex-1 truncate text-sm font-semibold">{t(`status.${status}`)}</h2>

                {/* Même déplacement, au clavier et au doigt. */}
                <span className="flex opacity-0 transition group-hover/col:opacity-100 focus-within:opacity-100">
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs px-1"
                    disabled={index === 0}
                    aria-label={t('kanban.moveLeft')}
                    onClick={() => shift(status, -1)}
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs px-1"
                    disabled={index === order.length - 1}
                    aria-label={t('kanban.moveRight')}
                    onClick={() => shift(status, 1)}
                  >
                    ▶
                  </button>
                </span>
                <span className="badge badge-sm">{items.length}</span>
              </header>

              <ul className="flex min-h-16 flex-1 flex-col gap-2">
                {items.length === 0 && (
                  <li className="rounded-box border border-dashed border-base-300 px-2 py-4 text-center text-xs opacity-40">
                    {t('kanban.empty')}
                  </li>
                )}
                {items.map((task) => (
                  <Card key={task.id} task={task} onEdit={onEdit} onMove={move} />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}
