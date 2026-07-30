"use client";

import { AlertCircle, Home, RefreshCw } from "lucide-react";
import Link from "next/link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="state-page">
      <div className="state-page__icon" aria-hidden="true">
        <AlertCircle />
      </div>
      <p className="state-page__eyebrow">A short pause</p>
      <h1>The menu could not be loaded</h1>
      <p>
        The café’s latest published menu is temporarily unavailable. Please
        try again in a moment.
      </p>
      <div className="state-page__actions">
        <button type="button" onClick={reset}>
          <RefreshCw size={17} />
          Try again
        </button>
        <Link href="/">
          <Home size={17} />
          Menu home
        </Link>
      </div>
    </main>
  );
}

