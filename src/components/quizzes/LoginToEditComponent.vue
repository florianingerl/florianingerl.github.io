<!-- Leiste ueber dem Quiz: Knopfe zum Anlegen, Bearbeiten und Loeschen von
     Aufgaben, der Anmelde-Hinweis sowie An-, Ab- und Registrierung. Ob die
     Knopfe oder die Anmeldung zu sehen ist, entscheidet der Benutzer im Store. -->
<template>
  <div class="login-to-edit">
    <template v-if="auth.user">
      <div class="d-flex flex-wrap align-items-center gap-2">
        <button
          v-if="!formOpen"
          type="button"
          class="btn btn-success"
          title="Add a new exercise"
          @click="emit('create-clicked')"
        >
          <i class="bi bi-plus-lg" aria-hidden="true"></i>
        </button>
        <button
          v-if="!formOpen && canEdit"
          type="button"
          class="btn btn-primary"
          title="Edit the exercise"
          @click="emit('edit-clicked')"
        >
          <i class="bi bi-pencil-square" aria-hidden="true"></i>
        </button>
        <button
          v-if="!formOpen && canDelete"
          type="button"
          class="btn btn-danger"
          :title="deleteLabel"
          @click="emit('delete-clicked')"
        >
          <i class="bi bi-trash" aria-hidden="true"></i>
        </button>
      </div>

      <!-- Nimmt den Platz ein, der uebrig bleibt, und drueckt die rechte
           Gruppe nach rechts. -->
      <div class="login-to-edit__spacer flex-grow-1" aria-hidden="true"></div>

      <div class="d-flex flex-wrap align-items-center gap-2">
        <div class="collab-wrap">
          <button
            type="button"
            class="btn btn-outline-secondary btn-sm"
            title="Share or join a collaboration session"
            @click="collabOpen = !collabOpen"
          >
            <i class="bi bi-people me-1" aria-hidden="true"></i>
            Share/Join
          </button>
          <div v-if="collabOpen" class="collab-panel card shadow-sm">
            <div class="card-body p-2 d-flex flex-column gap-2">
              <fieldset class="border rounded p-2 mb-0">
                <legend class="float-none w-auto px-1 fs-6 mb-1">Share</legend>
                <div class="d-flex flex-column gap-2">
                  <button type="button" class="btn btn-primary btn-sm" @click="onShare" :disabled="sharing">
                    {{ sharing ? 'Sharing...' : 'Share' }}
                  </button>
                  <input
                    class="form-control form-control-sm"
                    type="text"
                    :value="shareLink"
                    readonly
                    placeholder="Collaboration link"
                    @focus="($event.target as HTMLInputElement).select()"
                  />
                </div>
              </fieldset>
              <fieldset class="border rounded p-2 mb-0">
                <legend class="float-none w-auto px-1 fs-6 mb-1">Join</legend>
                <div class="d-flex flex-column gap-2">
                  <input
                    v-model="joinLinkInput"
                    class="form-control form-control-sm"
                    type="text"
                    placeholder="Paste collaboration link"
                  />
                  <button type="button" class="btn btn-outline-primary btn-sm" @click="onJoin" :disabled="joining">
                    {{ joining ? 'Joining...' : 'Join' }}
                  </button>
                </div>
              </fieldset>
              <div v-if="collabError" class="text-danger small">{{ collabError }}</div>
              <div v-if="sessionId" class="small text-muted">
                Session active<span v-if="isHost"> (host)</span><span v-else> (guest)</span>
                · <button type="button" class="btn btn-link btn-sm p-0 align-baseline" @click="onLeave">Leave</button>
              </div>
            </div>
          </div>
        </div>

        <span
          class="badge text-bg-success login-to-edit__ellipsis"
          :title="'You are logged in as ' + auth.email"
        >
          You are logged in as {{ auth.email }}
        </span>
        <button
          type="button"
          class="btn btn-outline-secondary btn-sm"
          title="Modify your profile or your settings"
          @click="emit('profile-clicked')"
        >
          <i class="bi bi-person-gear me-1" aria-hidden="true"></i>
          Profile
        </button>
        <button
          type="button"
          class="btn btn-outline-danger btn-sm"
          @click="emit('logout-clicked')"
        >
          <i class="bi bi-box-arrow-right me-1" aria-hidden="true"></i>
          Logout
        </button>
      </div>
    </template>

    <template v-else>
      <label
        class="text-muted login-to-edit__ellipsis"
        title="Log in to create, edit or delete exercises and tutorials."
      >
        Log in to create, edit or delete exercises and tutorials.
      </label>

      <div class="login-to-edit__spacer flex-grow-1" aria-hidden="true"></div>

      <div class="d-flex flex-wrap align-items-center gap-2">
        <div class="collab-wrap">
          <button
            type="button"
            class="btn btn-outline-secondary btn-sm"
            title="Join a collaboration session"
            @click="collabOpen = !collabOpen"
          >
            <i class="bi bi-people me-1" aria-hidden="true"></i>
            Join
          </button>
          <div v-if="collabOpen" class="collab-panel card shadow-sm">
            <div class="card-body p-2 d-flex flex-column gap-2">
              <fieldset class="border rounded p-2 mb-0">
                <legend class="float-none w-auto px-1 fs-6 mb-1">Join</legend>
                <div class="d-flex flex-column gap-2">
                  <input
                    v-model="joinLinkInput"
                    class="form-control form-control-sm"
                    type="text"
                    placeholder="Paste collaboration link"
                  />
                  <button type="button" class="btn btn-outline-primary btn-sm" @click="onJoin" :disabled="joining">
                    {{ joining ? 'Joining...' : 'Join' }}
                  </button>
                </div>
              </fieldset>
              <div v-if="collabError" class="text-danger small">{{ collabError }}</div>
              <div v-if="sessionId" class="small text-muted">
                Session active (guest)
                · <button type="button" class="btn btn-link btn-sm p-0 align-baseline" @click="onLeave">Leave</button>
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          class="btn btn-outline-primary btn-sm"
          @click="emit('signup-clicked')"
        >
          <i class="bi bi-person-plus me-1" aria-hidden="true"></i>
          Sign up
        </button>
        <button
          type="button"
          class="btn btn-primary btn-sm"
          @click="emit('login-clicked')"
        >
          <i class="bi bi-box-arrow-in-right me-1" aria-hidden="true"></i>
          Login
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useAuthStore } from "@/stores/auth";
import {
  createSession,
  getSessionId,
  getIsHost,
  joinSession,
  leaveSession,
  onCollabStatus,
  setName,
} from "@/utils/quizCollab";

