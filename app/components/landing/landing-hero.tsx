import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { Button } from "~/components/ui/button";
import type { LandingStats } from "~/modules/landing/server";

const STAT_LABELS: Array<{ key: keyof LandingStats; label: string }> = [
  { key: "learners", label: "Learners enrolled" },
  { key: "courses", label: "Courses" },
  { key: "lessons", label: "Lessons" },
  { key: "instructors", label: "Instructors" },
];

export function LandingHero({
  stats,
  signedIn,
}: {
  stats: LandingStats;
  signedIn: boolean;
}) {
  return (
    <section className="border-b border-border">
      <div className="mx-auto grid max-w-6xl gap-16 px-6 py-20 lg:grid-cols-[3fr_2fr] lg:items-center lg:py-28">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-primary">
            Courses for developers
          </p>
          <h1 className="mt-4 text-5xl font-bold tracking-tight sm:text-6xl">
            Learn to code,
            <br />
            <span className="text-muted-foreground">at your own pace</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            Structured courses built by experienced instructors. Track your
            progress, take quizzes, and build real-world skills.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Button asChild size="lg">
              <Link to="/courses">
                Browse Courses
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              {signedIn ? (
                <Link to="/dashboard">Go to Dashboard</Link>
              ) : (
                <Link to="/signup">Create an account</Link>
              )}
            </Button>
          </div>
        </div>

        <dl
          aria-label="Cadence in numbers"
          className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border"
        >
          {STAT_LABELS.map(({ key, label }) => (
            <div key={key} className="bg-background p-6">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-2 text-4xl font-bold tracking-tight">
                {stats[key].toLocaleString("en-US")}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
