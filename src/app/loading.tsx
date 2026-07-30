export default function Loading() {
  return (
    <main className="menu-loading" aria-label="Loading the menu" aria-busy="true">
      <div className="menu-loading__hero" aria-hidden="true">
        <div className="menu-loading__header">
          <span className="menu-loading__brand" />
          <span className="menu-loading__nav" />
          <span className="menu-loading__language" />
        </div>
        <div className="menu-loading__hero-copy">
          <span className="menu-loading__open-pill" />
          <span className="menu-loading__title" />
          <span className="menu-loading__description" />
          <span className="menu-loading__description menu-loading__description--short" />
          <div className="menu-loading__hero-actions">
            <span />
            <span />
          </div>
        </div>
      </div>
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
