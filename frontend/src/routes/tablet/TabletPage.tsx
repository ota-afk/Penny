// Grandpa's tablet (Coder B). Placeholder: proves the route and the API load. Follow the 10 design rules.
import { tabletToday } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'

export default function TabletPage() {
  const { data, error } = useLoad(tabletToday)
  return (
    <main className="min-h-screen bg-[#f7f1e6] p-8 text-[28px] text-stone-900">
      <h1 className="text-5xl font-bold">Grandpa's tablet</h1>
      {error && <p className="text-red-800">{error}</p>}
      <ul className="mt-6 space-y-2">
        {data?.items.map((i) => <li key={i.id}>{i.time} · {i.label}</li>)}
      </ul>
    </main>
  )
}
