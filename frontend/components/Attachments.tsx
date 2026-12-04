/**
 * Liens vers les specs et fichiers rattachés à une tâche.
 *
 * Deux natures volontairement distinctes :
 *  - LINK : une adresse (Google Docs, Slack, Figma…). C'est le cas normal
 *    dans une équipe qui rédige déjà ses specs ailleurs.
 *  - FILE : un fichier déposé, conservé dans le navigateur sous forme de
 *    data URL. Tant qu'il n'y a pas de serveur de fichiers, il ne quitte
 *    pas la machine : d'où la limite de taille et l'avertissement.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Attachment } from '../lib/api'

/** Au-delà, le stockage du navigateur (~5 Mo en tout) saute. */
const MAX_FILE_BYTES = 400 * 1024

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url.slice(0, 30)
  }
}

export function Attachments({
  items,
  onChange
}: {
  items: Attachment[]
  onChange: (next: Attachment[]) => void
}) {
  const { t } = useTranslation()
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const addLink = () => {
    const clean = url.trim()
    if (!clean) return
    const href = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`
    onChange([...items, { name: name.trim() || hostOf(href), url: href, kind: 'LINK' }])
    setUrl('')
    setName('')
    setAdding(false)
    setError(null)
  }

  const addFile = (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setError(t('attach.tooBig', { max: Math.round(MAX_FILE_BYTES / 1024) }))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      onChange([...items, { name: file.name, url: String(reader.result), kind: 'FILE' }])
      setError(null)
    }
    reader.readAsDataURL(file)
  }

  return (
    <div>
      <span className="label-text text-xs opacity-70">{t('attach.title')}</span>

      <ul className="mt-1 space-y-1">
        {items.map((item, index) => (
          <li
            key={`${item.url}-${index}`}
            className="flex items-center gap-2 rounded-box bg-base-100 px-2 py-1 text-xs"
          >
            <span aria-hidden>{item.kind === 'FILE' ? '📎' : '🔗'}</span>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              download={item.kind === 'FILE' ? item.name : undefined}
              className="link min-w-0 flex-1 truncate"
              title={item.kind === 'FILE' ? item.name : item.url}
            >
              {item.name}
            </a>
            <button
              type="button"
              className="opacity-50 hover:text-error hover:opacity-100"
              aria-label={t('attach.remove')}
              onClick={() => onChange(items.filter((_, i) => i !== index))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>

      {adding ? (
        <div className="mt-1 space-y-1">
          <input
            className="input input-xs w-full"
            placeholder="https://docs.google.com/…"
            value={url}
            autoFocus
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addLink()
              }
            }}
          />
          <input
            className="input input-xs w-full"
            placeholder={t('attach.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addLink()
              }
            }}
          />
          <div className="flex gap-1">
            <button type="button" className="btn btn-primary btn-xs" onClick={addLink}>
              {t('attach.add')}
            </button>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setAdding(false)}>
              {t('task.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-1 flex gap-1">
          <button type="button" className="btn btn-xs" onClick={() => setAdding(true)}>
            🔗 {t('attach.addLink')}
          </button>
          <button type="button" className="btn btn-xs" onClick={() => fileRef.current?.click()}>
            📎 {t('attach.addFile')}
          </button>
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) addFile(file)
              e.target.value = ''
            }}
          />
        </div>
      )}

      {error && <p className="mt-1 text-xs text-error">{error}</p>}
      {items.some((i) => i.kind === 'FILE') && (
        <p className="mt-1 text-[11px] opacity-50">{t('attach.localWarning')}</p>
      )}
    </div>
  )
}
