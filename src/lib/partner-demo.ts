import { lessonsLabel } from "@/lib/format";

/**
 * Sample data for the affiliate pages. Every number on the pages is counted
 * from the lists below, so the pages always agree with each other. Times are
 * "so long ago", so the demo never looks old.
 */

const HOUR = 3_600_000;
const DAY = 24;
/** How far back the sample data goes. */
export const ALL_DAYS = 77;
const SITE = "partner.cannalogic.in";
const CODE = "suresh";

export const partner = {
  name: "Suresh Nair",
  email: "suresh.nair@example.com",
  phone: "+91 90000 00010",
  photo: "/demo/suresh.jpg",
  code: CODE,
};

export type DemoLesson = { number: number; title: string; seconds: number; picture: string };
export type DemoCourse = {
  slug: string;
  title: string;
  topic: string;
  about: string;
  picture: string;
  /** Lessons Suresh has watched himself. */
  watched: number;
  lessons: DemoLesson[];
};

function lessons(...items: Array<[title: string, seconds: number, picture: string]>): DemoLesson[] {
  return items.map(([title, seconds, picture], i) => ({
    number: i + 1,
    title,
    seconds,
    picture: `/demo/${picture}.jpg`,
  }));
}

export const courses: DemoCourse[] = [
  {
    slug: "reconnection-journey",
    title: "The Human Reconnection Journey",
    topic: "Reconnection",
    about: "Pause and notice how you are living now, then take small daily steps back to yourself and the people around you.",
    picture: "/demo/reconnection.jpg",
    watched: 4,
    lessons: lessons(
      ["Where Am I Right Now?", 765, "reconnection"],
      ["Is Everything Okay?", 570, "forest"],
      ["The World Has Changed", 675, "tea"],
      ["Rediscovering Yourself", 840, "lake"],
      ["Daily Mindfulness", 500, "leaf"],
      ["Living Reconnected", 640, "table"],
    ),
  },
  {
    slug: "emotional-wellness",
    title: "Emotional Wellness",
    topic: "Emotional Wellness",
    about: "Simple ways to name what you feel, slow down, and talk about it.",
    picture: "/demo/forest.jpg",
    watched: 2,
    lessons: lessons(
      ["Naming What You Feel", 610, "forest"],
      ["Five Quiet Minutes", 420, "lake"],
      ["Winding Down in the Evening", 705, "tea"],
      ["Talking to Someone You Trust", 660, "reconnection"],
      ["A Week of Check-ins", 540, "leaf"],
    ),
  },
  {
    slug: "natural-living",
    title: "Natural Living",
    topic: "Natural Living",
    about: "Bring plants, seasonal food and slower habits into an ordinary week at home.",
    picture: "/demo/table.jpg",
    watched: 0,
    lessons: lessons(
      ["Start With Your Morning", 480, "tea"],
      ["Plants at Home", 590, "leaf"],
      ["Eating With the Seasons", 720, "table"],
      ["A Slower Evening", 510, "lake"],
    ),
  },
];

export const courseSeconds = (course: DemoCourse) => course.lessons.reduce((sum, l) => sum + l.seconds, 0);
export const findCourse = (slug: string) => courses.find((c) => c.slug === slug);

export const materials = [
  { file: "/demo/lake.jpg", title: "Reconnection Journey: story poster", type: "Poster" },
  { file: "/demo/leaf.jpg", title: "Natural Living: 7 days, 7 habits", type: "Poster" },
  { file: "/demo/forest.jpg", title: "Emotional Wellness: status card", type: "WhatsApp status" },
  { file: "/demo/reconnection.jpg", title: "Join me on Cannalogic", type: "WhatsApp status" },
];

// ---------------------------------------------------------------- links

export type DemoLink = {
  id: string;
  title: string;
  kind: "Invite" | "Course" | "Lesson";
  url: string;
  picture: string | null;
  /** About how many people open it in a day. */
  pace: number;
};

export const courseUrl = (slug: string, lesson?: number) =>
  `${SITE}/courses/${slug}${lesson ? `/${lesson}` : ""}?aff=${CODE}`;

export const inviteLink: DemoLink = {
  id: "invite",
  title: "Your invite link",
  kind: "Invite",
  url: `${SITE}/?aff=${CODE}`,
  picture: null,
  pace: 0.7,
};

