<template>
  <div>
    <p v-html="renderRichText(exercise.questionOrInstruction ?? '')"></p>
    <ol style="list-style-type: none">
      <li>
        <span v-for="(gap, gi) in exercise.gaps ?? []" :key="gi">
          {{ gap.text }}
          <select
            v-if="istAuswahl(gap)"
            @change="onInputChanged"
            v-model="gap.guess"
            :disabled="validated"
            :class="{
              notcorrect: validated && !istRichtig(gap),
              correct: validated && istRichtig(gap),
            }"
          >
            <option v-for="op in optionen(gap)" :key="op">{{ op }}</option>
          </select>
          <input
            v-if="!validated && istLuecke(gap)"
            :data-collab-field="`${fieldBase()}:gap:${gi}`"
            @input="onGapInput(gap, $event, gi)"
            type="text"
            :style="{ width: breite(gap) }"
          />
          <span
            v-if="validated && istLuecke(gap)"
            :class="{
              notcorrect: !istRichtig(gap),
              correct: istRichtig(gap),
            }"
          >
            {{ gap.guess }}</span
          >
          <span
            v-if="validated && istLuecke(gap) && !istRichtig(gap)"
            class="correct"
            >{{ gap.solution }}</span
          >
          <span
            v-if="validated && istAuswahl(gap) && !istRichtig(gap)"
            class="correct"
            >{{ gap.solution }}</span
          >
        </span>
      </li>
    </ol>

    <MExerciseFeedback
      :lg="lg"
      @validate="validate"
      @showSolution="showSolution"
      @retry="retry"
    />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { Exercise, Gap, Lang } from "@/types/quiz";
import { renderRichText } from "@/utils/richText";
import { spreche, stoppeSprechen } from "@/utils/speech";
import { useAuthStore } from "@/stores/auth";
import MExerciseFeedback from "../molecules/MExerciseFeedback.vue";
import { inSession, onCollabEvent, registerUiStateProvider, sendAction, sendTextSet, type TextOp } from "@/utils/quizCollab";

const props = defineProps<{
  exercise: Exercise
  same?: boolean
  lg: Lang
}>();

const emit = defineEmits<{
  (e: "answered-event"): void;
  (e: "validated-event", payload: { correct: boolean }): void;
}>();

const auth = useAuthStore();

const validated = ref(false);
let applyingCollab = false;
let collabOff: (() => void) | null = null;
const fieldBase = () => `gaps:${props.exercise._id ?? props.exercise.gapText ?? 'g'}`;

const unregisterUiState = registerUiStateProvider(() => {
  const fields: Record<string, unknown> = {
    [`${fieldBase()}:state`]: {
      guesses: (props.exercise.gaps ?? []).map((g) => g.guess ?? ""),
      answered: props.exercise.correctlyAnswered,
      validated: validated.value,
    },
  };
  const text: Record<string, { value: string; rev: number }> = {};
  (props.exercise.gaps ?? []).forEach((g, gi) => {
    text[`${fieldBase()}:gap:${gi}`] = { value: g.guess ?? "", rev: 0 };
  });
  return { fields, text };
});

function sendGapsState(): void {
  if (applyingCollab || !inSession()) return;
  sendAction("set-field", {
    fieldId: `${fieldBase()}:state`,
    value: {
      guesses: (props.exercise.gaps ?? []).map((g) => g.guess ?? ""),
      answered: props.exercise.correctlyAnswered,
      validated: validated.value,
    },
  });
}

function applyTextValue(fieldId: string, value: string): void {
  const prefix = `${fieldBase()}:gap:`;
  if (!fieldId.startsWith(prefix)) return;
  const idx = Number(fieldId.slice(prefix.length));
  const g = (props.exercise.gaps ?? [])[idx];
  if (!g) return;
  applyingCollab = true;
  try {
    g.guess = value;
    const input = document.querySelector<HTMLInputElement>(`input[data-collab-field="${CSS.escape(fieldId)}"]`);
    if (input && input.value !== value) input.value = value;
    if (isEverythingCorrect()) {
      validated.value = true;
      props.exercise.correctlyAnswered = true;
      emit("answered-event");
      emit("validated-event", { correct: true });
    }
  } finally {
    applyingCollab = false;
  }
}

