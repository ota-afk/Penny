// Three routes, picked from the URL path (no router library needed for three pages).
import CaretakerPage from './routes/caretaker/CaretakerPage'
import FamilyPage from './routes/family/FamilyPage'
import TabletPage from './routes/tablet/TabletPage'

export default function App() {
  const path = window.location.pathname
  if (path.startsWith('/tablet')) return <TabletPage />
  if (path.startsWith('/caretaker')) return <CaretakerPage />
  const family = path.match(/^\/family\/([^/]+)/)
  if (family) return <FamilyPage token={decodeURIComponent(family[1])} />
  return (
    <main className="p-6 space-y-2">
      <h1 className="text-3xl font-bold">Penny</h1>
      <p><a className="underline" href="/tablet">Grandpa's tablet</a></p>
      <p><a className="underline" href="/family/theo">Family (Theo)</a></p>
      <p><a className="underline" href="/caretaker">Caretaker</a></p>
    </main>
  )
}
