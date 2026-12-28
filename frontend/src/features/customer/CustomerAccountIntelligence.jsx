
const topics = [
  ['summary', 'My rental overview'],
  ['bookings', 'My bookings'],
  ['payments', 'My outstanding balance'],
  ['analytics', 'My rental expense charts'],
  ['quotations', 'My quotations'],
  ['contracts', 'My contract status'],
  ['delivery', 'Track delivery and return'],
  ['priority', 'My upcoming reminders'],
  ['overlaps', 'Review overlapping rentals'],
  ['history', 'My equipment recommendations'],
  ['support', 'My support requests'],
  ['notifications', 'My unread notifications'],
]

const money = value => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
}).format(Number(value))

function format(value, unit) {
  if (value == null) return 'Not recorded'
  return unit === 'INR' && typeof value === 'number'
    ? money(value)
    : String(value)
}

function exportAccountData(data) {
  const rows = [[data.title]]

  for (const card of data.cards || []) {
    rows.push([card.label, card.value, card.unit])
  }

  for (const table of data.tables || []) {
    rows.push([], table.columns, ...table.rows)
  }

  rows.push([], ['Notes'])

  for (const note of data.notes || []) rows.push([note])

  const quote = value => {
    let text = String(value ?? '')

    if (typeof value === 'string' && /^[ ]*[=+@-]/.test(text)) {
      text = "'" + text
    }

    return '"' + text.replaceAll('"', '""') + '"'
  }

  const csv = rows.map(row => row.map(quote).join(',')).join('\n')

  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' })
  )

  const link = document.createElement('a')

  link.href = url
  link.download = 'mechvo-my-rental-report.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()

  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function CustomerAccountMenu({ disabled, onSelect }) {
  return (
    <details style={{
      margin: 8,
      padding: 10,
      borderRadius: 10,
      border: '1px solid #cbd5e1',
    }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
        My Rental Intelligence
      </summary>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: 6,
        marginTop: 8,
      }}>
        {topics.map(([topic, label]) => (
          <button
            key={topic}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(topic, label)}
          >
            {label}
          </button>
        ))}
      </div>
    </details>
  )
}

export function CustomerAccountResult({ data }) {
  const chart = data.chart || []

  const max = Math.max(
    1,
    ...chart.map(item => Number(item.value) || 0)
  )

  function speak() {
    if (!('speechSynthesis' in window)) return

    const sentence = [
      data.title,
      ...(data.cards || []).map(card =>
        card.label + ': ' + format(card.value, card.unit)
      ),
    ].join('. ')

    window.speechSynthesis.cancel()

    const speech = new SpeechSynthesisUtterance(sentence)
    speech.lang = 'en-IN'

    window.speechSynthesis.speak(speech)
  }

  return (
    <section style={{
      display: 'grid',
      gap: 12,
      marginTop: 12,
    }}>

      <strong>{data.title}</strong>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))',
        gap: 8,
      }}>
        {data.cards?.map((card, index) => (
          <div key={index} style={{
            border: '1px solid #cbd5e1',
            borderRadius: 8,
            padding: 10,
          }}>
            <small>{card.label}</small>
            <div>
              <b>{format(card.value, card.unit)}</b>
            </div>
          </div>
        ))}
      </div>

      {chart.length > 0 && (
        <div>
          <strong>{data.chart_label}</strong>

          {chart.map(item => (
            <div key={item.label} style={{ marginTop: 10 }}>
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 6,
              }}>
                <small>{item.label}</small>
                <b>{format(item.value, data.chart_unit)}</b>
              </div>

              <div style={{
                background: '#e2e8f0',
                height: 9,
                borderRadius: 5,
              }}>
                <div style={{
                  width: Math.max(
                    0, Math.min(100, item.value / max * 100)
                  ) + '%',
                  height: '100%',
                  background: '#0f766e',
                  borderRadius: 5,
                }} />
              </div>
            </div>
          ))}

        </div>
      )}

      {data.tables?.map((table, index) => (
        <div key={index} style={{ overflowX: 'auto' }}>

          {!table.rows.length
            ? <p>No matching records in your account.</p>
            : (
              <table style={{
                borderCollapse: 'collapse',
                width: '100%',
                fontSize: 12,
              }}>
                <thead>
                  <tr>
                    {table.columns.map((column, i) => (
                      <th key={i} style={{ padding: 7 }}>
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {table.rows.map((row, j) => (
                    <tr key={j}>
                      {row.map((value, k) => (
                        <td key={k} style={{
                          padding: 7,
                          borderBottom: '1px solid #e2e8f0',
                        }}>
                          {format(
                            value,
                            table.columns[k].includes('INR') ? 'INR' : ''
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

          <small>{table.rows.length} rows shown</small>
        </div>
      ))}

      {data.notes?.length > 0 && (
        <details>
          <summary>Sources and limitations</summary>
          <ul>
            {data.notes.map((note, i) => <li key={i}>{note}</li>)}
          </ul>
        </details>
      )}

      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
      }}>

        {data.links?.map(link => (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        ))}

        <button type="button" onClick={() => exportAccountData(data)}>
          Export CSV
        </button>

        <button
          type="button"
          disabled={!('speechSynthesis' in window)}
          onClick={speak}
        >
          Read aloud
        </button>

      </div>
    </section>
  )
}