function applyGapsState(value: any): void {
  if (!value || typeof value !== "object") return;
  applyingCollab = true;
  try {
    if (Array.isArray(value.guesses)) {
      (props.exercise.gaps ?? []).forEach((g, idx) => {
        g.guess = value.guesses[idx] ?? "";
      });
      const inputs = document.querySelectorAll<HTMLInputElement>("input[data-collab-field]");
      for (const input of inputs) {
        const fid = input.getAttribute("data-collab-field");
        const prefix = `${fieldBase()}:gap:`;
        if (fid && fid.startsWith(prefix)) {
          const idx = Number(fid.slice(prefix.length));
          input.value = value.guesses[idx] ?? "";
        }
      }
    }
    if (value.answered === true || value.answered === false) props.exercise.correctlyAnswered = value.answered;
    else delete props.exercise.correctlyAnswered;
    validated.value = !!value.validated;
  } finally {
    applyingCollab = false;
  }
}

const istAuswahl = (g: Gap): boolean =>
  Array.isArray(g.gap) && g.gap.length > 0;
const istLuecke = (g: Gap): boolean =>
  typeof g.gap === "string" && g.gap !== "";
const optionen = (g: Gap): string[] => (Array.isArray(g.gap) ? g.gap : []);
const breite = (g: Gap): string =>
  typeof g.gap === "string" ? `${g.gap.length + 2}ch` : "auto";

// Eine Lücke kann mehrere richtige Antworten haben. Sie stehen in der Lösung
// durch ein Paragraphenzeichen getrennt, z.B. "that§which". Eine leere Lösung
// bedeutet, dass es nichts auszufüllen gibt.
const istRichtig = (g: Gap): boolean =>
  !g.solution || g.solution.split("§").includes(g.guess);

function isEverythingCorrect(): boolean {
  let b: boolean = true;
  (props.exercise.gaps ?? []).forEach((gap: Gap) => {
    if (!istRichtig(gap)) {
      b = false;
    }
  });
  return b;
}

function onGapInput(gap: Gap, event: Event, gi: number): void {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const next = input.value;
  const prev = gap.guess ?? "";
  gap.guess = next;
  if (inSession() && !applyingCollab) {
    const ops: TextOp[] = [];
    let common = 0;
    while (common < prev.length && common < next.length && prev[common] === next[common]) common++;
    if (common < prev.length) ops.push({ type: "delete", pos: common, count: prev.length - common });
    if (common < next.length) ops.push({ type: "insert", pos: common, text: next.slice(common) });
    if (ops.length > 0) sendTextSet(`${fieldBase()}:gap:${gi}`, next);
  }
  onInputChanged();
}

function onInputChanged() {
  console.log("The function onInputChanged was called!");

  if(isEverythingCorrect() ){
     validated.value = true;
     props.exercise.correctlyAnswered = true;
     loesungVorlesen();
     emit("answered-event");
     emit("validated-event", { correct: true });
  }
  sendGapsState();
}  

function ersteRichtigeLoesungAusGapInhalt(inhalt: string | string[] | undefined): string {
  if (Array.isArray(inhalt)) {
    return inhalt[0] ?? "";
  }
  if (typeof inhalt !== "string" || inhalt === "") return "";
  if (inhalt.includes("§")) {
    return inhalt.split("§")[0].trim();
  }
  if (inhalt.includes("|")) {
    return inhalt.split("|")[0].trim();
  }
  return inhalt.trim();
}

function ersteRichtigeLoesungFuerLuecke(g: Gap): string {
  if (g.solution) {
    return g.solution.split("??")[0].trim();
  }
  return ersteRichtigeLoesungAusGapInhalt(g.gap);
}

// Die Loesung der Aufgabe vorlesen. Je nach Einstellung wird entweder nur
// die Luecke oder der ganze Satz mit ausgefuellten Luecken vorgelesen.
function loesungVorlesen(): void {
  const leseModus = auth.user?.quizSettings?.gapReadMode ?? "gap";
  if (leseModus === "whole" && typeof props.exercise.gapText === "string" && props.exercise.gapText.length > 0) {
    let text = props.exercise.gapText;
    const luecken = props.exercise.gaps ?? [];
    let lueckenIndex = 0;
    text = text.replace(/\{([^{}]+)\}/g, (_match, inhalt) => {
      if (lueckenIndex >= luecken.length) {
        lueckenIndex++;
        return ersteRichtigeLoesungAusGapInhalt(inhalt);
      }
      const loesung = ersteRichtigeLoesungFuerLuecke(luecken[lueckenIndex++]);
      if (!loesung) {
        return ersteRichtigeLoesungAusGapInhalt(inhalt);
      }
      return loesung;
    });
    if (text.trim() === "") return;
    spreche(text, props.lg);
    return;
  }

  const woerter = (props.exercise.gaps ?? [])
    .map((g: Gap) => ersteRichtigeLoesungFuerLuecke(g))
    .filter((wort: string) => wort !== "");
  if (woerter.length === 0) return;
  spreche(woerter.join(" "), props.lg);
}

