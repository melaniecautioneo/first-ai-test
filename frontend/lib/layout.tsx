/**
 * Deux réglages d'affichage partagés entre la mise en page et les pages.
 *
 * `wide` : la vue kanban a besoin de TOUTE la largeur, alors qu'une liste
 * lue en colonne devient illisible au-delà de ~900 px. C'est donc la page
 * qui déclare ce dont elle a besoin, et la mise en page qui s'adapte.
 *
 * `rail` : la barre latérale réduite à ses icônes. On la replie
 * automatiquement en kanban (chaque pixel compte), tout en laissant le
 * dernier mot à l'utilisateur.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const RAIL_KEY = 'todo.sidebarRail'

interface LayoutValue {
  wide: boolean
  setWide: (value: boolean) => void
  rail: boolean
  /** Replie/déplie et retient le choix. */
  toggleRail: () => void
  /** Replie sans toucher à la préférence (usage : passage en kanban). */
  setRailTemporarily: (value: boolean) => void
}

const LayoutContext = createContext<LayoutValue | null>(null)

export function LayoutProvider({ children }: { children: React.ReactNode }) {
  const [wide, setWide] = useState(false)
  const [rail, setRail] = useState(false)
  const [preference, setPreference] = useState(false)

  // Lu après le montage : le rendu serveur ne connaît pas le localStorage,
  // et un écart entre les deux fait râler React.
  useEffect(() => {
    const saved = window.localStorage.getItem(RAIL_KEY) === '1'
    setPreference(saved)
    setRail(saved)
  }, [])

  const toggleRail = useCallback(() => {
    setRail((current) => {
      const next = !current
      setPreference(next)
      window.localStorage.setItem(RAIL_KEY, next ? '1' : '0')
      return next
    })
  }, [])

  const setRailTemporarily = useCallback(
    (value: boolean) => setRail(value || preference),
    [preference]
  )

  const value = useMemo(
    () => ({ wide, setWide, rail, toggleRail, setRailTemporarily }),
    [wide, rail, toggleRail, setRailTemporarily]
  )
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>
}

export function useLayout(): LayoutValue {
  const ctx = useContext(LayoutContext)
  if (!ctx) throw new Error('useLayout doit être utilisé dans <LayoutProvider>')
  return ctx
}
