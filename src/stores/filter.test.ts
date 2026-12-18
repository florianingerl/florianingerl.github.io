import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { isExerciseOriginFilter, useFilterStore } from "./filter";

describe("filter store: exercise origin", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("defaults logged-out users to handcrafted exercises", () => {
    expect(useFilterStore().filterFor("english").origin).toBe("handcrafted");
  });

  it("defaults logged-in users to both origins", () => {
    expect(useFilterStore().filterFor("english", true).origin).toBe("both");
  });

  it("resets to the auth-dependent default", () => {
    const store = useFilterStore();
    store.filterFor("english", true).origin = "ai";

    store.reset("english", true);
    expect(store.filterFor("english").origin).toBe("both");

    store.filterFor("english").origin = "ai";
    store.reset("english");
    expect(store.filterFor("english").origin).toBe("handcrafted");
  });

  it("validates link parameters", () => {
    expect(isExerciseOriginFilter("handcrafted")).toBe(true);
    expect(isExerciseOriginFilter("ai")).toBe(true);
    expect(isExerciseOriginFilter("both")).toBe(true);
    expect(isExerciseOriginFilter("unknown")).toBe(false);
    expect(isExerciseOriginFilter(null)).toBe(false);
  });
});
