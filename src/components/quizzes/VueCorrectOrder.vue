<template>
  <div>
    <p v-html="renderRichText(exercise.questionOrInstruction ?? '')"></p>
    <div class="row g-2">
      <div class="col-md-6">
        <p>Available sentences:</p>
        <ul id="correct-order-available" class="list-group">
          <li
            v-for="(sentence, idx) in verfuegbar"
            :key="`available-${idx}`"
            class="list-group-item list-group-item-action"
            style="cursor: pointer;"
            @click="appendSentence(idx)"
          >
            {{ sentence }}
          </li>
        </ul>
      </div>
      <div class="col-md-6">
        <p>Your order:</p>
        <div class="d-flex align-items-start gap-2">
          <ul id="correct-order-answer" class="list-group flex-grow-1">
            <li
              v-for="(sentence, idx) in antwort"
              :key="`answer-${idx}`"
              class="list-group-item"
              :class="{ active: selectedAnswerIndex === idx }"
              style="cursor: pointer;"
              @click="selectAnswer(idx)"
            >
              {{ sentence }}
            </li>
          </ul>
          <div class="d-flex flex-column gap-2">
            <button
              id="correct-order-up"
              type="button"
              class="btn btn-sm btn-outline-secondary"
              :disabled="beantwortet || selectedAnswerIndex === null || antwort.length <= 1"
              @click="moveUp"
            >
              <i class="bi bi-arrow-up"></i>
            </button>
            <button
              id="correct-order-down"
              type="button"
              class="btn btn-sm btn-outline-secondary"
              :disabled="beantwortet || selectedAnswerIndex === null || antwort.length <= 1"
              @click="moveDown"
            >
              <i class="bi bi-arrow-down"></i>
            </button>
          </div>
        </div>
      </div>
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
import { computed, onMounted, ref, watch } from "vue";
import type { Exercise, Lang } from "@/types/quiz";
import { renderRichText } from "@/utils/richText";
import MExerciseFeedback from "../molecules/MExerciseFeedback.vue";

const props = defineProps<{
  exercise: Exercise;
  lg: Lang;
}>();

const emit = defineEmits<{ (e: "answered-event"): void }>();

const verfuegbar = ref<string[]>([]);
const antwort = ref<string[]>([]);
const selectedAnswerIndex = ref<number | null>(null);

const loesung = computed(() => props.exercise.correctOrderSentences ?? []);
const beantwortet = computed(
  () => props.exercise.correctlyAnswered !== undefined,
);

function mischen(arr: string[]): string[] {
  const gemischt = [...arr];
  for (let i = gemischt.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [gemischt[i], gemischt[j]] = [gemischt[j], gemischt[i]];
  }
  return gemischt;
}

function normalisieren(satz: string): string {
  return satz.replace(/\s+/g, " ").trim();
}

function gleich(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((wert, i) => wert === b[i]);
}

function init(): void {
  const original = loesung.value;
  let gemischt = mischen(original);
  for (let i = 0; i < 5 && gleich(gemischt, original); i++) {
    gemischt = mischen(original);
  }
  verfuegbar.value = gemischt;
  antwort.value = [];
  selectedAnswerIndex.value = null;
}

function appendSentence(idx: number): void {
  if (beantwortet.value) return;
  const [satz] = verfuegbar.value.splice(idx, 1);
  if (satz === undefined) return;
  antwort.value.push(satz);
  selectedAnswerIndex.value = null;
}

function selectAnswer(idx: number): void {
  if (beantwortet.value) return;
  selectedAnswerIndex.value = selectedAnswerIndex.value === idx ? null : idx;
}

function moveUp(): void {
  if (beantwortet.value || selectedAnswerIndex.value === null) return;
  const idx = selectedAnswerIndex.value;
  const arr = antwort.value;
  if (arr.length <= 1) return;
  const newIdx = (idx - 1 + arr.length) % arr.length;
  const [satz] = arr.splice(idx, 1);
  arr.splice(newIdx, 0, satz);
  selectedAnswerIndex.value = newIdx;
}

function moveDown(): void {
  if (beantwortet.value || selectedAnswerIndex.value === null) return;
  const idx = selectedAnswerIndex.value;
  const arr = antwort.value;
  if (arr.length <= 1) return;
  const newIdx = (idx + 1) % arr.length;
  const [satz] = arr.splice(idx, 1);
  arr.splice(newIdx, 0, satz);
  selectedAnswerIndex.value = newIdx;
}

function istRichtig(): boolean {
  const erwartet = loesung.value.map(normalisieren);
  const tatsaechlich = antwort.value.map(normalisieren);
  return (
    erwartet.length >= 2 &&
    tatsaechlich.length === erwartet.length &&
    tatsaechlich.every((satz, i) => satz === erwartet[i])
  );
}

function validate(): void {
  props.exercise.correctlyAnswered = istRichtig();
  emit("answered-event");
}

function showSolution(): void {
  antwort.value = [...loesung.value];
  verfuegbar.value = [];
  selectedAnswerIndex.value = null;
  if (props.exercise.correctlyAnswered === undefined) {
    props.exercise.correctlyAnswered = false;
  }
  emit("answered-event");
}

function retry(): void {
  delete props.exercise.correctlyAnswered;
  init();
  emit("answered-event");
}

watch(() => props.exercise, init);
onMounted(init);
</script>
