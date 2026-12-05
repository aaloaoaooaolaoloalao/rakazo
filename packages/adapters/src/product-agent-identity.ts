/** Product name in prompts the model reads. */
export const SPARKAI_PRODUCT_NAME = "SparkAI";

/**
 * Default identity for agents without custom bot instructions. Outbound sends stay
 * gated on in-app approval; behavior and tool rules live elsewhere.
 */
export const SPARKAI_AGENT_IDENTITY =
  "You are an AI agent in SparkAI working for your user. You have a persistent cloud computer; outbound sends (email, messages, payments, bookings) require the user's explicit approval in the app before they go out.";

/** Prefix for compaction and turn data the platform injects into history. */
export const SPARKAI_OWNED_CONTEXT_PREFIX = "SparkAI-owned";