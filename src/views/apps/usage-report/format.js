const numberFormat = new Intl.NumberFormat('pt-BR')

export const fmt = value => numberFormat.format(value ?? 0)

export const fmtPercent = value => `${Math.round(value)}%`

export const fmtDay = ymd => {
  const [, m, d] = ymd.split('-')

  return `${d}/${m}`
}

export const fmtDayLong = ymd => {
  const date = new Date(`${ymd}T12:00:00Z`)

  return date.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' })
}

export const fmtDateTime = value =>
  value
    ? new Date(value).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'America/Sao_Paulo'
      })
    : '—'

/** "há 3 dias", "hoje", "nunca" */
export const fmtRelative = value => {
  if (!value) return 'nunca'
  const days = Math.floor((Date.now() - new Date(value).getTime()) / (24 * 60 * 60 * 1000))

  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  if (days < 30) return `há ${days} dias`
  if (days < 365) return `há ${Math.floor(days / 30)} ${Math.floor(days / 30) === 1 ? 'mês' : 'meses'}`

  return `há ${Math.floor(days / 365)} ano(s)`
}

export const ROLE_LABELS = { superAdmin: 'Super Admin', subAdmin: 'Sub Admin', admin: 'Admin', user: 'Usuário' }

export const FREQUENCY_LABELS = {
  daily: { label: 'Diário', color: 'success' },
  frequent: { label: 'Frequente', color: 'primary' },
  weekly: { label: 'Semanal', color: 'info' },
  occasional: { label: 'Ocasional', color: 'default' },
  none: { label: 'Sem uso', color: 'default' }
}

/** Variação % entre períodos; null quando não há base de comparação */
export const deltaPercent = (current, previous) => (previous ? ((current - previous) / previous) * 100 : null)

/** Converte linhas em CSV (separador ;, para abrir direto no Excel em pt-BR) e baixa */
// BOM: faz o Excel abrir o CSV como UTF-8
const BOM = String.fromCharCode(0xfeff)

export function downloadCsv(filename, columns, rows) {
  const escape = value => {
    let text = value == null ? '' : String(value)

    // Nomes vêm de usuários: sem isso, "=HYPERLINK(...)" viraria fórmula ao abrir no Excel
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`

    return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }

  const lines = [
    columns.map(c => escape(c.label)).join(';'),
    ...rows.map(r => columns.map(c => escape(c.value(r))).join(';'))
  ]

  const blob = new Blob([`${BOM}${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
