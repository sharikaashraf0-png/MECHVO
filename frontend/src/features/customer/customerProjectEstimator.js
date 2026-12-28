
export const estimateModes = {
  area: {
    label: 'Land area calculator',
    fields: [
      ['length', 'Length (metres)'],
      ['width', 'Width (metres)'],
    ],
  },
  duration: {
    label: 'Equipment and duration estimate',
    fields: [
      ['area', 'Total work area (m2)'],
      ['productivity', 'Assumed output per machine per hour (m2)'],
      ['hours', 'Working hours per day'],
      ['days', 'Target completion days'],
      ['rate', 'Daily rental rate per machine (INR)'],
    ],
  },
  comparison: {
    label: 'Rent vs purchase',
    fields: [
      ['days', 'Expected rental days'],
      ['rate', 'Daily rental rate (INR)'],
      ['purchase', 'Purchase price (INR)'],
      ['ownership', 'Estimated additional ownership costs (INR)'],
    ],
  },
  delay: {
    label: 'Project delay cost',
    fields: [
      ['days', 'Additional rental days'],
      ['rate', 'Daily equipment rental cost (INR)'],
      ['labour', 'Daily labour cost (INR)'],
      ['other', 'Other daily costs (INR)'],
    ],
  },
}

const money = value => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
}).format(value)

const decimal = value => new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 3,
}).format(value)

export function calculateProjectEstimate(mode, values) {
  const config = estimateModes[mode]

  if (!config) throw new Error('Select an estimate type.')

  const numbers = {}

  for (const [name, label] of config.fields) {
    const raw = values[name]
    const n = Number(raw)

    if (
      raw == null ||
      String(raw).trim() === '' ||
      !Number.isFinite(n) ||
      n < 0 ||
      n > 1e10
    ) {
      throw new Error(`Enter a valid value for ${label}.`)
    }

    numbers[name] = n
  }

  const n = numbers

  if (mode === 'area') {
    if (n.length <= 0 || n.width <= 0) {
      throw new Error('Enter positive land dimensions.')
    }

    const area = n.length * n.width

    return [
      ['Square metres', decimal(area)],
      ['Square feet', decimal(area * 10.7639104167)],
      ['Cents', decimal(area / 40.468564224)],
      ['Acres', decimal(area / 4046.8564224)],
    ]
  }

  if (mode === 'duration') {
    if (
      n.area <= 0 ||
      n.productivity <= 0 ||
      n.hours <= 0 ||
      n.hours > 24 ||
      n.days < 1 ||
      !Number.isInteger(n.days)
    ) {
      throw new Error('Check area, productivity, hours and whole rental days.')
    }

    const machineHours = n.area / n.productivity

    const machines = Math.max(
      1,
      Math.ceil(machineHours / (n.hours * n.days))
    )

    const rentalCost = machines * n.days * n.rate

    return [
      ['Estimated machine-hours', decimal(machineHours)],
      ['Machines for target duration', decimal(machines)],
      ['Estimated days using one machine',
        decimal(Math.ceil(machineHours / n.hours))],
      ['Target rental days', decimal(n.days)],
      ['Rental-only estimate', money(rentalCost)],
    ]
  }

  if (mode === 'comparison') {
    if (n.days < 1 || !Number.isInteger(n.days)) {
      throw new Error('Enter a positive whole number of rental days.')
    }

    const rental = n.days * n.rate
    const purchase = n.purchase + n.ownership

    return [
      ['Estimated rental cost', money(rental)],
      ['Estimated ownership cost', money(purchase)],
      ['Lower-cost scenario',
        rental === purchase
          ? 'Equal estimated cost'
          : rental < purchase ? 'Rent' : 'Purchase'],
      ['Estimated difference', money(Math.abs(purchase - rental))],
      ['Simple break-even rental days',
        n.rate > 0
          ? decimal(Math.ceil(purchase / n.rate))
          : 'Not applicable'],
    ]
  }

  if (!Number.isInteger(n.days)) {
    throw new Error('Enter a whole number of additional days.')
  }

  return [
    ['Additional equipment rent', money(n.days * n.rate)],
    ['Additional labour cost', money(n.days * n.labour)],
    ['Other additional costs', money(n.days * n.other)],
    ['Total estimated delay cost',
      money(n.days * (n.rate + n.labour + n.other))],
  ]
}
