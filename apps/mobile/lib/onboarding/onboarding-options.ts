import { BOT_AVATAR_SHAPE_COUNT } from "@rakazo/contracts";

export const ONBOARDING_ROLES = [
  "developer",
  "owner",
  "marketing",
  "student",
  "freelancer",
  "other",
] as const;

export type OnboardingRole = (typeof ONBOARDING_ROLES)[number];

export const ONBOARDING_TONES = ["short", "friendly", "detailed"] as const;

export type OnboardingTone = (typeof ONBOARDING_TONES)[number];

export type OnboardingAnswers = {
  name: string;
  role: OnboardingRole | null;
  roleOther: string;
  pains: string[];
  tools: string[];
  tasks: string[];
  taskOther: string;
  agentName: string;
  tone: OnboardingTone;
  /** The studio shape picked on the agent step; null keeps the one the answers suggest. */
  shape: number | null;
};

export const EMPTY_ONBOARDING_ANSWERS: OnboardingAnswers = {
  name: "",
  role: null,
  roleOther: "",
  pains: [],
  tools: [],
  tasks: [],
  taskOther: "",
  agentName: "",
  tone: "friendly",
  shape: null,
};

const PAINS: Record<OnboardingRole, readonly string[]> = {
  developer: ["bugs", "emails", "tasks", "research"],
  owner: ["replies", "quotes", "scheduling", "bookkeeping"],
  marketing: ["campaigns", "content", "social", "reporting"],
  student: ["deadlines", "notes", "research", "email"],
  freelancer: ["clients", "invoices", "proposals", "schedule"],
  other: ["email", "tasks", "calendar", "research"],
};

const TOOLS: Record<OnboardingRole, readonly string[]> = {
  developer: ["gmail", "github", "slack", "linear"],
  owner: ["gmail", "whatsapp", "calendar", "sheets"],
  marketing: ["gmail", "notion", "instagram", "analytics"],
  student: ["gmail", "docs", "calendar", "notion"],
  freelancer: ["gmail", "calendar", "drive", "notion"],
  other: ["gmail", "calendar", "docs", "slack"],
};

type SuggestionRule = {
  id: string;
  pain?: string;
  tool?: string;
};

const SUGGESTIONS: Record<OnboardingRole, readonly SuggestionRule[]> = {
  developer: [
    { id: "summarize-email", pain: "emails", tool: "gmail" },
    { id: "triage-bugs", pain: "bugs" },
    { id: "track-tasks", pain: "tasks" },
    { id: "research-brief", pain: "research" },
    { id: "morning-standup" },
  ],
  owner: [
    { id: "draft-replies", pain: "replies" },
    { id: "prepare-quotes", pain: "quotes" },
    { id: "watch-schedule", pain: "scheduling", tool: "calendar" },
    { id: "bookkeeping-reminders", pain: "bookkeeping" },
    { id: "morning-inbox" },
  ],
  marketing: [
    { id: "campaign-check", pain: "campaigns" },
    { id: "content-ideas", pain: "content" },
    { id: "social-roundup", pain: "social", tool: "instagram" },
    { id: "weekly-report", pain: "reporting" },
    { id: "inbox-digest" },
  ],
  student: [
    { id: "deadline-watch", pain: "deadlines", tool: "calendar" },
    { id: "notes-recap", pain: "notes" },
    { id: "study-research", pain: "research" },
    { id: "class-email", pain: "email", tool: "gmail" },
    { id: "morning-plan" },
  ],
  freelancer: [
    { id: "client-followup", pain: "clients", tool: "gmail" },
    { id: "invoice-nudge", pain: "invoices" },
    { id: "proposal-draft", pain: "proposals" },
    { id: "week-schedule", pain: "schedule", tool: "calendar" },
    { id: "morning-clients" },
  ],
  other: [
    { id: "email-digest", pain: "email", tool: "gmail" },
    { id: "task-list", pain: "tasks" },
    { id: "day-calendar", pain: "calendar", tool: "calendar" },
    { id: "research-note", pain: "research" },
    { id: "morning-brief" },
  ],
};

export function painsForRole(role: OnboardingRole | null): readonly string[] {
  return role ? PAINS[role] : [];
}

export function toolsForRole(role: OnboardingRole | null): readonly string[] {
  return role ? TOOLS[role] : [];
}

function ruleMatches(rule: SuggestionRule, pains: readonly string[], tools: readonly string[]) {
  if (rule.pain && !pains.includes(rule.pain)) return false;
  if (rule.tool && !tools.includes(rule.tool)) return false;
  return true;
}

/** Two or three task ids from the role, the chosen pains, and the chosen tools. */
export function onboardingSuggestions(answers: {
  role: OnboardingRole | null;
  pains: readonly string[];
  tools: readonly string[];
}): string[] {
  const { role, pains, tools } = answers;
  if (!role) return [];
  const rules = SUGGESTIONS[role];
  const matched = rules.filter(
    (rule) => (rule.pain || rule.tool) && ruleMatches(rule, pains, tools),
  );
  const fallback = rules.filter((rule) => !rule.pain && !rule.tool);
  const picked = [...matched, ...fallback].slice(0, 3);
  return picked.map((rule) => rule.id);
}

const ROLE_SHAPE: Record<OnboardingRole, number> = {
  developer: 5,
  owner: 2,
  marketing: 4,
  student: 6,
  freelancer: 7,
  other: 0,
};

/** Only the shapes the look picker offers, so a suggested or shuffled shape is always one it shows. */
export const SHAPE_COUNT = BOT_AVATAR_SHAPE_COUNT;

/** Keeps a Hebrew name and the English "'s agent" in one left-to-right run. */
function leftToRight(value: string): string {
  return `\u2066${value}\u2069`;
}

export function suggestedAgentName(name: string): string {
  const trimmed = name.trim();
  return trimmed ? leftToRight(`${trimmed}'s agent`) : "Agent";
}

/** Every task the role can hand to the agent. */
export function helpForRole(role: OnboardingRole | null): readonly string[] {
  if (!role) return [];
  return SUGGESTIONS[role].map((rule) => rule.id);
}

/** The shape the answers suggest until one is picked on the agent step. */
export function shapeForAnswers(role: OnboardingRole | null, tasks: readonly string[]): number {
  const base = role ? ROLE_SHAPE[role] : 0;
  const extra = tasks.reduce((sum, id) => sum + id.length, 0) % 3;
  return (base + extra) % SHAPE_COUNT;
}

export function keptIds(selected: readonly string[], allowed: readonly string[]): string[] {
  return selected.filter((id) => allowed.includes(id));
}

/** The pain a task answers, so the task can share its icon; morning briefs have none. */
export function painForTask(id: string): string | null {
  for (const rules of Object.values(SUGGESTIONS)) {
    const rule = rules.find((item) => item.id === id);
    if (rule) return rule.pain ?? null;
  }
  return null;
}

/** A shape other than `current`, for the agent's tap-to-shuffle. */
export function otherShape(current: number, random = Math.random): number {
  return (current + 1 + Math.floor(random() * (SHAPE_COUNT - 1))) % SHAPE_COUNT;
}
