/**
 * Barre latérale : navigation, projets, création de projet.
 *
 * Deux formats :
 *   - déplié (18 rem) : libellés, avancement des projets ;
 *   - réduit (3.5 rem) : uniquement les icônes, avec une infobulle. C'est le
 *     format du mode kanban, où chaque pixel de largeur compte.
 *
 * Objectif de présentation, dans les deux cas : qu'on VOIE que les lignes
 * sont cliquables, sans avoir à les survoler au hasard.
 *   - chaque ligne est une zone arrondie qui réagit au survol et au clavier ;
 *   - un chevron « › » apparaît au survol ;
 *   - la page courante est nettement marquée (fond plein, barre d'accent) ;
 *   - un projet affiche son avancement, pas juste un pourcentage isolé.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePageContext } from 'vike-react/usePageContext'
import { useLayout } from '../lib/layout'
import { href, isCurrent, projectIdFromUrl } from '../lib/links'
import { useTodos } from '../lib/store'

const COLORS = ['#570df8', '#f000b8', '#37cdbe', '#f59e0b', '#22c55e', '#ef4444', '#3b82f6']
const EMOJIS = ['📁', '💼', '🏡', '📚', '🚀', '🎯', '🛠️', '🎨', '💡', '🧘']

/** Classes communes à toutes les lignes cliquables du menu. */
const ROW =
  'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ' +
  'hover:bg-base-300 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none'

const ROW_ACTIVE = 'bg-base-100 font-semibold shadow-sm'

/** Même rôle, mais centré sur l'icône quand la barre est réduite. */
const RAIL_ROW =
  'group relative flex items-center justify-center rounded-lg p-2 transition-colors ' +
  'hover:bg-base-300 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none'

