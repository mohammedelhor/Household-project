/** مكان مؤقت للشاشات التي لم تُبنَ بعد، حتى لا يوجد رابط ميت في شريط التبويبات. */
export default function ComingSoonPage({ title }: { title: string }) {
  return (
    <main className="px-5 py-8">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-muted">This screen is coming next.</p>
    </main>
  )
}