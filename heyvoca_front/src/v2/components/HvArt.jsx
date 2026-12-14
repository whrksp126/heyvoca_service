import { ImageSquare } from '@phosphor-icons/react'

// 그림 매니페스트: { "hey": { "base": "hey/base@2x.webp" }, "icons": { "carrot": "icons/carrot.webp" } }
const manifests = import.meta.glob('../assets/hv/manifest.json', { eager: true, import: 'default' })
const urls = import.meta.glob('../assets/hv/**/*.{png,webp,svg,jpg}', { eager: true, query: '?url', import: 'default' })
const manifest = Object.values(manifests)[0] || {}

export function getArtUrl(group, name) {
  const rel = manifest?.[group]?.[name]
  if (!rel) return null
  return urls[`../assets/hv/${rel}`] || null
}

/** 그림 자리 — 매니페스트에 있으면 그림, 없으면 회색 자리표시. 크기는 className 으로. */
export default function HvArt({ group, name, className = '', alt = '' }) {
  const url = getArtUrl(group, name)
  if (url) return <img src={url} alt={alt || name} draggable={false} className={`select-none object-contain ${className}`} />
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl bg-gray-200/80 text-gray-400 ${className}`}
      role="img"
      aria-label={`${group}.${name} 자리`}
    >
      <ImageSquare size={22} weight="bold" />
      <span className="mt-0.5 text-[9px] leading-none">{group}.{name}</span>
    </div>
  )
}
