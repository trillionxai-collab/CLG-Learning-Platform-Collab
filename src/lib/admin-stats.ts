import "server-only";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Reads for the admin Overview (AD1). They use the service role, so each one
 * calls `requireAdmin()` first (the layout alone does not cover them). The
 * numbers are computed in SQL
 * (`admin_overview_stats`, `admin_recent_activity`, `admin_top_courses`).
 */

export type OverviewStats = {
  totalUsers: number;
  newThisWeek: number;
  paidUsers: number;
  publishedCourses: number;
  publishedLessons: number;
  draftLessons: number;
  /** Mean completion over (user, course) pairs with progress, published lessons only. */
  avgCompletionPercent: number;
};

export async function getOverviewStats(): Promise<OverviewStats> {
  await requireAdmin();
  const { data, error } = await createAdminClient().rpc("admin_overview_stats");
  if (error) throw new Error(`Could not load overview stats: ${error.message}`);
  const row = data[0];
  if (!row) throw new Error("Could not load overview stats: no row returned");
  return {
    totalUsers: row.total_users,
    newThisWeek: row.new_this_week,
    paidUsers: row.paid_users,
    publishedCourses: row.published_courses,
    publishedLessons: row.published_lessons,
    draftLessons: row.draft_lessons,
    avgCompletionPercent: row.avg_completion_percent,
  };
}

export type ActivityKind = "signup" | "payment" | "duplicate_payment" | "completion" | "certificate";

export type ActivityItem = {
  kind: string;
  actor_name: string;
  text: string;
  /** ISO timestamp. */
  at: string;
};

/** Newest first. */
export async function getRecentActivity(limit = 10): Promise<ActivityItem[]> {
  await requireAdmin();
  const { data, error } = await createAdminClient().rpc("admin_recent_activity", { lim: limit });
  if (error) throw new Error(`Could not load recent activity: ${error.message}`);
  return data;
}

export type TopCourse = {
  id: string;
  slug: string;
  title: string;
  thumbnailPath: string | null;
  lessonCount: number;
  learners: number;
  avgCompletionPercent: number;
};

/** Published courses, most learners with progress first. */
export async function getTopCourses(limit = 5): Promise<TopCourse[]> {
  await requireAdmin();
  const { data, error } = await createAdminClient().rpc("admin_top_courses", { lim: limit });
  if (error) throw new Error(`Could not load top courses: ${error.message}`);
  return data.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    thumbnailPath: row.thumbnail_path ?? null,
    lessonCount: row.lesson_count,
    learners: row.learners,
    avgCompletionPercent: row.avg_completion_percent,
  }));
}
