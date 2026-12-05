const colors: Record<string, string> = {
  grandpa: '#4E5C4B', lena: '#8A4F47', sam: '#5D6751', maya: '#805C70', theo: '#70604D', rosa: '#725149',
}

// Crop the view of the original JPEGs, without resizing or recompressing the files.
const demoPortraits: Record<string, { file: string; width: number; crop: [number, number, number] }> = {
  grandpa: { file: 'grandad', width: 320, crop: [135, 0, 167] },
  maya: { file: 'granddaughter', width: 429, crop: [76, 32, 239] },
  lena: { file: 'daughter', width: 399, crop: [90, 111, 251] },
  theo: { file: 'grandson', width: 479, crop: [76, 111, 338] },
  sam: { file: 'son', width: 444, crop: [136, 49, 154] },
}

export function Avatar({ person, size = 96, ring = false, className = '', hideName = false }: {
  person?: { id?: string; name: string; photo_url?: string | null; color?: string }
  size?: number
  ring?: boolean
  className?: string
  hideName?: boolean
}) {
  const style = { width: size, height: size }
  const classes = 'shrink-0 rounded-full ' + (ring ? 'ring-4 ring-white shadow-md ' : '') + className
  if (person?.photo_url) return <img src={person.photo_url} alt={hideName ? '' : person.name} style={style} className={classes + ' object-cover'} />
  const portrait = demoPortraits[person?.id ?? '']
  if (portrait && person) {
    const [x, y, side] = portrait.crop
    return <span className={classes + ' relative inline-block overflow-hidden bg-penny-cream'} style={style}>
      <img src={`/portraits/${portrait.file}.jpg`} alt={hideName ? '' : person.name} className="absolute h-auto max-w-none"
        style={{ width: `${100 * portrait.width / side}%`, left: `${-100 * x / side}%`, top: `${-100 * y / side}%` }} />
    </span>
  }
  const initials = hideName ? '?' : (person?.name || '?').trim().split(/\s+/).map((word) => word[0]).join('').slice(0, 2)
  return <span aria-hidden="true" style={{ ...style, fontSize: size * 0.38, backgroundColor: person?.color ?? colors[person?.id ?? ''] ?? '#826e5b' }}
    className={classes + ' flex select-none items-center justify-center font-semibold text-white'}>{initials}</span>
}
