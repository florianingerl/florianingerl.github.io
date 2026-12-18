import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it } from "vitest";
import { useAuthStore } from "@/stores/auth";
import { useFilterStore } from "@/stores/filter";
import type { School, Topic } from "@/types/quiz";
import VueFilterDialog from "./VueFilterDialog.vue";

const themen: Topic[] = [
  { _id: "t1", subject: "french", title: "Verbes reflechi", tutorial: "" },
  { _id: "t2", subject: "french", title: "Grammatik", tutorial: "" },
];

const schulen: School[] = [
  { _id: "s1", name: "9.Klasse Gymnasium Bayern" },
  { _id: "s2", name: "LMU Muenchen" },
];

function mountDialog(schools: School[] = schulen, loggedIn = false) {
  const pinia = createPinia();
  setActivePinia(pinia);
  if (loggedIn) useAuthStore().token = "test-token";
  return mount(VueFilterDialog, {
    props: { quiz: "french", topics: themen, schools, creators: [] },
    global: { plugins: [pinia], stubs: { MTopicChooser: true } },
  });
}

describe("VueFilterDialog: erweiterter Filter", () => {
  it("listet 'All schools' und die uebergebenen Schulen", () => {
    const wrapper = mountDialog();

    expect(wrapper.get("#filter-school").findAll("option").map((o) => o.text())).toEqual([
      "All schools",
      "9.Klasse Gymnasium Bayern",
      "LMU Muenchen",
    ]);
  });

  it("zeigt nur die uebergebenen (im Quiz verwendeten) Schulen", () => {
    const wrapper = mountDialog([schulen[1]]);

    expect(wrapper.get("#filter-school").findAll("option").map((o) => o.text())).toEqual([
      "All schools",
      "LMU Muenchen",
    ]);
  });

  it("schreibt die gewaehlte Schule in den Filter des Quiz", async () => {
    const wrapper = mountDialog();

    await wrapper.get("#filter-school").setValue("LMU Muenchen");

    expect(useFilterStore().filterFor("french").school).toBe("LMU Muenchen");
  });

  it("listet 'All types' und alle Aufgabentypen", () => {
    const wrapper = mountDialog();

    expect(wrapper.get("#filter-type").findAll("option").map((o) => o.text())).toEqual([
      "All types",
      "Gap text",
      "Multiple choice",
      "Matching",
      "Word order",
      "Programming",
      "Correct order",
      "Translation",
    ]);
  });

  it("schreibt den gewaehlten Aufgabentyp in den Filter des Quiz", async () => {
    const wrapper = mountDialog();

    await wrapper.get("#filter-type").setValue("multipleChoice");

    expect(useFilterStore().filterFor("french").type).toBe("multipleChoice");
  });

  it("setzt den Aufgabentyp beim Zuruecksetzen auf 'alle'", async () => {
    const wrapper = mountDialog();
    await wrapper.get("#filter-type").setValue("wordOrder");

    const zuruecksetzen = wrapper
      .findAll("button")
      .find((b) => b.text().trim() === "Reset filters")!;
    await zuruecksetzen.trigger("click");

    expect(useFilterStore().filterFor("french").type).toBe("");
  });

  it("listet die drei Herkunftsoptionen", () => {
    const wrapper = mountDialog();

    expect(
      wrapper.get("#filter-origin").findAll("option").map((o) => o.text()),
    ).toEqual([
      "Only handcrafted exercises",
      "Only AI exercises",
      "Both",
    ]);
  });

  it("verwendet fuer Nicht-Angemeldete nur handgemachte Aufgaben", () => {
    mountDialog();

    expect(useFilterStore().filterFor("french").origin).toBe("handcrafted");
  });

  it("verwendet fuer Angemeldete beide Herkuenfte", () => {
    mountDialog(schulen, true);

    expect(useFilterStore().filterFor("french").origin).toBe("both");
  });

  it("schreibt die gewaehlte Herkunft in den Filter des Quiz", async () => {
    const wrapper = mountDialog();

    await wrapper.get("#filter-origin").setValue("ai");

    expect(useFilterStore().filterFor("french").origin).toBe("ai");
  });

  it("setzt die Herkunft beim Zuruecksetzen auf handgemacht", async () => {
    const wrapper = mountDialog();
    await wrapper.get("#filter-origin").setValue("ai");

    const zuruecksetzen = wrapper
      .findAll("button")
      .find((b) => b.text().trim() === "Reset filters")!;
    await zuruecksetzen.trigger("click");

    expect(useFilterStore().filterFor("french").origin).toBe("handcrafted");
  });

  it("meldet 'Close' an den Aufrufer", async () => {
    const wrapper = mountDialog();

    const schliessen = wrapper
      .findAll("button")
      .find((b) => b.text().trim() === "Close")!;
    await schliessen.trigger("click");

    expect(wrapper.emitted("cancel-clicked")).toHaveLength(1);
  });
});