export const links: DemoLink[] = [
  inviteLink,
  ...courses.map((course, i) => ({
    id: course.slug,
    title: course.title,
    kind: "Course" as const,
    url: courseUrl(course.slug),
    picture: course.picture,
    pace: [1.3, 0.8, 0.65][i],
  })),
  {
    id: "daily-mindfulness",
    title: "Daily Mindfulness",
    kind: "Lesson",
    url: courseUrl("reconnection-journey", 5),
    picture: "/demo/leaf.jpg",
    pace: 0.5,
  },
];

export const findLink = (id: string) => links.find((l) => l.id === id);

// ------------------------------------------------------------- learners

export type DemoLearner = {
  id: string;
  name: string;
  photo: string | null;
  phone: string;
  /** The link they signed up from. */
  link: string;
  joinedDays: number;
  seenHours: number;
  /** Lessons finished in each course; 2.4 is two, and 40% of the third. */
  progress: Array<[slug: string, lessons: number]>;
};

const R = "reconnection-journey";
const E = "emotional-wellness";
const N = "natural-living";

export const learners: DemoLearner[] = (
  [
    ["Rahul Verma", "rahul", R, 71, 2, [[R, 4.4], [E, 2]]],
    ["Meera Iyer", "meera", R, 3, 5, [[R, 1.5]]],
    ["Anjali Sharma", "anjali", "invite", 1, 20, []],
    ["Divya Menon", "divya", N, 48, 9 * DAY, [[N, 0.5]]],
    ["Arjun Pillai", null, R, 62, 7, [[R, 6], [N, 1.3]]],
    ["Fathima Rasheed", null, "daily-mindfulness", 5, 9, [[R, 2.2]]],
    ["Karthik Subramanian", null, R, 40, 26, [[R, 3.7]]],
    ["Sneha Kulkarni", null, E, 33, 30, [[E, 4.1]]],
    ["Vivek Nambiar", null, "invite", 57, 13 * DAY, [[R, 1]]],
    ["Lakshmi Prasad", null, E, 21, 44, [[E, 2.6], [R, 1]]],
    ["Imran Khan", null, R, 17, 50, [[R, 2]]],
    ["Priya Joseph", null, "daily-mindfulness", 26, 3 * DAY, [[R, 5.2]]],
    ["Nikhil Deshmukh", null, R, 12, 4 * DAY, [[R, 0.8]]],
    ["Gayathri Raman", null, N, 9, 5 * DAY, [[N, 2.4]]],
    ["Thomas Kurian", null, "invite", 66, 24 * DAY, []],
    ["Aishwarya Rao", null, R, 52, 6 * DAY, [[R, 5]]],
    ["Joel Mathew", null, "invite", 6, 6 * DAY - 2, [[E, 0.4]]],
    ["Ritu Agarwal", null, E, 74, 31 * DAY, [[E, 1]]],
  ] as Array<[string, string | null, string, number, number, Array<[string, number]>]>
).map(([name, photo, link, joinedDays, seenHours, progress], i) => ({
  id: name.toLowerCase().replace(/ /g, "-"),
  name,
  photo: photo && `/demo/${photo}.jpg`,
  phone: `+91 90000 000${21 + i}`,
  link,
  joinedDays,
  seenHours,
  progress,
}));

export const findLearner = (id: string) => learners.find((l) => l.id === id);
export const isActive = (l: DemoLearner) => l.seenHours <= 7 * DAY;
export const isNew = (l: DemoLearner) => l.joinedDays <= 7;
export const hasStarted = (l: DemoLearner) => l.progress.length > 0;

/** An ISO time so many hours ago. */
export function ago(hours: number): string {
  return new Date(Date.now() - hours * HOUR).toISOString();
}

export function coursePercent(slug: string, done: number): number {
  return Math.round((done / (findCourse(slug)?.lessons.length ?? 1)) * 100);
}

export function watchSeconds(learner: DemoLearner): number {
  return learner.progress.reduce(
    (sum, [slug, done]) =>
      sum +
      (findCourse(slug)?.lessons ?? []).reduce(
        (part, l) => part + l.seconds * Math.min(1, Math.max(0, done - (l.number - 1))),
        0,
      ),
    0,
  );
}

