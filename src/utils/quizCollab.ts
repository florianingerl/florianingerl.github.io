import { getSocket } from "@/utils/socket";
import { getToken } from "@/authToken";

export type QuizTextState = { value: string; rev: number };
export type QuizParticipant = { id: string; name: string; color: string; isHost: boolean; online: boolean };
export type QuizSnapshot = {
  sessionId: string;
  route: string;
  hostClientId: string;
  participants: QuizParticipant[];
  fields: Record<string, unknown>;
  text: Record<string, QuizTextState>;
};
export type QuizAction = { actionId: string; actorId?: string; fieldId?: string; type: string; payload: any; ts?: number };
export type TextOp = { type: "insert" | "delete"; pos: number; text?: string; count?: number };
export type UiState = { fields?: Record<string, unknown>; text?: Record<string, QuizTextState> };

let currentSessionId: string | null = null;
let currentSnapshot: QuizSnapshot | null = null;
let isHost = false;
let listenersBound = false;
const listeners = new Set<(ev: any) => void>();
const statusListeners = new Set<(s: any) => void>();
const stateProviders = new Set<() => UiState>();

export function applyOneOp(value: string, op: TextOp): string {
  if (op.type === "insert") {
    const pos = Math.max(0, Math.min(value.length, op.pos));
    return value.slice(0, pos) + (op.text ?? "") + value.slice(pos);
  }
  const pos = Math.max(0, Math.min(value.length, op.pos));
  const count = Math.max(0, Math.min(value.length - pos, op.count ?? 0));
  return value.slice(0, pos) + value.slice(pos + count);
}

function applyAction(snapshot: QuizSnapshot, action: QuizAction): void {
  const p = action.payload || {};
  const fieldId = p.fieldId || action.fieldId;
  switch (action.type) {
    case "set-field":
    case "field":
      if (fieldId) snapshot.fields[fieldId] = p.value;
      break;
    case "set-checked":
      if (fieldId) snapshot.fields[fieldId] = !!p.checked;
      break;
    case "delete-field":
      if (fieldId) delete snapshot.fields[fieldId];
      break;
    case "bulk":
      if (p.fields && typeof p.fields === "object") Object.assign(snapshot.fields, p.fields);
      break;
    default:
      if (fieldId && Object.prototype.hasOwnProperty.call(p, "value")) snapshot.fields[fieldId] = p.value;
  }
}

function status() {
  return {
    connected: getSocket().connected,
    sessionId: currentSessionId,
    isHost,
    participants: currentSnapshot?.participants ?? [],
    route: currentSnapshot?.route ?? null,
  };
}

function emit(ev: any) { for (const fn of listeners) fn(ev); }
function emitStatus() {
  const s = status();
  for (const fn of statusListeners) fn(s);
}

export function collectUiState(): { fields: Record<string, unknown>; text: Record<string, QuizTextState> } {
  const fields: Record<string, unknown> = {};
  const text: Record<string, QuizTextState> = {};
  for (const provider of stateProviders) {
    try {
      const part = provider();
      if (part?.fields) Object.assign(fields, part.fields);
      if (part?.text) Object.assign(text, part.text);
    } catch (e) {
      console.warn("Could not collect collaboration UI state:", e);
    }
  }
  return { fields, text };
}

export function registerUiStateProvider(fn: () => UiState): () => void {
  stateProviders.add(fn);
  return () => stateProviders.delete(fn);
}

let publishTimer: ReturnType<typeof setTimeout> | null = null;
let suppressPublishUntil = 0;
export function publishUiState(immediate = false): void {
  if (!currentSessionId || !isHost || (!immediate && Date.now() < suppressPublishUntil)) return;
  const send = () => {
    publishTimer = null;
    if (!currentSessionId || !isHost) return;
    const state = collectUiState();
    console.info("[quizCollab] state-push (host)", "fields:", Object.keys(state.fields).length, "text:", Object.keys(state.text).length);
    getSocket().emit("quizsession:state-push", {
      sessionId: currentSessionId,
      clientId: getClientId(),
      fields: state.fields,
      text: state.text,
    }, () => {});
  };
  if (publishTimer) clearTimeout(publishTimer);
  if (immediate) send();
  else publishTimer = setTimeout(send, 40);
}