// "La femme {qui|que} tient ..." => Text / Lücken-Paare
function parseGapText(data: string): void {
  validated.value = props.exercise.correctlyAnswered !== undefined;

  // Das gapText ist schon geparst (die Lücken stehen dann in props.exercise.gaps),
  // also die Eingaben des Nutzers unangetastet lassen.
  if (props.exercise.gaps) {
    return;
  }

  if (!data.endsWith("}")) data += "{}";
  const result: Gap[] = [];
  let i = 0;
  for (;;) {
    const j = data.indexOf("{", i);
    if (j === -1) break;
    const text = data.substring(i, j);
    i = data.indexOf("}", j);
    const parts = data.substring(j + 1, i).split("|");
    result.push({
      text,
      gap: parts.length === 1 ? parts[0] : parts,
      guess: "",
    });
    i++;
  }
  props.exercise.gaps = result;

  //TODO: Same = bool could be added to Exercise in the database. And a checkbox for it could be added in VueNewExercise
  // same = true => alle Auswahl-Lücken bekommen dieselbe Gesamtliste (für Geschichten)
  const alloptions: string[] = [];
  if (props.same) {
    props.exercise.gaps.forEach((g) => {
      if (Array.isArray(g.gap))
        g.gap.forEach((o) => {
          if (o !== "" && !alloptions.includes(o)) alloptions.push(o);
        });
    });
  }

  props.exercise.gaps.forEach((g) => {
    // die erste Option ist immer die richtige... daher merken, bevor es gemischt wird.
    g.solution = Array.isArray(g.gap) ? g.gap[0] : g.gap;
    if (Array.isArray(g.gap))
      g.gap = props.same ? [...alloptions] : shuffle(g.gap);
  });
}

function shuffle(arr: string[]): string[] {
  return [...arr].sort(() => 0.5 - Math.random());
}

function validate(): void {
  validated.value = true;
  props.exercise.correctlyAnswered = isEverythingCorrect();
  if (props.exercise.correctlyAnswered) loesungVorlesen();
  emit("answered-event");
  emit("validated-event", { correct: props.exercise.correctlyAnswered });
  sendGapsState();
}

function retry(): void {
  stoppeSprechen();
  validated.value = false;
  props.exercise.gaps?.forEach((g, gi) => {
    g.guess = "";
    if (inSession() && !applyingCollab) sendTextSet(`${fieldBase()}:gap:${gi}`, "");
  });
  delete props.exercise.correctlyAnswered;
  emit("answered-event");
  sendGapsState();
}

function showSolution(): void {
  validated.value = true;
  props.exercise.gaps?.forEach((g, gi) => {
    // Bei mehreren richtigen Antworten (getrennt durch ??) die erste einsetzen.
    const loesung = g.solution ?? ersteRichtigeLoesungAusGapInhalt(g.gap);
    g.guess = (loesung ?? "").split("??")[0].trim();
    if (inSession() && !applyingCollab) sendTextSet(`${fieldBase()}:gap:${gi}`, g.guess ?? "");
  });
  loesungVorlesen();
  sendGapsState();
}

watch(
  () => props.exercise.gapText,
  (gt) => {
    if (gt) parseGapText(gt);
  },
  { deep: true },
);
onMounted(() => {
  parseGapText(props.exercise.gapText ?? "");
  collabOff = onCollabEvent((ev: any) => {
    if (ev.kind === 'snapshot') {
      const snap = ev.snapshot;
      if (!snap) return;
      const state = snap.fields?.[`${fieldBase()}:state`];
      if (state !== undefined) applyGapsState(state);
      for (const [fid, t] of Object.entries<any>(snap.text ?? {})) {
        applyTextValue(fid, t?.value ?? "");
      }
    } else if (ev.kind === 'action') {
      const a = ev.action;
      const fieldId = a?.payload?.fieldId || a?.fieldId;
      if (a?.type === 'set-field' && fieldId === `${fieldBase()}:state`) applyGapsState(a?.payload?.value);
    } else if (ev.kind === 'text-set' || ev.kind === 'text-op') {
      applyTextValue(ev.fieldId, ev.value ?? "");
    }
  });
});
onBeforeUnmount(() => { collabOff?.(); unregisterUiState(); });
</script>

<style scoped>
.correct {
  color: green;
  border: 1px solid green;
}
.notcorrect {
  color: red;
  border: 1px solid red;
  text-decoration: line-through;
}
</style>
