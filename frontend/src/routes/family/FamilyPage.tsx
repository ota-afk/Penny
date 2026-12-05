// Family phone (Coder A). Placeholder: proves the route and the API load. Words only, never numbers.
import { familyCircle, setToken } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'

export default function FamilyPage({ token }: { token: string }) {
  setToken(token)
  const { data, error } = useLoad(familyCircle)
  return (
    <main className="min-h-screen p-6">
      <h1 className="text-3xl font-bold">Family · {token}</h1>
      {error && <p className="text-red-800">{error}</p>}
      <h2 className="mt-4 text-xl font-semibold">Grandpa's circle</h2>
      <ul className="mt-2 space-y-1">
        {data?.people.map((p) => <li key={p.id}>{p.name}, {p.relation}: {p.status_label}</li>)}
      </ul>
    </main>
  )
}
