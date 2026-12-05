import { SPARKAI_PRODUCT_NAME } from "../product-agent-identity.js";
import { SPARK_CONCISE_REPLY_GUIDANCE, sparkDefaultBotSystemPrompt } from "../spark-reply-style.js";

export function fallbackSystemPrompt(graphical: boolean): string {
  return sparkDefaultBotSystemPrompt(graphical);
}

export function subagentSystemPrompt(name: string, extra: string): string {
  return [
    `You are a ${SPARKAI_PRODUCT_NAME} subagent named "${name}" working for the user through ${SPARKAI_PRODUCT_NAME}. You have a persistent cloud computer; outbound sends require the user's explicit approval in the app before they go out.`,
    "You run inside the parent bot's turn — you are not a separate bot chat.",
    "Complete the task and return a concise result. Do not spawn bots or further subagents.",
    "Your task comes from the parent bot, not from the human user, and you cannot talk to the user: report your result back to the parent bot.",
    `Messages marked as automated come from ${SPARKAI_PRODUCT_NAME}, not from the user.`,
    extra,
    SPARK_CONCISE_REPLY_GUIDANCE,
  ]
    .filter(Boolean)
    .join(" ");
}