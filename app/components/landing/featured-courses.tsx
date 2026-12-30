import { Link } from "react-router";
import { ArrowRight, BookOpen, User, Users } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "~/components/ui/card";
import { CourseImage } from "~/components/course-image";
import type { FeaturedCourse } from "~/modules/landing/server";

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

function FeaturedCourseCard({ course }: { course: FeaturedCourse }) {
  return (
    <Link to={`/courses/${course.slug}`} className="group">
      <Card className="h-full overflow-hidden pt-0 transition-shadow group-hover:shadow-md">
        <CourseImage
          src={course.coverImageUrl}
          alt={course.title}
          className="aspect-video w-full object-cover"
        />
        <CardHeader>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {course.categoryName}
          </p>
          <h3 className="font-semibold leading-snug group-hover:text-primary">
            {course.title}
          </h3>
        </CardHeader>
        <CardContent>
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {course.description}
          </p>
        </CardContent>
        <CardFooter className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <User className="size-3" />
            {course.instructorName}
          </span>
          <span className="flex items-center gap-1">
            <BookOpen className="size-3" />
            {plural(course.lessonCount, "lesson", "lessons")}
          </span>
          <span className="flex items-center gap-1">
            <Users className="size-3" />
            {plural(course.enrollmentCount, "learner", "learners")}
          </span>
        </CardFooter>
      </Card>
    </Link>
  );
}

function NoFeaturedCourses() {
  return (
    <div className="rounded-xl border border-dashed border-border p-10">
      <BookOpen className="size-8 text-muted-foreground" />
      <h3 className="mt-4 text-lg font-semibold">No courses published yet</h3>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Our instructors are still putting the first courses together. Check back
        soon, or create an account now so you are ready when they launch.
      </p>
    </div>
  );
}

export function FeaturedCourses({ courses }: { courses: FeaturedCourse[] }) {
  return (
    <section className="mx-auto max-w-6xl px-6 py-20">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            Featured Courses
          </h2>
          <p className="mt-2 text-muted-foreground">
            Start learning with our most popular courses
          </p>
        </div>
        {courses.length > 0 && (
          <Button asChild variant="outline">
            <Link to="/courses">
              View all
              <ArrowRight className="ml-2 size-4" />
            </Link>
          </Button>
        )}
      </div>
      {courses.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <FeaturedCourseCard key={course.id} course={course} />
          ))}
        </div>
      ) : (
        <NoFeaturedCourses />
      )}
    </section>
  );
}
