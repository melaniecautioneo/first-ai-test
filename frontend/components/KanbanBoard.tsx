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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Task, TaskStatus } from '../lib/api'
import { useTodos } from '../lib/store'
import { DueDate, PersonAvatar, PriorityDot, STATUS_ACCENT, STATUSES, TagPill } from './ui'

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

export function KanbanBoard({ onEdit }: { onEdit: (t: Task) => void }) {
  const { t } = useTranslation()
  const { allTasks, updateTask } = useTodos()
  const [over, setOver] = useState<TaskStatus | null>(null)

  const move = (task: Task, status: TaskStatus) => {
    if (task.status === status) return
    void updateTask(task.id, { status })
  }

  const drop = (status: TaskStatus) => (e: React.DragEvent) => {
    e.preventDefault()
    setOver(null)
    const id = Number(e.dataTransfer.getData('text/plain'))
    const task = allTasks.find((x) => x.id === id)
    if (task) move(task, status)
  }

  return (
    <>
      <p className="px-1 text-xs opacity-50">{t('kanban.hint')}</p>
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STATUSES.map((status) => {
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
              className={`flex w-64 shrink-0 flex-col rounded-box bg-base-200/70 p-2 transition ${
                over === status ? 'ring-2 ring-primary' : ''
              }`}
            >
              <header className="mb-2 flex items-center gap-2 px-1">
                <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_ACCENT[status]}`} />
                <h2 className="flex-1 truncate text-sm font-semibold">{t(`status.${status}`)}</h2>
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
