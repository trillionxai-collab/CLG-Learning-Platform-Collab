import "server-only";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { normalizeIndianMobile } from "@/lib/phone";
import { courseProgress } from "@/lib/progress";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Reads for the admin Users pages (AD3, AD3c). They use the service role, so
 * each one calls `requireAdmin()` first. The list is computed in SQL
 * (`admin_list_users`); the detail is a handful of plain queries.
 */

export const USERS_PER_PAGE = 25;
const MAX_PAGE = 100_000;
export type AccessFilter = "all" | "paid" | "free";

export type UserRow = {
  id: string;
  fullName: string | null;
  email: string;
  phone: string | null;
  latestCourseTitle: string | null;
  latestCoursePercent: number | null;
  /** A paid purchase. */
  hasAccess: boolean;
  /** Joined while payments were off and has not paid: free for good. */
  earlyAccess: boolean;
  /** The learner has a `duplicate` purchase: charged twice, refund by hand. */
  paidTwice: boolean;
  lastSignInAt: string | null;
};

/** The profile name, or the email's local part when there is none. */
export function displayName(user: { fullName: string | null; email: string }): string {
  return user.fullName?.trim() || user.email.split("@")[0];
}

export type UserList = { rows: UserRow[]; total: number };

/**
 * One page of users, newest sign-ups first. A phone-looking search
 * (`90000 00002`, `+91 90000 00002`) is turned into `+919000000002` first;
 * anything else is matched as text against name, email and mobile.
 */
export async function listUsers(input: { q?: string; access?: AccessFilter; page?: number }): Promise<UserList> {
  await requireAdmin();
  const q = (input.q ?? "").trim().slice(0, 100);
  const access: AccessFilter = input.access === "paid" || input.access === "free" ? input.access : "all";
  // Capped so the offset always fits the database's int (a huge ?page= is just an empty page).
  const page = Number.isInteger(input.page) && (input.page as number) >= 1 ? Math.min(input.page as number, MAX_PAGE) : 1;

  const db = createAdminClient();
  const fetchPage = async (pageNumber: number) => {
    const { data, error } = await db.rpc("admin_list_users", {
      p_q: normalizeIndianMobile(q) ?? q,
      p_access: access,
      p_lim: USERS_PER_PAGE,
      p_off: (pageNumber - 1) * USERS_PER_PAGE,
    });
    if (error) throw new Error(`Could not load users: ${error.message}`);
    return data;
  };

  const data = await fetchPage(page);
  if (data.length === 0 && page > 1) {
    // Past the last page: no row carries the total, so ask page 1 for it.
    const first = await fetchPage(1);
    return { rows: [], total: Number(first[0]?.total ?? 0) };
  }

  const rows: UserRow[] = data.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    latestCourseTitle: row.latest_course_title,
    latestCoursePercent: row.latest_course_percent,
    hasAccess: row.has_access,
    earlyAccess: row.joined_free && !row.has_access,
    paidTwice: row.has_duplicate,
    lastSignInAt: row.last_sign_in_at,
  }));
  return { rows, total: Number(data[0]?.total ?? 0) };
}

export type UserPurchase = {
  status: "paid" | "duplicate";
  paymentId: string | null;
  receiptNo: string | null;
  method: string | null;
  amountPaise: number;
  paidAt: string;
};

export type UserCourseProgress = {
  courseId: string;
  title: string;
  completed: number;
  total: number;
  percent: number;
};

export type UserDetail = {
  id: string;
  fullName: string | null;
  email: string;
  phone: string | null;
  joinedAt: string;
  lastSignInAt: string | null;
  /** The `paid` purchase, when there is one. */
  payment: UserPurchase | null;
  /** Joined while payments were off and has not paid: free for good. */
  earlyAccess: boolean;
  /** Every `duplicate` purchase, oldest first. */
  duplicates: UserPurchase[];
  courses: UserCourseProgress[];
  lessonsCompleted: number;
  lessonsTotal: number;
  certificates: { credentialId: string; courseTitle: string; issuedAt: string }[];
};

