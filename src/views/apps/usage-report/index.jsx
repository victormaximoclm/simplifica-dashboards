'use client'

import { useEffect, useState } from 'react'

import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CircularProgress from '@mui/material/CircularProgress'
import FormControl from '@mui/material/FormControl'
import FormControlLabel from '@mui/material/FormControlLabel'
import Grid from '@mui/material/Grid'
import IconButton from '@mui/material/IconButton'
import InputLabel from '@mui/material/InputLabel'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

import CustomAvatar from '@core/components/mui/Avatar'

import { ActiveUsersChart, ActivityByDayChart, UsageHeatmap } from './charts'
import { deltaPercent, fmt, fmtPercent } from './format'
import { FrequencyCard, IdleUsersCard, RankingCard, UsersTable, WorkspaceTable } from './tables'

const PRESETS = [
  { value: '7', label: 'Últimos 7 dias' },
  { value: '30', label: 'Últimos 30 dias' },
  { value: '90', label: 'Últimos 90 dias' },
  { value: 'month', label: 'Este mês' },
  { value: 'custom', label: 'Personalizado' }
]

// Datas no fuso de São Paulo (UTC-3), o mesmo do servidor
const todaySp = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)

const addDays = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)

const rangeOf = preset => {
  const to = todaySp()

  if (preset === 'month') return { from: `${to.slice(0, 8)}01`, to }

  return { from: addDays(to, -(Number(preset) - 1)), to }
}

function KpiTile({ icon, color, label, value, previous, detail }) {
  const delta = previous === undefined ? null : deltaPercent(value, previous)

  return (
    <Card className='bs-full'>
      <CardContent className='flex flex-col gap-2'>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <CustomAvatar skin='light' color={color} variant='rounded' size={38}>
            <i className={`${icon} text-[22px]`} />
          </CustomAvatar>
          {delta !== null && (
            <Tooltip title={`Período anterior: ${fmt(previous)}`}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  color: delta >= 0 ? 'success.main' : 'error.main'
                }}
              >
                <i className={delta >= 0 ? 'tabler-trending-up text-lg' : 'tabler-trending-down text-lg'} />
                <Typography variant='body2' fontWeight={600} color='inherit'>
                  {delta >= 0 ? '+' : ''}
                  {fmtPercent(delta)}
                </Typography>
              </Box>
            </Tooltip>
          )}
        </Box>
        <Typography variant='h4'>{fmt(value)}</Typography>
        <Typography variant='body2' fontWeight={500}>
          {label}
        </Typography>
        {detail && (
          <Typography variant='caption' color='text.secondary'>
            {detail}
          </Typography>
        )}
      </CardContent>
    </Card>
  )
}

const usedOf = ({ used, total }) => `${fmt(used)} de ${fmt(total)} usados no período`

