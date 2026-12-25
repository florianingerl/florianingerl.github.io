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

let currentSessionId: string | null = null;
let currentSnapshot: QuizSnapshot | null = null;
let isHost = false;
let listenersBound = false;
const listeners = new Set<(ev: any) => void>();
const statusListeners = new Set<(s: any) => void>();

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

function emit(ev: any) { for (const fn of listeners) fn(ev); }
function emitStatus() {
  const s = {
    connected: getSocket().connected,
    sessionId: currentSessionId,
    isHost,
    participants: currentSnapshot?.participants ?? [],
    route: currentSnapshot?.route ?? null,
  };
  for (const fn of statusListeners) fn(s);
}

function ensureListeners() {
  if (listenersBound) return;
  const socket = getSocket();
  listenersBound = true;
  socket.on("connect", () => emitStatus());
  socket.on("disconnect", () => emitStatus());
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
export function onCollabStatus(fn: (s: any) => void): () => void { ensureListeners(); statusListeners.add(fn); fn({ connected: getSocket().connected, sessionId: currentSessionId, isHost, participants: currentSnapshot?.participants ?? [], route: currentSnapshot?.route ?? null }); return () => statusListeners.delete(fn); }

export function getClientId(): string {
  const k = "quizCollabClientId";
  let id = localStorage.getItem(k);
  if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem(k, id); }
  return id;
}

export function getName(): string {
  return localStorage.getItem("quizCollabName") || "Guest";
}
export function setName(name: string) { localStorage.setItem("quizCollabName", name); }

export async function createSession(route: string, snapshot?: { fields?: Record<string, unknown>; text?: Record<string, QuizTextState> }): Promise<QuizSnapshot> {
  ensureListeners();
  const s = getSocket();
  const token = getToken();
  return await new Promise((resolve, reject) => {
    s.timeout(8000).emit("quizsession:create", { route, name: getName(), clientId: getClientId(), token, snapshot }, (err: Error | null, res: any) => {
      if (err) return reject(new Error("Collaboration server could not be reached."));
      if (res?.error) return reject(new Error(res.error));
      currentSessionId = res.sessionId;
      currentSnapshot = res.snapshot;
      isHost = true;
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
      currentSessionId = res.sessionId;
      currentSnapshot = res.snapshot;
      isHost = res.snapshot?.hostClientId === getClientId();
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
export function isHostClient(): boolean { return !currentSessionId || isHost; }

function actionId(): string { return getClientId() + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8); }

export function sendAction(type: string, payload: any): void {
  if (!currentSessionId || !currentSnapshot) return;
  ensureListeners();
  const action: QuizAction = { actionId: actionId(), actorId: getClientId(), fieldId: payload?.fieldId, type, payload, ts: Date.now() };
  applyAction(currentSnapshot, action);
  getSocket().emit("quizsession:action", { sessionId: currentSessionId, clientId: getClientId(), action }, () => {});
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
