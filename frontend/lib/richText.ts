/**
 * Un tout petit Markdown, écrit à la main.
 * =======================================
 *
 * Pourquoi pas une librairie ? Parce qu'il n'en faut qu'une poignée de
 * règles, et surtout parce que la sécurité est plus simple à garantir ici :
 * on échappe TOUT le texte d'abord, puis on ajoute nos propres balises.
 * Aucun HTML écrit par un utilisateur ne peut donc s'exécuter.
 *
 * Syntaxe reconnue :
 *   **gras**            __souligné__       _italique_
 *   - puce              1. liste numérotée
 *   # titre             > citation         `code`
 *   [texte](https://…)  et les URL écrites telles quelles
 */

/** Rend inoffensif tout ce qui ressemble à du HTML. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** N'accepte que des adresses inoffensives (pas de `javascript:`). */
function safeUrl(url: string): string | null {
  const clean = url.trim()
  return /^(https?:\/\/|mailto:|data:image\/)/i.test(clean) ? clean : null
}

const LINK_ATTRS = 'target="_blank" rel="noopener noreferrer" class="link link-primary"'

/** Gras, souligné, italique, code et liens — à l'intérieur d'une ligne. */
function inline(text: string): string {
  let out = escapeHtml(text)

  // Liens explicites [texte](url) — avant la détection des URL nues.
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label: string, url: string) => {
    const href = safeUrl(url)
    return href ? `<a href="${href}" ${LINK_ATTRS}>${label}</a>` : whole
  })

  // URL écrites telles quelles, si elles ne sont pas déjà dans un lien.
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_m, before: string, url: string) => {
    const shown = url.length > 48 ? `${url.slice(0, 45)}…` : url
    return `${before}<a href="${url}" ${LINK_ATTRS}>${shown}</a>`
  })

  out = out.replace(/`([^`]+)`/g, '<code class="rounded bg-base-300 px-1 text-xs">$1</code>')
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/__([^_]+)__/g, '<u>$1</u>')
  out = out.replace(/(^|[\s(])_([^_]+)_/g, '$1<em>$2</em>')
  return out
}

/** Transforme le texte d'une note en HTML prêt à afficher. */
export function renderNotes(source: string): string {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const html: string[] = []
  let list: 'ul' | 'ol' | null = null

  const closeList = () => {
    if (list) {
      html.push(`</${list}>`)
      list = null
    }
  }
  const openList = (kind: 'ul' | 'ol') => {
    if (list !== kind) {
      closeList()
      html.push(
        kind === 'ul'
          ? '<ul class="my-1 list-disc space-y-0.5 pl-5">'
          : '<ol class="my-1 list-decimal space-y-0.5 pl-5">'
      )
      list = kind
    }
  }

  for (const line of lines) {
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    const heading = /^\s*(#{1,3})\s+(.*)$/.exec(line)
    const quote = /^\s*>\s?(.*)$/.exec(line)

    if (bullet) {
      openList('ul')
      html.push(`<li>${inline(bullet[1]!)}</li>`)
    } else if (numbered) {
      openList('ol')
      html.push(`<li>${inline(numbered[1]!)}</li>`)
    } else if (heading) {
      closeList()
      html.push(`<p class="mt-2 font-semibold">${inline(heading[2]!)}</p>`)
    } else if (quote) {
      closeList()
      html.push(
        `<p class="border-l-2 border-base-300 pl-2 opacity-80">${inline(quote[1]!)}</p>`
      )
    } else if (line.trim() === '') {
      closeList()
    } else {
      closeList()
      html.push(`<p>${inline(line)}</p>`)
    }
  }
  closeList()
  return html.join('')
}

/**
 * Version sans balisage, pour les aperçus d'une ou deux lignes (liste,
 * carte de kanban). Afficher « - **Demo**[Spec](https://…) » dans un aperçu
 * est illisible : on ne garde que les mots.
 */
export function plainText(source: string): string {
  return source
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, '· ')
    .replace(/^\s*#{1,3}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__|_([^_]+)_|`([^`]+)`/g, '$1$2$3$4')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Entoure la sélection d'un champ texte (gras, souligné…) et renvoie le
 * nouveau contenu avec la position du curseur, pour que la frappe continue
 * naturellement après le clic sur un bouton de la barre d'outils.
 */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  before: string,
  after = before
): { value: string; start: number; end: number } {
  const selected = value.slice(start, end)
  // Re-cliquer sur « gras » alors que la sélection l'est déjà : on l'enlève.
  if (selected.startsWith(before) && selected.endsWith(after) && selected.length > before.length) {
    const naked = selected.slice(before.length, selected.length - after.length)
    return {
      value: value.slice(0, start) + naked + value.slice(end),
      start,
      end: start + naked.length
    }
  }
  const placeholder = selected || ''
  return {
    value: value.slice(0, start) + before + placeholder + after + value.slice(end),
    start: start + before.length,
    end: start + before.length + placeholder.length
  }
}

/** Préfixe chaque ligne sélectionnée (listes à puces, listes numérotées). */
export function prefixLines(
  value: string,
  start: number,
  end: number,
  prefix: string | ((index: number) => string)
): { value: string; start: number; end: number } {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1
  const lineEnd = value.indexOf('\n', end) === -1 ? value.length : value.indexOf('\n', end)
  const block = value.slice(lineStart, lineEnd) || ''
  const lines = block.split('\n')
  const already = lines.every((l) => /^\s*([-*•]|\d+[.)])\s/.test(l) || l.trim() === '')

  const next = lines
    .map((line, i) => {
      if (already) return line.replace(/^\s*([-*•]|\d+[.)])\s+/, '')
      if (line.trim() === '') return line
      return (typeof prefix === 'string' ? prefix : prefix(i)) + line
    })
    .join('\n')

  return {
    value: value.slice(0, lineStart) + next + value.slice(lineEnd),
    start: lineStart,
    end: lineStart + next.length
  }
}
