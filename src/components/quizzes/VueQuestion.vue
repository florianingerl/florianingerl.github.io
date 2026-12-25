<template>
  <div>
    <p v-html="renderRichText(frageText)"></p>
    <div
      v-for="(option, idx) in optionen"
      :key="idx"
      :class="{
        correct: beantwortet && !loesungGesehen && option.checked && option.correct,
        notcorrect: beantwortet && !loesungGesehen && option.checked && !option.correct,
      }"
    >
      <input v-model="option.checked" :disabled="beantwortet" type="checkbox" @change="optionChanged" />
      <label v-html="renderRichText(option.option)"></label>
    </div>
    <MExerciseFeedback
      :lg="lg ?? 'de'"
      @validate="validate"
      @showSolution="showSolution"
      @retry="reset"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
import type { Exercise, Lang, Option } from "@/types/quiz";
import { renderRichText } from "@/utils/richText";
import MExerciseFeedback from "../molecules/MExerciseFeedback.vue";
import { inSession, onCollabEvent, registerUiStateProvider, sendAction } from "@/utils/quizCollab";

const props = defineProps<{ question: Exercise; lg?: Lang }>();
const emit = defineEmits<{
  (e: "answered-event"): void;
  (e: "validated-event", payload: { correct: boolean }): void;
}>();

const frageText = computed<string>(() => {
  /*
  if (props.lg === "en" && props.question.questionEn)
    return props.question.questionEn;
  if (props.lg === "fr" && props.question.questionFr)
    return props.question.questionFr;*/
  return props.question.questionOrInstruction ?? "";
});

// Die Optionen werden fuer die Anzeige gemischt. Dabei darf die im Exercise
// gespeicherte Reihenfolge nicht veraendert werden, weil der Editor sie sonst
// in gemischter Reihenfolge anzeigt und beim Speichern ueberschreibt.
type Opt = Option & { _oi: number };
const optionen = ref<Opt[]>([]);
let applyingCollab = false;
let collabOff: (() => void) | null = null;
const fieldBase = () => `ex:${props.question._id ?? props.question.questionOrInstruction ?? 'q'}`;

function quellOptionen(): Option[] {
  /*if (props.lg === "en" && props.question.optionsEn)
    return props.question.optionsEn;
  if (props.lg === "fr" && props.question.optionsFr)
    return props.question.optionsFr; */
  return props.question.options ?? [];
}

const beantwortet = computed(
  () => props.question.correctlyAnswered !== undefined,
);

const loesungGesehen = ref(false);

function shuffle<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

// Im Quiz ist genau eine Option richtig. Aeltere Aufgaben in der Datenbank
// haben aber teils mehrere als richtig markierte Optionen; dann bleibt eine
// richtig angekreuzte Antwort ohne Rueckmeldung. Deshalb bleibt nur die erste
// als richtig markierte Option richtig (sonst die erste Option).
function normalizeCorrect(): void {
  const listen = [
    props.question.options,
    props.question.optionsEn,
    props.question.optionsFr,
  ];
  for (const liste of listen) {
    if (!liste || liste.length === 0) continue;
    let ersteRichtige = liste.findIndex((o) => o.correct === true);
    if (ersteRichtige === -1) ersteRichtige = 0;
    liste.forEach((o, i) => {
      o.correct = i === ersteRichtige;
    });
  }
}

function reset(): void {
  normalizeCorrect();
  loesungGesehen.value = false;
  delete props.question.correctlyAnswered;
  // Kopien anlegen, damit nur die Anzeige gemischt wird. checked ist ein
  // reines Laufzeitfeld und gehoert nicht in die gespeicherte Aufgabe.
  optionen.value = quellOptionen().map((o, idx) => ({ ...o, checked: false, _oi: idx }));
  shuffle(optionen.value);
}

