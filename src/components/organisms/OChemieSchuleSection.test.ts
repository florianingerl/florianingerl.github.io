import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n";
import OQuiz from "@/components/quizzes/OQuiz.vue";
import OChemieSchuleSection from "./OChemieSchuleSection.vue";

function mountSection() {
	return mount(OChemieSchuleSection, {
		global: { plugins: [i18n], stubs: { OQuiz: true } },
	});
}

// In der Chemie-Sektion der Schule ersetzt das Chemie-Quiz das bisherige Bild.
describe("OChemieSchuleSection", () => {
	it("zeigt an der Stelle des Bildes das Chemie-Quiz", () => {
		const wrapper = mountSection();

		// Das fruehere Bild (Thermochemie.png) ist verschwunden ...
		expect(wrapper.find("img").exists()).toBe(false);
		expect(wrapper.html()).not.toContain("Thermochemie.png");

		// ... und an seiner Stelle steht das Quiz.
		const quiz = wrapper.findComponent(OQuiz);
		expect(quiz.exists()).toBe(true);
		expect(quiz.props("quiz")).toBe("chemistry");
	});
});
