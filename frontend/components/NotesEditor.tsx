/**
 * Éditeur de note : une barre d'outils simple + deux modes.
 *
 * « Lire » affiche le texte mis en forme (c'est le mode par défaut quand on
 * ouvre une tâche qui a déjà une description : on vient d'abord pour lire).
 * « Écrire » montre la zone de saisie. Un clic sur le texte suffit à passer
 * en écriture.
 *
 * Le format est du Markdown allégé, stocké tel quel. Pas de HTML en base :
 * ce qui est écrit reste lisible même sans l'application.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { prefixLines, renderNotes, wrapSelection } from '../lib/richText'

type Tool = {
  key: string
  label: string
  apply: (v: string, s: number, e: number) => { value: string; start: number; end: number }
}

export function NotesEditor({
  value,
  onChange,
  startInReadMode
}: {
  value: string
  onChange: (v: string) => void
  startInReadMode: boolean
}) {
  const { t } = useTranslation()
  const [writing, setWriting] = useState(!startInReadMode)
  const ref = useRef<HTMLTextAreaElement>(null)
  const focusAfter = useRef<{ start: number; end: number } | null>(null)

  // Après un clic sur « gras », le curseur doit se retrouver au bon endroit.
  useEffect(() => {
    const pos = focusAfter.current
    if (writing && pos && ref.current) {
      ref.current.focus()
      ref.current.setSelectionRange(pos.start, pos.end)
      focusAfter.current = null
    }
  }, [value, writing])

  const tools: Tool[] = [
    { key: 'bold', label: '𝐁', apply: (v, s, e) => wrapSelection(v, s, e, '**') },
    { key: 'italic', label: '𝐼', apply: (v, s, e) => wrapSelection(v, s, e, '_') },
    { key: 'underline', label: 'U̲', apply: (v, s, e) => wrapSelection(v, s, e, '__') },
    { key: 'bullet', label: '•', apply: (v, s, e) => prefixLines(v, s, e, '- ') },
    { key: 'numbered', label: '1.', apply: (v, s, e) => prefixLines(v, s, e, (i) => `${i + 1}. `) },
    { key: 'heading', label: 'H', apply: (v, s, e) => prefixLines(v, s, e, '# ') },
    { key: 'quote', label: '❝', apply: (v, s, e) => prefixLines(v, s, e, '> ') }
  ]

  const run = (tool: Tool) => {
    const el = ref.current
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const next = tool.apply(value, start, end)
    focusAfter.current = { start: next.start, end: next.end }
    setWriting(true)
    onChange(next.value)
  }

  const addLink = () => {
    const url = window.prompt(t('notes.linkUrl'))
    if (!url) return
    const label = window.prompt(t('notes.linkLabel')) || url
    const el = ref.current
    const at = el?.selectionStart ?? value.length
    // Sans séparateur, le lien se colle au mot précédent (« client**[Spec… »).
    const previous = value.slice(0, at)
    const glue = previous && !/\s$/.test(previous) ? ' ' : ''
    const snippet = `${glue}[${label}](${url})`
    focusAfter.current = { start: at + snippet.length, end: at + snippet.length }
    setWriting(true)
    onChange(value.slice(0, at) + snippet + value.slice(at))
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-1 flex flex-wrap items-center gap-1">
        {tools.map((tool) => (
          <button
            key={tool.key}
            type="button"
            className="btn btn-ghost btn-xs w-8 font-serif"
            title={t(`notes.${tool.key}`)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(tool)}
          >
            {tool.label}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          title={t('notes.link')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={addLink}
        >
          🔗
        </button>

        <div className="join ml-auto">
          <button
            type="button"
            className={`btn join-item btn-xs ${writing ? 'btn-active' : ''}`}
            onClick={() => setWriting(true)}
          >
            ✏️ {t('notes.write')}
          </button>
          <button
            type="button"
            className={`btn join-item btn-xs ${writing ? '' : 'btn-active'}`}
            onClick={() => setWriting(false)}
          >
            👁 {t('notes.read')}
          </button>
        </div>
      </div>

      {writing ? (
        <textarea
          ref={ref}
          className="textarea min-h-56 w-full flex-1 resize-y leading-relaxed"
          placeholder={t('task.notesPlaceholder')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setWriting(true)}
          title={t('notes.clickToEdit')}
          className="min-h-56 w-full flex-1 cursor-text rounded-box border border-transparent p-3 text-left text-sm leading-relaxed hover:border-base-300"
        >
          {value.trim() ? (
            <div
              className="space-y-1 break-words"
              // Sûr : `renderNotes` échappe le texte avant d'ajouter ses balises.
              dangerouslySetInnerHTML={{ __html: renderNotes(value) }}
            />
          ) : (
            <span className="opacity-40">{t('task.notesPlaceholder')}</span>
          )}
        </button>
      )}

      <p className="mt-1 text-[11px] opacity-40">{t('notes.help')}</p>
    </div>
  )
}
