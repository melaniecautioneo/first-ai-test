import '../css/tailwind.css'
import React from 'react'
import { usePageContext } from 'vike-react/usePageContext'
import { projectIdFromUrl } from '../lib/links'
import { LayoutProvider, useLayout } from '../lib/layout'
import { I18nProvider } from '../components/Providers'
import { Sidebar } from '../components/Sidebar'
import { Topbar } from '../components/Topbar'
import { TodoProvider } from '../lib/store'

/**
 * Mise en page commune à toutes les pages (Vike applique ce composant
 * automatiquement grâce à `pages/+config.ts`).
 */
export default function LayoutDefault({ children }: { children: React.ReactNode }) {
  const pageContext = usePageContext()
  // Le projet courant vient de l'URL : /project?id=5
  const projectId = projectIdFromUrl(pageContext)

  return (
    <I18nProvider>
      <TodoProvider projectId={projectId}>
        <LayoutProvider>
          <Shell>{children}</Shell>
        </LayoutProvider>
      </TodoProvider>
    </I18nProvider>
  )
}

/** Séparé du composant racine : il doit être SOUS le LayoutProvider. */
function Shell({ children }: { children: React.ReactNode }) {
  const { wide } = useLayout()

  return (
    <div className="drawer lg:drawer-open">
      <input id="main-drawer" type="checkbox" className="drawer-toggle" />

      <div className="drawer-content flex min-h-screen min-w-0 flex-col bg-base-200/40">
        <Topbar />
        {/* Le kanban prend toute la largeur ; une liste reste centrée et
            bornée, au-delà de ~900 px l'œil perd la ligne. */}
        <main
          className={`w-full min-w-0 flex-1 space-y-4 p-4 ${wide ? '' : 'mx-auto max-w-4xl'}`}
        >
          {children}
        </main>
      </div>

      <div className="drawer-side z-20">
        <label htmlFor="main-drawer" className="drawer-overlay" aria-label="close menu" />
        <Sidebar />
      </div>
    </div>
  )
}
