import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createInspectionIdempotencyKey,
  runInspectionSaveOnce,
} from './adminMobilizationData.js'

test('inspection save guard ignores rapid repeated submissions and unlocks after completion', async () => {
  const inFlight = { current: false }
  let finishSave
  let saveCalls = 0
  const firstSave = runInspectionSaveOnce(inFlight, () => {
    saveCalls += 1
    return new Promise((resolve) => {
      finishSave = resolve
    })
  })

  assert.equal(runInspectionSaveOnce(inFlight, () => { saveCalls += 1 }), null)
  assert.equal(saveCalls, 1)

  finishSave(true)
  assert.equal(await firstSave, true)
  assert.equal(inFlight.current, false)

  const nextSave = runInspectionSaveOnce(inFlight, () => {
    saveCalls += 1
    return true
  })
  assert.equal(await nextSave, true)
  assert.equal(saveCalls, 2)
})

test('inspection idempotency keys use browser crypto', (t) => {
  const previousWindow = globalThis.window
  globalThis.window = {
    crypto: {
      randomUUID: () => 'inspection-random-uuid',
    },
  }
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  })

  assert.equal(createInspectionIdempotencyKey(), 'inspection-random-uuid')
})
