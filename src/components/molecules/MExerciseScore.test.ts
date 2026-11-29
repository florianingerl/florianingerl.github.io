import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MExerciseScore from "./MExerciseScore.vue";

describe("MExerciseScore: Punktestand", () => {
  it("zeigt Benutzer- und Gesamtscore mit richtigen und versuchten Aufgaben", () => {
    const wrapper = mount(MExerciseScore, {
      props: {
        tried: 10,
        correctlySolved: 7,
        userTried: 4,
        userCorrectlySolved: 2,
        lg: "en",
      },
    });

    const badges = wrapper.findAll(".badge");
    expect(badges).toHaveLength(2);
    expect(badges[0].text()).toBe("Your score 2/4");
    expect(badges[1].text()).toBe("Total 7/10");
    expect(badges[0].classes()).toContain("border");
    expect(badges[1].classes()).toContain("border");
  });
});
