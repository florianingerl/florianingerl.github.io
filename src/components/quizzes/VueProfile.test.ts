import { flushPromises, mount } from "@vue/test-utils";
import { http, HttpResponse } from "msw";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it } from "vitest";
import { API_URL } from "@/api";
import { setToken } from "@/authToken";
import { server } from "@/mocks/server";
import { useAuthStore } from "@/stores/auth";
import type { User } from "@/types/quiz";
import VueProfile from "./VueProfile.vue";

const benutzer: User = {
  _id: "u1",
  name: "Test",
  email: "test@example.com",
  quizSettings: { gapReadMode: "gap", exerciseOrder: "random" },
};

describe("VueProfile: exercise order", () => {
  afterEach(() => setToken(null));

  it("shows the account preference and saves a changed value", async () => {
    setToken("test-token");
    const pinia = createPinia();
    setActivePinia(pinia);
    const auth = useAuthStore();
    auth.user = { ...benutzer, quizSettings: { ...benutzer.quizSettings } };

    let gesendet: Record<string, unknown> | undefined;
    server.use(
      http.put(`${API_URL}/api/user/u1`, async ({ request }) => {
        gesendet = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...benutzer,
          quizSettings: {
            gapReadMode: "gap",
            exerciseOrder: "created",
          },
        });
      }),
      http.get(`${API_URL}/api/auth/user`, () =>
        HttpResponse.json({
          ...benutzer,
          quizSettings: { gapReadMode: "gap", exerciseOrder: "created" },
        }),
      ),
    );

    const wrapper = mount(VueProfile, { global: { plugins: [pinia] } });

    expect((wrapper.get("#order-random").element as HTMLInputElement).checked).toBe(true);

    await wrapper.get("#order-created").setValue("created");

    expect((wrapper.get("#order-created").element as HTMLInputElement).checked).toBe(true);

    const speichern = wrapper
      .findAll("button")
      .find((button) => button.text().trim() === "Save")!;
    expect(speichern.attributes("disabled")).toBeUndefined();
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(gesendet?.quizSettings).toEqual({
      gapReadMode: "gap",
      exerciseOrder: "created",
    });
    expect(auth.user?.quizSettings?.exerciseOrder).toBe("created");
    expect(wrapper.emitted("saved")).toHaveLength(1);
  });
});
