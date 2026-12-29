import { flushPromises, mount } from "@vue/test-utils";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { reactive } from "vue";
import { API_URL } from "@/api";
import { server } from "@/mocks/server";
import type { Exercise, Lang, ProgrammingValidationResult } from "@/types/quiz";
import VueProgramming from "./VueProgramming.vue";

function exercise(): Exercise {
  return {
    _id: "ex1",
    quiz: "informatics",
    type: "programming",
    imageUrl: "",
    questionOrInstruction: "Add two numbers.",
    programminglanguage: "JavaScript",
    function: "function add(a, b) {\n  // return a + b;\n}",
    testcases: "add(2, 3) == 5",
  };
}

function mountProgramming(ex: Exercise = exercise(), lg: Lang = "en") {
  const reactiveExercise = reactive(ex);
  const wrapper = mount(VueProgramming, {
    props: { exercise: reactiveExercise, lg },
  });
  return { wrapper, ex: reactiveExercise };
}

function validationHandler(result: ProgrammingValidationResult) {
  let sentCode = "";
  server.use(
    http.post(`${API_URL}/api/exercise/ex1/validate`, async ({ request }) => {
      const body = (await request.json()) as { code: string };
      sentCode = body.code;
      return HttpResponse.json(result);
    }),
  );
  return { sentCode: () => sentCode };
}

