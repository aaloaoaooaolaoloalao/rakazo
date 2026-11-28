import type { SparkMood, SparkShape } from "@rakazo/core";
import { botColors } from "@rakazo/ui-tokens";

export type OnboardingPose = {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  mood: SparkMood;
};

export type OnboardingCastMember = {
  id: "you" | "mail" | "calendar" | "builder";
  shape: SparkShape;
  color: string;
};

export const ONBOARDING_CAST: readonly OnboardingCastMember[] = [
  { id: "you", shape: "blob", color: botColors[4] },
  { id: "mail", shape: "squircle", color: botColors[1] },
  { id: "calendar", shape: "teardrop", color: botColors[3] },
  { id: "builder", shape: "cloud", color: botColors[0] },
];

function pose(
  x: number,
  y: number,
  scale = 1,
  opacity = 1,
  mood: SparkMood = "idle",
): OnboardingPose {
  return { x, y, scale, opacity, mood };
}

function away(x: number): OnboardingPose {
  return pose(x, 0.2, 0.3, 0);
}

export type OnboardingStageKind =
  | "welcome"
  | "listening"
  | "around"
  | "burden"
  | "mailCalendar"
  | "team"
  | "hero"
  | "building"
  | "celebrate"
  | "calm";

const POSES: Record<OnboardingStageKind, readonly OnboardingPose[]> = {
  welcome: [
    pose(0, 0.2, 1, 1, "working"),
    pose(-0.58, -0.05, 0.7),
    pose(0.58, -0.05, 0.7, 1, "working"),
    away(0),
  ],
  listening: [
    pose(0, 0.1, 1.2),
    pose(-0.7, 0.45, 0.5, 0.7),
    pose(0.7, 0.45, 0.5, 0.7),
    pose(0, -0.65, 0.45, 0.7),
  ],
  around: [
    pose(0, 0.12, 1.05, 1, "working"),
    pose(-0.62, 0.32, 0.65),
    pose(0.62, 0.32, 0.65),
    pose(0, -0.55, 0.5),
  ],
  burden: [pose(0, 0.15, 1.15, 1, "needsInput"), away(-1.2), away(1.2), away(0)],
  mailCalendar: [
    pose(0, 0.08, 0.85),
    pose(-0.55, 0.28, 0.9, 1, "working"),
    pose(0.55, 0.28, 0.9),
    away(0),
  ],
  team: [
    pose(0, 0.1, 1, 1, "working"),
    pose(-0.62, 0.3, 0.7, 1, "working"),
    pose(0.62, 0.3, 0.7),
    pose(0, -0.62, 0.55, 1, "working"),
  ],
  hero: [away(-0.4), away(0.4), away(-0.8), away(0.8)],
  building: [
    pose(-0.7, 0.4, 0.4, 0.4, "working"),
    pose(0.7, 0.4, 0.4, 0.4, "working"),
    pose(-0.7, -0.4, 0.4, 0.4, "working"),
    pose(0.7, -0.4, 0.4, 0.4, "working"),
  ],
  celebrate: [
    pose(0, 0.1, 1.15, 1, "working"),
    pose(-0.6, 0.3, 0.75, 1, "working"),
    pose(0.6, 0.3, 0.75, 1, "working"),
    pose(0, -0.6, 0.6, 1, "working"),
  ],
  calm: [
    pose(0, 0.1, 0.9),
    pose(-0.7, 0.4, 0.5, 0.5),
    pose(0.7, 0.4, 0.5, 0.5),
    pose(0, -0.6, 0.45, 0.5),
  ],
};

export function posesFor(kind: OnboardingStageKind): readonly OnboardingPose[] {
  return POSES[kind];
}

export function stageHeight(kind: OnboardingStageKind): number {
  return kind === "listening" ? 170 : 260;
}

export type OnboardingStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export function stageKindFor(
  step: OnboardingStep,
  creating: "idle" | "building" | "ready",
): OnboardingStageKind {
  switch (step) {
    case 1:
      return "welcome";
    case 2:
      return "listening";
    case 3:
      return "around";
    case 4:
      return "burden";
    case 5:
      return "mailCalendar";
    case 6:
      return "team";
    case 7:
      return "hero";
    case 8:
      return creating === "building" ? "building" : creating === "ready" ? "celebrate" : "team";
    case 9:
      return "calm";
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

export function isStoryStep(step: OnboardingStep): boolean {
  return step === 1 || step === 9;
}
