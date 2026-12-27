<template>
  <form
    class="container"
    :class="{ 'exercise-form--vollbild': vollbild }"
    @submit.prevent="save"
  >
    <div class="row">
      <div class="col-12 mt-3">
        <OTopicChooserAndCreator
          v-model="gewaehltesThema"
          :subject="subject ?? quiz"
          :quiz="quiz"
          @topic-selected="onTopicSelected"
          @topic-created="onTopicCreated"
        />
      </div>
    </div>

    <div class="row">
      <div class="col-12 mt-3">
        <OSchoolChooserAndCreator
          v-model="gewaehlteSchule"
          :schools="schulenFuerFormular"
          @school-created="schuleAngelegt"
        />
      </div>
    </div>

    <div class="d-flex flex-wrap align-items-end gap-2">
      <div>
        <label class="form-label" for="exercise-type">Type:</label>
        <select id="exercise-type" v-model="exercise.type" class="form-select">
          <option value="gapText">Gap text</option>
          <option value="multipleChoice">Multiple choice</option>
          <option value="matching">Matching</option>
          <option value="wordOrder">Word order</option>
          <option value="programming">Programming</option>
          <option value="correctOrder">Correct order</option>
          <option value="translation">Translation</option>
        </select>
      </div>
      <div v-if="exercise.type === 'programming'">
        <label class="form-label" for="programming-language">Language:</label>
        <select id="programming-language" v-model="programmingLanguage" class="form-select">
          <option value="JavaScript">JavaScript</option>
          <option value="TypeScript">TypeScript</option>
          <option value="Lean 4">Lean 4</option>
          <option value="Python">Python</option>
          <option value="Java">Java</option>
          <option value="Racket">Racket</option>
          <option value="Prolog">Prolog</option>
        </select>
      </div>
    </div>

    <div style="display:flex; flex-direction: row; gap: 2px;" class="mb-3 mt-3">
      <label>Instruction/Question:</label>
      <input style="flex-grow:1;" v-model="exercise.questionOrInstruction" type="text" class="form-control"
        :data-collab-field="collabTextKey('questionOrInstruction')"
        @input="onCollabTextInput('questionOrInstruction', $event)" />
    </div>

    <Splitter style="flex-grow: 1;">
      <SplitterPanel :size="50" :minSize="10">
        <OImageChooserAndDisplayer
          v-model="exercise.imageUrl"
          v-model:image-json-url="exercise.imageJsonUrl"
        />
      </SplitterPanel>

      <SplitterPanel :size="50" :minSize="10">
        <textarea style="display: block; width: 100%; height: 100%; box-sizing: border-box;"
          v-if="exercise.type === 'gapText'"
          v-model="exercise.gapText"
          :data-collab-field="collabTextKey('gapText')"
          @input="onCollabTextInput('gapText', $event)"
          rows="3"
        ></textarea>

        <div v-if="exercise.type === 'multipleChoice'" style="display:flex; flex-direction: column; gap: 2px;">
          <div style="display:flex; flex-direction:row;">
          <ul style="flex-grow: 1;" class="list-group">
            <li
              v-for="(o, idx) in allOptions"
              :key="idx"
              class="list-group-item"
              :class="{ active: selectedIndex === idx }"
              style="cursor: pointer;"
              @click="selectOption(idx)"
              @dblclick="startOptionEdit(idx)"
            >
              <input
                v-if="editingOptionIndex === idx"
                :ref="(el) => setOptionInput(el, idx)"
                class="form-control form-control-sm"
                type="text"
                :value="o"
                :placeholder="`Option ${idx + 1}`"
                @input="updateOption(idx, $event)"
                @click.stop
                @dblclick.stop
                @keydown.enter.prevent="finishOptionEdit"
                @blur="finishOptionEdit"
              />
              <span v-else>{{ o }}</span>
              <span v-if="idx === 0"> ✓ (richtige Antwort)</span>
            </li>
          </ul>
          <div style="display:flex; flex-direction: column; gap: 2px; justify-content: flex-start;">
            <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="selectedIndex === null || allOptions.length <= 1" @click="moveUp">
              <i class="bi bi-arrow-up"></i>
            </button>
            <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="selectedIndex === null || allOptions.length <= 1" @click="moveDown">
              <i class="bi bi-arrow-down"></i>
            </button>
            <button type="button" class="btn btn-sm btn-primary" title="Edit" :disabled="selectedIndex === null" @click="editSelectedOption">
              <i class="bi bi-pencil-square" aria-hidden="true"></i>
            </button>
            <button type="button" class="btn btn-sm btn-danger" title="Delete" :disabled="selectedIndex === null" @click="removeOption">
              <i class="bi bi-trash" aria-hidden="true"></i>
            </button>
          </div>
          </div>
          <div class="mb-3 mt-3">
            <label class="form-label">New option (die erste ist die richtige):</label>
            <input v-model="newOption" type="text" class="form-control" />
            <button type="button" @click="addOption">Add</button>
            <button type="button" @click="clearOptions">Clear</button>
          </div>
        </div>

        <div v-if="exercise.type === 'matching'"  class="mb-3 mt-3">
          <p >Sentences (at least 2, at most 5):</p>
          <div style="display: grid; grid-template-columns: auto 1fr auto 1fr;"
            v-for="(s, i) in sentences"
            :key="i"
            class="row mb-2 align-items-center"
          >
            <label style="white-space: nowrap;">Part 1:</label>
            <input v-model="s.part1" type="text" style="overflow: auto;" class="form-control col" placeholder="Part 1"/>
            <label style="white-space: nowrap;">Part 2:</label>
            <input v-model="s.part2" type="text" style="overflow: auto;" class="form-control col" placeholder="Part 2" />
            <button
              v-if="sentences.length > 2"
              type="button"
              class="col-sm-1 btn btn-secondary"
              @click="sentences.splice(i, 1)"
            >
              Remove
            </button>
          </div>
          <button
            v-if="sentences.length < 5"
            type="button"
            class="btn btn-secondary"
            @click="sentences.push({ part1: '', part2: '' })"
          >
            Add sentence
          </button>
        </div>

        <div v-if="exercise.type === 'wordOrder'" class="mb-3 mt-3">
          <label class="form-label">Sentence (it will be shown shuffled):</label>
          <input v-model="wordOrderSentence" type="text" class="form-control" />
        </div>

        <div v-if="exercise.type === 'translation'" class="mb-3 mt-3">
          <div class="mb-2">
            <label class="form-label" for="translation-sentence">To be translated:</label>
            <input id="translation-sentence" v-model="translationSentence" type="text" class="form-control" />
          </div>
          <div class="mb-2">
            <label class="form-label" for="translation-solution">Translation:</label>
            <input id="translation-solution" v-model="translationSolution" type="text" class="form-control" />
          </div>
        </div>

        <div v-if="exercise.type === 'correctOrder'" class="correct-order-editor mb-3 mt-3">
          <p>Sentences in the correct order (at least two):</p>
          <div class="d-flex gap-2 align-items-start">
            <ul id="correct-order-sentences" class="list-group flex-grow-1">
              <li
                v-for="(sentence, idx) in correctOrderSentences"
                :key="idx"
                class="list-group-item"
                :class="{ active: correctOrderSelectedIndex === idx }"
                @click="selectCorrectOrderSentence(idx)"
              >
                <input
                  class="form-control"
                  type="text"
                  :value="sentence"
                  :placeholder="`Sentence ${idx + 1}`"
                  @input="updateCorrectOrderSentence(idx, $event)"
                  @click.stop="selectCorrectOrderSentence(idx)"
                />
              </li>
            </ul>
            <div class="d-flex flex-column gap-2">
              <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="correctOrderSelectedIndex === null || correctOrderSentences.length <= 1" @click="moveCorrectOrderUp">
                <i class="bi bi-arrow-up"></i>
              </button>
              <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="correctOrderSelectedIndex === null || correctOrderSentences.length <= 1" @click="moveCorrectOrderDown">
                <i class="bi bi-arrow-down"></i>
              </button>
            </div>
          </div>
          <div class="mt-2 d-flex gap-2 align-items-center">
            <input v-model="newCorrectOrderSentence" type="text" class="form-control" placeholder="Sentence" @keydown.enter.prevent="addCorrectOrderSentence" />
            <button type="button" class="btn btn-secondary" @click="addCorrectOrderSentence">Add</button>
            <button type="button" class="btn btn-secondary" :disabled="correctOrderSelectedIndex === null || correctOrderSentences.length <= 2" @click="removeCorrectOrderSentence">Remove</button>
          </div>
        </div>

        <div v-if="exercise.type === 'programming'" class="mb-3 mt-3 programming-editor">
          <div class="mb-2">
            <label class="form-label" for="programming-solution">
              Function to be implemented (signature and solution):
            </label>
            <textarea
              id="programming-solution"
              v-model="programmingSolution"
              class="form-control programming-code"
              rows="8"
              spellcheck="false"
            ></textarea>
            <div class="form-text">
              Write the complete solution and comment out the part the student must find.
              The student editor removes comments and their contents; "Show solution" removes
              only the comment markers.
            </div>
            <div class="form-text">
              JavaScript/TypeScript example:
              <code>function add(a, b) { /* return a + b; */ }</code>
            </div>
            <div class="form-text">
              Lean 4 example:
              <code>/- def double (x : Nat) : Nat := x + x -/</code>
            </div>
            <div class="form-text">
              Python example:
              <code>def add(a, b):<br />    # return a + b</code>
            </div>
            <div class="form-text">
              Java example (the server wraps it in a Main class):
              <code>static int add(int a, int b) {<br />  // return a + b;<br />}</code>
            </div>
            <div class="form-text">
              Racket example:
              <code>(define (double x)<br />  ; (* 2 x)<br />)</code>
            </div>
            <div class="form-text">
              Prolog example:
              <code>can_unify(X, Y) :-<br />  % X = Y.</code>
            </div>
            <div
              v-if="!isLean && !isPython && !isJava && !isRacket && !isProlog && programmingSolution.trim() && !programmingSignature"
              class="form-text"
            >
              Hint: JavaScript/TypeScript solutions need a function declaration somewhere so the
              server can find the function to test. Commenting it out is fine.
            </div>
          </div>

          <div class="mb-2">
            <label class="form-label" for="programming-testcases">Testcases:</label>
            <textarea
              id="programming-testcases"
              v-model="programmingTestcases"
              class="form-control programming-code"
              rows="4"
              spellcheck="false"
              :placeholder="isLean
                ? 'example : double 7 = 14 := rfl'
                : isPython
                  ? 'add(2, 3) == 5 and add(-1, 1) == 0'
                  : isJava
                    ? 'add(2, 3) == 5 && add(-1, 1) == 0'
                    : isRacket
                      ? '(and (= (double 7) 14) (= (double 0) 0))'
                      : isProlog
                        ? 'can_unify(foo(a, X), foo(a, x)), \\+ can_unify(circle, square)'
                        : 'max([7,9,4]) == 9 && max([3,2,1]) == 3'"
            ></textarea>
            <div class="form-text">
              {{ isLean
                ? 'Enter Lean 4 test declarations, for example: example : double 7 = 14 := rfl'
                : isPython
                  ? 'Enter a Python boolean expression that must evaluate to true, for example: add(2, 3) == 5 and add(-1, 1) == 0'
                  : isJava
                    ? 'Enter a Java boolean expression that must evaluate to true, for example: add(2, 3) == 5 && add(-1, 1) == 0'
                    : isRacket
                      ? 'Enter a Racket boolean expression that must evaluate to true, for example: (and (= (double 7) 14) (= (double 0) 0))'
                      : isProlog
                        ? 'Enter a Prolog goal that must succeed, for example: can_unify(foo(a, X), foo(a, x)), \\+ can_unify(circle, square)'
                        : 'Enter a boolean expression that must evaluate to true.' }}
            </div>
          </div>
        </div>
      </SplitterPanel>
    </Splitter>

    <div class="row justify-content-center">
      <button type="submit" class="col btn btn-primary"><i class="bi bi-save" aria-hidden="true"></i> Save</button>
      <button type="button" class="col btn btn-secondary" @click="emit('cancel-clicked')"><i class="bi bi-x-lg" aria-hidden="true"></i> Cancel</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import Splitter from 'primevue/splitter'
import SplitterPanel from 'primevue/splitterpanel'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  getIsHost,
  getSnapshot,
  inSession,
  onCollabEvent,
  publishUiState,
  registerUiStateProvider,
  sendAction,
  sendTextSet,
} from '@/utils/quizCollab'
import OImageChooserAndDisplayer from '@/components/organisms/OImageChooserAndDisplayer.vue'
import OTopicChooserAndCreator from '@/components/organisms/OTopicChooserAndCreator.vue'
import OSchoolChooserAndCreator from '@/components/organisms/OSchoolChooserAndCreator.vue'
import type {
  Exercise,
  ProgrammingLanguage,
  QuizName,
  School,
  Topic,
  TwoPartSentences,
} from '@/types/quiz'
import { extractFunctionSignature, stripCommentMarkers } from '@/utils/programming'

