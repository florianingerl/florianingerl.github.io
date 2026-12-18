import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h, nextTick } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_URL } from "@/api";
import { setToken } from "@/authToken";
import { i18n } from "@/i18n";
import { server } from "@/mocks/server";
import { useAuthStore } from "@/stores/auth";
import { useFilterStore } from "@/stores/filter";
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
  quizSettings: { gapReadMode: "gap", exerciseOrder: "created" },
};

function aufgabe(id: string, handcrafted: boolean): Exercise {
  return {
    _id: id,
    quiz: "q1",
    subject: "english",
    type: "gapText",
    imageUrl: "",
    questionOrInstruction: id,
    gapText: "a {b} c",
    createdAt: "2026-01-01T00:00:00.000Z",
    handcrafted,
  };
}

async function mountQuiz(loggedIn = false) {
  if (loggedIn) setToken("test-token");
  server.use(
    http.get(`${API_URL}/api/quiz`, () =>
      HttpResponse.json([
        { _id: "q1", website: "web", subject: "english", name: "english" },
      ]),
    ),
    http.get(`${API_URL}/api/auth/user`, () => HttpResponse.json(benutzer)),
    http.get(`${API_URL}/api/topic/english`, () => HttpResponse.json([])),
    http.get(`${API_URL}/api/school`, () => HttpResponse.json([])),
    http.get(`${API_URL}/api/exercise`, () =>
      HttpResponse.json([
        aufgabe("ai", false),
        aufgabe("h1", true),
        aufgabe("h2", true),
      ]),
    ),
  );

  const pinia = createPinia();
  setActivePinia(pinia);
  const auth = useAuthStore();
  if (loggedIn) {
    auth.token = "test-token";
    auth.user = { ...benutzer };
  }

  const wrapper = mount(OQuiz, {
    props: { quiz: "english", lg: "en" },
    global: {
      plugins: [pinia, i18n],
      stubs: { OExercise: OExerciseStub },
    },
    shallow: true,
  });
  await flushPromises();
  return wrapper;
}

function setupState(wrapper: ReturnType<typeof mount>) {
  return (wrapper.vm as unknown as { $: { setupState: Record<string, unknown> } })
    .$.setupState;
}

describe("OQuiz: exercise origin filter", () => {
  afterEach(() => {
    setToken(null);
    window.location.hash = "";
    vi.restoreAllMocks();
  });

  it("shows only handcrafted exercises for logged-out users", async () => {
    const wrapper = await mountQuiz();

    const displayed = setupState(wrapper).displayedQuestions as Exercise[];
    expect(displayed.map((e) => e._id).sort()).toEqual(["h1", "h2"]);
  });

  it("shows both origins for logged-in users", async () => {
    const wrapper = await mountQuiz(true);

    const displayed = setupState(wrapper).displayedQuestions as Exercise[];
    expect(displayed.map((e) => e._id).sort()).toEqual(["ai", "h1", "h2"]);
  });

  it("switches to AI exercises when the filter changes", async () => {
    const wrapper = await mountQuiz(true);
    useFilterStore().filterFor("q1").origin = "ai";
    await nextTick();

    const displayed = setupState(wrapper).displayedQuestions as Exercise[];
    expect(displayed.map((e) => e._id)).toEqual(["ai"]);
  });

  it("marks UI submissions as handcrafted", async () => {
    const wrapper = await mountQuiz(true);
    let payload: Exercise | undefined;
    server.use(
      http.post(`${API_URL}/api/exercise`, async ({ request }) => {
        payload = (await request.json()) as Exercise;
        return HttpResponse.json({ ...payload, _id: "neu" });
      }),
    );

    const gespeichert = setupState(wrapper).gespeichert as (
      e: Exercise,
    ) => Promise<void>;
    const submission = aufgabe("neu", false);
    submission._id = undefined;
    await gespeichert(submission);

    expect(payload?.handcrafted).toBe(true);
  });
});
