export const MAX_ASSISTANT_IMAGE_BYTES = 5 * 1024 * 1024
export const ACCEPTED_ASSISTANT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const ASSISTANT_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
export const ASSISTANT_IMAGE_CAPTURE = 'environment'

export function supportsAssistantCameraCapture(navigatorValue, isSecureContext) {
  return Boolean(isSecureContext && navigatorValue?.mediaDevices?.getUserMedia)
}

export function getAssistantCameraErrorMessage(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError' || error?.name === 'SecurityError') {
    return 'Camera access was denied. Allow camera access in your browser settings, or choose Upload photo.'
  }
  if (error?.name === 'NotFoundError' || error?.name === 'DevicesNotFoundError') {
    return 'No camera was found. Choose Upload photo to select an image instead.'
  }
  if (error?.name === 'NotReadableError' || error?.name === 'TrackStartError') {
    return 'The camera is unavailable or already in use. Close other camera apps, or choose Upload photo.'
  }
  return 'Camera capture could not start. Check browser permissions, or choose Upload photo.'
}

export function stopAssistantCameraStream(stream) {
  stream?.getTracks?.().forEach((track) => track.stop())
}

export function updateAssistantImageAttachment(current, action, replacement = null) {
  if (action === 'remove') return null
  if (action === 'preview' || action === 'retake') return replacement
  return current
}

export function captureAssistantPhoto(video, browserWindow = globalThis.window) {
  if (!video?.videoWidth || !video?.videoHeight || !browserWindow?.document?.createElement) {
    return Promise.reject(new Error('The camera preview is not ready. Please try again.'))
  }
  const canvas = browserWindow.document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('The camera photo could not be captured. Please try again.'))
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('The camera photo could not be captured. Please try again.'))
        return
      }
      const PhotoFile = browserWindow.File || globalThis.File
      if (!PhotoFile) {
        reject(new Error('This browser cannot prepare the captured photo. Choose Upload photo instead.'))
        return
      }
      resolve(new PhotoFile([blob], `mechvo-camera-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' }))
    }, 'image/jpeg', 0.92)
  })
}

export function validateAssistantImage(file) {
  if (!file) return 'Choose a photo to upload.'
  if (!ACCEPTED_ASSISTANT_IMAGE_TYPES.includes(file.type)) {
    return 'Choose a JPG, PNG, or WEBP photo.'
  }
  if (file.size > MAX_ASSISTANT_IMAGE_BYTES) {
    return 'Photos must be 5 MB or smaller.'
  }
  if (file.size <= 0) return 'The selected photo is empty.'
  return ''
}

export function readAssistantImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('The selected photo could not be read.'))
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('The selected photo could not be read.'))
        return
      }
      const separator = reader.result.indexOf(',')
      if (separator < 0) {
        reject(new Error('The selected photo could not be read.'))
        return
      }
      resolve({
        dataUrl: reader.result,
        image: {
          mime_type: file.type,
          data: reader.result.slice(separator + 1),
        },
      })
    }
    reader.readAsDataURL(file)
  })
}