withDefaults(
  defineProps<{
    // Das Formular zum Anlegen/Bearbeiten ist offen: die Knopfe bleiben aus.
    formOpen?: boolean;
    // Es ist eine Aufgabe ausgewaehlt (bzw. mit _id gespeichert).
    canEdit?: boolean;
    canDelete?: boolean;
    deleteLabel?: string;
  }>(),
  {
    formOpen: false,
    canEdit: false,
    canDelete: false,
    deleteLabel: "Delete the exercise",
  }
);

const emit = defineEmits<{
  (e: "create-clicked"): void;
  (e: "edit-clicked"): void;
  (e: "delete-clicked"): void;
  (e: "login-clicked"): void;
  (e: "signup-clicked"): void;
  (e: "profile-clicked"): void;
  (e: "logout-clicked"): void;
}>();

const auth = useAuthStore();
const collabOpen = ref(false);
const shareLink = ref("");
const joinLinkInput = ref("");
const collabError = ref("");
const sharing = ref(false);
const joining = ref(false);
const sessionId = ref<string | null>(getSessionId());
const isHost = ref(getIsHost());
let offStatus: (() => void) | null = null;

function syncStatus(s: any) {
  sessionId.value = s.sessionId;
  isHost.value = !!s.isHost;
  if (s.sessionId) shareLink.value = buildLink(s.sessionId);
}

onMounted(() => {
  offStatus = onCollabStatus(syncStatus);
  autoJoinFromUrl();
});

onBeforeUnmount(() => { offStatus?.(); });

watch(() => auth.user?.name, (n) => { if (n) setName(n); }, { immediate: true });
watch(() => auth.user?.email, (e) => { if (e && !auth.user?.name) setName(e); }, { immediate: true });

function buildLink(id: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set("collab", id);
  return url.toString();
}

function parseSessionId(input: string): string {
  const raw = (input || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw, window.location.origin);
    return u.searchParams.get("collab") || raw;
  } catch {
    return raw;
  }
}

async function onShare() {
  collabError.value = "";
  sharing.value = true;
  try {
    if (auth.user?.name) setName(auth.user.name);
    const route = window.location.pathname + window.location.search + window.location.hash;
    const snap = await createSession(route);
    shareLink.value = buildLink(snap.sessionId);
    try { await navigator.clipboard?.writeText(shareLink.value); } catch {}
  } catch (e: any) {
    collabError.value = e?.message || String(e);
  } finally {
    sharing.value = false;
  }
}

async function onJoin() {
  collabError.value = "";
  const id = parseSessionId(joinLinkInput.value);
  if (!id) { collabError.value = "Please paste a collaboration link."; return; }
  joining.value = true;
  try {
    if (auth.user?.name) setName(auth.user.name);
    await joinSession(id);
    shareLink.value = buildLink(id);
  } catch (e: any) {
    collabError.value = e?.message || String(e);
  } finally {
    joining.value = false;
  }
}

function onLeave() {
  leaveSession();
  shareLink.value = "";
  collabError.value = "";
}

async function autoJoinFromUrl() {
  const url = new URL(window.location.href);
  const id = url.searchParams.get("collab");
  if (!id || getSessionId() === id) return;
  joinLinkInput.value = id;
  try {
    if (auth.user?.name) setName(auth.user.name);
    await joinSession(id);
    shareLink.value = buildLink(id);
  } catch (e: any) {
    collabError.value = e?.message || String(e);
    collabOpen.value = true;
  }
}
</script>

<style scoped>
/* Die Leiste nimmt in ihrer Zeile den Platz ein, der uebrig bleibt, und
   verteilt ihre Gruppen mit dem transparenten Platzhalter nach rechts. */
.login-to-edit {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  flex: 1 1 auto;
}

.login-to-edit__spacer {
  background-color: transparent;
}

/* Lange Texte (langer Benutzername/Email) duerfen schrumpfen und werden dann
   mit "..." abgeschnitten; der vollstaendige Text steht im title-Tooltip. */
.login-to-edit__ellipsis {
  flex-shrink: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.collab-wrap {
  position: relative;
}

.collab-panel {
  position: absolute;
  right: 0;
  top: calc(100% + 0.25rem);
  width: min(22rem, 80vw);
  z-index: 30;
}
</style>
