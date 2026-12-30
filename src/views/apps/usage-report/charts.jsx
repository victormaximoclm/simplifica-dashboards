'use client'

import { useState } from 'react'

import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import CardHeader from '@mui/material/CardHeader'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useColorScheme } from '@mui/material/styles'

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis
} from '@/libs/Recharts'

import { fmt, fmtDay, fmtDayLong } from './format'

// Paleta categórica validada (skill dataviz, slots 1 a 3), com passos próprios para o modo escuro
const CATEGORY_COLORS = {
  light: { dashboards: '#257de0', forms: '#f47230', documents: '#00b894' },
  dark: { dashboards: '#338ced', forms: '#e76624', documents: '#00a888' }
}

export const CATEGORIES = [
  { key: 'dashboards', label: 'Dashboards' },
  { key: 'forms', label: 'Formulários' },
  { key: 'documents', label: 'Documentos' }
]

const useIsDark = () => {
  const { mode, systemMode } = useColorScheme()

  return (mode === 'system' ? systemMode : mode) === 'dark'
}

const axisProps = {
  tick: { fill: 'var(--mui-palette-text-secondary)', fontSize: 12 },
  axisLine: false,
  tickLine: false
}

/** Cartão com alternância Gráfico/Tabela (a tabela é a leitura acessível do mesmo dado) */
function ChartCard({ title, subheader, legend, chart, table }) {
  const [view, setView] = useState('chart')

  return (
    <Card className='bs-full'>
      <CardHeader
        title={title}
        subheader={subheader}
        action={
          <ToggleButtonGroup size='small' exclusive value={view} onChange={(_, v) => v && setView(v)}>
            <ToggleButton value='chart' aria-label='Ver gráfico'>
              <i className='tabler-chart-bar text-lg' />
            </ToggleButton>
            <ToggleButton value='table' aria-label='Ver tabela'>
              <i className='tabler-table text-lg' />
            </ToggleButton>
          </ToggleButtonGroup>
        }
      />
      <CardContent>
        {view === 'chart' ? (
          <>
            {legend}
            <Box sx={{ height: 260 }}>{chart}</Box>
          </>
        ) : (
          <TableContainer sx={{ maxHeight: 300 }}>{table}</TableContainer>
        )}
      </CardContent>
    </Card>
  )
}

function TooltipBox({ title, rows }) {
  return (
    <Box
      sx={{
        bgcolor: 'background.paper',
        border: '1px solid var(--mui-palette-divider)',
        borderRadius: 1,
        boxShadow: 3,
        px: 1.5,
        py: 1
      }}
    >
      <Typography variant='caption' color='text.secondary'>
        {title}
      </Typography>
      {rows.map(row => (
        <Box key={row.label} sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 160 }}>
          {row.color && <Box sx={{ width: 10, height: 10, borderRadius: '2px', bgcolor: row.color }} />}
          <Typography variant='body2' sx={{ flex: 1 }}>
            {row.label}
          </Typography>
          <Typography variant='body2' fontWeight={600}>
            {fmt(row.value)}
          </Typography>
        </Box>
      ))}
    </Box>
  )
}

