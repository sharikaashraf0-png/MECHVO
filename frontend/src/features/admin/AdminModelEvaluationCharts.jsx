
import { useEffect, useRef } from 'react'

const teal = '#0f9f8f'
const slate = '#64748b'
const purple = '#7c3aed'

const money = (value) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
}).format(value)

function groupsFor(result) {
  const tables = result.tables || []

  if (result.topic === 'forecast_evaluation') {
    const rows = tables[0]?.rows || []

    const scores = rows.map(row => ({
      label: row[0],
      value: Number(row[2]),
      color: teal,
      display: Number(row[2]).toFixed(4),
    }))

    return [
      {
        title: 'R-squared comparison',
        min: Math.min(0, ...scores.map(row => row.value)),
        max: 1,
        rows: scores,
      },
      ...rows.map(row => {
        const format = row[6] === 'INR'
          ? money
          : value => Number(value).toFixed(2) + ' bookings'

        return {
          title: row[0] + ' errors (' + row[6] + ')',
          min: 0,
          max: Math.max(1, row[3], row[4], row[5]),
          rows: [
            {
              label: 'Model MAE',
              value: row[3],
              display: format(row[3]),
              color: teal,
            },
            {
              label: 'Baseline MAE',
              value: row[5],
              display: format(row[5]),
              color: slate,
            },
            {
              label: 'Model RMSE',
              value: row[4],
              display: format(row[4]),
              color: purple,
            },
          ],
        }
      }),
    ]
  }

  return [
    {
      title: 'Historical test performance',
      min: 0,
      max: 100,
      rows: (tables[0]?.rows || []).flatMap(row => [
        {
          label: row[0] + ' - model',
          value: row[1],
          display: String(row[1]),
          color: teal,
        },
        {
          label: row[0] + ' - baseline',
          value: row[2],
          display: String(row[2]),
          color: slate,
        },
      ]),
    },
    {
      title: 'Validation balanced accuracy (%)',
      min: 0,
      max: 100,
      rows: (tables[1]?.rows || []).map(row => ({
        label: row[0],
        value: row[2],
        display: row[2] + '%',
        color: teal,
      })),
    },
  ]
}

function drawCharts(canvas, result) {
  const groups = groupsFor(result)

  const maintenance = result.topic === 'model_evaluation'
  const matrix = maintenance ? result.tables?.[2]?.rows : null

  const width = 1000
  const height = 120
    + groups.reduce((a, g) => a + 90 + g.rows.length * 36, 0)
    + (matrix ? 265 : 0)
    + 50

  canvas.width = width * 2
  canvas.height = height * 2

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.scale(2, 2)

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 27px Arial'
  ctx.fillText(result.title, 30, 45)

  ctx.fillStyle = '#64748b'
  ctx.font = '17px Arial'
  ctx.fillText('MECHVO | Stored synthetic test metrics', 30, 75)

  let y = 115

  for (const group of groups) {
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(20, y - 20, 960, 85 + group.rows.length * 36)

    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 21px Arial'
    ctx.fillText(group.title, 35, y + 10)

    const trackX = 365
    const trackWidth = 400

    const position = value => trackX + (
      (value - group.min) / (group.max - group.min)
    ) * trackWidth

    const zero = position(0)

    y += 43

    for (const row of group.rows) {
      ctx.fillStyle = '#334155'
      ctx.font = '17px Arial'
      ctx.fillText(row.label, 35, y + 5, 310)

      ctx.fillStyle = '#e2e8f0'
      ctx.fillRect(trackX, y - 9, trackWidth, 15)

      const end = position(row.value)

      ctx.fillStyle = row.color
      ctx.fillRect(
        Math.min(zero, end),
        y - 9,
        Math.abs(end - zero),
        15
      )

      ctx.fillStyle = '#0f172a'
      ctx.textAlign = 'right'
      ctx.font = 'bold 17px Arial'
      ctx.fillText(row.display, 958, y + 5, 180)
      ctx.textAlign = 'left'

      y += 36
    }

    ctx.fillStyle = '#64748b'
    ctx.font = '14px Arial'
    ctx.fillText(
      'Scale: ' + group.min.toFixed(2)
      + ' to ' + group.max.toFixed(2),
      365,
      y + 3
    )

    y += 47
  }

  if (matrix) {
    const cells = [
      ['True negative', matrix[0]?.[1], '#dcfce7', '#166534'],
      ['False positive', matrix[0]?.[2], '#fee2e2', '#991b1b'],
      ['False negative', matrix[1]?.[1], '#fee2e2', '#991b1b'],
      ['True positive', matrix[1]?.[2], '#dcfce7', '#166534'],
    ]

    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 22px Arial'
    ctx.fillText('Confusion matrix', 35, y + 15)

    cells.forEach(([label, count, bg, fg], index) => {
      const x = 35 + (index % 2) * 470
      const top = y + 35 + Math.floor(index / 2) * 95

      ctx.fillStyle = bg
      ctx.fillRect(x, top, 450, 83)

      ctx.fillStyle = fg
      ctx.font = '17px Arial'
      ctx.fillText(label, x + 15, top + 24)

      ctx.font = 'bold 28px Arial'
      ctx.fillText(String(count), x + 15, top + 60)
    })

    y += 245
  }

  ctx.fillStyle = '#64748b'
  ctx.font = '15px Arial'
  ctx.fillText(
    'Experimental evaluation. Real-world accuracy is not established.',
    30,
    height - 25
  )
}

export default function AdminModelEvaluationCharts({ result }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (canvasRef.current) {
      drawCharts(canvasRef.current, result)
    }
  }, [result])

  function downloadChart() {
    canvasRef.current?.toBlob(blob => {
      if (!blob) return

      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = 'mechvo-' + result.topic + '.png'

      document.body.appendChild(link)
      link.click()
      link.remove()

      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, 'image/png')
  }

  return (
    <section style={{
      border: '1px solid #cbd5e1',
      borderRadius: 12,
      margin: '16px 0',
      padding: 12,
    }}>

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 12,
      }}>
        <strong>ML evaluation charts</strong>
        <button type="button" onClick={downloadChart}>
          Download PNG
        </button>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Model evaluation charts. Numerical results are provided in the following tables."
          style={{
            display: 'block',
            width: '100%',
            minWidth: 600,
            height: 'auto',
          }}
        />
      </div>

    </section>
  )
}
