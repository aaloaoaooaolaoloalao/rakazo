// @vitest-environment jsdom
import type { ProductEvent } from "@rakazo/contracts";
import { BotAvatar, BotAvatarActivityProvider } from "@rakazo/ui-web";
import { act } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { webLogoAvatarActivity } from "./logo-avatar-activity";

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  webLogoAvatarActivity.clear();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  webLogoAvatarActivity.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const snapshot = {
  threadId: "thread-a",
  cursor: 0,
  botId: "bot-a",
  run: { id: "run-a", botId: "bot-a", status: "running" as const, trigger: "user" as const },
};
const event = (
  seq: number,
  type: ProductEvent["type"],
  payload: ProductEvent["payload"] = {},
  runId = "run-a",
): ProductEvent => ({
  id: `event-${seq}`,
  spaceId: "space-a",
  threadId: "thread-a",
  seq,
  botId: "bot-a",
  runId,
  type,
  payload,
  createdAt: "2026-10-01T00:00:00Z",
});
async function mount(status?: string) {
  await act(async () =>
    root.render(
      <BotAvatarActivityProvider source={webLogoAvatarActivity}>
        <div data-testid="live">
          <BotAvatar identity="bot-a" color="#10B981" avatarSet="rakazo" status={status} />
        </div>
        <BotAvatar identity="old-bot" color="#8B5CF6" />
        <BotAvatar identity="photo" color="data:image/png;base64,YQ==" avatarSet="rakazo" />
        <BotAvatar identity="shape" color="#8B5CF6::shape_2" avatarSet="rakazo" />
        <BotAvatar identity="explicit" color="#F97316" avatarSet="rakazo" activity="reading" />
      </BotAvatarActivityProvider>,
    ),
  );
}
const live = () => container.querySelector<HTMLCanvasElement>('[data-testid="live"] canvas')!;
/** Spark dots keep three moods. The feed's finer poses all read as work. */
function sparkMood(activity: string) {
  if (activity === "waiting") return "needsInput";
  if (activity === "idle" || activity === "error") return "idle";
  return "working";
}
it("projects production feed events into the live avatar and subscribes only live SparkAI consumers", async () => {
  const subscribe = vi.spyOn(webLogoAvatarActivity, "subscribe");
  await mount();
  expect(subscribe).toHaveBeenCalledTimes(5);
  expect(live().dataset.mood).toBe("idle");
  await act(async () => webLogoAvatarActivity.hydrate("chat", snapshot));
  const steps = [
    [event(1, "thread.meta", { activity: { thinking: true } }), "thinking"],
    [event(2, "agent.tool.called", { name: "read_file", executionId: "read" }), "reading"],
    [event(3, "agent.tool.called", { name: "computer_act", executionId: "screen" }), "computer"],
    [event(4, "agent.tool.completed", { executionId: "screen" }), "reading"],
    [event(5, "agent.tool.completed", { executionId: "read" }), "working"],
    [event(6, "thread.meta", { activity: { thinking: true } }), "thinking"],
    [event(7, "thread.progress", { streaming: true, delta: "A reply" }), "writing"],
    [event(8, "thread.message.created", { role: "bot" }), "working"],
    [event(9, "thread.meta", { activity: { thinking: true } }), "thinking"],
    [event(10, "thread.meta", { activity: { thinking: false } }), "working"],
    [event(11, "run.waiting_input"), "waiting"],
    [event(12, "run.failed"), "error"],
    [event(13, "run.started", { trigger: "user" }, "run-b"), "working"],
    [event(14, "thread.meta", { activity: { thinking: true } }, "run-b"), "thinking"],
    [event(15, "run.completed", {}, "run-b"), "idle"],
    [event(16, "thread.meta", { activity: { thinking: true } }, "run-b"), "idle"],
    [event(17, "run.started", { trigger: "user" }, "run-c"), "working"],
    [event(18, "thread.meta", { activity: { thinking: true } }, "run-c"), "thinking"],
    [event(19, "run.cancelled", {}, "run-c"), "idle"],
  ] as const;
  for (const [message, expected] of steps) {
    await act(async () => webLogoAvatarActivity.apply("chat", message));
    expect(live().dataset.mood).toBe(sparkMood(expected));
  }
  expect(subscribe).toHaveBeenCalledTimes(5);
});
it("retains the live pose through overlapping feed hydration, hidden updates and reconnect", async () => {
  await mount();
  await act(async () => {
    webLogoAvatarActivity.hydrate("chat", snapshot);
    webLogoAvatarActivity.apply(
      "chat",
      event(1, "agent.tool.called", { name: "read_file", executionId: "read" }),
    );
  });
  await act(async () => webLogoAvatarActivity.hydrate("call", { ...snapshot, cursor: 1 }));
  expect(live().dataset.mood).toBe("working");
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await act(async () =>
    webLogoAvatarActivity.apply(
      "chat",
      event(2, "thread.progress", { streaming: true, delta: "Reply" }),
    ),
  );
  expect(live().dataset.mood).toBe("working");
  hidden.mockReturnValue(false);
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await act(async () => {
    webLogoAvatarActivity.resetSource("chat");
    webLogoAvatarActivity.resetSource("call");
    webLogoAvatarActivity.hydrate("reconnect", { ...snapshot, cursor: 2 });
    webLogoAvatarActivity.apply(
      "reconnect",
      event(1, "agent.tool.called", { name: "read_file", executionId: "read" }),
    );
  });
  expect(live().dataset.mood).toBe("working");
});

it("keeps the spark canvas mounted through rapid live activity changes", async () => {
  await act(async () =>
    root.render(
      <BotAvatarActivityProvider source={webLogoAvatarActivity}>
        <BotAvatar identity="bot-a" color="#10B981" avatarSet="rakazo" size={22} status="running" />
      </BotAvatarActivityProvider>,
    ),
  );
  await act(async () => webLogoAvatarActivity.hydrate("chat", snapshot));
  const canvas = container.querySelector("canvas");
  for (let seq = 1; seq <= 40; seq++) {
    await act(async () =>
      webLogoAvatarActivity.apply(
        "chat",
        event(seq, "thread.meta", { activity: { thinking: seq % 2 === 0 } }),
      ),
    );
    expect(container.querySelector("canvas")).toBe(canvas);
    expect(canvas?.dataset.mood).toBe("working");
  }
});

it("renders generic work elsewhere when the open chat is idle, preserving live detail", async () => {
  await mount("running");
  await act(async () =>
    webLogoAvatarActivity.hydrate("dm", { threadId: "dm", cursor: 0, botId: "bot-a", run: null }),
  );
  expect(live().dataset.mood).toBe("working");
  await act(async () => {
    webLogoAvatarActivity.hydrate("group", snapshot);
    webLogoAvatarActivity.apply(
      "group",
      event(1, "agent.tool.called", { name: "read_file", executionId: "read" }),
    );
  });
  expect(live().dataset.mood).toBe("working");
  await act(async () => webLogoAvatarActivity.resetSource("group"));
  expect(live().dataset.mood).toBe("working");
  await mount("idle");
  expect(live().dataset.mood).toBe("idle");
});