const props = defineProps<{
  // Name eines Website-Quizzes (z.B. "deutsch") oder - bei einem Buch-Quizz -
  // dessen _id. Gespeichert wird die Aufgabe mit diesem Wert als quiz.
  quiz: QuizName | string
  // Sprache oder Fach. Bei einem Buch-Quizz wird daraus das Thema (subject)
  // der Aufgabe und der Filter fuer die Themen-Dropdown-Liste.
  subject?: string
  questionOfQuiz?: Exercise
  editMode: boolean
  // Alle Schulen, die in der Datenbank stehen (vom Quiz geladen).
  schools?: School[]
  // Im Vollbildmodus fuellt der Splitter die verfuegbare Hoehe.
  vollbild?: boolean
  // Praefix der Kollaborations-Sitzung, damit mehrere Quizze auf einer Seite
  // eigene Formularzustaende haben.
  collabPrefix?: string
}>()

const emit = defineEmits<{
  (e: 'new-exercise-created', exercise: Exercise): void
  (e: 'school-created', school: School): void
  (e: 'topic-created', topic: Topic): void
  (e: 'cancel-clicked'): void
}>()

function idOfSchule(schule: Exercise['school']): string {
  return typeof schule === 'string' ? schule : schule?._id ?? ''
}

function idOfThema(thema: Exercise['topic']): string {
  return typeof thema === 'string' ? thema : thema?._id ?? ''
}

