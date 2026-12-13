<!-- Registrierdialog als Bootstrap-Modal. Er wird geoeffnet, sobald die
     Komponente eingebunden ist, und meldet ueber "cancel-clicked", wenn er
     geschlossen wird. Nach erfolgreicher Registrierung wird "signed-up"
     gemeldet, damit der Aufrufer den Login-Dialog zeigen kann. -->
<template>
  <Teleport :to="teleportTo">
    <div
      ref="dialog"
      class="modal fade"
      id="signupModal"
      tabindex="-1"
      aria-labelledby="signupModalLabel"
      aria-hidden="true"
    >
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h1 class="modal-title fs-5" id="signupModalLabel">
              Create your account
            </h1>

            <button
              type="button"
              class="btn-close"
              aria-label="Close"
              @click="schliessen"
            ></button>
          </div>

          <div class="modal-body">
            <div class="text-center mb-4">
              <div class="signup-icon mx-auto mb-3">
                <i class="bi bi-person-plus-fill"></i>
              </div>

              <p class="text-muted mb-0">
                Sign up with your name, email and password.
              </p>
            </div>

            <MOAuthButtons />

            <form @submit.prevent="submitForm" novalidate>
              <div class="mb-3">
                <label for="name" class="form-label fw-semibold">
                  Name
                </label>

                <div class="input-group">
                  <span class="input-group-text bg-light">
                    <i class="bi bi-person"></i>
                  </span>

                  <input
                    id="name"
                    v-model.trim="form.name"
                    type="text"
                    class="form-control"
                    :class="{ 'is-invalid': errors.name }"
                    placeholder="Your name"
                    autocomplete="name"
                    required
                  />

                  <div v-if="errors.name" class="invalid-feedback">
                    {{ errors.name }}
                  </div>
                </div>
              </div>

              <div class="mb-3">
                <label for="email" class="form-label fw-semibold">
                  Email address
                </label>

                <div class="input-group">
                  <span class="input-group-text bg-light">
                    <i class="bi bi-envelope"></i>
                  </span>

                  <input
                    id="email"
                    v-model.trim="form.email"
                    type="email"
                    class="form-control"
                    :class="{ 'is-invalid': errors.email }"
                    placeholder="you@example.com"
                    autocomplete="email"
                    required
                  />

                  <div v-if="errors.email" class="invalid-feedback">
                    {{ errors.email }}
                  </div>
                </div>
              </div>

              <div class="mb-4">
                <label for="password" class="form-label fw-semibold">
                  Password
                </label>

                <div class="input-group">
                  <span class="input-group-text bg-light">
                    <i class="bi bi-lock"></i>
                  </span>

                  <input
                    id="password"
                    v-model="form.password"
                    :type="showPassword ? 'text' : 'password'"
                    class="form-control"
                    :class="{ 'is-invalid': errors.password }"
                    placeholder="Your password"
                    autocomplete="new-password"
                    required
                  />

                  <button
                    type="button"
                    class="btn btn-outline-secondary"
                    :aria-label="showPassword ? 'Hide password' : 'Show password'"
                    @click="showPassword = !showPassword"
                  >
                    <i :class="showPassword ? 'bi bi-eye-slash' : 'bi bi-eye'"></i>
                  </button>

                  <div v-if="errors.password" class="invalid-feedback">
                    {{ errors.password }}
                  </div>
                </div>
              </div>

              <div v-if="errorMessage" class="alert alert-danger" role="alert">
                <i class="bi bi-exclamation-triangle me-2"></i>
                {{ errorMessage }}
              </div>

              <div v-if="successMessage" class="alert alert-success" role="alert">
                <i class="bi bi-check-circle me-2"></i>
                {{ successMessage }}
              </div>

              <div class="d-flex gap-2">
                <button
                  type="submit"
                  class="btn btn-primary flex-fill py-2 fw-semibold"
                  :disabled="isSubmitting"
                >
                  <span
                    v-if="isSubmitting"
                    class="spinner-border spinner-border-sm me-2"
                    aria-hidden="true"
                  ></span>

                  {{ isSubmitting ? 'Creating account...' : 'Create account' }}
                </button>

                <button
                  type="button"
                  class="btn btn-outline-secondary py-2 fw-semibold"
                  :disabled="isSubmitting"
                  @click="schliessen"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import MOAuthButtons from "@/components/molecules/MOAuthButtons.vue";
