// Caretaker dashboard (Coder B). Placeholder: the scores table with the three numbers from penny_score.py.
import { caretakerToday } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'

export default function CaretakerPage() {
  const { data, error } = useLoad(caretakerToday)
  return (
    <main className="min-h-screen p-6">
      <h1 className="text-3xl font-bold">Caretaker</h1>
      {error && <p className="text-red-800">{error}</p>}
      <table className="mt-4 text-left">
        <thead><tr><th className="pr-6">Person</th><th className="pr-6">Half-life</th><th className="pr-6">Strength</th><th className="pr-6">Priority</th><th>Family sees</th></tr></thead>
        <tbody>
          {data?.scores.map((s) => (
            <tr key={s.id}><td>{s.name}</td><td>{s.half_life}</td><td>{s.strength}</td><td>{s.priority}</td><td>{s.label}</td></tr>
          ))}
        </tbody>
      </table>
    </main>
  )
}
