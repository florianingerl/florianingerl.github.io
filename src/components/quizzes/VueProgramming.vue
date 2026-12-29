<template>
  <div class="programming-exercise">
    <p v-html="renderRichText(exercise.questionOrInstruction ?? '')"></p>

    <div class="programming-exercise__language">
      <span class="badge text-bg-secondary">{{ exercise.programminglanguage }}</span>
    </div>

    <div class="programming-exercise__tests">
      <div class="programming-exercise__test-label">Testcases:</div>
      <code v-if="testcases" class="programming-exercise__test-expression">{{ testcases }}</code>
      <p v-else class="text-muted mb-0">This exercise has no test cases.</p>
    </div>

    <textarea
      v-model="code"
      class="form-control programming-exercise__code"
      :data-collab-field="codeField()"
      rows="10"
      spellcheck="false"
      :disabled="validating"
      @keydown.tab="onTab"
    ></textarea>

    <div v-if="error" class="alert alert-danger mt-2 mb-2" role="alert">
      {{ error }}
    </div>
    <div
      v-else-if="validationResult"
      class="alert mt-2 mb-2"
      :class="validationResult.passed ? 'alert-success' : 'alert-warning'"
      role="alert"
    >
      {{ validationResult.passed ? t.allPassed : t.someFailed }}
    </div>

    <MExerciseFeedback
      :lg="lg"
      @validate="validate"
      @showSolution="showSolution"
      @retry="retry"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type {
  Exercise,
  Lang,
  ProgrammingValidationResult,
} from "@/types/quiz";
import { validateProgrammingExercise } from "@/api";
import { fehlerText } from "@/api";
import {
  getSnapshot,
  inSession,
  onCollabEvent,
  registerUiStateProvider,
  sendAction,
  sendTextSet,
} from "@/utils/quizCollab";
import { renderRichText } from "@/utils/richText";
import {
  programmingSkeleton,
  stripCommentMarkers,
} from "@/utils/programming";
import MExerciseFeedback from "../molecules/MExerciseFeedback.vue";

const props = defineProps<{
  exercise: Exercise;
  lg: Lang;
}>();

const emit = defineEmits<{
  (e: "answered-event"): void;
  (e: "validated-event", payload: { correct: boolean }): void;
}>();

const texte: Record<Lang, { allPassed: string; someFailed: string; noId: string }> = {
  de: {
    allPassed: "Alle Tests bestanden. Gut gemacht!",
    someFailed: "Noch nicht alle Tests bestanden. Versuch es noch einmal.",
    noId: "Die Aufgabe konnte nicht geprüft werden.",
  },
  en: {
    allPassed: "All tests passed. Well done!",
    someFailed: "Not all tests passed yet. Try again.",
    noId: "The exercise could not be validated.",
  },
  fr: {
    allPassed: "Tous les tests sont réussis. Bravo !",
    someFailed: "Tous les tests ne sont pas encore réussis. Essaie encore.",
    noId: "L'exercice n'a pas pu être validé.",
  },
  it: {
    allPassed: "Tutti i test sono superati. Ben fatto!",
    someFailed: "Non tutti i test sono ancora superati. Riprova.",
    noId: "Non è stato possibile validare l'esercizio.",
  },
  es: {
    allPassed: "Todas las pruebas pasaron. ¡Bien hecho!",
    someFailed: "Todavía no pasan todas las pruebas. Inténtalo de nuevo.",
    noId: "No se pudo validar el ejercicio.",
  },
};

const t = computed(() => texte[props.lg]);

const testcases = computed(() => props.exercise.testcases ?? "");

const code = ref(props.exercise.programmingCode ?? skeleton());
const validating = ref(false);
const error = ref("");
const validationResult = ref<ProgrammingValidationResult | null>(null);

let applyingCollab = false;
let collabOff: (() => void) | null = null;
const fieldBase = () => `programming:${props.exercise._id ?? props.exercise.function ?? "p"}`;
const codeField = () => `${fieldBase()}:code`;
const stateField = () => `${fieldBase()}:state`;

function programmingState() {
  return {
    validationResult: validationResult.value,
    error: error.value,
    answered: props.exercise.correctlyAnswered,
  };
}

const unregisterUiState = registerUiStateProvider(() => ({
  fields: { [stateField()]: programmingState() },
  text: { [codeField()]: { value: code.value, rev: 0 } },
}));

function sendProgrammingState(): void {
  if (applyingCollab || !inSession()) return;
  sendAction("set-field", { fieldId: stateField(), value: programmingState() });
}

function applyProgrammingState(value: any): void {
  if (!value || typeof value !== "object") return;
  const hadAnswered = props.exercise.correctlyAnswered;
  applyingCollab = true;
  try {
    validationResult.value = value.validationResult ?? null;
    error.value = typeof value.error === "string" ? value.error : "";
    if (value.answered === true || value.answered === false) props.exercise.correctlyAnswered = value.answered;
    else delete props.exercise.correctlyAnswered;
  } finally {
    applyingCollab = false;
  }
  if (hadAnswered !== props.exercise.correctlyAnswered) emit("answered-event");
}