import { useAuthStore } from "@/stores/auth";
import { modalScrollSperreEntfernen } from "@/utils/modalScroll";
import { Modal } from 'bootstrap'
import { fehlerText } from '@/api'

withDefaults(
  defineProps<{
    // Ziel des Teleports. Standard ist der body; im Vollbildmodus wird der
    // Dialog in das Vollbild-Element teleportiert.
    teleportTo?: string | HTMLElement
  }>(),
  { teleportTo: "body" }
)

interface SignUpForm {
  name: string
  email: string
  password: string
}

interface FormErrors {
  name: string
  email: string
  password: string
}

const emit = defineEmits<{
  // Wird nach einem erfolgreichen Registrieren ausgeloest, damit der Aufrufer
  // den Login-Dialog anzeigen kann.
  (e: 'signed-up', email: string): void
  (e: 'cancel-clicked'): void
}>()

const auth = useAuthStore()

const dialog = ref<HTMLElement | null>(null)
let modal: Modal | null = null

const form = reactive<SignUpForm>({
  name: '',
  email: '',
  password: ''
})

const errors = reactive<FormErrors>({
  name: '',
  email: '',
  password: ''
})

const isSubmitting = ref<boolean>(false)
const showPassword = ref<boolean>(false)
const errorMessage = ref<string>('')
const successMessage = ref<string>('')

// Schliesst das Modal. Danach wird "hidden.bs.modal" ausgeloest und
// "cancel-clicked" gemeldet.
function schliessen(): void {
  modal?.hide()
}

onMounted(() => {
  if (!dialog.value) return
  modal = Modal.getOrCreateInstance(dialog.value)
  dialog.value.addEventListener('hidden.bs.modal', () => emit('cancel-clicked'))
  modal.show()
})

onBeforeUnmount(() => {
  // Falls die Komponente (z.B. nach erfolgreicher Registrierung) entfernt wird,
  // waehrend das Modal noch offen ist, den body trotzdem aufraeumen, damit die
  // Seite scrollbar bleibt (siehe modalScroll.ts).
  modal?.dispose()
  modal = null
  modalScrollSperreEntfernen()
})

function clearErrors(): void {
  errors.name = ''
  errors.email = ''
  errors.password = ''
  errorMessage.value = ''
  successMessage.value = ''
}

function validateForm(): boolean {
  clearErrors()

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  let isValid = true

  if (!form.name) {
    errors.name = 'Please enter your name.'
    isValid = false
  }

  if (!form.email) {
    errors.email = 'Please enter your email address.'
    isValid = false
  } else if (!emailPattern.test(form.email)) {
    errors.email = 'Please enter a valid email address.'
    isValid = false
  }

  if (!form.password) {
    errors.password = 'Please enter a password.'
    isValid = false
  }

  return isValid
}

async function submitForm(): Promise<void> {
  if (!validateForm()) {
    return
  }

  isSubmitting.value = true

  try {
    await auth.registrieren({
      name: form.name,
      email: form.email,
      password: form.password
    })

    const email = form.email
    successMessage.value =
      'Your account has been created. We sent a one-time verification code to your email address - please enter it on the verification page before logging in.'

    form.name = ''
    form.password = ''
    // Die E-Mail-Adresse bleibt stehen, damit sie im Login-Dialog uebernommen
    // werden kann.

    emit('signed-up', email)
  } catch (error: unknown) {
    errorMessage.value = fehlerText(error, 'Unable to connect to the server.')
  } finally {
    isSubmitting.value = false
  }
}
</script>

<style scoped>
.signup-icon {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #0d6efd, #6610f2);
  border-radius: 50%;
  font-size: 1.6rem;
}

.input-group .form-control:focus {
  z-index: 3;
}

.input-group-text {
  min-width: 46px;
  justify-content: center;
  border-right: 0;
}

.input-group .form-control {
  border-left: 0;
}

.input-group .form-control:focus {
  border-left: 0;
  box-shadow: 0 0 0 0.25rem rgba(13, 110, 253, 0.15);
}

.input-group .invalid-feedback {
  width: 100%;
  margin-left: 46px;
}
</style>