function ensureListeners() {
  if (listenersBound) return;
  const socket = getSocket();
  listenersBound = true;
  socket.on("connect", () => {
    emitStatus();
    if (currentSessionId && isHost) publishUiState(true);
  });
  socket.on("disconnect", () => emitStatus());
  socket.on("quizsession:state-request", () => {
    console.info("[quizCollab] state-request received, isHost:", isHost, "session:", currentSessionId);
    if (isHost) publishUiState(true);
  });
  socket.on("quizsession:state", (p: { fields?: Record<string, unknown>; text?: Record<string, QuizTextState> }) => {
    console.info("[quizCollab] state received, fields:", Object.keys(p?.fields ?? {}).length, "text:", Object.keys(p?.text ?? {}).length);
    suppressPublishUntil = Date.now() + 150;
    if (!currentSnapshot) return;
    if (p?.fields) currentSnapshot.fields = p.fields;
    if (p?.text) currentSnapshot.text = p.text;
    emit({ kind: "snapshot", snapshot: currentSnapshot });
  });
  socket.on("quizsession:action", (action: QuizAction) => {
    if (!currentSnapshot) return;
    applyAction(currentSnapshot, action);
    emit({ kind: "action", action });
  });
  socket.on("quizsession:text:set", (p: { fieldId: string; rev: number; value: string; actorId: string }) => {
    if (!currentSnapshot) return;
    currentSnapshot.text[p.fieldId] = { value: p.value, rev: p.rev };
    emit({ kind: "text-set", ...p });
  });
  socket.on("quizsession:text:op", (p: { fieldId: string; rev: number; ops: TextOp[]; actorId: string; actionId?: string }) => {
    if (!currentSnapshot) return;
    const st = currentSnapshot.text[p.fieldId] || { value: "", rev: 0 };
    let value = st.value;
    for (const op of p.ops || []) value = applyOneOp(value, op);
    currentSnapshot.text[p.fieldId] = { value, rev: p.rev };
    emit({ kind: "text-op", ...p, value });
  });
  socket.on("quizsession:participants", (participants: QuizParticipant[]) => {
    if (currentSnapshot) currentSnapshot.participants = participants;
    emit({ kind: "participants", participants });
    emitStatus();
  });
}

export function onCollabEvent(fn: (ev: any) => void): () => void { ensureListeners(); listeners.add(fn); return () => listeners.delete(fn); }
export function onCollabStatus(fn: (s: any) => void): () => void { ensureListeners(); statusListeners.add(fn); fn(status()); return () => statusListeners.delete(fn); }

export function getClientId(): string {
  const k = "quizCollabTabClientId";
  let id: string | null = null;
  try { id = sessionStorage.getItem(k); } catch { /* private mode */ }
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { sessionStorage.setItem(k, id); } catch { /* ignore */ }
  }
  return id;
}

export function getName(): string {
  return localStorage.getItem("quizCollabName") || "Guest";
}
export function setName(name: string) { localStorage.setItem("quizCollabName", name); }

export function buildCollabLink(id: string, route?: string): string {
  const url = new URL(route && route.startsWith("http") ? route : `${window.location.origin}${route || window.location.pathname + window.location.search + window.location.hash}`);
  url.searchParams.set("collab", id);
  return url.toString();
}

export function parseCollabId(input: string): string {
  const raw = (input || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw, window.location.origin);
    return u.searchParams.get("collab")?.trim() || raw;
  } catch {
    return raw;
  }
}

export async function createSession(route: string): Promise<QuizSnapshot> {
  ensureListeners();
  const s = getSocket();
  const token = getToken();
  const state = collectUiState();
  return await new Promise((resolve, reject) => {
    s.timeout(8000).emit("quizsession:create", { route, name: getName(), clientId: getClientId(), token, snapshot: state }, (err: Error | null, res: any) => {
      if (err) return reject(new Error("Collaboration server could not be reached."));
      if (res?.error) return reject(new Error(res.error));
      console.info("[quizCollab] create OK", res.sessionId, "route", res.snapshot?.route, "fields", Object.keys(res.snapshot?.fields ?? {}).length);
      currentSessionId = res.sessionId;
      currentSnapshot = res.snapshot;
      isHost = true;
      suppressPublishUntil = Date.now() + 150;
      emitStatus();
      emit({ kind: "snapshot", snapshot: currentSnapshot });
      resolve(res.snapshot as QuizSnapshot);
    });
  });
}

