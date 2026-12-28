import { useState } from 'react'

const BASE_URL = import.meta.env.BASE_URL || '/'

function publicAssetUrl(path) {
  return `${BASE_URL}${path.replace(/^\/+/, '')}`
}

const PLACEHOLDER_IMAGE = publicAssetUrl('/equipment-placeholder.svg')

function resolveImageUrl(src) {
  const value = typeof src === 'string' ? src.trim() : ''
  if (!value) return ''
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(value)) return value

  const publicPath = value
    .replace(/^(?:\.\/)?(?:frontend\/)?public\//i, '')
    .replace(/^\.\//, '')
  return publicAssetUrl(publicPath.startsWith('/') ? publicPath : `/${publicPath}`)
}

export default function EquipmentImage({ src, alt, ...props }) {
  const imageUrl = resolveImageUrl(src)
  const [failedUrl, setFailedUrl] = useState('')
  const hasPhoto = Boolean(imageUrl) && failedUrl !== imageUrl

  return (
    <img
      {...props}
      src={hasPhoto ? imageUrl : PLACEHOLDER_IMAGE}
      alt={alt || (hasPhoto ? '' : 'Construction equipment placeholder')}
      onError={() => {
        if (hasPhoto) setFailedUrl(imageUrl)
      }}
    />
  )
}
