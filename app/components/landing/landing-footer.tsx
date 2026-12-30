import { Link } from "react-router";

const linkClass =
  "text-sm text-muted-foreground transition-colors hover:text-foreground";

export function LandingFooter({
  signedIn,
  year,
}: {
  signedIn: boolean;
  year: number;
}) {
  return (
    <footer className="border-t border-border bg-muted/40">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-[2fr_1fr_1fr]">
        <div>
          <Link to="/" className="text-lg font-bold tracking-tight">
            Cadence
          </Link>
          <p className="mt-3 max-w-xs text-sm text-muted-foreground">
            Structured courses for developers. Learn at your own pace.
          </p>
        </div>
        <nav aria-label="Learn">
          <h2 className="text-sm font-semibold">Learn</h2>
          <ul className="mt-3 space-y-2">
            <li>
              <Link to="/courses" className={linkClass}>
                Browse Courses
              </Link>
            </li>
            {signedIn && (
              <li>
                <Link to="/dashboard" className={linkClass}>
                  Dashboard
                </Link>
              </li>
            )}
          </ul>
        </nav>
        <nav aria-label="Account">
          <h2 className="text-sm font-semibold">Account</h2>
          <ul className="mt-3 space-y-2">
            {signedIn ? (
              <li>
                <Link to="/settings" className={linkClass}>
                  Settings
                </Link>
              </li>
            ) : (
              <>
                <li>
                  <Link to="/login" className={linkClass}>
                    Log In
                  </Link>
                </li>
                <li>
                  <Link to="/signup" className={linkClass}>
                    Sign Up
                  </Link>
                </li>
              </>
            )}
          </ul>
        </nav>
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-6xl px-6 py-6 text-xs text-muted-foreground">
          © {year} Cadence. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
