import type {
  Exercise,
  ExerciseOrder,
  ExerciseScoreResponse,
} from "@/types/quiz";

function zaehler(wert: unknown): number {
  if (typeof wert !== "number" || !Number.isFinite(wert)) return 0;
  return Math.max(0, Math.floor(wert));
}

function scoreRang(score?: ExerciseScoreResponse): number {
  const tried = zaehler(score?.userTried);
  const correctlySolved = zaehler(score?.userCorrectlySolved);
  if (tried === 0) return 0;
  if (tried > correctlySolved) return 1;
  return 2;
}

function createdRang(exercise: Exercise): number {
  if (!exercise.createdAt) return Number.MAX_SAFE_INTEGER;
  const zeit = Date.parse(exercise.createdAt);
  return Number.isFinite(zeit) ? zeit : Number.MAX_SAFE_INTEGER;
}

function randomRang(id: string | undefined, ranks: Record<string, number>): number {
  if (!id) return Number.MAX_SAFE_INTEGER;
  const rang = ranks[id];
  return typeof rang === "number" && Number.isFinite(rang)
    ? rang
    : Number.MAX_SAFE_INTEGER;
}

export function createRandomRanks(
  exercises: Exercise[],
  vorhanden: Record<string, number> = {},
): Record<string, number> {
  const ranks = { ...vorhanden };
  for (const exercise of exercises) {
    if (exercise._id && ranks[exercise._id] === undefined) {
      ranks[exercise._id] = Math.random();
    }
  }
  return ranks;
}

export function orderExercises(
  exercises: Exercise[],
  order: ExerciseOrder,
  scores: Record<string, ExerciseScoreResponse>,
  randomRanks: Record<string, number> = {},
): Exercise[] {
  return exercises
    .map((exercise, index) => ({ exercise, index }))
    .sort((a, b) => {
      let vergleich = 0;
      if (order === "random") {
        vergleich =
          randomRang(a.exercise._id, randomRanks) -
          randomRang(b.exercise._id, randomRanks);
      } else if (order === "neverTriedFirst") {
        vergleich =
          scoreRang(scores[a.exercise._id ?? ""]) -
          scoreRang(scores[b.exercise._id ?? ""]);
      }
      if (vergleich !== 0) return vergleich;
      vergleich = createdRang(a.exercise) - createdRang(b.exercise);
      if (vergleich !== 0) return vergleich;
      return a.index - b.index;
    })
    .map(({ exercise }) => exercise);
}