// _id der gewaehlten Schule oder "" fuer "keine Schule".
const gewaehlteSchule = ref<string>(idOfSchule(props.questionOfQuiz?.school))
// _id des gewaehlten Themas oder "" fuer keins.
const gewaehltesThema = ref<string>(idOfThema(props.questionOfQuiz?.topic))

// Die Schule der aktuellen Aufgabe muss auch dann im Dropdown stehen, wenn
// die vom Quiz gelieferte Schulliste sie (noch) nicht enthaelt.
const schulenFuerFormular = computed<School[]>(() => {
  const liste = [...(props.schools ?? [])]
  const schule = props.questionOfQuiz?.school
  if (
    schule &&
    typeof schule !== 'string' &&
    schule._id &&
    !liste.some((s) => s._id === schule._id)
  ) {
    liste.unshift(schule)
  }
  return liste
})

// Eine neu angelegte Schule wird ans Quiz weitergemeldet, damit es seine
// Schulenliste pflegen kann.
function schuleAngelegt(schule: School): void {
  emit('school-created', schule)
}

const exercise = ref<Exercise>({
  quiz: props.quiz,
  subject: props.subject,
  type: 'gapText',
  imageUrl: 'assets/img/spanisch/bonitamuyer.jpg',
  questionOrInstruction: '',
  gapText: '',
})