export function ActiveUsersChart({ series }) {
  const color = 'var(--mui-palette-primary-main)'
  const peak = series.reduce((max, d) => Math.max(max, d.activeUsers), 0)

  return (
    <ChartCard
      title='Usuários ativos por dia'
      subheader={`Pico de ${fmt(peak)} usuário(s) num dia`}
      chart={
        <ResponsiveContainer width='100%' height='100%'>
          <AreaChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id='usage-active-fill' x1='0' y1='0' x2='0' y2='1'>
                <stop offset='0%' stopColor={color} stopOpacity={0.25} />
                <stop offset='100%' stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke='var(--mui-palette-divider)' />
            <XAxis dataKey='day' tickFormatter={fmtDay} minTickGap={24} {...axisProps} />
            <YAxis allowDecimals={false} {...axisProps} />
            <ChartTooltip
              cursor={{ stroke: 'var(--mui-palette-text-disabled)' }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={fmtDayLong(payload[0].payload.day)}
                    rows={[{ label: 'Usuários ativos', value: payload[0].payload.activeUsers, color }]}
                  />
                ) : null
              }
            />
            <Area
              type='monotone'
              dataKey='activeUsers'
              stroke={color}
              strokeWidth={2}
              fill='url(#usage-active-fill)'
              activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--mui-palette-background-paper)' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      }
      table={
        <Table size='small'>
          <TableHead>
            <TableRow>
              <TableCell>Dia</TableCell>
              <TableCell align='right'>Usuários ativos</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {series.map(d => (
              <TableRow key={d.day}>
                <TableCell>{fmtDayLong(d.day)}</TableCell>
                <TableCell align='right'>{fmt(d.activeUsers)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      }
    />
  )
}

export function ActivityByDayChart({ series }) {
  const isDark = useIsDark()
  const colors = CATEGORY_COLORS[isDark ? 'dark' : 'light']
  const lastKey = CATEGORIES[CATEGORIES.length - 1].key

  return (
    <ChartCard
      title='Atividade por dia'
      subheader='Visualizações, aberturas, envios e downloads'
      legend={
        <Box sx={{ display: 'flex', gap: 3, mb: 2, flexWrap: 'wrap' }}>
          {CATEGORIES.map(c => (
            <Box key={c.key} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box sx={{ width: 10, height: 10, borderRadius: '2px', bgcolor: colors[c.key] }} />
              <Typography variant='body2' color='text.secondary'>
                {c.label}
              </Typography>
            </Box>
          ))}
        </Box>
      }
      chart={
        <ResponsiveContainer width='100%' height='100%'>
          <BarChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap='20%'>
            <CartesianGrid vertical={false} stroke='var(--mui-palette-divider)' />
            <XAxis dataKey='day' tickFormatter={fmtDay} minTickGap={24} {...axisProps} />
            <YAxis allowDecimals={false} {...axisProps} />
            <ChartTooltip
              cursor={{ fill: 'var(--mui-palette-action-hover)' }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={fmtDayLong(payload[0].payload.day)}
                    rows={CATEGORIES.map(c => ({
                      label: c.label,
                      value: payload[0].payload[c.key],
                      color: colors[c.key]
                    }))}
                  />
                ) : null
              }
            />
            {CATEGORIES.map(c => (
              <Bar
                key={c.key}
                dataKey={c.key}
                stackId='activity'
                fill={colors[c.key]}
                stroke='var(--mui-palette-background-paper)'
                strokeWidth={1}
                maxBarSize={28}
                radius={c.key === lastKey ? [4, 4, 0, 0] : 0}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      }
      table={
        <Table size='small'>
          <TableHead>
            <TableRow>
              <TableCell>Dia</TableCell>
              {CATEGORIES.map(c => (
                <TableCell key={c.key} align='right'>
                  {c.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {series.map(d => (
              <TableRow key={d.day}>
                <TableCell>{fmtDayLong(d.day)}</TableCell>
                {CATEGORIES.map(c => (
                  <TableCell key={c.key} align='right'>
                    {fmt(d[c.key])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      }
    />
  )
}

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const WEEKDAY_NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

/** Mapa de calor dia da semana x hora (sequencial: uma cor, do claro ao escuro) */
export function UsageHeatmap({ heatmap }) {
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0))

  heatmap.forEach(({ weekday, hour, count }) => {
    grid[weekday - 1][hour] = count
  })

  const max = Math.max(1, ...heatmap.map(h => h.count))
  const busiest = heatmap.reduce((best, h) => (h.count > (best?.count ?? 0) ? h : best), null)

  return (
    <Card className='bs-full'>
      <CardHeader
        title='Horários de uso'
        subheader={
          busiest
            ? `Pico: ${WEEKDAY_NAMES[busiest.weekday - 1]} às ${busiest.hour}h (horário de Brasília)`
            : 'Sem atividade no período'
        }
      />
      <CardContent>
        <Box sx={{ overflowX: 'auto' }}>
          <Box
            role='table'
            aria-label='Ações por dia da semana e hora'
            sx={{
              display: 'grid',
              gridTemplateColumns: '36px repeat(24, minmax(14px, 1fr))',
              gap: '2px',
              minWidth: 420
            }}
          >
            {grid.map((hours, dayIndex) => (
              <Box key={WEEKDAYS[dayIndex]} role='row' sx={{ display: 'contents' }}>
                <Typography role='rowheader' variant='caption' color='text.secondary' sx={{ lineHeight: '18px' }}>
                  {WEEKDAYS[dayIndex]}
                </Typography>
                {hours.map((count, hour) => (
                  <Tooltip
                    key={hour}
                    title={`${WEEKDAY_NAMES[dayIndex]}, ${hour}h–${hour + 1}h: ${fmt(count)} ação(ões)`}
                    disableInteractive
                  >
                    <Box
                      role='cell'
                      aria-label={`${WEEKDAY_NAMES[dayIndex]} ${hour}h: ${count}`}
                      sx={{
                        height: 18,
                        borderRadius: '3px',
                        bgcolor: count
                          ? `color-mix(in srgb, var(--mui-palette-primary-main) ${Math.round(15 + (count / max) * 85)}%, transparent)`
                          : 'var(--mui-palette-action-hover)'
                      }}
                    />
                  </Tooltip>
                ))}
              </Box>
            ))}
            <Box />
            {Array.from({ length: 24 }, (_, hour) => (
              <Typography key={hour} variant='caption' color='text.disabled' sx={{ textAlign: 'center', fontSize: 10 }}>
                {hour % 3 === 0 ? hour : ''}
              </Typography>
            ))}
          </Box>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 2, justifyContent: 'flex-end' }}>
          <Typography variant='caption' color='text.secondary'>
            Menos
          </Typography>
          {[15, 40, 65, 100].map(pct => (
            <Box
              key={pct}
              sx={{
                width: 14,
                height: 14,
                borderRadius: '3px',
                bgcolor: `color-mix(in srgb, var(--mui-palette-primary-main) ${pct}%, transparent)`
              }}
            />
          ))}
          <Typography variant='caption' color='text.secondary'>
            Mais
          </Typography>
        </Box>
      </CardContent>
    </Card>
  )
}