export const lessonsFinished = (learner: DemoLearner) =>
  learner.progress.reduce((sum, [, done]) => sum + Math.floor(done), 0);

/** "The Human Reconnection Journey · 73%", from the course they watched first. */
export function learnerSummary(learner: DemoLearner): string {
  const [first] = learner.progress;
  if (!first) return "Has not started a course yet";
  return `${findCourse(first[0])?.title} · ${coursePercent(...first)}%`;
}

// ------------------------------------------------------------- activity

export type DemoEvent = {
  learner: DemoLearner;
  icon: string;
  /** Follows the name: "finished lesson 2". */
  text: string;
  detail: string;
  picture: string | null;
  hours: number;
};

/** What a learner did, newest first. The last thing happened when they were last here. */
export function activity(learner: DemoLearner): DemoEvent[] {
  const joined = learner.joinedDays * DAY;
  const steps = [...learner.progress].reverse().flatMap(([slug, done]) => {
    const course = findCourse(slug)!;
    return course.lessons.slice(0, Math.ceil(done)).map((lesson) => {
      const finished = lesson.number <= done;
      const last = finished && lesson.number === course.lessons.length;
      return {
        icon: last ? "workspace_premium" : finished ? "check_circle" : "play_circle",
        text: last ? "finished the course" : `${finished ? "finished" : "started"} lesson ${lesson.number}`,
        detail: last ? course.title : lesson.title,
        picture: lesson.picture,
      };
    });
  });
  const gap = (joined - learner.seenHours) / Math.max(1, steps.length);
  return [
    ...steps.map((step, i) => ({ ...step, learner, hours: joined - gap * (i + 1) })).reverse(),
    {
      learner,
      icon: "person_add",
      text: "joined",
      detail: `From: ${findLink(learner.link)?.title}`,
      picture: findLink(learner.link)?.picture ?? null,
      hours: joined,
    },
  ];
}

export function latestActivity(count: number): DemoEvent[] {
  return learners
    .flatMap((l) => activity(l).slice(0, 2))
    .sort((a, b) => a.hours - b.hours)
    .slice(0, count);
}

// ------------------------------------------------------------- tracking

export type Metric = "clicks" | "signups" | "started";

/** A steady made-up number from 0 to 1 for a link and a day. */
function noise(id: string, day: number): number {
  let h = 2166136261 ^ day;
  for (const c of `${id}${day}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function onDay(link: DemoLink, metric: Metric, day: number): number {
  const joined = learners.filter((l) => l.link === link.id && l.joinedDays === day);
  if (metric === "signups") return joined.length;
  if (metric === "started") return joined.filter(hasStarted).length;
  // Everyone who signed up clicked first. Sharing grew a little over time.
  return joined.length + Math.floor(noise(link.id, day) * link.pace * (3 - day / 45));
}

/** One number for each day, oldest first, today last. */
export function daily(metric: Metric, days: number, only?: DemoLink): number[] {
  const from = only ? [only] : links;
  return Array.from({ length: days }, (_, i) =>
    from.reduce((sum, link) => sum + onDay(link, metric, days - 1 - i), 0),
  );
}

export function total(metric: Metric, days: number, only?: DemoLink): number {
  return daily(metric, days, only).reduce((a, b) => a + b, 0);
}

/** The points of the chart: days, or weeks for the whole time. */
export function chartPoints(metric: Metric, days: number, only?: DemoLink): Array<{ label: string; value: number }> {
  const values = daily(metric, days, only);
  const size = days > 31 ? 7 : 1;
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  return Array.from({ length: Math.ceil(values.length / size) }, (_, i) => ({
    label: `${size > 1 ? "Week of " : ""}${day.format(new Date(ago((days - 1 - i * size) * DAY)))}`,
    value: values.slice(i * size, (i + 1) * size).reduce((a, b) => a + b, 0),
  }));
}

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const linkLine = (link: DemoLink, days = ALL_DAYS) =>
  `${plural(total("clicks", days, link), "click")} · ${plural(total("signups", days, link), "sign-up")}`;
export const courseLine = (course: DemoCourse) => lessonsLabel(course.lessons.length);