describe("VueProgramming: coding exercise", () => {
  it("shows the testcases expression and prefills the function signature", () => {
    const { wrapper } = mountProgramming();

    expect(wrapper.text()).toContain("add(2, 3) == 5");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("function add(a, b) {\n  \n}");
  });

  it("prefills an empty Lean editor when the whole definition is commented out", () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Lean 4",
      function: "/-\ndef double (x : Nat) : Nat := x + x\n-/",
      testcases: "example : double 7 = 14 := rfl",
    });

    expect(wrapper.text()).toContain("example : double 7 = 14 := rfl");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("");
  });

  it("reveals a commented-out Lean definition when showing the solution", async () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Lean 4",
      function: "/-\ndef double (x : Nat) : Nat := x + x\n-/",
      testcases: "example : double 7 = 14 := rfl",
    });

    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("def double (x : Nat) : Nat := x + x");
  });

  it("prefills a Python function skeleton", () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Python",
      function: "def add(a, b):\n    # return a + b",
      testcases: "add(2, 3) == 5 and add(-1, 1) == 0",
    });

    expect(wrapper.text()).toContain("add(2, 3) == 5 and add(-1, 1) == 0");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("def add(a, b):");
  });

  it("reveals a commented-out Python solution", async () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Python",
      function: "def add(a, b):\n    # return a + b",
      testcases: "add(2, 3) == 5 and add(-1, 1) == 0",
    });

    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("def add(a, b):\n     return a + b");
  });

  it("prefills a Java method skeleton", () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Java",
      function: "static int add(int a, int b) {\n  // return a + b;\n}",
      testcases: "add(2, 3) == 5 && add(-1, 1) == 0",
    });

    expect(wrapper.text()).toContain("add(2, 3) == 5 && add(-1, 1) == 0");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("static int add(int a, int b) {\n  \n}");
  });

  it("reveals a commented-out Java solution", async () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Java",
      function: "static int add(int a, int b) {\n  // return a + b;\n}",
      testcases: "add(2, 3) == 5 && add(-1, 1) == 0",
    });

    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("static int add(int a, int b) {\n   return a + b;\n}");
  });

  it("prefills a Racket function skeleton", () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Racket",
      function: "(define (double x)\n  ; (* 2 x)\n)",
      testcases: "(and (= (double 7) 14) (= (double 0) 0))",
    });

    expect(wrapper.text()).toContain("(and (= (double 7) 14) (= (double 0) 0))");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("(define (double x)\n  \n)");
  });

  it("reveals a commented-out Racket solution", async () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Racket",
      function: "(define (double x)\n  ; (* 2 x)\n)",
      testcases: "(and (= (double 7) 14) (= (double 0) 0))",
    });

    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("(define (double x)\n   (* 2 x)\n)");
  });

  it("prefills a Prolog predicate skeleton", () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Prolog",
      function: "can_unify(X, Y) :-\n    % X = Y.\n",
      testcases: "can_unify(foo(A, x), foo(a, x)), \\+ can_unify(circle, square)",
    });

    expect(wrapper.text()).toContain(
      "can_unify(foo(A, x), foo(a, x)), \\+ can_unify(circle, square)",
    );
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("can_unify(X, Y) :-");
  });

  it("reveals a commented-out Prolog solution", async () => {
    const { wrapper } = mountProgramming({
      ...exercise(),
      programminglanguage: "Prolog",
      function: "can_unify(X, Y) :-\n    % X = Y.\n",
      testcases: "can_unify(foo(A, x), foo(a, x)), \\+ can_unify(circle, square)",
    });

    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("can_unify(X, Y) :-\n     X = Y.");
  });

  it("validates the submitted code and marks the exercise as solved", async () => {
    const { sentCode } = validationHandler({
      passed: true,
      expression: "add(2, 3) == 5",
      actual: "true",
    });
    const { wrapper, ex } = mountProgramming();

    await wrapper.get(".programming-exercise__code").setValue(
      "function add(a, b) { return a + b; }",
    );
    await wrapper.get('button[title="Validate"]').trigger("click");
    await flushPromises();

    expect(sentCode()).toBe("function add(a, b) { return a + b; }");
    expect(ex.correctlyAnswered).toBe(true);
    expect(wrapper.text()).toContain("All tests passed");
  });

  it("marks the exercise as failed when the expression is not true", async () => {
    validationHandler({
      passed: false,
      expression: "add(2, 3) == 5",
      actual: "false",
    });
    const { wrapper, ex } = mountProgramming();

    await wrapper.get(".programming-exercise__code").setValue(
      "function add(a, b) { return a - b; }",
    );
    await wrapper.get('button[title="Validate"]').trigger("click");
    await flushPromises();

    expect(ex.correctlyAnswered).toBe(false);
    expect(wrapper.text()).toContain("Not all tests passed");
  });

  it("shows the stored solution and resets it on retry", async () => {
    const { wrapper, ex } = mountProgramming();

    await wrapper.get('button[title="Show me the solution"]').trigger("click");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("function add(a, b) {\n   return a + b;\n}");

    await wrapper.get('button[title="Retry"]').trigger("click");
    expect(
      (wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement).value,
    ).toBe("function add(a, b) {\n  \n}");
    expect(ex.correctlyAnswered).toBeUndefined();
  });

  it("inserts a tab character instead of moving focus to the next control", async () => {
    const { wrapper } = mountProgramming();
    const textarea = wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement;
    textarea.value = "abc";
    textarea.selectionStart = 2;
    textarea.selectionEnd = 2;

    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    textarea.dispatchEvent(event);
    await flushPromises();

    expect(event.defaultPrevented).toBe(true);
    expect(textarea.value).toBe("ab\tc");
    expect(textarea.selectionStart).toBe(3);
    expect(textarea.selectionEnd).toBe(3);
  });

  it("replaces the selected text with a tab character", async () => {
    const { wrapper } = mountProgramming();
    const textarea = wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement;
    textarea.value = "abcd";
    textarea.selectionStart = 1;
    textarea.selectionEnd = 3;

    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    textarea.dispatchEvent(event);
    await flushPromises();

    expect(event.defaultPrevented).toBe(true);
    expect(textarea.value).toBe("a\td");
    expect(textarea.selectionStart).toBe(2);
  });

  it("leaves Shift+Tab alone for focus navigation", async () => {
    const { wrapper } = mountProgramming();
    const textarea = wrapper.get(".programming-exercise__code").element as HTMLTextAreaElement;
    textarea.value = "abc";

    const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true });
    textarea.dispatchEvent(event);
    await flushPromises();

    expect(event.defaultPrevented).toBe(false);
    expect(textarea.value).toBe("abc");
  });
});