function applyCollabText(fieldId: string, value: string): void {
  if (fieldId !== codeField()) return;
  applyingCollab = true;
  try {
    code.value = value;
    const el = document.querySelector<HTMLTextAreaElement>(
      `textarea[data-collab-field="${CSS.escape(fieldId)}"]`,
    );
    if (el && el.value !== value) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      el.value = value;
      if (document.activeElement === el && start !== null && end !== null) {
        el.setSelectionRange(start, end);
      }
    }
  } finally {
    applyingCollab = false;
  }
}

function applyCollabSnapshot(snap: any): void {
  if (!snap) return;
  const state = snap.fields?.[stateField()];
  if (state !== undefined) applyProgrammingState(state);
  const text = snap.text?.[codeField()];
  if (typeof text?.value === "string") applyCollabText(codeField(), text.value);
}

function skeleton(): string {
  return programmingSkeleton(
    props.exercise.function ?? "",
    props.exercise.programminglanguage ?? "JavaScript",
  );
}

function initCode(): void {
  applyingCollab = true;
  try {
    const stored = props.exercise.programmingCode;
    code.value = stored !== undefined ? stored : skeleton();
    validationResult.value = null;
    error.value = "";
  } finally {
    applyingCollab = false;
  }
}

watch(
  code,
  (value) => {
    props.exercise.programmingCode = value;
    if (inSession() && !applyingCollab) sendTextSet(codeField(), value);
  },
  { flush: "sync" },
);

function onTab(event: KeyboardEvent): void {
  if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  const el = event.target as HTMLTextAreaElement;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  code.value = el.value.slice(0, start) + "\t" + el.value.slice(end);
  nextTick(() => {
    el.selectionStart = el.selectionEnd = start + 1;
  });
}

async function validate(): Promise<void> {
  if (validating.value) return;
  if (!props.exercise._id) {
    error.value = t.value.noId;
    return;
  }

  validating.value = true;
  error.value = "";
  try {
    const result = await validateProgrammingExercise(props.exercise._id, code.value);
    validationResult.value = result;
    if (result.error) {
      error.value = result.error;
    }
    props.exercise.correctlyAnswered = result.passed;
    emit("answered-event");
    emit("validated-event", { correct: result.passed });
    sendProgrammingState();
  } catch (e) {
    error.value = fehlerText(e, "Validation failed.");
    sendProgrammingState();
  } finally {
    validating.value = false;
  }
}

function showSolution(): void {
  const solution = props.exercise.function;
  code.value = solution
    ? stripCommentMarkers(
        solution,
        props.exercise.programminglanguage ?? "JavaScript",
      ).trim()
    : skeleton();
  validationResult.value = null;
  error.value = "";
  if (props.exercise.correctlyAnswered === undefined) {
    props.exercise.correctlyAnswered = false;
  }
  emit("answered-event");
  sendProgrammingState();
}

function retry(): void {
  code.value = skeleton();
  validationResult.value = null;
  error.value = "";
  props.exercise.correctlyAnswered = undefined;
  emit("answered-event");
  sendProgrammingState();
}

onMounted(() => {
  initCode();
  const snap = getSnapshot();
  if (snap) applyCollabSnapshot(snap);
  collabOff = onCollabEvent((ev: any) => {
    if (ev.kind === "snapshot") {
      applyCollabSnapshot(ev.snapshot);
    } else if (ev.kind === "action") {
      const a = ev.action;
      const fieldId = a?.payload?.fieldId || a?.fieldId;
      if (a?.type === "set-field" && fieldId === stateField()) applyProgrammingState(a?.payload?.value);
    } else if (ev.kind === "text-set" || ev.kind === "text-op") {
      applyCollabText(ev.fieldId, ev.value ?? "");
    }
  });
});
onBeforeUnmount(() => { collabOff?.(); unregisterUiState(); });
watch(() => props.exercise._id, initCode);
</script>

<style scoped>
.programming-exercise {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.programming-exercise__language {
  display: flex;
  justify-content: flex-end;
}

.programming-exercise__tests {
  border: 1px solid #dee2e6;
  border-radius: 0.25rem;
  padding: 0.5rem;
  background: #f8f9fa;
  max-height: 12rem;
  overflow: auto;
}

.programming-exercise__test-label {
  font-weight: 600;
  margin-bottom: 0.25rem;
}

.programming-exercise__test-expression {
  display: block;
  white-space: pre-wrap;
  word-break: break-word;
  color: #212529;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.85rem;
}

.programming-exercise__code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9rem;
  min-height: 12rem;
}
</style>