const newOption = ref('')
const allOptions = ref<string[]>([])
const selectedIndex = ref<number | null>(null)
const editingOptionIndex = ref<number | null>(null)
const optionInputs = ref<(HTMLInputElement | null)[]>([])
// Der Satz einer word-order-Aufgabe.
const wordOrderSentence = ref('')
// Eine translation-Aufgabe: der Satz und seine Loesung.
const translationSentence = ref('')
const translationSolution = ref('')
const correctOrderSentences = ref<string[]>(['', ''])
const correctOrderSelectedIndex = ref<number | null>(null)
const newCorrectOrderSentence = ref('')
// Programming exercise: language, solution and test cases.
const programmingLanguage = ref<ProgrammingLanguage>('JavaScript')
const programmingSolution = ref('')
const programmingTestcases = ref('')
const revealedSolution = computed(() =>
  stripCommentMarkers(programmingSolution.value, programmingLanguage.value),
)
const programmingSignature = computed(() =>
  extractFunctionSignature(revealedSolution.value),
)
const isLean = computed(() => programmingLanguage.value === 'Lean 4')
const isPython = computed(() => programmingLanguage.value === 'Python')
const isJava = computed(() => programmingLanguage.value === 'Java')
const isRacket = computed(() => programmingLanguage.value === 'Racket')
const isProlog = computed(() => programmingLanguage.value === 'Prolog')
// Zwei leere Zeilen als Minimum, maximal 5 Saelze.
const sentences = ref<TwoPartSentences[]>([
  { part1: '', part2: '' },
  { part1: '', part2: '' },
])
// Das im Themen-Baum gewaehlte Thema wird das Thema der Aufgabe.
function onTopicSelected(topic: Topic | null): void {
  exercise.value.topic = topic ?? undefined
}

