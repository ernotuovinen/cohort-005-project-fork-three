// Entry point. Everything the instructor analytics page reports, behind one
// call. Callers in production pass nothing but the request: the live database
// and the clock are wired here, so no route ever touches the database for
// this page. Tests pass their own `deps` to pin both.
import { db } from "~/db";
import {
  gatherInstructorAnalytics,
  type AnalyticsDeps,
  type AnalyticsRequest,
} from "./lib/analytics.server";

export type {
  AnalyticsDeps,
  AnalyticsRequest,
  AnalyticsTab,
  AnalyticsViewer,
  CourseCountryRevenue,
  CourseFunnel,
  CourseProgressSummary,
  FunnelLesson,
  InstructorAnalytics,
  QuizPassRate,
  RefundExposure,
  RevenueSeries,
} from "./lib/analytics.server";

export function getInstructorAnalytics(
  request: AnalyticsRequest,
  deps: AnalyticsDeps = { db, now: new Date() }
) {
  return gatherInstructorAnalytics(request, deps);
}
