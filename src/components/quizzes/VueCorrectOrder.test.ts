import { mount } from "@vue/test-utils";
import { nextTick, reactive } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Exercise, Lang } from "@/types/quiz";
import VueCorrectOrder from "./VueCorrectOrder.vue";

const saetze = ["Erster Satz", "Zweiter Satz", "Dritter Satz"];

function exercise(): Exercise {
  return {
    quiz: "english",
    type: "correctOrder",
    imageUrl: "",
    questionOrInstruction: "Bring the sentences into the right order",
    correctOrderSentences: [...saetze],
  };
}

async function mountCorrectOrder(ex: Exercise = exercise(), lg: Lang = "en") {
  const reaktiveUebung = reactive(ex);
  const wrapper = mount(VueCorrectOrder, {
    props: { exercise: reaktiveUebung, lg },
  });
  await nextTick();
  return { wrapper, ex: reaktiveUebung };
}

function textDerListe(wrapper: ReturnType<typeof mount>, selector: string): string[] {
  return wrapper.findAll(selector).map((eintrag) => eintrag.text().trim());
}

async function alleSaetzeUebernehmen(wrapper: ReturnType<typeof mount>): Promise<void> {
  while (wrapper.findAll("#correct-order-available li").length > 0) {
    await wrapper.findAll("#correct-order-available li")[0].trigger("click");
  }
}

beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});

describe("VueCorrectOrder: Saetze uebernehmen und verschieben", () => {
  it("haengt einen geklickten Satz an die Antwortliste an", async () => {
    const { wrapper } = await mountCorrectOrder();
    const verfuegbar = textDerListe(wrapper, "#correct-order-available li");

    await wrapper.findAll("#correct-order-available li")[0].trigger("click");

    expect(textDerListe(wrapper, "#correct-order-answer li")).toEqual([
      verfuegbar[0],
    ]);
    expect(textDerListe(wrapper, "#correct-order-available li")).toEqual(
      verfuegbar.slice(1),
    );
  });

  it("waehlt einen Satz in der Antwortliste nur aus", async () => {
    const { wrapper } = await mountCorrectOrder();
    await alleSaetzeUebernehmen(wrapper);

    await wrapper.findAll("#correct-order-answer li")[0].trigger("click");

    expect(wrapper.findAll("#correct-order-answer li")).toHaveLength(3);
    expect(wrapper.findAll("#correct-order-answer li")[0].classes()).toContain("active");
  });

  it("bewegt den ausgewaehlten Satz mit modulo nach oben und unten", async () => {
    const { wrapper } = await mountCorrectOrder();
    await alleSaetzeUebernehmen(wrapper);
    const anfang = textDerListe(wrapper, "#correct-order-answer li");

    await wrapper.findAll("#correct-order-answer li")[0].trigger("click");
    await wrapper.get("#correct-order-up").trigger("click");
    expect(textDerListe(wrapper, "#correct-order-answer li")).toEqual([
      anfang[1],
      anfang[2],
      anfang[0],
    ]);

    await wrapper.get("#correct-order-down").trigger("click");
    expect(textDerListe(wrapper, "#correct-order-answer li")).toEqual(anfang);
  });
});

describe("VueCorrectOrder: Pruefen, Loesung und Retry", () => {
  it("zeigt nach dem Pruefen die richtige Reihenfolge und gruene Saetze", async () => {
    const { wrapper, ex } = await mountCorrectOrder();

    for (const satz of saetze) {
      const eintraege = wrapper.findAll("#correct-order-available li");
      const index = eintraege.findIndex((eintrag) => eintrag.text().trim() === satz);
      await eintraege[index].trigger("click");
    }
    await wrapper.get('button[title="Validate"]').trigger("click");

    expect(ex.correctlyAnswered).toBe(true);
    expect(wrapper.emitted("answered-event")).toBeTruthy();
    expect(wrapper.find("#correct-order-available").exists()).toBe(false);
    expect(textDerListe(wrapper, "#correct-order-answer li")).toEqual(saetze);
    expect(textDerListe(wrapper, "#correct-order-solution li")).toEqual(saetze);
    const antwortEintraege = wrapper.findAll("#correct-order-answer li");
    expect(
      antwortEintraege.every((eintrag) =>
        eintrag.classes().includes("list-group-item-success"),
      ),
    ).toBe(true);
    expect(
      antwortEintraege.some((eintrag) =>
        eintrag.classes().includes("list-group-item-danger"),
      ),
    ).toBe(false);
  });

  it("faerbt nach dem Pruefen richtige Positionen gruen und falsche rot", async () => {
    const { wrapper, ex } = await mountCorrectOrder();
    await alleSaetzeUebernehmen(wrapper);

    const reihenfolge = textDerListe(wrapper, "#correct-order-answer li");
    if (reihenfolge.every((satz, i) => satz === saetze[i])) {
      await wrapper.findAll("#correct-order-answer li")[0].trigger("click");
      await wrapper.get("#correct-order-up").trigger("click");
    }
    await wrapper.get('button[title="Validate"]').trigger("click");

    expect(ex.correctlyAnswered).toBe(false);
    expect(wrapper.find("#correct-order-available").exists()).toBe(false);
    expect(textDerListe(wrapper, "#correct-order-solution li")).toEqual(saetze);
    const antwortEintraege = wrapper.findAll("#correct-order-answer li");
    expect(antwortEintraege[0].classes()).toContain("list-group-item-success");
    expect(antwortEintraege[1].classes()).toContain("list-group-item-danger");
    expect(antwortEintraege[2].classes()).toContain("list-group-item-danger");
  });

  it("zeigt nach 'Show me the solution' nur die richtige Reihenfolge", async () => {
    const { wrapper, ex } = await mountCorrectOrder();

    await wrapper.get('button[title="Show me the solution"]').trigger("click");

    expect(textDerListe(wrapper, "#correct-order-solution li")).toEqual(saetze);
    expect(wrapper.find("#correct-order-available").exists()).toBe(false);
    expect(wrapper.find("#correct-order-answer").exists()).toBe(false);
    expect(ex.correctlyAnswered).toBe(false);
  });

  it("mischt die Saetze beim Retry neu und setzt die Antwort zurueck", async () => {
    const { wrapper, ex } = await mountCorrectOrder();
    await alleSaetzeUebernehmen(wrapper);
    await wrapper.get('button[title="Validate"]').trigger("click");

    await wrapper.get('button[title="Retry"]').trigger("click");

    expect(ex.correctlyAnswered).toBeUndefined();
    expect(textDerListe(wrapper, "#correct-order-answer li")).toEqual([]);
    expect(wrapper.find("#correct-order-solution").exists()).toBe(false);
    expect(textDerListe(wrapper, "#correct-order-available li").sort()).toEqual(
      [...saetze].sort(),
    );
  });
});
