export default function ModulePage({ route }) {
  return (
    <section className="module-page" aria-labelledby="module-title">
      <p className="eyebrow">{route.label}</p>
      <h1 id="module-title">{route.title}</h1>
      <p className="module-description">{route.description}</p>

      <div className="reference-card">
        <span className="reference-card-label">Selected Stitch reference</span>
        <code>{route.reference}</code>
      </div>

      <p className="scaffold-note">
        This is a navigation placeholder. The page design and functionality have not been built yet.
      </p>
    </section>
  )
}
