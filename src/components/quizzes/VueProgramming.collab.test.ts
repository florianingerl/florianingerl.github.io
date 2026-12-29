import { AsyncLocalStorage } from "node:async_hooks";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_URL } from "@/api";
import { i18n } from "@/i18n";
import { server } from "@/mocks/server";
import { useAuthStore } from "@/stores/auth";
import type { Exercise, User } from "@/types/quiz";
import OQuiz from "./OQuiz.vue";
import VueProgramming from "./VueProgramming.vue";

type Client = {
  id: string;
  snapshot: any;
  listeners: Set<(ev: any) => void>;
  providers: Set<() => any>;
};

const shared = vi.hoisted(() => {
  const make = (id: string) => ({
    id,
    snapshot: null as any,
    listeners: new Set<(ev: any) => void>(),
    providers: new Set<() => any>(),
  });
  return {
    clients: { host: make("host"), guest: make("guest") } as Record<string, any>,
    activeClient: "host" as string,
    actionLog: [] as Array<{ client: string; type: string; payload: any }>,
    runAs: null as unknown as <T>(id: string, fn: () => T) => T,
  };
});

function freshSnapshot(hostClientId: string) {
  return {
    sessionId: "s1",
    route: "/#english",
    hostClientId,
    participants: [],
    fields: {} as Record<string, unknown>,
    text: {} as Record<string, { value: string; rev: number }>,
  };
}

function collect(id: string) {
  const fields: Record<string, unknown> = {};
  const text: Record<string, { value: string; rev: number }> = {};
  for (const provider of (shared.clients[id] as Client).providers) {
    const part = provider();
    if (part?.fields) Object.assign(fields, part.fields);
    if (part?.text) Object.assign(text, part.text);
  }
  return { fields, text };
}

const clientContext = new AsyncLocalStorage<string>();
shared.runAs = <T>(id: string, fn: () => T): T => clientContext.run(id, fn);

function emitTo(id: string, ev: any): void {
  const previous = shared.activeClient;
  shared.activeClient = id;
  try {
    clientContext.run(id, () => {
      for (const fn of [...(shared.clients[id] as Client).listeners]) fn(ev);
    });
  } finally {
    shared.activeClient = previous;
  }
}

function publishUiState(): void {
  if (shared.activeClient !== "host") return;
  const state = collect("host");
  for (const c of Object.values(shared.clients) as Client[]) {
    Object.assign(c.snapshot.fields, state.fields);
    Object.assign(c.snapshot.text, state.text);
  }
  for (const c of Object.values(shared.clients) as Client[]) {
    emitTo(c.id, { kind: "snapshot", snapshot: c.snapshot });
  }
}

vi.mock("@/utils/quizCollab", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/quizCollab")>();
  const { getCurrentInstance } = await import("vue");
  const rootOf = (inst: any) => {
    while (inst?.parent) inst = inst.parent;
    return inst;
  };
  const clientIds = new WeakMap<object, string>();
  const clientFor = () => {
    const ctx = clientContext.getStore();
    if (ctx) return ctx;
    const root = rootOf(getCurrentInstance());
    if (root && !clientIds.has(root)) clientIds.set(root, shared.activeClient);
    return root ? clientIds.get(root)! : shared.activeClient;
  };
  return {
    ...actual,
    inSession: () => true,
    getSessionId: () => "s1",
    getIsHost: () => clientFor() === "host",
    getSnapshot: () => (shared.clients[clientFor()] as Client).snapshot,
    getClientId: () => clientFor(),
    onCollabStatus: (fn: (s: any) => void) => {
      const id = clientFor();
      fn({ connected: true, sessionId: "s1", isHost: id === "host", participants: [], route: "/#english" });
      return () => {};
    },
    registerUiStateProvider: (fn: () => any) => {
      const id = clientFor();
      (shared.clients[id] as Client).providers.add(fn);
      return () => (shared.clients[id] as Client).providers.delete(fn);
    },
    onCollabEvent: (fn: (ev: any) => void) => {
      const id = clientFor();
      (shared.clients[id] as Client).listeners.add(fn);
      return () => (shared.clients[id] as Client).listeners.delete(fn);
    },
    publishUiState,
    sendAction: (type: string, payload: any) => {
      const from = clientFor();
      shared.actionLog.push({ client: from, type, payload });
      const fieldId = payload?.fieldId;
      if (fieldId) {
        for (const c of Object.values(shared.clients) as Client[]) {
          c.snapshot.fields[fieldId] = payload.value;
        }
      }
      emitTo(from === "host" ? "guest" : "host", {
        kind: "action",
        action: { type, payload },
      });
      if (from === "host") publishUiState();
    },
    sendTextSet: (fieldId: string, value: string) => {
      const from = clientFor();
      for (const c of Object.values(shared.clients) as Client[]) {
        const st = c.snapshot.text[fieldId] ?? { value: "", rev: 0 };
        c.snapshot.text[fieldId] = { value, rev: st.rev + 1 };
      }
      emitTo(from === "host" ? "guest" : "host", {
        kind: "text-set",
        fieldId,
        value,
        actorId: from,
      });
    },
  };
});

const programmingExercise: Exercise = {
  _id: "prog1",
  quiz: "english",
  type: "programming",
  imageUrl: "",
  questionOrInstruction: "Add two numbers.",
  programminglanguage: "JavaScript",
  function: "function add(a, b) {\n  // return a + b;\n}",
  testcases: "add(2, 3) == 5",
};

