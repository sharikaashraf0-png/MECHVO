import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ASSISTANT_IMAGE_ACCEPT,
  ASSISTANT_IMAGE_CAPTURE,
  captureAssistantPhoto,
  getAssistantCameraErrorMessage,
  MAX_ASSISTANT_IMAGE_BYTES,
  readAssistantImage,
  supportsAssistantCameraCapture,
  stopAssistantCameraStream,
  updateAssistantImageAttachment,
  validateAssistantImage,
} from './equipmentAssistantImage.js'

test('photo upload accepts supported image MIME types within the size limit', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(validateAssistantImage({ type, size: 1024 }), '')
    assert.equal(validateAssistantImage({ type, size: MAX_ASSISTANT_IMAGE_BYTES }), '')
  }
})

test('photo upload rejects unsupported, empty, and oversized files', () => {
  assert.match(validateAssistantImage({ type: 'image/gif', size: 100 }), /JPG, PNG, or WEBP/)
  assert.match(validateAssistantImage({ type: 'image/jpeg', size: MAX_ASSISTANT_IMAGE_BYTES + 1 }), /5 MB/)
  assert.match(validateAssistantImage({ type: 'image/jpeg', size: 0 }), /empty/)
  assert.match(validateAssistantImage(null), /Choose a photo/)
})

test('camera capture is offered only in secure contexts with browser camera support', () => {
  const supportedNavigator = { mediaDevices: { getUserMedia() {} } }
  assert.equal(supportsAssistantCameraCapture(supportedNavigator, true), true)
  assert.equal(supportsAssistantCameraCapture(supportedNavigator, false), false)
  assert.equal(supportsAssistantCameraCapture({}, true), false)
  assert.match(ASSISTANT_IMAGE_ACCEPT, /\.jpg,\.jpeg,\.png,\.webp/)
  assert.equal(ASSISTANT_IMAGE_CAPTURE, 'environment')
})

test('camera permission and device failures explain the cause and preserve upload fallback', () => {
  assert.match(getAssistantCameraErrorMessage({ name: 'NotAllowedError' }), /Camera access was denied/)
  assert.match(getAssistantCameraErrorMessage({ name: 'NotFoundError' }), /No camera was found/)
  assert.match(getAssistantCameraErrorMessage({ name: 'NotReadableError' }), /already in use/)
  const tracks = [{ stopped: false, stop() { this.stopped = true } }]
  stopAssistantCameraStream({ getTracks: () => tracks })
  assert.equal(tracks[0].stopped, true)
})

test('captured photo is made from the live preview and can be previewed, retaken, or removed', async () => {
  let drawn = false
  const fakeFile = { name: 'camera.jpg', type: 'image/jpeg' }
  const browserWindow = {
    File: class {
      constructor(_parts, name, options) { this.name = name; this.type = options.type }
    },
    document: {
      createElement: () => ({
        set width(value) { this.canvasWidth = value },
        set height(value) { this.canvasHeight = value },
        getContext: () => ({ drawImage: () => { drawn = true } }),
        toBlob: (callback) => callback(new Blob(['photo'], { type: 'image/jpeg' })),
      }),
    },
  }
  const photo = await captureAssistantPhoto({ videoWidth: 640, videoHeight: 480 }, browserWindow)
  assert.equal(drawn, true)
  assert.equal(photo.type, 'image/jpeg')
  assert.match(photo.name, /^mechvo-camera-/)

  const first = { dataUrl: 'data:first', fileName: 'first.jpg' }
  const second = { dataUrl: 'data:retake', fileName: fakeFile.name }
  assert.equal(updateAssistantImageAttachment(null, 'preview', first), first)
  assert.equal(updateAssistantImageAttachment(first, 'retake', second), second)
  assert.equal(updateAssistantImageAttachment(first, 'cancel'), first)
  assert.equal(updateAssistantImageAttachment(first, 'remove'), null)
})

test('camera capture errors are reported instead of creating a false preview', async () => {
  await assert.rejects(
    captureAssistantPhoto({ videoWidth: 0, videoHeight: 0 }, { document: { createElement() {} } }),
    /preview is not ready/,
  )
  const noBlobWindow = {
    File: class {},
    document: { createElement: () => ({
      getContext: () => ({ drawImage() {} }),
      toBlob: (callback) => callback(null),
    }) },
  }
  await assert.rejects(
    captureAssistantPhoto({ videoWidth: 10, videoHeight: 10 }, noBlobWindow),
    /could not be captured/,
  )
})

test('captured and uploaded files produce a local preview and Gemini payload', async () => {
  const previousFileReader = globalThis.FileReader
  class MockFileReader {
    readAsDataURL(file) {
      this.result = `data:${file.type};base64,cGhvdG8=`
      this.onload()
    }
  }
  globalThis.FileReader = MockFileReader

  try {
    const file = { type: 'image/jpeg', name: 'sod-work.jpeg' }
    const attachment = await readAssistantImage(file)
    assert.equal(attachment.dataUrl, 'data:image/jpeg;base64,cGhvdG8=')
    assert.deepEqual(attachment.image, { mime_type: 'image/jpeg', data: 'cGhvdG8=' })
    assert.equal(validateAssistantImage({ ...file, size: 1024 }), '')
  } finally {
    if (previousFileReader === undefined) delete globalThis.FileReader
    else globalThis.FileReader = previousFileReader
  }
})
