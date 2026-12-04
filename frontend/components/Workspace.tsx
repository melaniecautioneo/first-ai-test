/**
 * L'espace de travail : barre d'outils + liste OU kanban + popin.
 *
 * C'est ici que vivent les états partagés (vue courante, tâche en cours
 * d'édition, popin de création) pour que la liste et le kanban se comportent
 * exactement pareil.
 */
import { useEffect, useState } from 'react'
import type { Task } from '../lib/api'
import { useLayout } from '../lib/layout'
import { useTodos } from '../lib/store'
import { KanbanBoard } from './KanbanBoard'
import { TaskDialog } from './TaskDialog'
import { TaskList } from './TaskList'
import { Toolbar, type View } from './Toolbar'
import { Spinner } from './ui'

const VIEW_KEY = 'todo.view'

export function Workspace({ projectId }: { projectId: number | null }) {
  const { allTasks, loading } = useTodos()
  const { setWide, setRailTemporarily } = useLayout()
  const [view, setView] = useState<View>('list')
  const [showFilters, setShowFilters] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)

  // La vue choisie est mémorisée, mais relue APRÈS le montage pour que le
  // rendu serveur et le premier rendu client restent identiques.
  useEffect(() => {
    const saved = window.localStorage.getItem(VIEW_KEY)
    if (saved === 'board' || saved === 'list') setView(saved)
  }, [])

  // Le kanban réclame toute la largeur : on élargit la page et on replie la
  // barre latérale. En repassant à la liste, la préférence de l'utilisateur
  // reprend la main.
  useEffect(() => {
    setWide(view === 'board')
    setRailTemporarily(view === 'board')
    return () => {
      setWide(false)
      setRailTemporarily(false)
    }
  }, [view, setWide, setRailTemporarily])

  const changeView = (v: View) => {
    setView(v)
    window.localStorage.setItem(VIEW_KEY, v)
  }

  // Échap ferme la popin ; « n » ouvre une nouvelle tâche (hors saisie).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
      if (e.key === 'Escape') {
        setCreating(false)
        setEditingId(null)
      } else if (e.key === 'n' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        setCreating(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const editing: Task | null = allTasks.find((x) => x.id === editingId) ?? null

  return (
    <>
      <Toolbar
        view={view}
        onViewChange={changeView}
        onCreate={() => setCreating(true)}
        showFilters={showFilters}
        onToggleFilters={() => setShowFilters((s) => !s)}
      />

      {loading ? (
        <Spinner />
      ) : view === 'board' ? (
        <KanbanBoard onEdit={(x) => setEditingId(x.id)} />
      ) : (
        <TaskList onEdit={(x) => setEditingId(x.id)} />
      )}

      {creating && <TaskDialog projectId={projectId} onClose={() => setCreating(false)} />}
      {editing && (
        <TaskDialog
          task={editing}
          projectId={editing.projectId}
          onClose={() => setEditingId(null)}
        />
      )}
    </>
  )
}
