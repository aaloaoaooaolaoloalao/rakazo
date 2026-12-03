import { isApprovalAskBlock, isSecretAskBlock } from "@rakazo/core";
import type { MobileMessage } from "../api/mobile-types";
import { isCenteredAgentEvent, THREAD_COLUMN_GUTTER } from "./message-presentation";

const COLUMN_PADDING = THREAD_COLUMN_GUTTER * 2;

/** Sizes a message's column: wide asks and centered events fill it, minus the avatar gutter. */
export function messageRowLayout(
  blocks: MobileMessage["blocks"],
  {
    activityBotId,
    inGroup,
    columnWidth,
  }: {
    activityBotId?: string;
    inGroup: boolean;
    columnWidth: number;
  },
) {
  const wideAsk = blocks.some(isSecretAskBlock);
  const outgoingDraft = blocks.some((block) => block.kind === "ask" && block.outgoingDraft);
  const centered = isCenteredAgentEvent(blocks);
  const full = wideAsk || centered;
  const fillsBubble =
    !outgoingDraft &&
    blocks.some(
      (block) =>
        block.kind === "app_connect" ||
        block.kind === "feedback_receipt" ||
        block.kind === "mcp_approval" ||
        block.kind === "tool_question" ||
        block.kind === "app" ||
        block.kind === "page" ||
        (block.kind === "ask" &&
          block.status !== "answered" &&
          Boolean(block.actions?.length) &&
          !isApprovalAskBlock(block) &&
          !block.instructionUpdate &&
          !block.settingsUpdate),
    );
  const gutter = activityBotId ? (inGroup ? 28 : 36) : 0;
  return {
    width: full
      ? "100%"
      : outgoingDraft
        ? "86%"
        : fillsBubble && !activityBotId
          ? "90%"
          : undefined,
    maxWidth: full ? "100%" : outgoingDraft ? "86%" : activityBotId ? undefined : "90%",
    // A centered event is one line, so its menu host spans the column instead of the text.
    // An outgoing draft stays wide on the agent's side, short of the user's bubbles.
    menuFullWidth: wideAsk || outgoingDraft || fillsBubble || centered,
    menuMaxWidth: outgoingDraft
      ? Math.round((columnWidth - COLUMN_PADDING - gutter) * 0.86)
      : wideAsk
        ? columnWidth - COLUMN_PADDING - gutter
        : centered
          ? columnWidth - COLUMN_PADDING
          : activityBotId
            ? columnWidth - COLUMN_PADDING - gutter
            : (columnWidth - COLUMN_PADDING) * 0.9,
  } as const;
}
