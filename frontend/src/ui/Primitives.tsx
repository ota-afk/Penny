import { useId, type ComponentProps, type ReactNode } from 'react'

const variants = {
  default: 'bg-penny-olive text-white hover:bg-penny-olive/90',
  outline: 'border border-[#d6c9ae] bg-penny-cream text-penny-ink hover:bg-penny-beige',
  danger: 'bg-penny-rose text-white hover:bg-penny-rose/90',
}

export function Button({ variant = 'default', className = '', ...props }: ComponentProps<'button'> & { variant?: keyof typeof variants }) {
  return <button type="button" {...props} className={`inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-penny-olive/40 disabled:pointer-events-none disabled:opacity-40 active:scale-[0.98] ${variants[variant]} ${className}`} />
}

export const Card = ({ className = '', ...props }: ComponentProps<'section'>) => <section className={'rounded-2xl border border-[#d6c9ae] bg-penny-cream ' + className} {...props} />
export const CardHeader = ({ className = '', ...props }: ComponentProps<'div'>) => <div className={'flex items-center justify-between gap-3 px-5 pt-5 ' + className} {...props} />
export const CardTitle = ({ className = '', ...props }: ComponentProps<'h2'>) => <h2 className={'font-medium text-penny-ink ' + className} {...props} />
export const CardDescription = ({ className = '', ...props }: ComponentProps<'p'>) => <p className={'text-sm text-stone-600 ' + className} {...props} />
export const CardContent = ({ className = '', ...props }: ComponentProps<'div'>) => <div className={'px-5 pb-5 pt-3 ' + className} {...props} />

const tones = {
  good: 'border-penny-sage bg-penny-sage/50 text-penny-ink',
  okay: 'border-[#e4c97a] bg-penny-butter/60 text-penny-ink',
  low: 'border-penny-pink bg-penny-blush text-penny-ink',
  neutral: 'border-[#d6c9ae] bg-penny-cream text-stone-600',
}
export function Badge({ tone = 'neutral', className = '', ...props }: ComponentProps<'span'> & { tone?: keyof typeof tones }) {
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]} ${className}`} {...props} />
}

export function Tabs<T extends string>({ items, value, onChange, children }: {
  items: readonly { id: T; label: ReactNode }[]
  value: T
  onChange: (value: T) => void
  children: ReactNode
}) {
  const id = useId()
  return <>
    <div className="border-b border-[#d6c9ae] bg-penny-cream">
      <div role="tablist" aria-label="Caretaker sections" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-6">
        {items.map((item, index) => <button key={item.id} id={`${id}-tab-${item.id}`} role="tab" type="button"
          aria-selected={value === item.id} tabIndex={value === item.id ? 0 : -1} aria-controls={`${id}-panel-${item.id}`}
          onClick={() => onChange(item.id)} onKeyDown={(event) => {
            const last = items.length - 1
            const next = event.key === 'ArrowRight' ? (index + 1) % items.length
              : event.key === 'ArrowLeft' ? (index - 1 + items.length) % items.length
              : event.key === 'Home' ? 0 : event.key === 'End' ? last : index
            if (next === index) return
            event.preventDefault()
            onChange(items[next].id)
            event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
          }}
          className={'inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm ' + (value === item.id
            ? 'border-penny-olive font-medium text-penny-ink' : 'border-transparent text-stone-500')}>
          {item.label}
        </button>)}
      </div>
    </div>
    {items.map((item) => <div key={item.id} id={`${id}-panel-${item.id}`} role="tabpanel" hidden={value !== item.id}
      aria-labelledby={`${id}-tab-${item.id}`} tabIndex={0} className="outline-none">
      {value === item.id && <div className="penny-enter mx-auto max-w-6xl px-6 py-6">{children}</div>}
    </div>)}
  </>
}

const paths = {
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  brain: 'M12 4v16M12 5a3 3 0 0 0-6 0 4 4 0 0 0-2 6 4 4 0 0 0 2 6 3 3 0 0 0 6 2m0-14a3 3 0 0 1 6 0 4 4 0 0 1 2 6 4 4 0 0 1-2 6 3 3 0 0 1-6 2',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  pill: 'M9 20a5 5 0 0 1-7-7l9-9a5 5 0 0 1 7 7zM7 8l7 7',
  list: 'm3 6 1 1 2-2m-3 8 1 1 2-2m-3 8 1 1 2-2m4-12h11M10 13h11m-11 7h11',
  phone: 'M22 16v4a2 2 0 0 1-2 2A20 20 0 0 1 2 4a2 2 0 0 1 2-2h4l2 6-3 2a15 15 0 0 0 7 7l2-3z',
  phoneOff: 'M3 20 21 2M4 13a16 16 0 0 1 16 0l1 4-5 1-2-3h-4l-2 3-5-1z',
  rotate: 'M3 12a9 9 0 1 1 2 6m-2-6V5m0 7h7',
  play: 'm8 5 12 7-12 7z',
  send: 'M22 2 9 15m13-13-7 20-6-7-7-6z',
}

export function Icon({ name, size = 16 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}