// Ein neu angelegtes Thema ist schon gespeichert (mit _id) und wird gleich
// das Thema der Aufgabe; das Quiz pflegt es in seine Themenliste ein.
function onTopicCreated(topic: Topic): void {
  exercise.value.topic = topic
  emit('topic-created', topic)
}

function selectOption(idx: number): void {
  selectedIndex.value = idx
}

function setOptionInput(el: unknown, idx: number): void {
  optionInputs.value[idx] = el instanceof HTMLInputElement ? el : null
}

function updateOption(idx: number, event: Event): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  allOptions.value[idx] = input.value
}

async function startOptionEdit(idx: number): Promise<void> {
  selectOption(idx)
  editingOptionIndex.value = idx
  await nextTick()
  const input = optionInputs.value[idx]
  input?.focus()
  input?.select()
}

function finishOptionEdit(): void {
  editingOptionIndex.value = null
}

function editSelectedOption(): void {
  if (selectedIndex.value === null) return
  void startOptionEdit(selectedIndex.value)
}

function removeOption(): void {
  if (selectedIndex.value === null) return
  allOptions.value.splice(selectedIndex.value, 1)
  selectedIndex.value = null
  editingOptionIndex.value = null
  optionInputs.value = []
}

function clearOptions(): void {
  allOptions.value = []
  selectedIndex.value = null
  editingOptionIndex.value = null
}

function moveUp(): void {
  if (selectedIndex.value === null || allOptions.value.length <= 1) return
  const idx = selectedIndex.value
  const arr = allOptions.value
  const newIdx = (idx - 1 + arr.length) % arr.length
  const [item] = arr.splice(idx, 1)
  arr.splice(newIdx, 0, item)
  selectedIndex.value = newIdx
}

function moveDown(): void {
  if (selectedIndex.value === null || allOptions.value.length <= 1) return
  const idx = selectedIndex.value
  const arr = allOptions.value
  const newIdx = (idx + 1) % arr.length
  const [item] = arr.splice(idx, 1)
  arr.splice(newIdx, 0, item)
  selectedIndex.value = newIdx
}

function updateCorrectOrderSentence(idx: number, event: Event): void {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  correctOrderSentences.value[idx] = input.value;
}

function selectCorrectOrderSentence(idx: number): void {
  correctOrderSelectedIndex.value = correctOrderSelectedIndex.value === idx ? null : idx
}

function moveCorrectOrderUp(): void {
  if (correctOrderSelectedIndex.value === null || correctOrderSentences.value.length <= 1) return
  const idx = correctOrderSelectedIndex.value
  const arr = correctOrderSentences.value
  const newIdx = (idx - 1 + arr.length) % arr.length
  const [item] = arr.splice(idx, 1)
  arr.splice(newIdx, 0, item)
  correctOrderSelectedIndex.value = newIdx
}

function moveCorrectOrderDown(): void {
  if (correctOrderSelectedIndex.value === null || correctOrderSentences.value.length <= 1) return
  const idx = correctOrderSelectedIndex.value
  const arr = correctOrderSentences.value
  const newIdx = (idx + 1) % arr.length
  const [item] = arr.splice(idx, 1)
  arr.splice(newIdx, 0, item)
  correctOrderSelectedIndex.value = newIdx
}

function addCorrectOrderSentence(): void {
  const sentence = newCorrectOrderSentence.value.trim()
  if (!sentence) return
  correctOrderSentences.value.push(sentence)
  correctOrderSelectedIndex.value = correctOrderSentences.value.length - 1
  newCorrectOrderSentence.value = ''
}

