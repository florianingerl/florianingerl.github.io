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
import VueNewExercise from "./VueNewExercise.vue";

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

function emitTo(id: string, ev: any): void {
  for (const fn of [...(shared.clients[id] as Client).listeners]) fn(ev);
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
  const clientFor = () => {
    const root = rootOf(getCurrentInstance());
    if (root && !clientIds.has(root)) clientIds.set(root, shared.activeClient);
    return root ? clientIds.get(root)! : shared.activeClient;
  };
  const clientIds = new WeakMap<object, string>();
  return {
    ...actual,
    inSession: () => true,
    getSessionId: () => "s1",
    getIsHost: () => shared.activeClient === "host",
    getSnapshot: () => (shared.clients[shared.activeClient] as Client).snapshot,
    getClientId: () => shared.activeClient,
    onCollabStatus: (fn: (s: any) => void) => {
      fn({ connected: true, sessionId: "s1", isHost: shared.activeClient === "host", participants: [], route: "/#english" });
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
    shared.actionLog.push({ client: shared.activeClient, type, payload });
    const fieldId = payload?.fieldId;
    if (fieldId) {
      for (const c of Object.values(shared.clients) as Client[]) {
        c.snapshot.fields[fieldId] = payload.value;
      }
    }
    emitTo(shared.activeClient === "host" ? "guest" : "host", {
      kind: "action",
      action: { type, payload },
    });
    if (shared.activeClient === "host") publishUiState();
  },
  sendTextSet: (fieldId: string, value: string) => {
    for (const c of Object.values(shared.clients) as Client[]) {
      const st = c.snapshot.text[fieldId] ?? { value: "", rev: 0 };
      c.snapshot.text[fieldId] = { value, rev: st.rev + 1 };
    }
    emitTo(shared.activeClient === "host" ? "guest" : "host", {
      kind: "text-set",
      fieldId,
      value,
      actorId: shared.activeClient,
    });
  },
  };
});

async function mountQuiz(client: string) {
  shared.activeClient = client;
  const pinia = createPinia();
  setActivePinia(pinia);
  const wrapper = mount(OQuiz, {
    props: { quiz: "english", lg: "en" },
    global: {
      plugins: [pinia, i18n],
      stubs: { LoginToEditComponent: false, VueNewExercise: false },
      renderStubDefaultSlot: true,
    },
    shallow: true,
  });
  await flushPromises();
  const auth = useAuthStore();
  auth.token = "test-token";
  auth.user = { name: "Tester", email: "tester@example.com" } as User;
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  server.use(
    http.get(`${API_URL}/api/quiz`, () =>
      HttpResponse.json([{ _id: "q1", website: "web", subject: "english", name: "english" }]),
    ),
    http.get(`${API_URL}/api/topic/english`, () => HttpResponse.json([])),
    http.get(`${API_URL}/api/exercise`, () => HttpResponse.json([])),
    http.post(`${API_URL}/api/exercise`, async ({ request }) => {
      const body = (await request.json()) as Exercise;
      return HttpResponse.json({ ...body, _id: "e-created" }, { status: 201 });
    }),
  );
  shared.clients.host = { id: "host", snapshot: freshSnapshot("host"), listeners: new Set(), providers: new Set() };
  shared.clients.guest = { id: "guest", snapshot: freshSnapshot("guest"), listeners: new Set(), providers: new Set() };
  shared.activeClient = "host";
  shared.actionLog = [];
});

describe("OQuiz: gemeinsames Anlegen einer Aufgabe", () => {
  it("oeffnet bei beiden dasselbe Formular und synchronisiert Typ und gapText", async () => {
    const host = await mountQuiz("host");
    const guest = await mountQuiz("guest");

    shared.activeClient = "host";
    await host.get('[title="Add a new exercise"]').trigger("click");
    await flushPromises();

    expect(host.findComponent(VueNewExercise).exists()).toBe(true);
    expect(guest.findComponent(VueNewExercise).exists()).toBe(true);

    const hostForm = host.findComponent(VueNewExercise);
    await hostForm.get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]')
      .setValue("Gemeinsam {schreiben}");
    await flushPromises();
    expect((guest.findComponent(VueNewExercise)
      .get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]').element as HTMLTextAreaElement).value)
      .toBe("Gemeinsam {schreiben}");

    shared.activeClient = "guest";
    await guest.findComponent(VueNewExercise)
      .get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]')
      .setValue("Auch {von Gast}");
    await flushPromises();
    expect((host.findComponent(VueNewExercise)
      .get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]').element as HTMLTextAreaElement).value)
      .toBe("Auch {von Gast}");

    await guest.findComponent(VueNewExercise).get("#exercise-type").setValue("multipleChoice");
    await flushPromises();
    expect((host.findComponent(VueNewExercise).get("#exercise-type").element as HTMLSelectElement).value)
      .toBe("multipleChoice");

    host.unmount();
    guest.unmount();
  });

  it("schliesst Cancel eines Gasts das Formular bei beiden", async () => {
    const host = await mountQuiz("host");
    const guest = await mountQuiz("guest");

    shared.activeClient = "host";
    await host.get('[title="Add a new exercise"]').trigger("click");
    await flushPromises();
    expect(guest.findComponent(VueNewExercise).exists()).toBe(true);

    shared.activeClient = "guest";
    await guest.findComponent(VueNewExercise).findAll("button")
      .find((b) => b.text().includes("Cancel"))!.trigger("click");
    await flushPromises();

    expect(shared.actionLog.some((a) => a.type === "set-field" && a.payload.fieldId === "quiz:english:formOpen" && a.payload.value === false))
      .toBe(true);
    expect(host.findComponent(VueNewExercise).exists()).toBe(false);
    expect(guest.findComponent(VueNewExercise).exists()).toBe(false);

    host.unmount();
    guest.unmount();
  });

  it("uebernimmt eine vom Gast gespeicherte Aufgabe im Host und schliesst beide Formulare", async () => {
    const host = await mountQuiz("host");
    const guest = await mountQuiz("guest");

    shared.activeClient = "host";
    await host.get('[title="Add a new exercise"]').trigger("click");
    await flushPromises();

    shared.activeClient = "guest";
    const guestForm = guest.findComponent(VueNewExercise);
    await guestForm.get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]')
      .setValue("Vom {Gast} gespeichert");
    await guestForm.find("form").trigger("submit");
    await flushPromises();

    expect(shared.actionLog.some((a) => a.type === "exercise-saved" && a.payload.exercise._id === "e-created"))
      .toBe(true);
    expect((host.vm as any).questions.some((q: Exercise) => q._id === "e-created")).toBe(true);
    expect(host.findComponent(VueNewExercise).exists()).toBe(false);
    expect(guest.findComponent(VueNewExercise).exists()).toBe(false);

    host.unmount();
    guest.unmount();
  });
});
