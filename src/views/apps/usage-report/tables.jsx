'use client'

import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Chip from '@mui/material/Chip'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

import { FREQUENCY_LABELS, ROLE_LABELS, downloadCsv, fmt, fmtDateTime, fmtPercent, fmtRelative } from './format'

/** Número com barra proporcional atrás (comparação rápida dentro do ranking) */
function BarValue({ value, max, suffix }) {
  const pct = max ? Math.max(2, (value / max) * 100) : 0

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, justifyContent: 'flex-end' }}>
      <Box
        sx={{
          flex: 1,
          maxWidth: 90,
          minWidth: 40,
          height: 6,
          borderRadius: 3,
          bgcolor: 'var(--mui-palette-action-hover)'
        }}
      >
        <Box sx={{ width: `${pct}%`, height: '100%', borderRadius: 3, bgcolor: 'var(--mui-palette-primary-main)' }} />
      </Box>
      <Typography variant='body2' fontWeight={600} sx={{ minWidth: 36, textAlign: 'right' }}>
        {fmt(value)}
        {suffix}
      </Typography>
    </Box>
  )
}

function ItemName({ name, deleted, secondary }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant='body2' fontWeight={500} noWrap title={name} sx={{ maxWidth: { xs: 180, xl: 240 } }}>
        {name}
        {deleted && (
          <Typography component='span' variant='caption' color='text.disabled'>
            {' '}
            (excluído)
          </Typography>
        )}
      </Typography>
      {secondary && (
        <Typography
          variant='caption'
          color='text.secondary'
          noWrap
          component='div'
          sx={{ maxWidth: { xs: 180, xl: 240 } }}
        >
          {secondary}
        </Typography>
      )}
    </Box>
  )
}

const Empty = ({ children = 'Nada no período' }) => (
  <Typography variant='body2' color='text.secondary' sx={{ py: 4, textAlign: 'center' }}>
    {children}
  </Typography>
)

/**
 * Ranking simples: nome (+ workspace) e uma métrica principal com barra.
 * columns extras: [{ label, value: row => texto }]
 */
export function RankingCard({ title, subheader, rows, metricLabel, metric, extraColumns = [], secondary }) {
  const max = rows.reduce((m, r) => Math.max(m, metric(r)), 0)

  return (
    <Card className='bs-full'>
      <CardHeader title={title} subheader={subheader} />
      {rows.length ? (
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size='small'>
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 32 }}>#</TableCell>
                <TableCell>Item</TableCell>
                {extraColumns.map(c => (
                  <TableCell key={c.label} align='right'>
                    {c.label}
                  </TableCell>
                ))}
                <TableCell align='right'>{metricLabel}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={row.id} hover>
                  <TableCell>
                    <Typography variant='body2' color='text.secondary'>
                      {index + 1}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <ItemName
                      name={row.name}
                      deleted={row.deleted}
                      secondary={secondary ? secondary(row) : row.workspaceName}
                    />
                  </TableCell>
                  {extraColumns.map(c => (
                    <TableCell key={c.label} align='right'>
                      <Typography variant='body2'>{c.value(row)}</Typography>
                    </TableCell>
                  ))}
                  <TableCell align='right' sx={{ minWidth: 130 }}>
                    <BarValue value={metric(row)} max={max} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <CardContent>
          <Empty />
        </CardContent>
      )}
    </Card>
  )
}

