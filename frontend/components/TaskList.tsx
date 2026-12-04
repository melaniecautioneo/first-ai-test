/** Liste des tâches. L'édition est pilotée par `Workspace`. */
import { useTranslation } from 'react-i18next'
import type { Task } from '../lib/api'
import { countActiveFilters, useTodos } from '../lib/store'
import { TaskItem } from './TaskItem'
import { EmptyState, ErrorBanner } from './ui'

export function TaskList({ onEdit }: { onEdit: (t: Task) => void }) {
  const { t } = useTranslation()
  const { tasks, error, reload, filters } = useTodos()

  // Les données viennent du stockage local : une erreur de synchronisation
  // ne doit JAMAIS empêcher d'afficher ni de modifier ses tâches.
  return (
    <>
      {error && <ErrorBanner message={error} onRetry={() => void reload()} />}

      {tasks.length === 0 ? (
        <EmptyState filtered={countActiveFilters(filters) > 0} />
      ) : (
        <>
          <p className="px-1 text-sm opacity-60">{t('task.count', { count: tasks.length })}</p>
          <ul className="space-y-2">
            {tasks.map((task) => (
              <TaskItem key={task.id} task={task} onEdit={onEdit} />
            ))}
          </ul>
        </>
      )}
    </>
  )
}
