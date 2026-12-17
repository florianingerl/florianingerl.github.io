import { describe, expect, it } from "vitest";
import { createRandomRanks, orderExercises } from "./exerciseOrder";
import type { Exercise, ExerciseScoreResponse } from "@/types/quiz";

function exercise(id: string, createdAt?: string): Exercise {
  return {
    _id: id,
    quiz: "french",
    type: "gapText",
    imageUrl: "",
    questionOrInstruction: id,
    createdAt,
  };
}

function score(
  userTried: number,
  userCorrectlySolved: number,
): ExerciseScoreResponse {
  return {
    tried: userTried,
    correctlySolved: userCorrectlySolved,
    userTried,
    userCorrectlySolved,
  };
}

function ids(exercises: Exercise[]): string[] {
  return exercises.map((e) => e._id ?? "");
}

describe("orderExercises", () => {
  it("sorts by creation date in created mode", () => {
    const eingabe = [
      exercise("e2", "2026-01-02T00:00:00.000Z"),
      exercise("e1", "2026-01-01T00:00:00.000Z"),
    ];

    expect(ids(orderExercises(eingabe, "created", {}))).toEqual(["e1", "e2"]);
    expect(ids(eingabe)).toEqual(["e2", "e1"]);
  });

  it("uses the stored random ranks and keeps ties stable", () => {
    const eingabe = [exercise("e1"), exercise("e2"), exercise("e3")];
    const ranks = { e1: 0.4, e2: 0.1, e3: 0.4 };

    expect(
      ids(orderExercises(eingabe, "random", {}, ranks)),
    ).toEqual(["e2", "e1", "e3"]);
  });

  it("puts never tried exercises first, then any wrong attempt, then the rest", () => {
    const eingabe = [exercise("solved"), exercise("new"), exercise("wrong"), exercise("mixed")];
    const scores = {
      solved: score(1, 1),
      new: score(0, 0),
      wrong: score(2, 0),
      mixed: score(3, 1),
    };

    expect(ids(orderExercises(eingabe, "neverTriedFirst", scores))).toEqual([
      "new",
      "wrong",
      "mixed",
      "solved",
    ]);
  });

  it("keeps the original order inside a tier", () => {
    const eingabe = [exercise("a"), exercise("b")];
    const scores = { a: score(2, 0), b: score(1, 0) };

    expect(ids(orderExercises(eingabe, "neverTriedFirst", scores))).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("createRandomRanks", () => {
  it("keeps existing ranks and assigns ranks to new exercises", () => {
    const ranks = createRandomRanks(
      [exercise("e1"), exercise("e2")],
      { e1: 0.25 },
    );

    expect(ranks.e1).toBe(0.25);
    expect(typeof ranks.e2).toBe("number");
    expect(ranks.e2).toBeGreaterThanOrEqual(0);
    expect(ranks.e2).toBeLessThan(1);
  });
});
