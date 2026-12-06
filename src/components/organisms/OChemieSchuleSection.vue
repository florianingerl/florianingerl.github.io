<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { quizLanguage } from "@/i18n";
import MSectionTextImage from "@/components/molecules/MSectionTextImage.vue";
import OQuiz from "@/components/quizzes/OQuiz.vue";

const { t, locale } = useI18n();
const lg = computed(() => quizLanguage("chemistry", locale.value));
</script>

<template>
	<MSectionTextImage
		id="chemieschule"
		:title="t('sections.chemieschule.title')"
		:body-html="t('sections.chemieschule.body')"
	>
		<!-- Das Quiz ersetzt das Bild der Sektion. -->
		<template #image>
			<OQuiz quiz="chemistry" :lg="lg" />
		</template>
	</MSectionTextImage>
</template>
