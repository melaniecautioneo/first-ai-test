/**
 * Popin de tâche — UNE seule pour la création et la modification.
 *
 * Mise en page en deux colonnes sur grand écran :
 *
 *   ┌─────────────────────────────────────┬──────────────────┐
 *   │ titre                               │ étape            │
 *   │ description mise en forme (large)   │ assigné à        │
 *   │ liens vers les specs, fichiers      │ échéance, …      │
 *   └─────────────────────────────────────┴──────────────────┘
 *
 * Le contenu qu'on LIT (titre, description, specs) occupe la place ; les
 * champs de classement, qu'on remplit une fois, tiennent dans une colonne
 * étroite. Sur mobile les deux colonnes s'empilent, contenu d'abord.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Attachment, Priority, Task, TaskStatus } from '../lib/api'
import { fromDateInput, fullDate, toDateInput } from '../lib/dates'
import { parseQuickAdd } from '../lib/quickAdd'
import { useTodos } from '../lib/store'
import { Attachments } from './Attachments'
import { NotesEditor } from './NotesEditor'
import { DueDate, PersonAvatar, PRIORITIES, STATUSES, STATUS_ACCENT } from './ui'

export function TaskDialog({
  task,
  projectId,
  onClose
}: {
  /** Fournie = modification ; absente = création. */
  task?: Task | null
  projectId: number | null
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { createTask, updateTask, deleteTask, toggleTask, createTag, tags, projects, people, busy } =
    useTodos()
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const editing = Boolean(task)

  const [title, setTitle] = useState(task?.title ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [attachments, setAttachments] = useState<Attachment[]>(task?.attachments ?? [])
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'TODO')
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'MEDIUM')
  const [project, setProject] = useState<string>(
    task?.projectId != null ? String(task.projectId) : projectId != null ? String(projectId) : ''
  )
  const [assignee, setAssignee] = useState<string>(
    task?.assigneeId != null ? String(task.assigneeId) : ''
  )
  const [due, setDue] = useState(toDateInput(task?.dueAt ?? null))
  const [tagIds, setTagIds] = useState<number[]>(task?.tags.map((g) => g.id) ?? [])
  const [newSubtask, setNewSubtask] = useState('')

  // En création seulement : `!urgent @demain #tag` pilote les champs.
  // En modification on ne touche pas au titre, sinon un titre contenant
  // « # » ou « ! » serait amputé.
  const parsed = useMemo(() => (editing ? null : parseQuickAdd(title)), [title, editing])
  const effectiveTitle = (parsed ? parsed.title : title).trim()

  useEffect(() => {
    titleRef.current?.focus()
  }, [])
  useEffect(() => {
    if (parsed?.priority) setPriority(parsed.priority)
  }, [parsed?.priority])
  useEffect(() => {
    if (parsed?.dueAt) setDue(toDateInput(parsed.dueAt))
  }, [parsed?.dueAt])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const selectedProject = projects.find((p) => String(p.id) === project)
  const selectedPerson = people.find((p) => String(p.id) === assignee)
  const dueIso = due ? fromDateInput(due) : null
  const overdue = Boolean(dueIso && status !== 'DONE' && new Date(dueIso).getTime() < Date.now())

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!effectiveTitle) return

    const ids = [...tagIds]
    for (const name of parsed?.tagNames ?? []) {
      const existing = tags.find((tg) => tg.name.toLowerCase() === name)
      if (existing) {
        if (!ids.includes(existing.id)) ids.push(existing.id)
      } else {
        const created = await createTag(name, '#64748b')
        if (created && !ids.includes(created.id)) ids.push(created.id)
      }
    }

    if (task) {
      await updateTask(task.id, {
        title: effectiveTitle,
        notes,
        attachments,
        status,
        priority,
        dueAt: dueIso,
        clearDueAt: !due,
        projectId: project ? Number(project) : null,
        clearProject: !project,
        assigneeId: assignee ? Number(assignee) : null,
        clearAssignee: !assignee,
        tagIds: ids
      })
    } else {
      await createTask({
        title: effectiveTitle,
        notes: notes || null,
        attachments,
        projectId: project ? Number(project) : null,
        assigneeId: assignee ? Number(assignee) : null,
        status,
        priority,
        dueAt: dueIso,
        tagIds: ids
      })
    }
    onClose()
  }

  const addSubtask = async () => {
    if (!task || !newSubtask.trim()) return
    await createTask({
      title: newSubtask.trim(),
      parentId: task.id,
      projectId: task.projectId
    })
    setNewSubtask('')
  }

  /** Un bloc de la colonne de droite : intitulé discret + champ. */
  const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <label className="form-control">
      <span className="label-text text-xs opacity-70">{label}</span>
      {children}
    </label>
  )

  return (
    <div className="modal modal-open" role="dialog">
      <div className="modal-box w-11/12 max-w-5xl p-0">
        {/* En-tête : bandeau de couleur du projet, comme dans la liste. */}
        <div className="flex items-start gap-3 border-b border-base-300 p-4">
          <div
            className="project-stripe self-stretch"
            style={{ backgroundColor: selectedProject?.color ?? 'transparent' }}
          />
          {task && (
            <input
              type="checkbox"
              className="checkbox checkbox-primary mt-2"
              checked={status === 'DONE'}
              onChange={() => setStatus(status === 'DONE' ? 'TODO' : 'DONE')}
              aria-label={t('status.DONE')}
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="mb-1 flex items-center gap-2 text-xs tracking-wide uppercase opacity-50">
              {editing ? t('task.edit') : t('task.new')}
              <span className={`h-2 w-2 rounded-full ${STATUS_ACCENT[status]}`} />
              {t(`status.${status}`)}
            </p>
            {/* Un textarea, pas un input : les titres longs doivent se lire
                en entier, pas défiler sous le curseur. */}
            <textarea
              ref={titleRef}
              rows={1}
              className={`textarea textarea-ghost w-full resize-none overflow-hidden px-0 text-xl leading-snug font-semibold focus:px-3 ${
                status === 'DONE' ? 'task-done-title' : ''
              }`}
              placeholder={t('task.newPlaceholder')}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                e.target.style.height = 'auto'
                e.target.style.height = `${e.target.scrollHeight}px`
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault()
              }}
            />
          </div>
          {dueIso && (
            <div className="mt-6 hidden sm:block">
              <DueDate dueAt={dueIso} overdue={overdue} done={status === 'DONE'} size="md" />
            </div>
          )}
        </div>

        <form onSubmit={submit}>
          <div className="grid gap-0 lg:grid-cols-[1fr_19rem]">
            {/* ---- Colonne de gauche : ce qu'on lit ---- */}
            <div className="flex min-h-0 flex-col gap-4 p-4 lg:border-r lg:border-base-300">
              <NotesEditor
                value={notes}
                onChange={setNotes}
                startInReadMode={Boolean(task && (task.notes ?? '').trim())}
              />
              <Attachments items={attachments} onChange={setAttachments} />
            </div>

            {/* ---- Colonne de droite : le classement ---- */}
            <div className="flex flex-col gap-3 bg-base-200/40 p-4">
              <Field label={t('people.assignee')}>
                <div className="flex items-center gap-2">
                  {selectedPerson && <PersonAvatar person={selectedPerson} size="sm" />}
                  <select
                    className="select select-sm w-full"
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                  >
                    <option value="">{t('people.unassigned')}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </Field>

              <Field label={t('task.status')}>
                <select
                  className="select select-sm w-full"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TaskStatus)}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`status.${s}`)}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label={t('task.due')}>
                <input
                  type="date"
                  className="input input-sm w-full"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </Field>

              <Field label={t('task.priority')}>
                <select
                  className="select select-sm w-full"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {t(`priority.${p}`)}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label={t('task.project')}>
                <select
                  className="select select-sm w-full"
                  value={project}
                  onChange={(e) => setProject(e.target.value)}
                >
                  <option value="">{t('nav.inbox')}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.emoji} {p.name}
                    </option>
                  ))}
                </select>
              </Field>

              <div>
                <span className="label-text text-xs opacity-70">{t('task.tags')}</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {tags.length === 0 && (
                    <span className="text-xs opacity-60">{t('common.none')}</span>
                  )}
                  {tags.map((tag) => {
                    const on = tagIds.includes(tag.id)
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        className={`rounded-full border px-2 py-0.5 text-xs transition ${
                          on ? 'text-white' : 'opacity-70 hover:opacity-100'
                        }`}
                        style={{
                          color: on ? '#fff' : tag.color,
                          borderColor: tag.color,
                          backgroundColor: on ? tag.color : 'transparent'
                        }}
                        onClick={() =>
                          setTagIds((ids) =>
                            ids.includes(tag.id) ? ids.filter((i) => i !== tag.id) : [...ids, tag.id]
                          )
                        }
                      >
                        {tag.name}
                      </button>
                    )
                  })}
                </div>
              </div>

              {task && (
                <div>
                  <span className="label-text text-xs opacity-70">{t('task.subtasks')}</span>
                  <ul className="mt-1 space-y-1">
                    {task.subtasks.map((s) => (
                      <li key={s.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="checkbox checkbox-xs"
                          checked={s.status === 'DONE'}
                          onChange={() => void toggleTask(s.id)}
                        />
                        <span className={`flex-1 ${s.status === 'DONE' ? 'task-done-title' : ''}`}>
                          {s.title}
                        </span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs text-error"
                          onClick={() => void deleteTask(s.id)}
                        >
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex gap-1">
                    <input
                      className="input input-xs flex-1"
                      placeholder={t('task.subtaskPlaceholder')}
                      value={newSubtask}
                      onChange={(e) => setNewSubtask(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void addSubtask()
                        }
                      }}
                    />
                    <button type="button" className="btn btn-xs" onClick={() => void addSubtask()}>
                      ➕
                    </button>
                  </div>
                </div>
              )}

              {task && (
                <p className="mt-auto text-[11px] opacity-50">
                  {t('task.created', { date: fullDate(task.createdAt, i18n.language) })}
                  {task.completedAt &&
                    ` · ${t('task.completedOn', { date: fullDate(task.completedAt, i18n.language) })}`}
                </p>
              )}
            </div>
          </div>

          <div className="modal-action mt-0 border-t border-base-300 p-4">
            {task && (
              <button
                type="button"
                className="btn btn-outline btn-error btn-sm mr-auto"
                onClick={() => {
                  if (window.confirm(t('task.deleteConfirm', { title: task.title }))) {
                    void deleteTask(task.id)
                    onClose()
                  }
                }}
              >
                🗑️ {t('task.delete')}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t('task.cancel')}
            </button>
            <button className="btn btn-primary" disabled={busy || !effectiveTitle}>
              {editing ? t('task.save') : `➕ ${t('task.add')}`}
            </button>
          </div>
        </form>
      </div>
      <button className="modal-backdrop" onClick={onClose} aria-label={t('common.close')} />
    </div>
  )
}
