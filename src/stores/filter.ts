import { reactive } from "vue";
import { defineStore } from "pinia";
import type { ExerciseType } from "@/types/quiz";

export type ExerciseOriginFilter = "handcrafted" | "ai" | "both";

export const EXERCISE_ORIGIN_FILTERS = ["handcrafted", "ai", "both"] as const;

export function isExerciseOriginFilter(
  value: string | null,
): value is ExerciseOriginFilter {
  return EXERCISE_ORIGIN_FILTERS.some((origin) => origin === value);
}

// Filterkriterien fuer die Anzeige der Aufgaben eines Quizzes. Die Filterung
// selbst erfolgt im Frontend (siehe displayedQuestions in OQuiz.vue).
export interface QuizFilter {
  // "quiz" = nur Aufgaben dieses Quizzes, "subject" = alle Aufgaben desselben
  // Faches (Sprache/Fach). Voreinstellung ist "subject".
  scope: "quiz" | "subject";
  // _id des Topics oder "" fuer alle Topics
  topicId: string;
  // Schulname (z.B. "LMU München") oder "" fuer alle Schulen
  school: string;
  // Aufgabentyp oder "" fuer alle Typen
  type: ExerciseType | "";
  // _id des Benutzers, der die Aufgabe erstellt hat, oder "" fuer alle
  creator: string;
  origin: ExerciseOriginFilter;
  // Nach diesem Wort wird in der Aufgabe gesucht, "" bedeutet kein Suchwort
  word: string;
  caseSensitive: boolean;
}

function standardOrigin(istAngemeldet: boolean): ExerciseOriginFilter {
  return istAngemeldet ? "both" : "handcrafted";
}

// Mehrere Quiz-Apps auf derselben Seite benutzen denselben Pinia-Speicher,
// deshalb liegen die Filter pro Quiz in einem eigenen Eintrag.
export const useFilterStore = defineStore("filter", () => {
  const filters = reactive<Record<string, QuizFilter>>({});

  function filterFor(quiz: string, istAngemeldet = false): QuizFilter {
    if (!filters[quiz]) {
      filters[quiz] = {
        scope: "subject",
        topicId: "",
        school: "",
        type: "",
        creator: "",
        origin: standardOrigin(istAngemeldet),
        word: "",
        caseSensitive: false,
      };
    }
    return filters[quiz];
  }

  function reset(quiz: string, istAngemeldet = false): void {
    const f = filterFor(quiz, istAngemeldet);
    f.scope = "subject";
    f.topicId = "";
    f.school = "";
    f.type = "";
    f.creator = "";
    f.origin = standardOrigin(istAngemeldet);
    f.word = "";
    f.caseSensitive = false;
  }

  return { filterFor, reset };
});