async function mountQuiz(client: string) {
  shared.activeClient = client;
  const pinia = createPinia();
  setActivePinia(pinia);
  const wrapper = mount(OQuiz, {
    props: { quiz: "english", lg: "en" },
    global: {
      plugins: [pinia, i18n],
      stubs: {
        LoginToEditComponent: true,
        FilterComponent: true,
        ExerciseNavigation: true,
        VueNewTopic: true,
        VueNewExercise: true,
        VueExportToFacile: true,
        VueFilterDialog: true,
      },
    },
  });
  await flushPromises();
  const auth = useAuthStore();
  auth.token = "test-token";
  auth.user = { name: "Tester", email: "tester@example.com" } as User;
  await flushPromises();
  return wrapper;
}

function codeArea(wrapper: Awaited<ReturnType<typeof mountQuiz>>) {
  return wrapper.getComponent(VueProgramming)
    .get('textarea[data-collab-field="programming:prog1:code"]');
}

let scorePosts = 0;

beforeEach(() => {
  scorePosts = 0;
  server.use(
    http.get(`${API_URL}/api/quiz`, () =>
      HttpResponse.json([{ _id: "q1", website: "web", subject: "english", name: "english" }]),
    ),
    http.get(`${API_URL}/api/topic/english`, () => HttpResponse.json([])),
    http.get(`${API_URL}/api/school`, () => HttpResponse.json([])),
    http.get(`${API_URL}/api/exercise`, () => HttpResponse.json([programmingExercise])),
    http.post(`${API_URL}/api/exercise/prog1/validate`, async ({ request }) => {
      const { code } = (await request.json()) as { code: string };
      const passed = code.includes("return a + b");
      return HttpResponse.json({
        passed,
        expression: "add(2, 3) == 5",
        actual: String(passed),
      });
    }),
    http.get(`${API_URL}/api/exercise/prog1/score`, () =>
      HttpResponse.json({ tried: 0, correctlySolved: 0, userTried: 0, userCorrectlySolved: 0 }),
    ),
    http.post(`${API_URL}/api/exercise/prog1/score`, async ({ request }) => {
      const { correct } = (await request.json()) as { correct: boolean };
      scorePosts++;
      return HttpResponse.json({
        tried: 1,
        correctlySolved: correct ? 1 : 0,
        userTried: 1,
        userCorrectlySolved: correct ? 1 : 0,
      });
    }),
  );
  shared.clients.host = { id: "host", snapshot: freshSnapshot("host"), listeners: new Set(), providers: new Set() };
  shared.clients.guest = { id: "guest", snapshot: freshSnapshot("guest"), listeners: new Set(), providers: new Set() };
  shared.activeClient = "host";
  shared.actionLog = [];
});

describe("VueProgramming: gemeinsames Loesen in der Kollaborations-Sitzung", () => {
  it("synchronisiert Code-Aenderungen in beide Richtungen und zeigt dem Gast den bestehenden Code", async () => {
    const host = await mountQuiz("host");
    expect(codeArea(host).element).toBeInstanceOf(HTMLTextAreaElement);

    await shared.runAs("host", () => codeArea(host).setValue("function add(a, b) { return a + b; }"));
    await flushPromises();

    const guest = await mountQuiz("guest");
    expect((codeArea(guest).element as HTMLTextAreaElement).value)
      .toBe("function add(a, b) { return a + b; }");

    await shared.runAs("guest", () => codeArea(guest).setValue("function add(a, b) { return a - b; }"));
    await flushPromises();
    expect((codeArea(host).element as HTMLTextAreaElement).value)
      .toBe("function add(a, b) { return a - b; }");

    host.unmount();
    guest.unmount();
  });

  it("uebernimmt Validierungsergebnis und Score bei Validierung durch den Gast", async () => {
    const host = await mountQuiz("host");
    const guest = await mountQuiz("guest");

    await shared.runAs("guest", async () => {
      await codeArea(guest).setValue("function add(a, b) { return a + b; }");
      await guest.get('button[title="Validate"]').trigger("click");
    });
    await flushPromises();

    expect(scorePosts).toBe(1);
    expect(host.text()).toContain("All tests passed");
    expect(guest.text()).toContain("All tests passed");
    expect(host.text()).toContain("Total 1/1");
    expect(guest.text()).toContain("Total 1/1");
    expect(shared.actionLog.some((a) => a.type === "validated" && a.client === "guest" && a.payload.correct === true))
      .toBe(true);
    expect(shared.actionLog.some((a) => a.type === "score-update" && a.client === "host"))
      .toBe(true);

    host.unmount();
    guest.unmount();
  });

  it("uebernimmt Validierungsergebnis und Score bei Validierung durch den Host", async () => {
    const host = await mountQuiz("host");
    const guest = await mountQuiz("guest");

    await shared.runAs("host", async () => {
      await codeArea(host).setValue("function add(a, b) { return a - b; }");
      await host.get('button[title="Validate"]').trigger("click");
    });
    await flushPromises();

    expect(scorePosts).toBe(1);
    expect(host.text()).toContain("Not all tests passed");
    expect(guest.text()).toContain("Not all tests passed");
    expect(host.text()).toContain("Total 0/1");
    expect(guest.text()).toContain("Total 0/1");

    host.unmount();
    guest.unmount();
  });
});