function removeCorrectOrderSentence(): void {
  if (correctOrderSelectedIndex.value === null || correctOrderSentences.value.length <= 2) return
  correctOrderSentences.value.splice(correctOrderSelectedIndex.value, 1)
  correctOrderSelectedIndex.value = null
}

function addOption(): void {
  if (!newOption.value) return
  allOptions.value.push(newOption.value)
  // Die neue Option wird angehaengt und gleich ausgewaehlt, damit sie mit den
  // Pfeil-Knoepfen nach oben (auf die Position der richtigen Antwort) bewegt
  // werden kann.
  selectedIndex.value = allOptions.value.length - 1
  newOption.value = ''
}

function save(): void {
  exercise.value.school = gewaehlteSchule.value || undefined
  if (exercise.value.type === 'multipleChoice') {
    if (allOptions.value.length < 2) {
      alert('A multiple choice exercise needs at least two options (the first one is the correct one).')
      return
    }
    exercise.value.options = allOptions.value.map((o, i) => ({ option: o, correct: i === 0 }))
  }
  if (exercise.value.type === 'matching') {
    const gefuellt = sentences.value.filter(
      (s) => s.part1.trim() !== '' && s.part2.trim() !== '',
    )
    if (gefuellt.length < 2 || gefuellt.length > 5) {
      alert('A matching exercise needs between 2 and 5 complete sentences.')
      return
    }
    exercise.value.sentences = gefuellt.map((s) => ({ part1: s.part1, part2: s.part2 }))
    delete exercise.value.guessedSentences
  } else {
    delete exercise.value.sentences
    delete exercise.value.guessedSentences
  }
  if (exercise.value.type === 'wordOrder') {
    const satz = wordOrderSentence.value.trim()
    if (!satz) {
      alert('Please write the sentence for the word order exercise.')
      return
    }
    // Nur der Satz selbst wird gespeichert, das Mischen passiert im Browser.
    exercise.value.wordorder = { sentence: satz }
  } else {
    delete exercise.value.wordorder
  }
  if (exercise.value.type === 'translation') {
    const satz = translationSentence.value.trim()
    const loesung = translationSolution.value.trim()
    if (!satz || !loesung) {
      alert('A translation exercise needs a sentence and a translation.')
      return
    }
    exercise.value.translation = { sentence: satz, translation: loesung }
  } else {
    delete exercise.value.translation
  }
  if (exercise.value.type === 'correctOrder') {
    const saetze = correctOrderSentences.value
      .map((satz) => satz.trim())
      .filter((satz) => satz !== '')
    if (saetze.length < 2) {
      alert('A correct order exercise needs at least two sentences.')
      return
    }
    exercise.value.correctOrderSentences = saetze
  } else {
    delete exercise.value.correctOrderSentences
  }
  if (exercise.value.type === 'programming') {
    const solution = programmingSolution.value.trim()
    if (!solution) {
      alert('Please write the complete solution for the programming exercise.')
      return
    }
    const testcases = programmingTestcases.value.trim()
    if (!testcases) {
      alert('A programming exercise needs at least one test case.')
      return
    }
    exercise.value.programminglanguage = programmingLanguage.value
    exercise.value.function = programmingSolution.value
    exercise.value.testcases = testcases
  } else {
    delete exercise.value.programminglanguage
    delete exercise.value.function
    delete exercise.value.testcases
  }
  emit('new-exercise-created', exercise.value)
}

const collabActive = computed(() => !!props.collabPrefix && inSession());
const collabFormKey = computed(() =>
  props.collabPrefix ? `${props.collabPrefix}:newExercise:form` : '',
);
const collabTextKey = (name: string) =>
  props.collabPrefix ? `${props.collabPrefix}:newExercise:text:${name}` : '';
const collabTextNames = ['questionOrInstruction', 'gapText'] as const;
type CollabTextName = (typeof collabTextNames)[number];

let applyingCollab = false;
let lastFormJson = '';
let collabOff: (() => void) | null = null;

function readCollabText(name: CollabTextName): string {
  return name === 'gapText'
    ? exercise.value.gapText ?? ''
    : exercise.value.questionOrInstruction ?? '';
}

