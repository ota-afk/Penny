const colors: Record<string, string> = {
  grandpa: '#4E5C4B', lena: '#8A4F47', sam: '#5D6751', maya: '#805C70', theo: '#70604D', rosa: '#725149',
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
  const initials = hideName ? '?' : (person?.name || '?').trim().split(/\s+/).map((word) => word[0]).join('').slice(0, 2)
  return <span aria-hidden="true" style={{ ...style, fontSize: size * 0.38, backgroundColor: person?.color ?? colors[person?.id ?? ''] ?? '#826e5b' }}
    className={classes + ' flex select-none items-center justify-center font-semibold text-white'}>{initials}</span>
}
