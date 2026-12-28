import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import React, { act } from 'react'
import { transformWithOxc } from 'vite'

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

class FakeNode {
  constructor(nodeType, nodeName) {
    this.nodeType = nodeType
    this.nodeName = nodeName
    this.childNodes = []
    this.parentNode = null
    this.ownerDocument = null
    this.listeners = new Map()
  }

  get firstChild() {
    return this.childNodes[0] || null
  }

  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null
  }

  get nextSibling() {
    if (!this.parentNode) return null
    const index = this.parentNode.childNodes.indexOf(this)
    return index >= 0 ? this.parentNode.childNodes[index + 1] || null : null
  }

  get previousSibling() {
    if (!this.parentNode) return null
    const index = this.parentNode.childNodes.indexOf(this)
    return index > 0 ? this.parentNode.childNodes[index - 1] || null : null
  }

  appendChild(child) {
    return this.insertBefore(child, null)
  }

  insertBefore(child, referenceNode) {
    if (child.nodeType === 11) {
      for (const fragmentChild of [...child.childNodes]) {
        this.insertBefore(fragmentChild, referenceNode)
      }
      return child
    }
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    child.ownerDocument = this.ownerDocument || (this.nodeType === 9 ? this : null)
    const index = referenceNode ? this.childNodes.indexOf(referenceNode) : -1
    if (index >= 0) this.childNodes.splice(index, 0, child)
    else this.childNodes.push(child)
    return child
  }

  removeChild(child) {
    const index = this.childNodes.indexOf(child)
    if (index >= 0) {
      this.childNodes.splice(index, 1)
      child.parentNode = null
    }
    return child
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(listener)
  }

  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener)
  }

  dispatchEvent(event) {
    event.target = event.target || this
    event.stopPropagation = () => {
      event._stopped = true
    }
    event.preventDefault = () => {
      event.defaultPrevented = true
    }
    let current = this
    while (current && !event._stopped) {
      event.currentTarget = current
      for (const listener of current.listeners.get(event.type) || []) {
        listener.call(current, event)
      }
      current = event.bubbles ? current.parentNode : null
    }
    return !event.defaultPrevented
  }
}

class FakeText extends FakeNode {
  constructor(text) {
    super(3, '#text')
    this._text = String(text)
  }

  get nodeValue() {
    return this._text
  }

  set nodeValue(value) {
    this._text = String(value)
  }

  get textContent() {
    return this._text
  }

  set textContent(value) {
    this._text = String(value)
  }
}

class FakeElement extends FakeNode {
  constructor(tagName, namespaceURI = 'http://www.w3.org/1999/xhtml') {
    super(1, tagName.toUpperCase())
    this.tagName = tagName.toUpperCase()
    this.namespaceURI = namespaceURI
    this.attributes = new Map()
    this.style = {}
    this._value = ''
    this.disabled = false
    this.required = false
  }

  get value() {
    if (this.tagName === 'SELECT' && !this._value) {
      return this.options[0]?.value ?? ''
    }
    return this._value
  }

  get type() {
    if (this.tagName === 'TEXTAREA') return 'textarea'
    if (this.tagName === 'SELECT') return 'select-one'
    if (this.tagName === 'INPUT') return this.getAttribute('type') || 'text'
    return ''
  }

  set type(value) {
    this.setAttribute('type', value)
  }

  set value(nextValue) {
    this._value = nextValue == null ? '' : String(nextValue)
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value))
    if (name === 'value') this._value = String(value)
    if (name === 'disabled') this.disabled = value !== 'false'
    if (name === 'required') this.required = value !== 'false'
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null
  }

  removeAttribute(name) {
    this.attributes.delete(name)
    if (name === 'disabled') this.disabled = false
    if (name === 'required') this.required = false
  }

  get textContent() {
    return this.childNodes.map((child) => child.textContent ?? '').join('')
  }

  set textContent(value) {
    this.childNodes = []
    if (value !== '' && value != null) {
      this.appendChild(new FakeText(value))
    }
  }

  get options() {
    return findAll(this, (node) => node.tagName === 'OPTION')
  }
}

