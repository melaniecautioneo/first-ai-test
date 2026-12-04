/** Petits composants d'affichage réutilisables (badges, états vides…). */
import { useTranslation } from 'react-i18next'
import { STATUS_ORDER, type Person, type Priority, type Tag, type TaskStatus } from '../lib/api'
import { daysUntil, humanDate } from '../lib/dates'

export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
/** Les colonnes du kanban, dans l'ordre du flux de travail. */
export const STATUSES: TaskStatus[] = [...STATUS_ORDER]

export const PRIORITY_CLASS: Record<Priority, string> = {
  LOW: 'badge-ghost',
  MEDIUM: 'badge-info',
  HIGH: 'badge-warning',
  URGENT: 'badge-error'
}

export const STATUS_CLASS: Record<TaskStatus, string> = {
  TODO: 'badge-ghost',
  SPEC: 'badge-neutral',
  READY: 'badge-info',
  IN_PROGRESS: 'badge-primary',
  BLOCKED: 'badge-warning',
  REVIEW: 'badge-secondary',
  DONE: 'badge-success'
}

/** Couleur de l'accent d'une colonne de kanban / d'une pastille de statut. */
export const STATUS_ACCENT: Record<TaskStatus, string> = {
  TODO: 'bg-base-content/30',
  SPEC: 'bg-neutral',
  READY: 'bg-info',
  IN_PROGRESS: 'bg-primary',
  BLOCKED: 'bg-warning',
  REVIEW: 'bg-secondary',
  DONE: 'bg-success'
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const { t } = useTranslation()
  return (
    <span className={`badge badge-sm ${PRIORITY_CLASS[priority]}`}>
      {t(`priority.${priority}`)}
    </span>
  )
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useTranslation()
  return <span className={`badge badge-sm ${STATUS_CLASS[status]}`}>{t(`status.${status}`)}</span>
}

/**
 * L'échéance d'une tâche dans la liste.
 *
 * Volontairement PAS un `badge` : la date est l'information qu'on cherche en
 * premier quand on balaie une liste. Elle est donc alignée à droite, en
 * texte, et seule l'urgence lui donne une couleur (et un fond si elle est
 * dépassée). Tout le reste — priorité, statut, étiquettes — est relégué à la
 * ligne méta, en plus petit.
 */
export function DueDate({
  dueAt,
  overdue,
  done,
  size = 'sm'
}: {
  dueAt: string
  overdue: boolean
  done: boolean
  /** `md` : version appuyée pour les cartes du kanban. */
  size?: 'sm' | 'md'
}) {
  const { t, i18n } = useTranslation()
  const soon = !done && !overdue && daysUntil(dueAt) === 0

  const tone = done
    ? 'opacity-40'
    : overdue
      ? 'rounded bg-error/10 px-1.5 py-0.5 font-semibold text-error'
      : soon
        ? 'font-medium text-warning'
        : 'opacity-60'

  // Sur une carte de kanban il n'y a pas de colonne de droite où aligner la
  // date : elle doit donc porter seule, en pastille pleine.
  const strong = done
    ? 'bg-base-200 opacity-50'
    : overdue
      ? 'bg-error/15 font-semibold text-error'
      : soon
        ? 'bg-warning/20 font-semibold text-warning'
        : 'bg-base-200 font-medium'

  return (
    <span
      className={
        size === 'md'
          ? `inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs whitespace-nowrap tabular-nums ${strong}`
          : `shrink-0 text-xs whitespace-nowrap tabular-nums ${tone}`
      }
      title={new Date(dueAt).toLocaleString(i18n.language)}
    >
      <span aria-hidden>{overdue ? '⚠️' : '📅'}</span> {humanDate(dueAt, t, i18n.language)}
    </span>
  )
}

const PRIORITY_DOT: Record<Priority, string> = {
  LOW: 'bg-base-content/30',
  MEDIUM: 'bg-info',
  HIGH: 'bg-warning',
  URGENT: 'bg-error'
}

/**
 * Priorité en pastille de couleur. Le mot n'apparaît que pour « haute » et
 * « urgente » : afficher « moyenne » sur les trois quarts des tâches ne dit
 * rien et encombre la lecture.
 */
export function PriorityDot({ priority }: { priority: Priority }) {
  const { t } = useTranslation()
  const loud = priority === 'HIGH' || priority === 'URGENT'
  return (
    <span className="inline-flex items-center gap-1" title={t(`priority.${priority}`)}>
      <span className={`inline-block h-2 w-2 rounded-full ${PRIORITY_DOT[priority]}`} />
      {loud && (
        <span className={priority === 'URGENT' ? 'text-error' : 'text-warning'}>
          {t(`priority.${priority}`)}
        </span>
      )}
    </span>
  )
}

/** Initiales d'une personne, dans sa couleur. Compact et reconnaissable. */
export function PersonAvatar({ person, size = 'sm' }: { person: Person; size?: 'sm' | 'xs' }) {
  const initials = person.name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
  const dim = size === 'xs' ? 'h-5 w-5 text-[10px]' : 'h-6 w-6 text-[11px]'
  return (
    <span
      title={person.name}
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full font-semibold text-white`}
      style={{ backgroundColor: person.color }}
    >
      {initials}
    </span>
  )
}

/** Étiquette en contour coloré : se distingue des pastilles pleines. */
export function TagPill({ tag }: { tag: Tag }) {
  return (
    <span
      className="rounded-full border px-1.5 text-xs whitespace-nowrap"
      style={{ color: tag.color, borderColor: tag.color }}
    >
      {tag.name}
    </span>
  )
}

export function TagChip({ tag, onRemove }: { tag: Tag; onRemove?: () => void }) {
  return (
    <span
      className="badge badge-sm gap-1 border-0 text-white"
      style={{ backgroundColor: tag.color }}
    >
      {tag.name}
      {onRemove && (
        <button type="button" className="opacity-70 hover:opacity-100" onClick={onRemove}>
          ✕
        </button>
      )}
    </span>
  )
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation()

  // Opérations refusées par le serveur pendant une synchro : c'est un
  // avertissement, pas une panne — l'application reste utilisable.
  const dropped = message.startsWith('sync.dropped:')
  const text = dropped
    ? t('sync.dropped', { count: Number(message.split(':')[1]) || 0 })
    : message === 'network'
      ? t('sync.offlineHint')
      : t('error.generic', { message })

  return (
    <div className={`alert my-4 ${dropped ? 'alert-warning' : 'alert-error'}`}>
      <span>
        {!dropped && <strong>{t('error.title')} — </strong>}
        {text}
      </span>
      {onRetry && (
        <button className="btn btn-sm" onClick={onRetry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  )
}

export function EmptyState({ filtered }: { filtered: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="py-16 text-center opacity-60">
      <div className="text-5xl">{filtered ? '🔍' : '🎉'}</div>
      <p className="mt-3">{filtered ? t('task.emptyFiltered') : t('task.empty')}</p>
    </div>
  )
}

export function Spinner() {
  const { t } = useTranslation()
  return (
    <div className="flex items-center justify-center gap-3 py-16 opacity-60">
      <span className="loading loading-spinner loading-md" />
      {t('common.loading')}
    </div>
  )
}
