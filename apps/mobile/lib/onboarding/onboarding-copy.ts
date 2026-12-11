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
  const toneSamples: Record<OnboardingTone, string> = {
    short: t`"Done. 3 emails need a reply."`,
    friendly: t`"Good morning! 3 emails are waiting for you today."`,
    detailed: t`"3 emails need a reply. The first is a client asking about the quote you sent."`,
  };
  return { roles, pains, tools, tasks, tones, toneSamples };
}

export function useOnboardingScreenCopy(answers: OnboardingAnswers) {
  const { t } = useLingui();
  const name = answers.name.trim();
  // The name is inserted here, so a catalog placeholder cannot show up instead of it.
  const roleTitle = name
    ? `${t`Nice to meet you`}, ${name}. ${t`What do you do?`}`
    : t`What do you do?`;
  return {
    welcome: t`Welcome to SparkAI`,
    nameTitle: t`What's your name?`,
    nameBody: t`Your agent will use it when it talks to you.`,
    roleTitle,
    roleBody: t`Pick the closest one. You can change this later.`,
    painsTitle: t`What takes most of your time?`,
    painsBody: t`Pick everything that fits.`,
    helpTitle: t`Here is what your agent can do for you`,
    helpBody: t`Pick the ones you want. You can teach it more later.`,
    toneTitle: t`How should your agent talk to you?`,
    toneBody: t`You can change this later.`,
    lookTitle: t`Your agent`,
    lookBody: t`Give it a name, a shape and a color. Tap it to try another shape.`,
    shuffleShape: t`Try another shape`,
    haveAccount: t`I have an account`,
    creatingTitle: t`Creating your agent`,
    creatingBody: t`This takes a moment.`,
    notifyTitle: t`Allow notifications`,
    notifyBody: t`So your agent can tell you when something is ready.`,
    continue: t`Continue`,
    allow: t`Allow`,
    later: t`Maybe later`,
    back: t`Back`,
    otherPlaceholder: t`Tell us in a few words`,
    agentNameLabel: t`Agent name`,
    colorLabel: t`Color`,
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