class FakeDocument extends FakeNode {
  constructor() {
    super(9, '#document')
    this.ownerDocument = this
    this.documentElement = new FakeElement('html')
    this.body = new FakeElement('body')
    this.documentElement.ownerDocument = this
    this.body.ownerDocument = this
    this.documentElement.appendChild(this.body)
    this.appendChild(this.documentElement)
  }

  createElement(tagName) {
    const element = new FakeElement(tagName)
    element.ownerDocument = this
    return element
  }

  createElementNS(namespaceURI, tagName) {
    const element = new FakeElement(tagName, namespaceURI)
    element.ownerDocument = this
    return element
  }

  createTextNode(text) {
    const node = new FakeText(text)
    node.ownerDocument = this
    return node
  }

  createComment(text) {
    const comment = new FakeNode(8, '#comment')
    comment.nodeValue = text
    comment.ownerDocument = this
    return comment
  }

  createDocumentFragment() {
    const fragment = new FakeNode(11, '#document-fragment')
    fragment.ownerDocument = this
    return fragment
  }
}

function findAll(root, predicate, results = []) {
  for (const child of root.childNodes) {
    if (child.nodeType === 1) {
      if (predicate(child)) results.push(child)
      findAll(child, predicate, results)
    }
  }
  return results
}

function installDomEnvironment(t) {
  const previousGlobals = {
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    document: globalThis.document,
    window: globalThis.window,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    fetch: globalThis.fetch,
  }

  const document = new FakeDocument()
  document.oninput = null
  document.onchange = null
  document.onsubmit = null
  document.onclick = null
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.document = document
  globalThis.Node = FakeNode
  globalThis.Element = FakeElement
  globalThis.HTMLElement = FakeElement
  globalThis.HTMLInputElement = FakeElement
  globalThis.HTMLSelectElement = FakeElement
  globalThis.HTMLTextAreaElement = FakeElement
  globalThis.HTMLIFrameElement = FakeElement
  globalThis.window = {
    document,
    Node: FakeNode,
    Element: FakeElement,
    HTMLElement: FakeElement,
    HTMLInputElement: FakeElement,
    HTMLSelectElement: FakeElement,
    HTMLTextAreaElement: FakeElement,
    HTMLIFrameElement: FakeElement,
    sessionStorage: { getItem: () => 'admin-token' },
    addEventListener() {},
    removeEventListener() {},
  }
  document.activeElement = null
  document.defaultView = globalThis.window

  t.after(() => {
    for (const [key, value] of Object.entries(previousGlobals)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  })

  return document
}

let AdminMaintenanceComponent
let createRoot
let sharedDocument
let restoreDomEnvironment

test.before(async () => {
  const jsxPath = resolve(frontendRoot, 'src/features/admin/AdminMaintenance.jsx')
  const jsxSource = readFileSync(jsxPath, 'utf8')
  const transformed = await transformWithOxc(jsxSource, jsxPath, {
    lang: 'jsx',
    jsx: { runtime: 'automatic' },
  })
  const transformedFiles = new Map([
    [jsxPath, transformed.code],
    [
      resolve(frontendRoot, 'src/features/admin/AdminPredictiveMaintenance.jsx'),
      'export default function PredictiveMaintenanceTestStub() { return null }',
    ],
  ])

  registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith('.css')) {
        return { format: 'module', source: 'export default {}', shortCircuit: true }
      }
      if (url.startsWith('file:')) {
        const filePath = fileURLToPath(url)
        const compiled = transformedFiles.get(filePath)
        if (compiled !== undefined) {
          return { format: 'module', source: compiled, shortCircuit: true }
        }
      }
      return nextLoad(url, context)
    },
  })

  sharedDocument = installDomEnvironment({
    after(fn) {
      restoreDomEnvironment = fn
    },
  })
  ;({ createRoot } = await import('react-dom/client'))
  const mod = await import('./AdminMaintenance.jsx')
  AdminMaintenanceComponent = mod.default
})

test.after(() => {
  restoreDomEnvironment?.()
})

function prepareTestDom(t) {
  sharedDocument.body.childNodes = []
  const previousFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = previousFetch
    sharedDocument.body.childNodes = []
  })
  return sharedDocument
}

async function loadAdminMaintenance() {
  return AdminMaintenanceComponent
}