export async function joinSession(sessionId: string): Promise<QuizSnapshot> {
  ensureListeners();
  const s = getSocket();
  const token = getToken();
  return await new Promise((resolve, reject) => {
    s.timeout(8000).emit("quizsession:join", { sessionId, name: getName(), clientId: getClientId(), token }, (err: Error | null, res: any) => {
      if (err) return reject(new Error("Collaboration server could not be reached."));
      if (res?.error) return reject(new Error(res.error));
      console.info("[quizCollab] join OK", res.sessionId, "route", res.snapshot?.route, "fields", Object.keys(res.snapshot?.fields ?? {}).length, "text", Object.keys(res.snapshot?.text ?? {}).length);
      currentSessionId = res.sessionId;
      currentSnapshot = res.snapshot;
      isHost = res.snapshot?.hostClientId === getClientId();
      suppressPublishUntil = Date.now() + 150;
      emitStatus();
      emit({ kind: "snapshot", snapshot: currentSnapshot });
      resolve(res.snapshot as QuizSnapshot);
    });
  });
}

export function leaveSession(): void {
  const socket = getSocket();
  if (!currentSessionId) return;
  socket.emit("quizsession:leave", { sessionId: currentSessionId, clientId: getClientId() });
  currentSessionId = null;
  currentSnapshot = null;
  isHost = false;
  emitStatus();
}

export function getSessionId(): string | null { return currentSessionId; }
export function getSnapshot(): QuizSnapshot | null { return currentSnapshot; }
export function getIsHost(): boolean { return isHost; }
export function inSession(): boolean { return !!currentSessionId; }

function actionId(): string { return getClientId() + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }

export function sendAction(type: string, payload: any): void {
  if (!currentSessionId || !currentSnapshot) return;
  ensureListeners();
  const action: QuizAction = { actionId: actionId(), actorId: getClientId(), fieldId: payload?.fieldId, type, payload, ts: Date.now() };
  applyAction(currentSnapshot, action);
  getSocket().emit("quizsession:action", { sessionId: currentSessionId, clientId: getClientId(), action }, () => {});
  if (isHost) publishUiState();
}

export function sendTextSet(fieldId: string, value: string): void {
  if (!currentSessionId) return;
  ensureListeners();
  const aid = actionId();
  if (currentSnapshot) {
    const st = currentSnapshot.text[fieldId] || { value: "", rev: 0 };
    st.value = value; st.rev += 1; currentSnapshot.text[fieldId] = st;
  }
  getSocket().emit("quizsession:text:set", { sessionId: currentSessionId, clientId: getClientId(), fieldId, value, actionId: aid }, (res: any) => {
    if (res && currentSnapshot && currentSnapshot.text[fieldId]) currentSnapshot.text[fieldId].rev = res.rev ?? currentSnapshot.text[fieldId].rev;
  });
}

export function sendTextOp(fieldId: string, ops: TextOp[]): void {
  if (!currentSessionId || !currentSnapshot) return;
  ensureListeners();
  const aid = actionId();
  const st = currentSnapshot.text[fieldId] || { value: "", rev: 0 };
  let value = st.value;
  for (const op of ops) value = applyOneOp(value, op);
  currentSnapshot.text[fieldId] = { value, rev: st.rev + 1 };
  getSocket().emit("quizsession:text:op", { sessionId: currentSessionId, clientId: getClientId(), fieldId, rev: st.rev, ops, actionId: aid }, (res: any) => {
    if (res && currentSnapshot && currentSnapshot.text[fieldId]) {
      if (typeof res.value === "string") currentSnapshot.text[fieldId].value = res.value;
      if (typeof res.rev === "number") currentSnapshot.text[fieldId].rev = res.rev;
    }
  });
}

export function getFieldValue<T = unknown>(fieldId: string, fallback: T): T {
  if (!currentSnapshot) return fallback;
  return (currentSnapshot.fields[fieldId] as T) ?? fallback;
}
export function getTextValue(fieldId: string): string { return currentSnapshot?.text[fieldId]?.value ?? ""; }
