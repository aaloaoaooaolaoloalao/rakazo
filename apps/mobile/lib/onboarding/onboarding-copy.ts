import { useLingui } from "@lingui/react/macro";
import type { OnboardingAnswers, OnboardingRole, OnboardingTone } from "./onboarding-options";
import { suggestedAgentName } from "./onboarding-options";

export function useOnboardingLabels() {
  const { t } = useLingui();
  const roles: Record<OnboardingRole, string> = {
    developer: t`Developer`,
    owner: t`Small business owner`,
    marketing: t`Marketing & content`,
    student: t`Student`,
    freelancer: t`Freelancer`,
    other: t`Other`,
  };
  const pains: Record<string, string> = {
    bugs: t`Bugs and incidents`,
    emails: t`Too many emails`,
    tasks: t`Task tracking`,
    research: t`Tech research`,
    replies: t`Customer replies`,
    quotes: t`Quotes and estimates`,
    scheduling: t`Scheduling`,
    bookkeeping: t`Bookkeeping`,
    campaigns: t`Campaigns to keep moving`,
    content: t`Content to draft`,
    social: t`Social posts`,
    reporting: t`Reporting`,
    deadlines: t`Deadlines`,
    notes: t`Notes and readings`,
    email: t`Email`,
    clients: t`Client messages`,
    invoices: t`Invoices`,
    proposals: t`Proposals`,
    schedule: t`My schedule`,
    calendar: t`Calendar`,
  };
  const tools: Record<string, string> = {
    gmail: t`Gmail`,
    github: t`GitHub`,
    slack: t`Slack`,
    linear: t`Linear`,
    whatsapp: t`WhatsApp`,
    calendar: t`Calendar`,
    sheets: t`Spreadsheets`,
    notion: t`Notion`,
    instagram: t`Instagram`,
    analytics: t`Analytics`,
    docs: t`Docs`,
    drive: t`Drive`,
  };
  const tasks: Record<string, string> = {
    "summarize-email": t`Summarize important emails every morning`,
    "triage-bugs": t`Watch new bugs and tell me what matters`,
    "track-tasks": t`Keep my task list moving`,
    "research-brief": t`Pull a short research brief when I ask`,
    "morning-standup": t`Give me a morning standup`,
    "draft-replies": t`Draft customer replies for me to send`,
    "prepare-quotes": t`Help me prepare quotes`,
    "watch-schedule": t`Watch the schedule and flag clashes`,
    "bookkeeping-reminders": t`Remind me what bookkeeping is waiting`,
    "morning-inbox": t`Summarize the morning inbox`,
    "campaign-check": t`Check which campaigns need a push`,
    "content-ideas": t`Suggest content from what I am working on`,
    "social-roundup": t`Round up social posts that need a reply`,
    "weekly-report": t`Draft a short weekly report`,
    "inbox-digest": t`Summarize important emails`,
    "deadline-watch": t`Remind me before deadlines`,
    "notes-recap": t`Recap my notes into something I can review`,
    "study-research": t`Help me research a topic`,
    "class-email": t`Summarize school email`,
    "morning-plan": t`Plan my morning`,
    "client-followup": t`Draft follow-ups to clients`,
    "invoice-nudge": t`Remind me about invoices`,
    "proposal-draft": t`Help draft proposals`,
    "week-schedule": t`Lay out my week`,
    "morning-clients": t`Summarize client email every morning`,
    "email-digest": t`Summarize important emails every morning`,
    "task-list": t`Keep a short task list`,
    "day-calendar": t`Tell me what is on today`,
    "research-note": t`Save a short research note`,
    "morning-brief": t`Give me a morning brief`,
  };
  const tones: Record<OnboardingTone, string> = {
    short: t`Short & direct`,
    friendly: t`Friendly`,
    detailed: t`Detailed`,
  };
  return { roles, pains, tools, tasks, tones };
}

export function useOnboardingScreenCopy(answers: OnboardingAnswers) {
  const { t } = useLingui();
  const name = answers.name.trim();
  const roleQuestion = name ? t`Nice to meet you, ${name}. What do you do?` : t`What do you do?`;
  return {
    welcomeTitle: t`A personal AI agent that works for you, even when you're away`,
    welcomeBody: t`Four helpers stay with you. You only tell them what matters.`,
    nameTitle: t`What's your name?`,
    nameBody: t`Your agent will use it when it talks to you.`,
    roleTitle: roleQuestion,
    roleBody: t`Pick the closest one. You can change this later.`,
    painTitle: t`What takes the most time?`,
    painBody: t`Pick everything that fits.`,
    toolsTitle: t`Which tools do you use?`,
    toolsBody: t`This is only so the suggestions fit. Nothing connects yet.`,
    tasksTitle: t`What should your agent do?`,
    tasksBody: t`Pick a few, or write your own.`,
    lookTitle: t`Name your agent`,
    lookBody: t`Pick a tone, a shape, and a color.`,
    summaryTitle: t`Here's your agent`,
    summaryBody: t`Create it when it looks right.`,
    notifyTitle: t`Your agent will update you when something's ready`,
    notifyBody: t`Allow notifications, or decide later.`,
    start: t`Let's start`,
    continue: t`Continue`,
    create: t`Create agent`,
    creating: t`Creating…`,
    allow: t`Allow`,
    later: t`Maybe later`,
    skip: t`Skip`,
    back: t`Back`,
    otherPlaceholder: t`Tell us in a few words`,
    taskPlaceholder: t`Write your own`,
    agentNameLabel: t`Agent name`,
  };
}

export function useOpeningMessage(answers: OnboardingAnswers): string {
  const { t } = useLingui();
  const labels = useOnboardingLabels();
  const name = answers.name.trim();
  const role = answers.role ? labels.roles[answers.role] : "";
  const other = answers.roleOther.trim();
  const roleText = answers.role === "other" && other ? other : role;
  const chosen = answers.tasks.map((id) => labels.tasks[id]).filter(Boolean);
  const custom = answers.taskOther.trim();
  if (custom) chosen.push(custom);
  const work = chosen.join(", ");
  const tone =
    answers.tone === "short"
      ? t`Keep replies short and direct.`
      : answers.tone === "detailed"
        ? t`Give detailed replies.`
        : t`Keep a friendly tone.`;
  const who = name ? t`My name is ${name}.` : t`I have not shared my name.`;
  const job = roleText ? t`I work as ${roleText}.` : t`I have not picked a role.`;
  const jobs = work ? t`Please help with: ${work}.` : t`Ask me what to help with first.`;
  return t`${who} ${job} ${jobs} ${tone}`;
}

export function agentNameFor(answers: OnboardingAnswers): string {
  return answers.agentName.trim() || suggestedAgentName(answers.name);
}