async function flushMicrotasks() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function changeField(element, value) {
  await act(async () => {
    const valueSetter = Object.getOwnPropertyDescriptor(FakeElement.prototype, 'value')?.set
    if (valueSetter) valueSetter.call(element, value)
    else element.value = value
    if (element.tagName !== 'SELECT') {
      element.dispatchEvent({ type: 'input', bubbles: true })
    }
    element.dispatchEvent({ type: 'change', bubbles: true })
  })
}

async function clickButton(button) {
  await act(async () => {
    button.dispatchEvent({ type: 'click', bubbles: true })
  })
}

async function submitForm(form) {
  await act(async () => {
    form.dispatchEvent({ type: 'submit', bubbles: true })
  })
}

function createApiStub({ equipment = [], maintenance = [], breakdowns = [] }) {
  const state = {
    equipment: structuredClone(equipment),
    maintenance: structuredClone(maintenance),
    breakdowns: structuredClone(breakdowns),
    requests: [],
  }

  globalThis.fetch = async (url, options = {}) => {
    const method = options.method || 'GET'
    const body = options.body ? JSON.parse(options.body) : null
    state.requests.push({ url, method, body })

    if (url === '/api/equipment' && method === 'GET') {
      return { ok: true, json: async () => structuredClone(state.equipment) }
    }
    if (url === '/api/admin/maintenance' && method === 'GET') {
      return { ok: true, json: async () => structuredClone(state.maintenance) }
    }
    if (url === '/api/admin/maintenance/breakdown-reports' && method === 'GET') {
      return { ok: true, json: async () => structuredClone(state.breakdowns) }
    }
    if (url === '/api/admin/maintenance/breakdown-reports' && method === 'POST') {
      const equipmentRow = state.equipment.find((item) => item.id === body.equipment_id)
      const created = {
        id: state.breakdowns.length + 1,
        equipment_id: body.equipment_id,
        equipment_name: equipmentRow?.name || 'Equipment',
        incident_description: body.incident_description,
        reported_at: body.reported_at,
        assigned_service_personnel: body.assigned_service_personnel ?? null,
        status: 'reported',
        created_at: '2026-12-08T10:00:00Z',
      }
      state.breakdowns = [created, ...state.breakdowns]
      return { ok: true, json: async () => created }
    }
    const breakdownMatch = url.match(/^\/api\/admin\/maintenance\/breakdown-reports\/(\d+)$/)
    if (breakdownMatch && method === 'PATCH') {
      const id = Number(breakdownMatch[1])
      const target = state.breakdowns.find((item) => item.id === id)
      Object.assign(target, body)
      return { ok: true, json: async () => structuredClone(target) }
    }
    const maintenanceStatusMatch = url.match(/^\/api\/admin\/maintenance\/(\d+)\/status$/)
    if (maintenanceStatusMatch && method === 'PATCH') {
      const id = Number(maintenanceStatusMatch[1])
      const target = state.maintenance.find((item) => item.id === id)
      target.maintenance_status = body.status
      return { ok: true, json: async () => structuredClone(target) }
    }
    throw new Error(`Unexpected request: ${method} ${url}`)
  }

  return state
}

test('breakdown form closes after saving and refreshes breakdown reports', async (t) => {
  const document = prepareTestDom(t)
  const AdminMaintenance = await loadAdminMaintenance(t)
  const api = createApiStub({
    equipment: [{ id: 1, name: 'CAT 320 Excavator' }],
  })

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(React.createElement(AdminMaintenance))
    })
    await flushMicrotasks()

    const reportButton = findAll(container, (el) => el.tagName === 'BUTTON' && el.textContent.includes('Report breakdown'))[0]
    await clickButton(reportButton)

    let dialog = findAll(container, (el) => el.getAttribute('role') === 'dialog')[0]
    assert.ok(dialog, 'Breakdown dialog should open')

    const textarea = findAll(dialog, (el) => el.tagName === 'TEXTAREA')[0]
    await changeField(textarea, 'Boom hydraulic cylinder leak')
    await submitForm(dialog)
    await flushMicrotasks()

    dialog = findAll(container, (el) => el.getAttribute('role') === 'dialog')[0]
    assert.equal(dialog, undefined, 'Breakdown dialog should close after saving')
    assert.equal(
      api.requests.filter((req) => req.url === '/api/admin/maintenance/breakdown-reports' && req.method === 'POST').length,
      1,
    )
    assert.equal(
      api.requests.filter((req) => req.url === '/api/admin/maintenance/breakdown-reports' && req.method === 'GET').length,
      2,
    )
    assert.ok(container.textContent.includes('Boom hydraulic cylinder leak'), container.textContent)
    assert.ok(container.textContent.includes('Breakdown report recorded.'))
  } finally {
    await act(async () => {
      root.unmount()
    })
  }
})

