import { mount } from "@vue/test-utils";
import { nextTick, reactive } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Exercise, Lang } from "@/types/quiz";
import { spreche, stoppeSprechen } from "@/utils/speech";
import VueTranslation from "./VueTranslation.vue";

vi.mock("@/utils/speech", () => ({
  spreche: vi.fn(),
  stoppeSprechen: vi.fn(),
}));

function exercise(): Exercise {
  return {
    quiz: "english",
    type: "translation",
    imageUrl: "",
    questionOrInstruction: "Translate the sentence.",
    translation: { sentence: "Guten Morgen", translation: "Good morning" },
  };
}

async function mountTranslation(ex: Exercise = exercise(), lg: Lang = "en") {
  const reactiveExercise = reactive(ex);
  const wrapper = mount(VueTranslation, {
    props: { exercise: reactiveExercise, lg },
  });
  await nextTick();
  return { wrapper, ex: reactiveExercise };
}

describe("VueTranslation", () => {
  beforeEach(() => {
    vi.mocked(spreche).mockClear();
    vi.mocked(stoppeSprechen).mockClear();
  });

  it("shows the sentence to translate but not the solution initially", async () => {
    const { wrapper } = await mountTranslation();
    expect(wrapper.text()).toContain("To be translated:");
    expect(wrapper.text()).toContain("Guten Morgen");
    expect(wrapper.text()).toContain("Translation:");
    expect(wrapper.text()).not.toContain("Good morning");
  });

  it("validates a correct answer", async () => {
    const { wrapper, ex } = await mountTranslation();
    await wrapper.get("#translation-guess").setValue("Good morning");
    await wrapper.get('button[title="Validate"]').trigger("click");
    expect(ex.correctlyAnswered).toBe(true);
  });

  it("marks a wrong answer as incorrect", async () => {
    const { wrapper, ex } = await mountTranslation();
    await wrapper.get("#translation-guess").setValue("Good evening");
    await wrapper.get('button[title="Validate"]').trigger("click");
    expect(ex.correctlyAnswered).toBe(false);
  });

  it("shows the solution and resets on retry", async () => {
    const { wrapper, ex } = await mountTranslation();
    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect((wrapper.get("#translation-guess").element as HTMLInputElement).value).toBe("Good morning");
    expect(ex.correctlyAnswered).toBe(false);
    await wrapper.get('button[title="Retry"]').trigger("click");
    expect(ex.correctlyAnswered).toBeUndefined();
    expect(ex.translation?.guess).toBeUndefined();
  });

  it("reads the solution aloud when the correct answer is entered automatically", async () => {
    const { wrapper } = await mountTranslation();
    await wrapper.get("#translation-guess").setValue("Good morning");
    expect(spreche).toHaveBeenCalledWith("Good morning", "en");
  });

  it("reads the solution aloud when Validate is clicked and the answer is correct", async () => {
    const { wrapper } = await mountTranslation();
    await wrapper.get("#translation-guess").setValue("Good morning");
    vi.mocked(spreche).mockClear();
    await wrapper.get('button[title="Validate"]').trigger("click");
    expect(spreche).toHaveBeenCalledWith("Good morning", "en");
  });

  it("reads the solution aloud when the solution is shown", async () => {
    const { wrapper } = await mountTranslation();
    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect(spreche).toHaveBeenCalledWith("Good morning", "en");
  });

  it("does not read aloud when the answer is wrong", async () => {
    const { wrapper } = await mountTranslation();
    await wrapper.get("#translation-guess").setValue("Good evening");
    expect(spreche).not.toHaveBeenCalled();
    await wrapper.get('button[title="Validate"]').trigger("click");
    expect(spreche).not.toHaveBeenCalled();
  });

  it("stops speech on retry", async () => {
    const { wrapper } = await mountTranslation();
    await wrapper.get('button[title="Retry"]').trigger("click");
    expect(stoppeSprechen).toHaveBeenCalled();
  });
});