/** Petit chevron qui apparaît au survol : signale « ceci mène quelque part ». */
function Chevron() {
  return (
    <span
      aria-hidden
      className="w-2 shrink-0 text-base-content/40 opacity-0 transition-opacity group-hover:opacity-100"
    >
      ›
    </span>
  )
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation()
  const { projects, createProject, busy } = useTodos()
  const { rail, toggleRail } = useLayout()
  const pageContext = usePageContext()
  const current = pageContext.urlPathname
  // `isCurrent` ignore la query : sans cet id, TOUS les projets seraient
  // marqués actifs dès qu'on est sur une page projet.
  const currentProjectId = projectIdFromUrl(pageContext)

  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])
  const [emoji, setEmoji] = useState(EMOJIS[0])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    await createProject({ name: name.trim(), color, emoji })
    setName('')
    setOpen(false)
  }

  const links = [
    { path: '/', icon: '🏠', label: t('nav.dashboard') },
    { path: '/settings', icon: '⚙️', label: t('nav.settings') }
  ]

  const railToggle = (
    <button
      type="button"
      onClick={toggleRail}
      title={rail ? t('nav.expand') : t('nav.collapse')}
      aria-label={rail ? t('nav.expand') : t('nav.collapse')}
      aria-expanded={!rail}
      className="btn btn-ghost btn-xs"
    >
      {rail ? '»' : '«'}
    </button>
  )

  // ---- Format réduit ------------------------------------------------------
  if (rail) {
    return (
      <aside className="flex h-full w-14 flex-col items-center gap-1 bg-base-200 p-2">
        <a
          href={href('/')}
          title={t('app.title')}
          className="mb-1 rounded-lg p-2 text-xl transition-colors hover:bg-base-300"
        >
          <span aria-hidden>✅</span>
        </a>

        {links.map((item) => {
          const active = isCurrent(current, item.path)
          return (
            <a
              key={item.path}
              href={href(item.path)}
              onClick={onNavigate}
              title={item.label}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`${RAIL_ROW} ${active ? ROW_ACTIVE : ''}`}
            >
              <span aria-hidden>{item.icon}</span>
            </a>
          )
        })}

        <div className="my-1 h-px w-6 bg-base-300" />

        <div className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
          {projects.map((p) => {
            const active = currentProjectId === p.id
            return (
              <a
                key={p.id}
                href={href(`/project?id=${p.id}`)}
                onClick={onNavigate}
                title={`${p.name} — ${p.doneCount}/${p.taskCount}`}
                aria-label={p.name}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm transition ${
                  active ? 'ring-2 ring-primary' : 'hover:brightness-95'
                }`}
                style={{ backgroundColor: `${p.color}26` }}
              >
                <span aria-hidden>{p.emoji}</span>
              </a>
            )
          })}
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          title={t('project.new')}
          aria-label={t('project.new')}
          onClick={toggleRail}
        >
          ＋
        </button>
        {railToggle}
      </aside>
    )
  }

  // ---- Format déplié ------------------------------------------------------
  const rowClass = (path: string) => `${ROW} ${isCurrent(current, path) ? ROW_ACTIVE : ''}`

  return (
    <aside className="flex h-full w-72 flex-col gap-1 bg-base-200 p-3">
      <div className="mb-2 flex items-center gap-1">
        <a
          href={href('/')}
          className="flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-xl font-bold transition-colors hover:bg-base-300"
        >
          <span aria-hidden>✅</span>
          {t('app.title')}
        </a>
        <span className="hidden lg:inline">{railToggle}</span>
      </div>

      <nav className="flex flex-col gap-0.5">
        {links.map((item) => {
          const active = isCurrent(current, item.path)
          return (
            <a
              key={item.path}
              href={href(item.path)}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={rowClass(item.path)}
            >
              {active && (
                <span
                  aria-hidden
                  className="absolute top-2 bottom-2 left-0 w-1 rounded-full bg-primary"
                />
              )}
              <span aria-hidden className="w-5 text-center">
                {item.icon}
              </span>
              <span className="flex-1">{item.label}</span>
              <Chevron />
            </a>
          )
        })}
      </nav>

      <div className="mt-3 mb-1 flex items-center justify-between px-3">
        <span className="text-xs font-semibold tracking-wide uppercase opacity-50">
          {t('nav.projects')}
        </span>
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          title={t('project.new')}
          aria-label={t('project.new')}
          onClick={() => setOpen(true)}
        >
          ＋
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {projects.length === 0 && (
          <p className="px-3 py-2 text-sm opacity-60">{t('project.empty')}</p>
        )}
        {projects.map((p) => {
          const path = `/project?id=${p.id}`
          const active = currentProjectId === p.id
          const pct = p.taskCount ? Math.round((p.doneCount / p.taskCount) * 100) : 0
          return (
            <a
              key={p.id}
              href={href(path)}
              onClick={onNavigate}
              title={`${p.name} — ${p.doneCount}/${p.taskCount}`}
              className={`${ROW} ${active ? ROW_ACTIVE : ''}`}
            >
              <span
                aria-hidden
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm"
                style={{ backgroundColor: `${p.color}26` }}
              >
                {p.emoji}
              </span>

              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.name}</span>
                <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-base-300">
                  <span
                    className="block h-full rounded-full transition-[width]"
                    style={{ width: `${pct}%`, backgroundColor: p.color }}
                  />
                </span>
              </span>

              <span className="shrink-0 text-xs tabular-nums opacity-50">
                {p.doneCount}/{p.taskCount}
              </span>
              <Chevron />
            </a>
          )
        })}
      </div>

      {open ? (
        <form onSubmit={submit} className="rounded-box bg-base-100 p-3 shadow">
          <input
            autoFocus
            className="input input-sm w-full"
            placeholder={t('project.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap gap-1">
            {EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                className={`btn btn-xs ${emoji === e ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setEmoji(e)}
              >
                {e}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                className={`h-5 w-5 rounded-full ${color === c ? 'ring-2 ring-base-content ring-offset-2' : ''}`}
                style={{ backgroundColor: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary btn-sm flex-1" disabled={busy || !name.trim()}>
              {t('project.create')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              {t('task.cancel')}
            </button>
          </div>
        </form>
      ) : (
        <button className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>
          ➕ {t('project.new')}
        </button>
      )}
    </aside>
  )
}
