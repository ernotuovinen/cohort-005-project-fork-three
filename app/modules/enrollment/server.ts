// Entry point. Enrollment holds every write that grants access to a course:
// buying a course, buying a Team Licence and claiming a Team Seat. Each takes
// plain inputs and its dependencies, defaulting to the live database and the
// live Notifications writer; tests pass an in-memory database. Refusals come
// back as result values carrying the message the routes show.
import { db } from "~/db";
import { notify } from "~/lib/notifications.server";
import {
  buyCourse as buyCourseIn,
  buyTeamLicence as buyTeamLicenceIn,
  claimTeamSeat as claimTeamSeatIn,
  type BuyCourseInput,
  type BuyCourseResult,
  type BuyTeamLicenceInput,
  type ClaimTeamSeatDeps,
  type ClaimTeamSeatInput,
  type ClaimTeamSeatResult,
  type EnrollmentDeps,
  type TeamLicence,
} from "./lib/enrollment.server";

export type {
  BuyCourseInput,
  BuyCourseResult,
  BuyTeamLicenceInput,
  ClaimTeamSeatDeps,
  ClaimTeamSeatInput,
  ClaimTeamSeatResult,
  Enrollment,
  EnrollmentDeps,
  Notify,
  Purchase,
  Refusal,
  Team,
  TeamLicence,
  TeamSeat,
} from "./lib/enrollment.server";

const live: ClaimTeamSeatDeps = { db, notify };

/** A learner buys a course for themselves: a Purchase and an Enrollment. */
export function buyCourse(
  input: BuyCourseInput,
  deps: EnrollmentDeps = live
): BuyCourseResult {
  return buyCourseIn(input, deps);
}

/** A Team Admin buys a Team Licence: a Purchase and its Team Seats. */
export function buyTeamLicence(
  input: BuyTeamLicenceInput,
  deps: EnrollmentDeps = live
): TeamLicence {
  return buyTeamLicenceIn(input, deps);
}

/** A learner claims a Team Seat and is enrolled. */
export function claimTeamSeat(
  input: ClaimTeamSeatInput,
  deps: ClaimTeamSeatDeps = live
): ClaimTeamSeatResult {
  return claimTeamSeatIn(input, deps);
}