/** The learner's profile, access, progress and certificates; null when there is no such learner (an admin is not one). */
export async function getUserDetail(id: string): Promise<UserDetail | null> {
  await requireAdmin();
  if (!z.uuid().safeParse(id).success) return null;
  const db = createAdminClient();

  const profile = await db
    .from("profiles")
    .select("id, email, full_name, phone, role, created_at, joined_free")
    .eq("id", id)
    .maybeSingle();
  if (profile.error) throw new Error(`Could not load user: ${profile.error.message}`);
  if (!profile.data || profile.data.role === "admin") return null;

  const [authUser, purchases, progress, certificates] = await Promise.all([
    db.auth.admin.getUserById(id),
    db
      .from("purchases")
      .select("status, razorpay_payment_id, receipt_no, method, amount_paise, paid_at, created_at")
      .eq("user_id", id)
      .in("status", ["paid", "duplicate"])
      .order("paid_at", { ascending: true }),
    db
      .from("lesson_progress")
      .select(
        "lesson_id, completed_at, updated_at, lessons!inner(course_id, status, courses!inner(id, title, status))",
      )
      .eq("user_id", id)
      .eq("lessons.status", "published")
      .eq("lessons.courses.status", "published"),
    db
      .from("certificates")
      .select("credential_id, issued_at, course_title")
      .eq("user_id", id)
      .order("issued_at", { ascending: false }),
  ]);
  if (authUser.error) throw new Error(`Could not load sign-in details: ${authUser.error.message}`);
  if (purchases.error) throw new Error(`Could not load payments: ${purchases.error.message}`);
  if (progress.error) throw new Error(`Could not load progress: ${progress.error.message}`);
  if (certificates.error) throw new Error(`Could not load certificates: ${certificates.error.message}`);

  const toPurchase = (row: (typeof purchases.data)[number]): UserPurchase => ({
    status: row.status as "paid" | "duplicate",
    paymentId: row.razorpay_payment_id,
    receiptNo: row.receipt_no,
    method: row.method,
    amountPaise: row.amount_paise,
    paidAt: row.paid_at ?? row.created_at,
  });
  const all = purchases.data.map(toPurchase);

  // Courses the learner has progress in, with the published-lessons rule of the learner's own view.
  const byCourse = new Map<string, { title: string; done: string[]; last: string }>();
  for (const row of progress.data) {
    const course = row.lessons.courses;
    const entry = byCourse.get(course.id) ?? { title: course.title, done: [], last: "" };
    if (row.completed_at) entry.done.push(row.lesson_id);
    if (row.updated_at > entry.last) entry.last = row.updated_at;
    byCourse.set(course.id, entry);
  }

  let courses: UserCourseProgress[] = [];
  if (byCourse.size > 0) {
    const lessons = await db
      .from("lessons")
      .select("id, course_id")
      .in("course_id", [...byCourse.keys()])
      .eq("status", "published");
    if (lessons.error) throw new Error(`Could not load lessons: ${lessons.error.message}`);
    courses = [...byCourse.entries()]
      .sort(([, a], [, b]) => b.last.localeCompare(a.last))
      .map(([courseId, entry]) => ({
        courseId,
        title: entry.title,
        ...courseProgress(
          lessons.data.filter((l) => l.course_id === courseId).map((l) => l.id),
          entry.done,
        ),
      }));
  }

  const payment = all.find((p) => p.status === "paid") ?? null;
  return {
    id: profile.data.id,
    fullName: profile.data.full_name,
    email: profile.data.email,
    phone: profile.data.phone,
    joinedAt: profile.data.created_at,
    lastSignInAt: authUser.data.user?.last_sign_in_at ?? null,
    payment,
    earlyAccess: profile.data.joined_free && payment === null,
    duplicates: all.filter((p) => p.status === "duplicate"),
    courses,
    lessonsCompleted: courses.reduce((sum, c) => sum + c.completed, 0),
    lessonsTotal: courses.reduce((sum, c) => sum + c.total, 0),
    certificates: certificates.data.map((row) => ({
      credentialId: row.credential_id,
      courseTitle: row.course_title,
      issuedAt: row.issued_at,
    })),
  };
}
