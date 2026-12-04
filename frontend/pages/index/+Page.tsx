import { Stats } from '../../components/Stats'
import { Workspace } from '../../components/Workspace'
import { useTodos } from '../../lib/store'

/** Page d'accueil : toutes les tâches, tous projets confondus. */
export default function Page() {
  const { filters } = useTodos()
  return (
    <>
      <Stats />
      <Workspace projectId={filters.projectId} />
    </>
  )
}
