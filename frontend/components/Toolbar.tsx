/**
 * Barre d'outils compacte au-dessus de la liste / du kanban :
 *
 *   [🔍 recherche] [tri] [Filtres (2)]   [Liste|Kanban]  [+ Nouvelle tâche]
 *
 * Les filtres détaillés (personne, statut, priorité, étiquettes) sont repliés
 * par défaut : les tâches restent visibles immédiatement.
 *
 * Ce composant ne garde aucun état métier : la vue et la popin de création
 * sont pilotées par `Workspace`, qui les partage avec la liste et le kanban.
 */
import { useTranslation } from 'react-i18next'
import type { Priority, TaskSort, TaskStatus } from '../lib/api'
import { countActiveFilters, useTodos } from '../lib/store'
import { PersonAvatar, PRIORITIES, PRIORITY_CLASS, STATUSES, STATUS_CLASS } from './ui'

const SORTS: TaskSort[] = [
  'MANUAL',
  'DUE_ASC',
  'PRIORITY_DESC',
  'CREATED_DESC',
  'CREATED_ASC',
  'TITLE_ASC'
]

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

export type View = 'list' | 'board'

export function Toolbar({
  view,
  onViewChange,
  onCreate,
  showFilters,
  onToggleFilters
}: {
  view: View
  onViewChange: (v: View) => void
  onCreate: () => void
  showFilters: boolean
  onToggleFilters: () => void
}) {
  const { t } = useTranslation()
  const { filters, setFilters, resetFilters, tags, people } = useTodos()
  const active = countActiveFilters(filters)

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {/* Mobile : la recherche prend toute la 1re ligne, le reste tient
            sur la 2e. Desktop : tout sur une seule ligne. */}
        <label className="input input-sm w-full items-center gap-2 sm:w-auto sm:max-w-xs sm:min-w-44 sm:flex-1">
          <span aria-hidden className="opacity-60">
            🔍
          </span>
          <input
            type="search"
            className="grow"
            placeholder={t('filter.search')}
            value={filters.search}
            onChange={(e) => setFilters({ search: e.target.value })}
          />
        </label>

        {/* Le tri n'a pas de sens sur le kanban : les colonnes font l'ordre. */}
        {view === 'list' && (
          <select
            className="select select-sm flex-1 sm:w-auto sm:flex-none"
            value={filters.sort}
            onChange={(e) => setFilters({ sort: e.target.value as TaskSort })}
            aria-label={t('sort.label')}
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`sort.${s}`)}
              </option>
            ))}
          </select>
        )}

        {/* Le filtre par personne reste SOUS LES YEUX : c'est la question la
            plus fréquente (« qu'est-ce qu'il reste à Cyril ? »), elle ne doit
            pas se cacher derrière un menu. */}
        {people.length > 0 && (
          <div className="flex shrink-0 items-center gap-1" role="group" aria-label={t('people.filter')}>
            {people.map((p) => {
              const on = filters.assigneeIds.includes(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  title={t('people.filterBy', { name: p.name })}
                  aria-pressed={on}
                  className={`rounded-full p-0.5 transition ${
                    on
                      ? 'ring-2 ring-primary ring-offset-1 ring-offset-base-200'
                      : 'opacity-45 hover:opacity-100'
                  }`}
                  onClick={() => setFilters({ assigneeIds: toggle(filters.assigneeIds, p.id) })}
                >
                  <PersonAvatar person={p} size="xs" />
                </button>
              )
            })}
            {filters.assigneeIds.length > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-xs px-1"
                title={t('filter.clear')}
                onClick={() => setFilters({ assigneeIds: [] })}
              >
                ✕
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          className={`btn btn-sm shrink-0 gap-1 ${showFilters || active ? 'btn-active' : ''}`}
          aria-expanded={showFilters}
          onClick={onToggleFilters}
        >
          ⚙️ <span className="hidden sm:inline">{t('filter.title')}</span>
          {active > 0 && <span className="badge badge-xs badge-primary">{active}</span>}
        </button>

        <div className="join shrink-0 sm:ml-auto">
          <button
            type="button"
            className={`btn join-item btn-sm ${view === 'list' ? 'btn-active' : ''}`}
            aria-pressed={view === 'list'}
            onClick={() => onViewChange('list')}
          >
            ☰ <span className="hidden sm:inline">{t('kanban.list')}</span>
          </button>
          <button
            type="button"
            className={`btn join-item btn-sm ${view === 'board' ? 'btn-active' : ''}`}
            aria-pressed={view === 'board'}
            onClick={() => onViewChange('board')}
          >
            ▦ <span className="hidden sm:inline">{t('kanban.board')}</span>
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm shrink-0 gap-1"
          onClick={onCreate}
          title={t('task.new')}
        >
          ➕ <span className="hidden sm:inline">{t('task.new')}</span>
        </button>
      </div>

      {showFilters && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-box bg-base-100 p-3 text-xs shadow-sm">
          {/* Filtrer par statut masquerait des colonnes du kanban. */}
          {view === 'list' && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="opacity-60">{t('filter.status')} :</span>
              {STATUSES.map((s: TaskStatus) => (
                <button
                  key={s}
                  className={`badge badge-sm cursor-pointer ${
                    filters.statuses.includes(s) ? STATUS_CLASS[s] : 'badge-outline'
                  }`}
                  onClick={() => setFilters({ statuses: toggle(filters.statuses, s) })}
                >
                  {t(`status.${s}`)}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1">
            <span className="opacity-60">{t('filter.priority')} :</span>
            {PRIORITIES.map((p: Priority) => (
              <button
                key={p}
                className={`badge badge-sm cursor-pointer ${
                  filters.priorities.includes(p) ? PRIORITY_CLASS[p] : 'badge-outline'
                }`}
                onClick={() => setFilters({ priorities: toggle(filters.priorities, p) })}
              >
                {t(`priority.${p}`)}
              </button>
            ))}
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="opacity-60">{t('filter.tags')} :</span>
              {tags.map((tag) => {
                const on = filters.tagIds.includes(tag.id)
                return (
                  <button
                    key={tag.id}
                    className={`badge badge-sm cursor-pointer ${on ? 'border-0 text-white' : 'badge-outline'}`}
                    style={on ? { backgroundColor: tag.color } : undefined}
                    onClick={() => setFilters({ tagIds: toggle(filters.tagIds, tag.id) })}
                  >
                    {tag.name}
                  </button>
                )
              })}
            </div>
          )}

          <label className="label cursor-pointer gap-2">
            <input
              type="checkbox"
              className="toggle toggle-xs"
              checked={filters.unassignedOnly}
              onChange={(e) => setFilters({ unassignedOnly: e.target.checked })}
            />
            {t('people.unassigned')}
          </label>

          <label className="label cursor-pointer gap-2">
            <input
              type="checkbox"
              className="toggle toggle-xs toggle-error"
              checked={filters.overdueOnly}
              onChange={(e) => setFilters({ overdueOnly: e.target.checked })}
            />
            {t('filter.overdueOnly')}
          </label>

          {active > 0 && (
            <button className="btn btn-ghost btn-xs ml-auto" onClick={resetFilters}>
              ✕ {t('filter.clear')}
            </button>
          )}
        </div>
      )}
    </>
  )
}
