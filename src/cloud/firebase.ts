import { initializeApp } from 'firebase/app';
import {
  doc,
  collection,
  initializeFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
  connectFirestoreEmulator,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import type { Match, TournamentState } from '../logic/types';
import { normalizeState } from '../logic/tournament';
import { publicState, tokenMap, type RemoteScore } from '../logic/sync';

// Cấu hình web của Firebase là thông tin công khai (không phải bí mật).
// Quyền truy cập được bảo vệ bằng luật bảo mật Firestore trong file firestore.rules.
const firebaseConfig = {
  apiKey: 'AIzaSyDKEVZ2uVJldnjte1DkQ5BgQa-UGXd9gFU',
  authDomain: 'badminton-tournament-202-bfcc2.firebaseapp.com',
  projectId: 'badminton-tournament-202-bfcc2',
  storageBucket: 'badminton-tournament-202-bfcc2.firebasestorage.app',
  messagingSenderId: '490182506896',
  appId: '1:490182506896:web:93134f8a0fbc5a18da1b15',
};

const app = initializeApp(firebaseConfig);

// Không dùng bộ nhớ đệm lâu dài: tránh việc máy đọc dữ liệu cũ trong cache rồi ghi đè lên cloud.
const db: Firestore = initializeFirestore(app, { ignoreUndefinedProperties: true });

export const auth = getAuth(app);

// Chỉ dùng khi kiểm thử với Firebase Emulator (build với VITE_FIREBASE_EMULATOR=1)
if (import.meta.env.VITE_FIREBASE_EMULATOR) {
  connectFirestoreEmulator(db, '127.0.0.1', 8085);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

/**
 * Phiên bản dữ liệu. Luật Firestore chỉ nhận bản ghi đúng phiên bản này,
 * nên máy đang chạy bản app cũ (chưa tải lại) không thể ghi đè dữ liệu.
 * Máy thấy phiên bản mới hơn trên cloud sẽ tự tải lại trang.
 */
export const DATA_VERSION = 5;

function checkVersion(v: unknown) {
  if (typeof v === 'number' && v > DATA_VERSION) window.location.reload();
}

const PUBLIC_DOC = doc(db, 'public', 'state');
const PRIVATE_DOC = doc(db, 'private', 'state');
const TOKENS_DOC = doc(db, 'private', 'tokens');

export function watchAuth(cb: (u: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

export async function login(email: string, password: string) {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function logout() {
  await signOut(auth);
}

/** BTC: theo dõi dữ liệu chính (đầy đủ) */
export function watchPrivate(
  onData: (s: TournamentState | null) => void,
  onError: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    PRIVATE_DOC,
    { includeMetadataChanges: false },
    (snap) => {
      // Chỉ tin dữ liệu đã xác nhận từ máy chủ
      if (snap.metadata.fromCache) return;
      checkVersion(snap.data()?.v);
      onData(snap.exists() ? normalizeState(snap.data().state as TournamentState) : null);
    },
    onError,
  );
}

/** Khán giả / TV: theo dõi bản công khai (không có mã truy cập) */
export function watchPublic(
  onData: (s: TournamentState | null) => void,
  onError: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    PUBLIC_DOC,
    (snap) => {
      checkVersion(snap.data()?.v);
      onData(snap.exists() ? normalizeState(snap.data().state as TournamentState) : null);
    },
    onError,
  );
}

let lastTokens = '';

/** BTC: ghi dữ liệu lên cloud (dữ liệu chính + bản công khai + mã truy cập nếu đổi) */
export async function pushState(s: TournamentState) {
  const batch = writeBatch(db);
  batch.set(PRIVATE_DOC, { state: s, v: DATA_VERSION, updatedAt: serverTimestamp() });
  batch.set(PUBLIC_DOC, { state: publicState(s), v: DATA_VERSION, updatedAt: serverTimestamp() });
  const tokens = tokenMap(s);
  const key = JSON.stringify(tokens);
  if (key !== lastTokens) batch.set(TOKENS_DOC, { tokens });
  await batch.commit();
  lastTokens = key;
}

/** BTC: nhận điểm trực tiếp từ điện thoại trọng tài */
export function watchScores(
  onScore: (matchId: string, r: RemoteScore) => void,
  onError: (e: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'scores'),
    (snap) => {
      snap.docChanges().forEach((ch) => {
        if (ch.type === 'removed') return;
        // bỏ qua bản ghi chưa có thời gian máy chủ
        const d = ch.doc.data({ serverTimestamps: 'none' });
        if (!d.updatedAt) return;
        onScore(ch.doc.id, {
          token: d.token,
          history: d.history,
          scoreA: d.scoreA,
          scoreB: d.scoreB,
          status: d.status,
          updatedAt: d.updatedAt.toMillis(),
        });
      });
    },
    onError,
  );
}

/** Điện thoại trọng tài: gửi điểm của đúng một trận (luật bảo mật kiểm tra mã truy cập) */
export async function sendScore(m: Pick<Match, 'id' | 'token' | 'history' | 'scoreA' | 'scoreB' | 'status'>) {
  await setDoc(doc(db, 'scores', m.id), {
    token: m.token,
    history: m.history,
    scoreA: m.scoreA,
    scoreB: m.scoreB,
    status: m.status === 'completed' ? 'completed' : 'live',
    updatedAt: serverTimestamp(),
  });
}