function formState(): Record<string, unknown> {
  const { questionOrInstruction: _q, gapText: _g, ...rest } = exercise.value;
  return {
    exercise: rest,
    gewaehlteSchule: gewaehlteSchule.value,
    gewaehltesThema: gewaehltesThema.value,
    newOption: newOption.value,
    allOptions: [...allOptions.value],
    selectedIndex: selectedIndex.value,
    editingOptionIndex: editingOptionIndex.value,
    wordOrderSentence: wordOrderSentence.value,
    translationSentence: translationSentence.value,
    translationSolution: translationSolution.value,
    correctOrderSentences: [...correctOrderSentences.value],
    correctOrderSelectedIndex: correctOrderSelectedIndex.value,
    newCorrectOrderSentence: newCorrectOrderSentence.value,
    programmingLanguage: programmingLanguage.value,
    programmingSolution: programmingSolution.value,
    programmingTestcases: programmingTestcases.value,
    sentences: sentences.value.map((s) => ({ ...s })),
  };
}

function sendFormState(): void {
  if (!collabActive.value || applyingCollab) return;
  const json = JSON.stringify(formState());
  if (json === lastFormJson) return;
  lastFormJson = json;
  sendAction('set-field', { fieldId: collabFormKey.value, value: JSON.parse(json) });
}

function applyFormState(value: unknown): void {
  const state = value as Record<string, unknown> | null | undefined;
  if (!state || typeof state !== 'object') return;
  applyingCollab = true;
  try {
    const ex = state.exercise as Partial<Exercise> | undefined;
    if (ex && typeof ex === 'object') {
      const { questionOrInstruction: _q, gapText: _g, ...rest } = ex;
      exercise.value = {
        ...exercise.value,
        ...rest,
        questionOrInstruction: exercise.value.questionOrInstruction ?? '',
        gapText: exercise.value.gapText ?? '',
      } as Exercise;
    }
    if (typeof state.gewaehlteSchule === 'string') gewaehlteSchule.value = state.gewaehlteSchule;
    if (typeof state.gewaehltesThema === 'string') gewaehltesThema.value = state.gewaehltesThema;
    if (typeof state.newOption === 'string') newOption.value = state.newOption;
    if (Array.isArray(state.allOptions)) allOptions.value = [...(state.allOptions as string[])];
    if ('selectedIndex' in state) selectedIndex.value = state.selectedIndex as number | null;
    if ('editingOptionIndex' in state) editingOptionIndex.value = state.editingOptionIndex as number | null;
    if (typeof state.wordOrderSentence === 'string') wordOrderSentence.value = state.wordOrderSentence;
    if (typeof state.translationSentence === 'string') translationSentence.value = state.translationSentence;
    if (typeof state.translationSolution === 'string') translationSolution.value = state.translationSolution;
    if (Array.isArray(state.correctOrderSentences)) {
      correctOrderSentences.value = [...(state.correctOrderSentences as string[])];
    }
    if ('correctOrderSelectedIndex' in state) {
      correctOrderSelectedIndex.value = state.correctOrderSelectedIndex as number | null;
    }
    if (typeof state.newCorrectOrderSentence === 'string') {
      newCorrectOrderSentence.value = state.newCorrectOrderSentence;
    }
    if (typeof state.programmingLanguage === 'string') {
      programmingLanguage.value = state.programmingLanguage as ProgrammingLanguage;
    }
    if (typeof state.programmingSolution === 'string') programmingSolution.value = state.programmingSolution;
    if (typeof state.programmingTestcases === 'string') programmingTestcases.value = state.programmingTestcases;
    if (Array.isArray(state.sentences)) {
      sentences.value = (state.sentences as TwoPartSentences[]).map((s) => ({ ...s }));
    }
    lastFormJson = JSON.stringify(formState());
  } finally {
    applyingCollab = false;
  }
}

