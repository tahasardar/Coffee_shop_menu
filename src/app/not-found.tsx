import { ArrowLeft, Coffee } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="state-page">
      <div className="state-page__icon" aria-hidden="true">
        <Coffee />
      </div>
      <p className="state-page__eyebrow">404 · Not found</p>
      <h1>This table is empty</h1>
      <p>The page may have moved, but the café menu is right where you left it.</p>
      <div className="state-page__actions">
        <Link href="/">
          <ArrowLeft size={17} />
          Return to the menu
        </Link>
      </div>
    </main>
  );
}