export function WorkspaceTable({ workspaces, onSelect }) {
  const max = workspaces.reduce((m, w) => Math.max(m, w.totalActions), 0)

  const csv = () =>
    downloadCsv(
      'uso-por-workspace.csv',
      [
        { label: 'Workspace', value: w => w.name },
        { label: 'Usuários ativos', value: w => w.activeUsers },
        { label: 'Usuários', value: w => w.totalUsers },
        { label: 'Visualizações de dashboards', value: w => w.dashboardViews },
        { label: 'Formulários abertos', value: w => w.formViews },
        { label: 'Formulários enviados', value: w => w.formSubmits },
        { label: 'Erros de envio', value: w => w.formErrors },
        { label: 'Documentos vistos', value: w => w.fileViews },
        { label: 'Downloads', value: w => w.fileDownloads },
        { label: 'Documentos criados', value: w => w.fileCreates },
        { label: 'Última atividade', value: w => fmtDateTime(w.lastAt) }
      ],
      workspaces
    )

  return (
    <Card>
      <CardHeader
        title='Uso por workspace'
        subheader='Conteúdo conta no workspace do item; usuários, no workspace de origem. Clique numa linha para ver só aquele workspace.'
        action={
          <Button size='small' variant='tonal' startIcon={<i className='tabler-download' />} onClick={csv}>
            CSV
          </Button>
        }
      />
      {workspaces.length ? (
        <TableContainer>
          <Table size='small'>
            <TableHead>
              <TableRow>
                <TableCell>Workspace</TableCell>
                <TableCell align='right'>Usuários ativos</TableCell>
                <TableCell align='right'>Dashboards</TableCell>
                <TableCell align='right'>Formulários</TableCell>
                <TableCell align='right'>Docs vistos</TableCell>
                <TableCell align='right'>Downloads</TableCell>
                <TableCell align='right'>Docs criados</TableCell>
                <TableCell align='right'>Última atividade</TableCell>
                <TableCell align='right' sx={{ minWidth: 170 }}>
                  Total de ações
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {workspaces.map(w => {
                const adoption = w.totalUsers ? (w.activeUsers / w.totalUsers) * 100 : 0

                return (
                  <TableRow
                    key={w.id}
                    hover
                    sx={{ cursor: onSelect ? 'pointer' : 'default' }}
                    onClick={() => onSelect?.(w.id)}
                  >
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant='body2' fontWeight={500}>
                          {w.name}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align='right'>
                      <Tooltip title={`${fmtPercent(adoption)} dos usuários usaram no período`}>
                        <Typography variant='body2'>
                          {fmt(w.activeUsers)}
                          <Typography component='span' variant='caption' color='text.secondary'>
                            {' '}
                            / {fmt(w.totalUsers)}
                          </Typography>
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell align='right'>{fmt(w.dashboardViews)}</TableCell>
                    <TableCell align='right'>
                      <Tooltip title={`${fmt(w.formViews)} aberturas · ${fmt(w.formErrors)} erros de envio`}>
                        <span>{fmt(w.formSubmits)}</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell align='right'>{fmt(w.fileViews)}</TableCell>
                    <TableCell align='right'>{fmt(w.fileDownloads)}</TableCell>
                    <TableCell align='right'>{fmt(w.fileCreates)}</TableCell>
                    <TableCell align='right'>
                      <Typography variant='body2' color='text.secondary' noWrap>
                        {w.lastAt ? fmtRelative(w.lastAt) : '—'}
                      </Typography>
                    </TableCell>
                    <TableCell align='right'>
                      <BarValue value={w.totalActions} max={max} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <CardContent>
          <Empty>Nenhuma organização</Empty>
        </CardContent>
      )}
    </Card>
  )
}

export function UsersTable({ ranking, total, periodDays }) {
  const max = ranking.reduce((m, u) => Math.max(m, u.activeDays), 0)

  const csv = () =>
    downloadCsv(
      'usuarios-assiduos.csv',
      [
        { label: 'Usuário', value: u => u.name },
        { label: 'E-mail', value: u => u.email },
        { label: 'Workspace', value: u => u.workspaceName },
        { label: 'Papel', value: u => ROLE_LABELS[u.role] ?? u.role },
        { label: 'Dias ativos', value: u => u.activeDays },
        { label: 'Dias por semana', value: u => String(u.daysPerWeek).replace('.', ',') },
        { label: 'Frequência', value: u => FREQUENCY_LABELS[u.frequency]?.label },
        { label: 'Dashboards vistos', value: u => u.dashboards },
        { label: 'Formulários enviados', value: u => u.forms },
        { label: 'Ações em documentos', value: u => u.documents },
        { label: 'Total de ações', value: u => u.actions },
        { label: 'Última atividade', value: u => fmtDateTime(u.lastActivityAt) }
      ],
      ranking
    )

  return (
    <Card>
      <CardHeader
        title='Usuários mais assíduos'
        subheader={`Por dias com uso nos ${periodDays} dias do período${total > ranking.length ? ` · top ${ranking.length} de ${fmt(total)}` : ''}`}
        action={
          <Button
            size='small'
            variant='tonal'
            startIcon={<i className='tabler-download' />}
            onClick={csv}
            disabled={!ranking.length}
          >
            CSV
          </Button>
        }
      />
      {ranking.length ? (
        <TableContainer>
          <Table size='small'>
            <TableHead>
              <TableRow>
                <TableCell>Usuário</TableCell>
                <TableCell>Papel</TableCell>
                <TableCell>Frequência</TableCell>
                <TableCell align='right'>Dashboards</TableCell>
                <TableCell align='right'>Formulários</TableCell>
                <TableCell align='right'>Documentos</TableCell>
                <TableCell align='right'>Última atividade</TableCell>
                <TableCell align='right' sx={{ minWidth: 170 }}>
                  Dias ativos
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {ranking.map(u => {
                const freq = FREQUENCY_LABELS[u.frequency] ?? FREQUENCY_LABELS.none

                return (
                  <TableRow key={u.id} hover>
                    <TableCell>
                      <ItemName name={u.name} secondary={[u.workspaceName, u.email].filter(Boolean).join(' · ')} />
                    </TableCell>
                    <TableCell>
                      <Typography variant='body2'>{ROLE_LABELS[u.role] ?? u.role}</Typography>
                    </TableCell>
                    <TableCell>
                      <Tooltip
                        title={`${String(u.daysPerWeek).replace('.', ',')} dia(s) por semana em média (sobre os dias úteis)`}
                      >
                        <Chip size='small' variant='tonal' color={freq.color} label={freq.label} />
                      </Tooltip>
                    </TableCell>
                    <TableCell align='right'>{fmt(u.dashboards)}</TableCell>
                    <TableCell align='right'>{fmt(u.forms)}</TableCell>
                    <TableCell align='right'>{fmt(u.documents)}</TableCell>
                    <TableCell align='right'>
                      <Tooltip title={fmtDateTime(u.lastActivityAt)}>
                        <Typography variant='body2' color='text.secondary' noWrap>
                          {fmtRelative(u.lastActivityAt)}
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell align='right'>
                      <BarValue value={u.activeDays} max={max} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <CardContent>
          <Empty />
        </CardContent>
      )}
    </Card>
  )
}

export function FrequencyCard({ frequency, idleTotal, totalUsers }) {
  const rows = [...frequency, { key: 'none', label: 'Sem uso no período', count: idleTotal }]
  const base = Math.max(1, totalUsers)

  return (
    <Card className='bs-full'>
      <CardHeader title='Frequência de uso' subheader='Média de dias com uso por semana, por usuário' />
      <CardContent className='flex flex-col gap-4'>
        {rows.map(row => {
          const pct = (row.count / base) * 100

          return (
            <Box key={row.key}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                <Typography variant='body2'>{row.label}</Typography>
                <Typography variant='body2' fontWeight={600}>
                  {fmt(row.count)}{' '}
                  <Typography component='span' variant='caption' color='text.secondary'>
                    ({fmtPercent(pct)})
                  </Typography>
                </Typography>
              </Box>
              <Box sx={{ height: 8, borderRadius: 4, bgcolor: 'var(--mui-palette-action-hover)' }}>
                <Box
                  sx={{
                    width: `${row.count ? Math.max(1, pct) : 0}%`,
                    height: '100%',
                    borderRadius: 4,
                    bgcolor: row.key === 'none' ? 'var(--mui-palette-text-disabled)' : 'var(--mui-palette-primary-main)'
                  }}
                />
              </Box>
            </Box>
          )
        })}
      </CardContent>
    </Card>
  )
}

export function IdleUsersCard({ idle, total }) {
  return (
    <Card className='bs-full'>
      <CardHeader
        title='Sem uso no período'
        subheader={total ? `${fmt(total)} usuário(s) ativo(s) não usaram a plataforma` : 'Todos usaram no período'}
      />
      {idle.length ? (
        <TableContainer sx={{ maxHeight: 360 }}>
          <Table size='small'>
            <TableHead>
              <TableRow>
                <TableCell>Usuário</TableCell>
                <TableCell align='right'>Último uso</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {idle.map(u => (
                <TableRow key={u.id} hover>
                  <TableCell>
                    <ItemName
                      name={u.name}
                      secondary={[u.workspaceName, ROLE_LABELS[u.role] ?? u.role].filter(Boolean).join(' · ')}
                    />
                  </TableCell>
                  <TableCell align='right'>
                    <Tooltip title={fmtDateTime(u.lastActivityAt)}>
                      <Typography variant='body2' color='text.secondary' noWrap>
                        {fmtRelative(u.lastActivityAt)}
                      </Typography>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <CardContent>
          <Empty>Ninguém sem uso</Empty>
        </CardContent>
      )}
    </Card>
  )
}