export default function UsageReportView() {
  const [preset, setPreset] = useState('30')
  const [range, setRange] = useState(() => rangeOf('30'))
  // Workspaces escolhidos no filtro (vazio = todos)
  const [workspaceIds, setWorkspaceIds] = useState([])
  const [includeAdmins, setIncludeAdmins] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  // Resultado da última requisição concluída; "carregando" = a chave atual ainda não chegou
  const [result, setResult] = useState({ key: null, report: null, error: '' })

  const params = new URLSearchParams({ from: range.from, to: range.to })

  if (workspaceIds.length) params.set('workspaceIds', workspaceIds.join(','))
  if (includeAdmins) params.set('includeAdmins', '1')
  const query = params.toString()
  const requestKey = `${query}#${reloadKey}`
  const loading = result.key !== requestKey
  const report = result.report
  // Lista completa (sem privados) vem com o relatório e não muda com o filtro
  const workspaceOptions = report?.workspaceOptions ?? []
  const error = loading ? '' : result.error

  useEffect(() => {
    if (!range.from || !range.to) return
    const controller = new AbortController()

    fetch(`/api/apps/usage-report?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async res => {
        const data = await res.json().catch(() => ({}))

        if (!res.ok) throw new Error(data.message || 'Não foi possível carregar o relatório')
        setResult({ key: requestKey, report: data, error: '' })
      })
      .catch(err => {
        if (err.name !== 'AbortError') setResult(prev => ({ ...prev, key: requestKey, error: err.message }))
      })

    return () => controller.abort()
  }, [query, requestKey, range.from, range.to])

  const changePreset = value => {
    setPreset(value)
    if (value !== 'custom') setRange(rangeOf(value))
  }

  const s = report?.summary
  const c = s?.counts
  const b = s?.countsBefore

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <Card>
          <CardContent className='flex flex-wrap items-center gap-4'>
            <Box sx={{ flex: '1 1 240px' }}>
              <Typography variant='h5'>Relatório de Uso</Typography>
              <Typography variant='body2' color='text.secondary'>
                Como cada organização usa dashboards, formulários e documentos (SubAdmin e SuperAdmin)
              </Typography>
              {report && (
                <Typography variant='caption' color='text.secondary' component='div' sx={{ mt: 1 }}>
                  {report.period.from.split('-').reverse().join('/')} a{' '}
                  {report.period.to.split('-').reverse().join('/')} ({report.period.days} dias), comparado com os{' '}
                  {report.period.days} dias anteriores. Visualizações contam uma vez por pessoa e item a cada 15
                  minutos.
                </Typography>
              )}
            </Box>
            <FormControl size='small' sx={{ minWidth: 170 }}>
              <InputLabel>Período</InputLabel>
              <Select label='Período' value={preset} onChange={e => changePreset(e.target.value)}>
                {PRESETS.map(p => (
                  <MenuItem key={p.value} value={p.value}>
                    {p.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {preset === 'custom' && (
              <>
                <TextField
                  size='small'
                  type='date'
                  label='De'
                  value={range.from}
                  onChange={e => setRange(r => ({ ...r, from: e.target.value }))}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  size='small'
                  type='date'
                  label='Até'
                  value={range.to}
                  onChange={e => setRange(r => ({ ...r, to: e.target.value }))}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </>
            )}
            <Autocomplete
              multiple
              size='small'
              disableCloseOnSelect
              limitTags={2}
              sx={{ minWidth: 260, maxWidth: 420, flex: '1 1 260px' }}
              options={workspaceOptions}
              value={workspaceOptions.filter(w => workspaceIds.includes(w.id))}
              onChange={(_, selected) => setWorkspaceIds(selected.map(w => w.id))}
              getOptionLabel={w => w.name}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              noOptionsText='Nenhum workspace'
              renderOption={({ key, ...props }, w, { selected }) => (
                <li key={key} {...props}>
                  <Checkbox size='small' checked={selected} sx={{ mr: 1, p: 0.5 }} />
                  {w.name}
                </li>
              )}
              renderValue={(selected, getItemProps) =>
                selected.map((w, index) => {
                  const { key, ...itemProps } = getItemProps({ index })

                  return <Chip key={key} size='small' label={w.name} {...itemProps} />
                })
              }
              renderInput={inputProps => (
                <TextField
                  {...inputProps}
                  label='Workspaces'
                  placeholder={workspaceIds.length ? '' : 'Todos os workspaces'}
                />
              )}
            />
            <Tooltip title='Super Admin e Sub Admin ficam fora por padrão, para não dominarem os rankings'>
              <FormControlLabel
                control={<Switch checked={includeAdmins} onChange={e => setIncludeAdmins(e.target.checked)} />}
                label='Incluir administradores'
              />
            </Tooltip>
            <Tooltip title='Atualizar'>
              <span>
                <IconButton onClick={() => setReloadKey(k => k + 1)} disabled={loading}>
                  {loading ? <CircularProgress size={20} /> : <i className='tabler-refresh' />}
                </IconButton>
              </span>
            </Tooltip>
          </CardContent>
        </Card>
      </Grid>

      {error && (
        <Grid size={{ xs: 12 }}>
          <Alert severity='error'>{error}</Alert>
        </Grid>
      )}

      {!report && loading && (
        <Grid size={{ xs: 12 }} className='flex justify-center p-10'>
          <CircularProgress />
        </Grid>
      )}

      {report && (
        <>
          {[
            {
              icon: 'tabler-users',
              color: 'primary',
              label: 'Usuários ativos',
              value: s.activeUsers,
              previous: s.activeUsersBefore,
              detail: `${fmtPercent(s.totalUsers ? (s.activeUsers / s.totalUsers) * 100 : 0)} de ${fmt(s.totalUsers)} usuários`
            },
            {
              icon: 'tabler-chart-pie',
              color: 'info',
              label: 'Visualizações de dashboards',
              value: c.dashboardView,
              previous: b.dashboardView,
              detail: usedOf(s.content.dashboards)
            },
            {
              icon: 'tabler-forms',
              color: 'warning',
              label: 'Formulários enviados',
              value: c.formSubmit,
              previous: b.formSubmit,
              detail: `${fmt(c.formView)} aberturas · ${fmt(c.formError)} erros`
            },
            {
              icon: 'tabler-file-search',
              color: 'success',
              label: 'Documentos visualizados',
              value: c.fileView,
              previous: b.fileView,
              detail: usedOf(s.content.files)
            },
            {
              icon: 'tabler-download',
              color: 'secondary',
              label: 'Downloads',
              value: c.fileDownload,
              previous: b.fileDownload
            },
            {
              icon: 'tabler-file-upload',
              color: 'error',
              label: 'Documentos criados',
              value: c.fileCreate,
              previous: b.fileCreate,
              detail: 'Uploads, documentos HTML e sites'
            }
          ].map(kpi => (
            <Grid key={kpi.label} size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
              <KpiTile {...kpi} />
            </Grid>
          ))}

          <Grid size={{ xs: 12, lg: 6 }}>
            <ActiveUsersChart series={report.series} />
          </Grid>
          <Grid size={{ xs: 12, lg: 6 }}>
            <ActivityByDayChart series={report.series} />
          </Grid>

          <Grid size={{ xs: 12 }}>
            <WorkspaceTable
              workspaces={report.workspaces}
              onSelect={report.workspaces.length > 1 ? id => setWorkspaceIds([id]) : null}
            />
          </Grid>

          <Grid size={{ xs: 12, lg: 6 }}>
            <RankingCard
              title='Dashboards mais vistos'
              subheader={usedOf(s.content.dashboards)}
              rows={report.top.dashboards}
              metricLabel='Visualizações'
              metric={r => r.total}
              extraColumns={[{ label: 'Pessoas', value: r => fmt(r.users) }]}
            />
          </Grid>
          <Grid size={{ xs: 12, lg: 6 }}>
            <RankingCard
              title='Formulários mais usados'
              subheader='Envios que chegaram ao n8n e aberturas; conversão sem os envios por link público'
              rows={report.top.forms}
              metricLabel='Envios'
              metric={r => r.submits}
              extraColumns={[
                { label: 'Aberturas', value: r => fmt(r.views) },
                {
                  label: 'Conversão',
                  // Envio por link público não tem abertura registrada: fica fora da conversão
                  value: r =>
                    r.views ? fmtPercent(Math.min(100, ((r.submits - r.publicSubmits) / r.views) * 100)) : '—'
                }
              ]}
              secondary={r =>
                [
                  r.workspaceName,
                  r.publicSubmits ? `${fmt(r.publicSubmits)} por link público` : null,
                  r.errors ? `${fmt(r.errors)} erro(s) de envio` : null
                ]
                  .filter(Boolean)
                  .join(' · ')
              }
            />
          </Grid>
          <Grid size={{ xs: 12, lg: 6 }}>
            <RankingCard
              title='Documentos mais vistos'
              subheader={usedOf(s.content.files)}
              rows={report.top.filesViewed}
              metricLabel='Visualizações'
              metric={r => r.total}
              extraColumns={[{ label: 'Pessoas', value: r => fmt(r.users) }]}
            />
          </Grid>
          <Grid size={{ xs: 12, lg: 6 }}>
            <RankingCard
              title='Documentos mais baixados'
              subheader='Cada download conta'
              rows={report.top.filesDownloaded}
              metricLabel='Downloads'
              metric={r => r.total}
              extraColumns={[{ label: 'Pessoas', value: r => fmt(r.users) }]}
            />
          </Grid>

          <Grid size={{ xs: 12 }}>
            <UsersTable
              ranking={report.users.ranking}
              total={report.users.rankingTotal}
              periodDays={report.period.days}
            />
          </Grid>

          <Grid size={{ xs: 12, md: 6, lg: 4 }}>
            <FrequencyCard
              frequency={report.users.frequency}
              idleTotal={report.users.idleTotal}
              totalUsers={report.users.rankingTotal + report.users.idleTotal}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 6, lg: 4 }}>
            <IdleUsersCard idle={report.users.idle} total={report.users.idleTotal} />
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <RankingCard
              title='Quem mais cria documentos'
              subheader='Uploads, documentos HTML e sites'
              rows={report.top.creators}
              metricLabel='Criados'
              metric={r => r.total}
            />
          </Grid>

          <Grid size={{ xs: 12 }}>
            <UsageHeatmap heatmap={report.heatmap} />
          </Grid>
        </>
      )}
    </Grid>
  )
}