test('selecting Assigned without personnel opens breakdown edit form and submits personnel with status', async (t) => {
  const document = prepareTestDom(t)
  const AdminMaintenance = await loadAdminMaintenance(t)
  const api = createApiStub({
    equipment: [{ id: 1, name: 'CAT 320 Excavator' }],
    breakdowns: [
      {
        id: 10,
        equipment_id: 1,
        equipment_name: 'CAT 320 Excavator',
        incident_description: 'Starter motor fault',
        reported_at: '2026-12-08',
        assigned_service_personnel: null,
        status: 'reported',
      },
    ],
  })

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(React.createElement(AdminMaintenance))
    })
    await flushMicrotasks()

    const statusSelect = findAll(
      container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Update breakdown report 10 status',
    )[0]
    await changeField(statusSelect, 'assigned')

    assert.equal(
      api.requests.filter((req) => req.method === 'PATCH').length,
      0,
      'Should not submit status change before personnel is entered',
    )

    let dialog = findAll(container, (el) => el.getAttribute('role') === 'dialog')[0]
    assert.ok(dialog, 'Breakdown edit form should open automatically when Assigned requires personnel')
    assert.ok(dialog.textContent.includes('Edit breakdown report'))
    assert.ok(dialog.textContent.includes('Add assigned service personnel before moving this report to Assigned.'))

    await submitForm(dialog)
    assert.equal(
      api.requests.filter((req) => req.method === 'PATCH').length,
      0,
      'Form should block saving Assigned status without personnel',
    )

    const inputs = findAll(dialog, (el) => el.tagName === 'INPUT')
    const personnelInput = inputs[1]
    await changeField(personnelInput, 'Field Service Team')
    await submitForm(dialog)
    await flushMicrotasks()

    dialog = findAll(container, (el) => el.getAttribute('role') === 'dialog')[0]
    assert.equal(dialog, undefined, 'Breakdown edit form should close after saving personnel')

    const patchRequest = api.requests.find(
      (req) => req.url === '/api/admin/maintenance/breakdown-reports/10' && req.method === 'PATCH',
    )
    assert.deepEqual(patchRequest.body, {
      incident_description: 'Starter motor fault',
      reported_at: '2026-12-08',
      assigned_service_personnel: 'Field Service Team',
      status: 'assigned',
    })
    assert.ok(container.textContent.includes('Assigned: Field Service Team'))

    const editButton = findAll(container, (el) => el.tagName === 'BUTTON' && el.textContent === 'Edit')[0]
    await clickButton(editButton)
    dialog = findAll(container, (el) => el.getAttribute('role') === 'dialog')[0]
    assert.ok(dialog, 'Breakdown edit form should open when clicking Edit')
    const editPersonnelInput = findAll(dialog, (el) => el.tagName === 'INPUT')[1]
    await changeField(editPersonnelInput, '   ')
    await submitForm(dialog)
    assert.equal(
      api.requests.filter((req) => req.method === 'PATCH').length,
      1,
      'Should block clearing assigned personnel on an assigned breakdown report',
    )
    assert.ok(dialog.textContent.includes('Assigned service personnel cannot be cleared'))
    const closeButton = findAll(dialog, (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Close form')[0]
    await clickButton(closeButton)
  } finally {
    await act(async () => {
      root.unmount()
    })
  }
})

