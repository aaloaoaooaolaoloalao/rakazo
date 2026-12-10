import type { OnboardingRole, OnboardingTone } from "./onboarding-options";
import { painForTask } from "./onboarding-options";

/** An SF Symbol and its Ionicons stand-in. */
export type OnboardingIcon = { ios: string; android: string };

const ROLE_ICONS: Record<OnboardingRole, OnboardingIcon> = {
  developer: { ios: "chevron.left.forwardslash.chevron.right", android: "code-slash" },
  owner: { ios: "storefront", android: "storefront-outline" },
  marketing: { ios: "megaphone", android: "megaphone-outline" },
  student: { ios: "graduationcap", android: "school-outline" },
  freelancer: { ios: "briefcase", android: "briefcase-outline" },
  other: { ios: "sparkles", android: "sparkles-outline" },
};

const MAIL: OnboardingIcon = { ios: "envelope", android: "mail-outline" };
const CALENDAR: OnboardingIcon = { ios: "calendar", android: "calendar-outline" };
const MORNING: OnboardingIcon = { ios: "sun.max", android: "sunny-outline" };

const PAIN_ICONS: Record<string, OnboardingIcon> = {
  bugs: { ios: "ladybug", android: "bug-outline" },
  emails: MAIL,
  email: MAIL,
  tasks: { ios: "checklist", android: "list-outline" },
  research: { ios: "magnifyingglass", android: "search-outline" },
  replies: { ios: "bubble.left.and.bubble.right", android: "chatbubbles-outline" },
  quotes: { ios: "doc.text", android: "document-text-outline" },
  scheduling: CALENDAR,
  schedule: CALENDAR,
  calendar: CALENDAR,
  bookkeeping: { ios: "banknote", android: "cash-outline" },
  campaigns: { ios: "megaphone", android: "megaphone-outline" },
  content: { ios: "pencil.line", android: "create-outline" },
  social: { ios: "heart.text.square", android: "heart-outline" },
  reporting: { ios: "chart.bar", android: "bar-chart-outline" },
  deadlines: { ios: "alarm", android: "alarm-outline" },
  notes: { ios: "note.text", android: "reader-outline" },
  clients: { ios: "person.2", android: "people-outline" },
  invoices: { ios: "doc.plaintext", android: "receipt-outline" },
  proposals: { ios: "doc.richtext", android: "document-outline" },
};

const TONE_ICONS: Record<OnboardingTone, OnboardingIcon> = {
  short: { ios: "bolt", android: "flash-outline" },
  friendly: { ios: "face.smiling", android: "happy-outline" },
  detailed: { ios: "text.alignleft", android: "reader-outline" },
};

export function roleIcon(role: string): OnboardingIcon {
  return ROLE_ICONS[role as OnboardingRole] ?? ROLE_ICONS.other;
}

export function painIcon(pain: string): OnboardingIcon {
  return PAIN_ICONS[pain] ?? ROLE_ICONS.other;
}

export function taskIcon(task: string): OnboardingIcon {
  const pain = painForTask(task);
  return pain ? painIcon(pain) : MORNING;
}

export function toneIcon(tone: string): OnboardingIcon {
  return TONE_ICONS[tone as OnboardingTone] ?? TONE_ICONS.friendly;
}
