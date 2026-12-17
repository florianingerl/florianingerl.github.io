import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import { http, HttpResponse } from "msw";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it } from "vitest";
import { API_URL } from "@/api";
import { setToken } from "@/authToken";
import { i18n } from "@/i18n";
import { server } from "@/mocks/server";
import { useAuthStore } from "@/stores/auth";
import type { Exercise, User } from "@/types/quiz";
import OQuiz from "./OQuiz.vue";

const OExerciseStub = defineComponent({
  props: { exercise: { type: Object as () => Exercise, required: true } },
  setup(props) {
    return () =>
      h("div", { class: "exercise-stub" }, props.exercise.questionOrInstruction);
  },
});

const benutzer: User = {
  name: "Tester",
  email: "tester@example.com",
  quizSettings: { gapReadMode: "gap", exerciseOrder: "neverTriedFirst" },
};

function aufgabe(id: string, erstellt: string): Exercise {
  return {
    _id: id,
    quiz: "q1",
    subject: "english",
    type: "gapText",
    imageUrl: "",
    questionOrInstruction: id,
    gapText: "a {b} c",
    createdAt: erstellt,
  };
}

describe("OQuiz: exercise order preference", () => {
  afterEach(() => setToken(null));

  it("orders exercises with a wrong attempt before correctly solved ones", async () => {
    setToken("test-token");
    server.use(
      http.get(`${API_URL}/api/quiz`, () =>
        HttpResponse.json([
          { _id: "q1", website: "web", subject: "english", name: "english" },
        ]),
      ),
      http.get(`${API_URL}/api/auth/user`, () => HttpResponse.json(benutzer)),
      http.get(`${API_URL}/api/topic/english`, () => HttpResponse.json([])),
      http.get(`${API_URL}/api/exercise`, () =>
        HttpResponse.json([
          aufgabe("solved", "2026-01-01T00:00:00.000Z"),
          aufgabe("new", "2026-01-02T00:00:00.000Z"),
          aufgabe("wrong", "2026-01-03T00:00:00.000Z"),
          aufgabe("mixed", "2026-01-04T00:00:00.000Z"),
        ]),
      ),
      http.get(`${API_URL}/api/exercise/scores`, () =>
        HttpResponse.json({
          solved: { tried: 1, correctlySolved: 1, userTried: 1, userCorrectlySolved: 1 },
          wrong: { tried: 2, correctlySolved: 0, userTried: 2, userCorrectlySolved: 0 },
          mixed: { tried: 3, correctlySolved: 1, userTried: 3, userCorrectlySolved: 1 },
        }),
      ),
    );

    const pinia = createPinia();
    setActivePinia(pinia);
    const auth = useAuthStore();
    auth.token = "test-token";
    auth.user = { ...benutzer };

    const wrapper = mount(OQuiz, {
      props: { quiz: "english", lg: "en" },
      global: {
        plugins: [pinia, i18n],
        stubs: { OExercise: OExerciseStub },
      },
      shallow: true,
    });
    await flushPromises();

    const setupState = (wrapper.vm as unknown as { $: { setupState: Record<string, unknown> } }).$.setupState;
    const displayed = setupState.displayedQuestions as Exercise[];
    expect(displayed.map((e) => e.questionOrInstruction)).toEqual([
      "new",
      "wrong",
      "mixed",
      "solved",
    ]);
  });
});