test('maintenance status selects show only valid transitions and hide controls for completed records', async (t) => {
  const document = prepareTestDom(t)
  const AdminMaintenance = await loadAdminMaintenance(t)
  const api = createApiStub({
    equipment: [
      { id: 1, name: 'Scheduled Crane' },
      { id: 2, name: 'Active Loader' },
      { id: 3, name: 'Done Grader' },
    ],
    maintenance: [
      {
        id: 1,
        equipment_id: 1,
        equipment_name: 'Scheduled Crane',
        maintenance_type: 'Preventive',
        description: 'Cable check',
        maintenance_date: '2099-01-15',
        next_service_date: null,
        operating_hours: null,
        cost: '100.00',
        maintenance_status: 'scheduled',
        service_personnel: null,
      },
      {
        id: 2,
        equipment_id: 2,
        equipment_name: 'Active Loader',
        maintenance_type: 'Corrective',
        description: 'Valve repair',
        maintenance_date: '2099-01-10',
        next_service_date: null,
        operating_hours: null,
        cost: '250.00',
        maintenance_status: 'in_progress',
        service_personnel: 'Team B',
      },
      {
        id: 3,
        equipment_id: 3,
        equipment_name: 'Done Grader',
        maintenance_type: 'Preventive',
        description: 'Filter swap',
        maintenance_date: '2026-12-01',
        next_service_date: null,
        operating_hours: null,
        cost: '90.00',
        maintenance_status: 'completed',
        service_personnel: 'Team C',
      },
    ],
  })

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(React.createElement(AdminMaintenance))
    })
    await flushMicrotasks()

    const scheduledSelect = findAll(
      container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Update Scheduled Crane maintenance status',
    )[0]
    assert.deepEqual(scheduledSelect.options.map((opt) => opt.value), ['scheduled', 'in_progress', 'completed'])
    assert.equal(scheduledSelect.disabled, false)

    const inProgressSelect = findAll(
      container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Update Active Loader maintenance status',
    )[0]
    assert.deepEqual(inProgressSelect.options.map((opt) => opt.value), ['in_progress', 'completed'])
    assert.equal(inProgressSelect.disabled, false)

    const completedSelect = findAll(
      container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Update Done Grader maintenance status',
    )
    assert.equal(completedSelect.length, 0)
    const completedRows = findAll(
      container,
      (el) => el.tagName === 'TR' && el.textContent.includes('Done Grader'),
    )
    assert.equal(completedRows.length, 1)
    assert.match(completedRows[0].textContent, /Completed/i)

    await changeField(inProgressSelect, 'completed')
    await flushMicrotasks()

    const statusPatch = api.requests.find(
      (req) => req.url === '/api/admin/maintenance/2/status' && req.method === 'PATCH',
    )
    assert.deepEqual(statusPatch.body, { status: 'completed' })
    const refreshedSelect = findAll(
      container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Update Active Loader maintenance status',
    )
    assert.equal(refreshedSelect.length, 0)
    const refreshedRows = findAll(
      container,
      (el) => el.tagName === 'TR' && el.textContent.includes('Active Loader'),
    )
    assert.equal(refreshedRows.length, 1)
    assert.match(refreshedRows[0].textContent, /Completed/i)
    assert.equal(
      api.maintenance.find((record) => record.id === 2).maintenance_status,
      'completed',
    )
  } finally {
    await act(async () => {
      root.unmount()
    })
  }
})

test('breakdown status select shows Resolved option for In Progress reports', async (t) => {
  const document = prepareTestDom(t)
  const AdminMaintenance = await loadAdminMaintenance(t)
  void createApiStub({
    equipment: [{ id: 1, name: 'CAT 320 Excavator' }],
    breakdowns: [{
      id: 20,
      equipment_id: 1,
      equipment_name: 'CAT 320 Excavator',
      incident_description: 'Hydraulic cylinder leak',
      reported_at: '2026-12-08',
      assigned_service_personnel: 'Field Service Team',
      status: 'in_progress',
    }],
  })

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => {
      root.render(React.createElement(AdminMaintenance))
    })
    await flushMicrotasks()

    const select = findAll(
      container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Update breakdown report 20 status'
    )[0]
    assert.ok(select, 'Status select should exist for In Progress report')
    assert.equal(select.disabled, false, 'Select should not be disabled')

    const optionValues = [...select.options].map((opt) => opt.value)
    assert.deepEqual(optionValues, ['in_progress', 'resolved', 'cancelled'])
    assert.ok(optionValues.includes('resolved'), 'Resolved should be an option for In Progress reports')
  } finally {
    await act(async () => {
      root.unmount()
    })
  }
})