const unregisterUiState = registerUiStateProvider(() => ({
  fields: {
    [`${fieldBase()}:mcq`]: {
      checked: optionen.value.map((o) => ({ oi: o._oi, checked: !!o.checked })),
      answered: props.question.correctlyAnswered,
      solution: loesungGesehen.value,
    },
  },
}));

function sendState(): void {
  if (applyingCollab || !inSession()) return;
  sendAction('set-field', {
    fieldId: `${fieldBase()}:mcq`,
    value: {
      checked: optionen.value.map((o) => ({ oi: o._oi, checked: !!o.checked })),
      answered: props.question.correctlyAnswered,
      solution: loesungGesehen.value,
    },
  });
}

function applyState(value: any): void {
  if (!value || typeof value !== 'object') return;
  applyingCollab = true;
  try {
    if (Array.isArray(value.checked)) {
      for (const e of value.checked) {
        const o = optionen.value.find((x) => x._oi === e.oi);
        if (o) o.checked = !!e.checked;
      }
    }
    if (value.answered === true || value.answered === false) props.question.correctlyAnswered = value.answered;
    else delete props.question.correctlyAnswered;
    loesungGesehen.value = !!value.solution;
  } finally { applyingCollab = false; }
}

function isSomethingWronglyChecked(): boolean {
  let b : boolean = false;
  optionen.value.forEach((o) => {
    console.log(o);
    if (o.checked && !o.correct) b = true; return;
  });
  return b;
}

function isEverythingCorrect():boolean {
  let b : boolean = true;
  optionen.value.forEach((o) => {
    console.log(o);
    if ( (o.checked ?? false) != o.correct) b = false; return;
  });
  return b;
}


function optionChanged():void {
  console.log("OptionChanged is executed");
  if(isSomethingWronglyChecked())
  {
    console.log("isSomethingWronglyChecked is executed!");
    
    props.question.correctlyAnswered = false;
    console.log("Beantwortet = " + beantwortet.value );
    emit("answered-event");
    emit("validated-event", { correct: false });
    sendState();
    return;
  }

  if(isEverythingCorrect() ){
    props.question.correctlyAnswered = true;
    console.log("Beantwortet = " + beantwortet.value );
    emit("answered-event");
    emit("validated-event", { correct: true });
    sendState();
    return;

  }
  sendState();
}

function validate(): void {
  if (beantwortet.value) return;
  let alleRichtig = true;
  optionen.value.forEach((o) => {
    if ((o.checked ?? false) !== o.correct) alleRichtig = false;
  });
  // dies wird am Frage-Objekt gesetzt, damit das Quiz den Score zÃ¤hlen kann.
  props.question.correctlyAnswered = alleRichtig;
  emit("answered-event");
  emit("validated-event", { correct: alleRichtig });
}

function showSolution(): void {
  optionen.value.forEach((o) => {
    o.checked = o.correct;
  });
  loesungGesehen.value = true;
  if (!beantwortet.value) props.question.correctlyAnswered = false;
  emit("answered-event");
  sendState();
}

function applyCollabField(fieldId: string, value: unknown): void {
  if (fieldId !== `${fieldBase()}:mcq`) return;
  applyState(value);
}

watch(() => props.question, () => { reset(); if (inSession()) sendState(); });
onMounted(() => {
  reset();
  collabOff = onCollabEvent((ev: any) => {
    if (ev.kind === 'snapshot') {
      const v = ev.snapshot?.fields?.[`${fieldBase()}:mcq`];
      if (v !== undefined) applyState(v);
    } else if (ev.kind === 'action') {
      const a = ev.action;
      const fieldId = a?.payload?.fieldId || a?.fieldId;
      if (a?.type === 'set-field' && typeof fieldId === 'string') applyCollabField(fieldId, a?.payload?.value);
    }
  });
});
onBeforeUnmount(() => { collabOff?.(); unregisterUiState(); });
</script>

<style scoped>
.correct {
  background-color: #7bf27b;
}
.notcorrect {
  background-color: #fc5c5c;
}
</style>





