<template>
  <div class="exercise-score d-flex flex-row align-items-center gap-2 flex-wrap">
    <span class="badge border text-bg-light exercise-score__badge" :title="t.user">
      {{ t.user }} {{ userCorrectlySolved }}/{{ userTried }}
    </span>
    <span class="badge border text-bg-secondary exercise-score__badge" :title="t.total">
      {{ t.total }} {{ correctlySolved }}/{{ tried }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { Lang } from "@/types/quiz";

const props = defineProps<{
  tried: number;
  correctlySolved: number;
  userTried: number;
  userCorrectlySolved: number;
  lg: Lang;
}>();

const texte: Record<Lang, { user: string; total: string }> = {
  de: { user: "Dein Score", total: "Gesamt" },
  en: { user: "Your score", total: "Total" },
  fr: { user: "Ton score", total: "Total" },
  it: { user: "Il tuo punteggio", total: "Totale" },
  es: { user: "Tu puntuación", total: "Total" },
};

const t = computed(() => texte[props.lg]);
</script>

<style scoped>
.exercise-score__badge {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
