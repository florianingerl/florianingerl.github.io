import { flushPromises, mount } from "@vue/test-utils";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API_URL } from "@/api";
import { server } from "@/mocks/server";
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
    providers: Set<() => any>,
  });
  return {
    clients: { host: make("host"), guest: make("guest") } as Record<string, any>,
    activeClient: "host" as string,
    actionLog: [] as Array<{ client: string; type: string; payload: any }>,
    textLog: [] as Array<{ client: string; fieldId: string; value: string }>,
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

vi.mock("@/utils/quizCollab", () => ({
  inSession: () => true,
  getIsHost: () => shared.activeClient === "host",
  getSnapshot: () => (shared.clients[shared.activeClient] as Client).snapshot,
  getClientId: () => shared.activeClient,
  registerUiStateProvider: (fn: () => any) => {
    const id = shared.activeClient;
    (shared.clients[id] as Client).providers.add(fn);
    return () => (shared.clients[id] as Client).providers.delete(fn);
  },
  onCollabEvent: (fn: (ev: any) => void) => {
    const id = shared.activeClient;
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
    shared.textLog.push({ client: shared.activeClient, fieldId, value });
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
}));

function mountForm(client: string) {
  shared.activeClient = client;
  return mount(VueNewExercise, {
    props: { quiz: "english", editMode: false, collabPrefix: "quiz:english" },
    shallow: true,
    global: { renderStubDefaultSlot: true },
  });
}

beforeEach(() => {
  server.use(http.get(`${API_URL}/api/topic/english`, () => HttpResponse.json([])));
  shared.clients.host = { id: "host", snapshot: freshSnapshot("host"), listeners: new Set(), providers: new Set() };
  shared.clients.guest = { id: "guest", snapshot: freshSnapshot("guest"), listeners: new Set(), providers: new Set() };
  shared.activeClient = "host";
  shared.actionLog = [];
  shared.textLog = [];
});

describe("VueNewExercise: gemeinsames Bearbeiten in der Kollaborations-Sitzung", () => {
  it("zeigt dem Gast denselben Aufgabentyp und denselben gapText beim Oeffnen", async () => {
    const host = mountForm("host");
    await flushPromises();

    await host.get("#exercise-type").setValue("gapText");
    await host.get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]')
      .setValue("Das ist ein {Loch}.");
    await host.get('input[data-collab-field="quiz:english:newExercise:text:questionOrInstruction"]')
      .setValue("Fuelle das Loch");
    await flushPromises();

    const guest = mountForm("guest");
    await flushPromises();

    expect((guest.get("#exercise-type").element as HTMLSelectElement).value).toBe("gapText");
    expect((guest.get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]').element as HTMLTextAreaElement).value)
      .toBe("Das ist ein {Loch}.");
    expect((guest.get('input[data-collab-field="quiz:english:newExercise:text:questionOrInstruction"]').element as HTMLInputElement).value)
      .toBe("Fuelle das Loch");

    host.unmount();
    guest.unmount();
  });

  it("synchronisiert Typwechsel, Optionen und gapText in beide Richtungen", async () => {
    const host = mountForm("host");
    await flushPromises();
    const guest = mountForm("guest");
    await flushPromises();

    shared.activeClient = "host";
    await host.get("#exercise-type").setValue("multipleChoice");
    await flushPromises();
    expect((guest.get("#exercise-type").element as HTMLSelectElement).value).toBe("multipleChoice");
    expect(guest.find("textarea").exists()).toBe(false);

    shared.activeClient = "guest";
    await guest.get('input[data-collab-field="quiz:english:newExercise:text:questionOrInstruction"]')
      .setValue("Was ist die Hauptstadt?");
    await flushPromises();
    expect((host.get('input[data-collab-field="quiz:english:newExercise:text:questionOrInstruction"]').element as HTMLInputElement).value)
      .toBe("Was ist die Hauptstadt?");

    const optionsBox = guest.findAll("div.mb-3.mt-3").find((d) => d.text().includes("New option"))!;
    await optionsBox.find('input[type="text"]').setValue("Paris");
    await optionsBox.findAll("button").find((b) => b.text().trim() === "Add")!.trigger("click");
    await flushPromises();
    expect(host.findAll("li.list-group-item").map((li) => li.text())).toContain("Paris ✓ (richtige Antwort)");

    shared.activeClient = "host";
    await host.get("#exercise-type").setValue("gapText");
    await flushPromises();
    expect((guest.get("#exercise-type").element as HTMLSelectElement).value).toBe("gapText");
    expect(guest.find("textarea").exists()).toBe(true);

    shared.activeClient = "guest";
    await guest.get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]')
      .setValue("Paris {ist} die Hauptstadt.");
    await flushPromises();
    expect((host.get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]').element as HTMLTextAreaElement).value)
      .toBe("Paris {ist} die Hauptstadt.");

    expect(shared.actionLog.filter((a) => a.type === "set-field" && a.payload.fieldId === "quiz:english:newExercise:form").length)
      .toBeGreaterThan(0);

    host.unmount();
    guest.unmount();
  });

  it("sendet gapText-Aenderungen als Text-Event und nicht als Formular-Feld", async () => {
    const host = mountForm("host");
    await flushPromises();
    await host.get('textarea[data-collab-field="quiz:english:newExercise:text:gapText"]')
      .setValue("Ein {Test}");
    await flushPromises();

    expect(shared.textLog).toEqual([
      { client: "host", fieldId: "quiz:english:newExercise:text:gapText", value: "Ein {Test}" },
    ]);
    expect(shared.actionLog.some((a) => a.payload?.fieldId === "quiz:english:newExercise:text:gapText")).toBe(false);

    host.unmount();
  });
});
