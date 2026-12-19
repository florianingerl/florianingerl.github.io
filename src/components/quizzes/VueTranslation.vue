<template>
  <div>
    <p v-html="renderRichText(exercise.questionOrInstruction ?? '')"></p>

    <p><span>To be translated: </span>{{ exercise.translation?.sentence ?? '' }}</p>

    <label for="translation-guess">Translation:</label>
    <input
      id="translation-guess"
      type="text"
      class="form-control"
      :value="exercise.translation?.guess ?? ''"
      :disabled="beantwortet"
      :style="inputStyle"
      @input="beiEingabe"
    />

    <MExerciseFeedback
      :lg="lg"
      @validate="validate"
      @showSolution="showSolution"
      @retry="retry"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import type { Exercise, Lang } from "@/types/quiz";
import { renderRichText } from "@/utils/richText";
import { spreche, stoppeSprechen } from "@/utils/speech";
import MExerciseFeedback from "../molecules/MExerciseFeedback.vue";

const props = defineProps<{
  exercise: Exercise;
  lg: Lang;
}>();

const emit = defineEmits<{
  (e: "answered-event"): void;
  (e: "validated-event", payload: { correct: boolean }): void;
}>();

const showSolutionWasClicked = ref<boolean>(false);

const beantwortet = computed<boolean>(
  () => props.exercise.correctlyAnswered !== undefined,
);

const inputStyle = computed(() => ({
  color:
    props.exercise.correctlyAnswered === undefined || showSolutionWasClicked.value
      ? "black"
      : props.exercise.correctlyAnswered
        ? "green"
        : "red",
}));

function norm(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function istRichtig(): boolean {
  const t = props.exercise.translation;
  if (!t) return false;
  const loesung = norm(t.translation);
  return loesung !== "" && norm(t.guess ?? "") === loesung;
}

function loesungVorlesen(): void {
  const loesung = props.exercise.translation?.translation;
  if (loesung) spreche(loesung, props.lg);
}

function beiEingabe(event: Event): void {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const t = props.exercise.translation;
  if (!t) return;
  t.guess = input.value;

  if (istRichtig() && props.exercise.correctlyAnswered !== true) {
    props.exercise.correctlyAnswered = true;
    loesungVorlesen();
    emit("answered-event");
    emit("validated-event", { correct: true });
  }
}

function validate(): void {
  props.exercise.correctlyAnswered = istRichtig();
  if (props.exercise.correctlyAnswered) loesungVorlesen();
  emit("answered-event");
  emit("validated-event", { correct: props.exercise.correctlyAnswered });
}

function retry(): void {
  stoppeSprechen();
  showSolutionWasClicked.value = false;
  props.exercise.correctlyAnswered = undefined;
  if (props.exercise.translation) props.exercise.translation.guess = undefined;
  emit("answered-event");
}

function showSolution(): void {
  showSolutionWasClicked.value = true;
  const t = props.exercise.translation;
  if (!t) return;
  t.guess = t.translation;
  if (props.exercise.correctlyAnswered === undefined)
    props.exercise.correctlyAnswered = false;
  loesungVorlesen();
  emit("answered-event");
}
</script>
