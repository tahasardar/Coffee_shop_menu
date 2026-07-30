export default function Loading() {
  return (
    <main className="menu-loading" aria-label="Loading the menu" aria-busy="true">
      <div className="menu-loading__hero" />
      <div className="menu-loading__tabs">
        {Array.from({ length: 4 }, (_, index) => (
          <span key={index} />
        ))}
      </div>
      <div className="menu-loading__grid">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="menu-loading__card">
            <div />
            <span />
            <span />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading the latest published menu…</span>
    </main>
  );
}