function applyCollabText(fieldId: string, value: string): void {
  const prefix = `${props.collabPrefix}:newExercise:text:`;
  if (!props.collabPrefix || !fieldId.startsWith(prefix)) return;
  const name = fieldId.slice(prefix.length) as CollabTextName;
  if (!collabTextNames.includes(name)) return;
  applyingCollab = true;
  try {
    if (name === 'gapText') exercise.value.gapText = value;
    else exercise.value.questionOrInstruction = value;
    const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `[data-collab-field="${CSS.escape(fieldId)}"]`,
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

function onCollabTextInput(name: CollabTextName, event: Event): void {
  const el = event.target;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  if (!collabActive.value) return;
  sendTextSet(collabTextKey(name), el.value);
}

function applyCollabSnapshot(snap: any): void {
  if (!snap) return;
  const formKey = collabFormKey.value;
  if (formKey && snap.fields && snap.fields[formKey] !== undefined) {
    applyFormState(snap.fields[formKey]);
  }
  for (const [fid, t] of Object.entries<any>(snap.text ?? {})) {
    applyCollabText(fid, t?.value ?? '');
  }
}

const unregisterUiState = registerUiStateProvider(() => {
  if (!collabActive.value) return {};
  const fields: Record<string, unknown> = {
    [collabFormKey.value]: formState(),
  };
  const text: Record<string, { value: string; rev: number }> = {};
  for (const name of collabTextNames) {
    text[collabTextKey(name)] = { value: readCollabText(name), rev: 0 };
  }
  return { fields, text };
});

watch(
  () => JSON.stringify(formState()),
  (json) => {
    if (collabActive.value && !applyingCollab && json !== lastFormJson) {
      sendFormState();
    }
  },
);

onMounted(async () => {
  if (!props.questionOfQuiz) return
  // Beim Bearbeiten wird die Frage mit ihrer _id Ǭber��nomen, beim Anlegen nur als Vorlage ohne _id
  const { _id, correctlyAnswered: _ca, gaps: _g, guessedSentences: _gs, wordorder: _wo, translation: _tr, correctOrderSentences: _cos, ...vorlage } = props.questionOfQuiz
  exercise.value = {
    ...vorlage,
    quiz: props.quiz,
    subject: props.subject ?? vorlage.subject,
    ...(props.editMode ? { _id } : {}),
  }
  allOptions.value = (props.questionOfQuiz.options ?? []).map((o) => o.option)
  selectedIndex.value = null
  editingOptionIndex.value = null
  if (props.questionOfQuiz.sentences?.length) {
    sentences.value = props.questionOfQuiz.sentences.map((s) => ({ ...s }))
  }
  wordOrderSentence.value = props.questionOfQuiz.wordorder?.sentence ?? ''
  translationSentence.value = props.questionOfQuiz.translation?.sentence ?? ''
  translationSolution.value = props.questionOfQuiz.translation?.translation ?? ''
  correctOrderSentences.value = props.questionOfQuiz.correctOrderSentences?.length
    ? [...props.questionOfQuiz.correctOrderSentences]
    : ['', '']
  correctOrderSelectedIndex.value = null
  programmingLanguage.value = props.questionOfQuiz.programminglanguage ?? 'JavaScript'
  programmingSolution.value = props.questionOfQuiz.function ?? ''
  programmingTestcases.value = props.questionOfQuiz.testcases ?? ''
})

onMounted(() => {
  const snap = getSnapshot();
  if (snap) applyCollabSnapshot(snap);
  if (collabActive.value && getIsHost()) {
    sendFormState();
    publishUiState(true);
  }
  collabOff = onCollabEvent((ev: any) => {
    if (ev.kind === 'snapshot') applyCollabSnapshot(ev.snapshot);
    else if (ev.kind === 'action') {
      const a = ev.action;
      const fieldId = a?.payload?.fieldId || a?.fieldId;
      if (a?.type === 'set-field' && fieldId === collabFormKey.value) {
        applyFormState(a?.payload?.value);
      }
    } else if (ev.kind === 'text-set' || ev.kind === 'text-op') {
      applyCollabText(ev.fieldId, ev.value ?? '');
    }
  });
});

onBeforeUnmount(() => {
  collabOff?.();
  unregisterUiState();
});
</script>

<style scoped>
/* Im Vollbild wird das Formular eine Spalte und der Splitter nimmt die
   verfuegbare Hoehe ein; das Bild darf dann in sein Panel hineinwachsen. */
.exercise-form--vollbild {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-height: 0;
}

.textarea {
  height: 10px;
  flex: 1;
  min-width: 0;
}

.programming-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9rem;
}

.programming-editor {
  max-height: 100%;
  overflow: auto;
}
</style>
