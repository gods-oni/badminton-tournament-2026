import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import type { TournamentState } from '../logic/types';
import type { OpResult } from '../logic/tournament';
import { blankFromSettings, emptyState, normalizeState, recompute } from '../logic/tournament';
import { demoState } from '../logic/demo';
import { applyRemoteScore } from '../logic/sync';
import * as cloud from '../cloud/firebase';

export const STORAGE_KEY = 'tbc2026:state:v1';
const MODE_KEY = 'tbc2026:mode';

/**
 * - admin: BTC đã đăng nhập – dữ liệu chính trên Firestore, mọi thay đổi được đồng bộ.
 * - viewer: chưa đăng nhập – chỉ xem bản công khai (màn hình TV, khán giả).
 * - local: BTC chọn làm việc ngoại tuyến – dữ liệu chỉ trên máy này.
 */
export type Role = 'admin' | 'viewer' | 'local';
export type SyncStatus = 'connecting' | 'synced' | 'saving' | 'offline' | 'error';

function loadLocal(): TournamentState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TournamentState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.teams)) return normalizeState(parsed);
    }
  } catch {
    /* dữ liệu hỏng → bắt đầu giải trống */
  }
  return emptyState();
}

function saveLocal(s: TournamentState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* hết dung lượng – bỏ qua */
  }
}

export interface Toast {
  id: number;
  kind: 'ok' | 'error';
  text: string;
}

interface Ctx {
  state: TournamentState;
  /** đã có dữ liệu để hiển thị */
  loaded: boolean;
  role: Role;
  user: User | null;
  sync: SyncStatus;
  syncError: string | null;
  run: (op: (s: TournamentState) => OpResult, successText?: string) => OpResult;
  resetDemo: () => void;
  resetBlank: () => void;
  setLocalMode: (on: boolean) => void;
  toasts: Toast[];
  notify: (kind: Toast['kind'], text: string) => void;
}

const StoreContext = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TournamentState>(loadLocal);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [localMode, setLocalModeState] = useState(() => localStorage.getItem(MODE_KEY) === 'local');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState<Role>(localMode ? 'local' : 'viewer');
  const roleRef = useRef(role);
  roleRef.current = role;
  const [loaded, setLoaded] = useState(localMode);
  const [sync, setSync] = useState<SyncStatus>('connecting');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 3000);
  }, []);

  const schedulePush = useCallback(() => {
    if (pushTimer.current) clearTimeout(pushTimer.current);
    setSync('saving');
    pushTimer.current = setTimeout(() => {
      pushTimer.current = null;
      cloud
        .pushState(stateRef.current)
        .then(() => {
          setSync('synced');
          setSyncError(null);
        })
        .catch((e: Error) => {
          setSync('error');
          setSyncError(e.message);
        });
    }, 400);
  }, []);

  const setRoleNow = (r: Role) => {
    roleRef.current = r;
    setRole(r);
  };

  const commit = useCallback(
    (next: TournamentState) => {
      stateRef.current = next;
      setState(next);
      if (roleRef.current === 'viewer') return;
      saveLocal(next);
      if (roleRef.current === 'admin') schedulePush();
    },
    [schedulePush],
  );

  useEffect(
    () =>
      cloud.watchAuth((u) => {
        setUser(u);
        setAuthReady(true);
      }),
    [],
  );

  // Chọn nguồn dữ liệu theo vai trò
  useEffect(() => {
    if (localMode) {
      setRoleNow('local');
      setLoaded(true);
      const local = loadLocal();
      stateRef.current = local;
      setState(local);
      if (!localStorage.getItem(STORAGE_KEY)) saveLocal(local);
      return;
    }
    if (!authReady) return;
    setSync('connecting');
    setSyncError(null);

    if (user) {
      let first = true;
      let unsubScores: (() => void) | null = null;
      const unsub = cloud.watchPrivate(
        (cloudState) => {
          if (first) {
            first = false;
            setRoleNow('admin');
            setLoaded(true);
            if (!cloudState) {
              // Cloud chưa có dữ liệu: đưa dữ liệu của máy này lên
              const local = loadLocal();
              stateRef.current = local;
              setState(local);
              saveLocal(local);
              schedulePush();
            } else {
              stateRef.current = cloudState;
              setState(cloudState);
              saveLocal(cloudState);
              setSync('synced');
              // Áp dụng sơ đồ nhánh đấu mới nhất cho dữ liệu đã có
              const rc = recompute(cloudState);
              if (JSON.stringify(rc.matches) !== JSON.stringify(cloudState.matches)) commit(rc);
            }
            // Nhận điểm trực tiếp từ điện thoại trọng tài
            unsubScores = cloud.watchScores(
              (matchId, r) => {
                const res = applyRemoteScore(stateRef.current, matchId, r);
                if (res.applied) commit(res.state);
              },
              (e) => setSyncError(e.message),
            );
            return;
          }
          // Thay đổi từ máy BTC khác. Bỏ qua khi máy này đang chờ ghi.
          if (!cloudState || pushTimer.current) return;
          if (JSON.stringify(cloudState) !== JSON.stringify(stateRef.current)) {
            stateRef.current = cloudState;
            setState(cloudState);
            saveLocal(cloudState);
          }
          setSync('synced');
        },
        (e) => {
          setRoleNow('viewer');
          setLoaded(true);
          setSync('error');
          setSyncError(
            /permission/i.test(e.message)
              ? `Tài khoản ${user.email ?? ''} không có quyền Ban tổ chức. Kiểm tra email trong luật bảo mật Firestore.`
              : e.message,
          );
        },
      );
      return () => {
        unsub();
        unsubScores?.();
      };
    }

    // Chưa đăng nhập: chỉ xem bản công khai
    setRoleNow('viewer');
    setLoaded(false);
    return cloud.watchPublic(
      (pub) => {
        setLoaded(true);
        setSync('synced');
        const next = pub ?? emptyState();
        stateRef.current = next;
        setState(next);
      },
      (e) => {
        setLoaded(true);
        setSync('error');
        setSyncError(e.message);
      },
    );
  }, [authReady, user, localMode, schedulePush, commit]);

  useEffect(() => {
    const off = () => setSync('offline');
    const on = () => setSync((s) => (s === 'offline' ? 'synced' : s));
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => {
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
    };
  }, []);

  // Chế độ ngoại tuyến: đồng bộ giữa các tab cùng trình duyệt
  useEffect(() => {
    if (role !== 'local') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const next = normalizeState(JSON.parse(e.newValue) as TournamentState);
        stateRef.current = next;
        setState(next);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [role]);

  const run = useCallback(
    (op: (s: TournamentState) => OpResult, successText?: string): OpResult => {
      if (roleRef.current === 'viewer') {
        notify('error', 'Cần đăng nhập Ban tổ chức để thay đổi dữ liệu.');
        return { ok: false, error: 'Cần đăng nhập Ban tổ chức.' };
      }
      const r = op(stateRef.current);
      if (r.ok) {
        commit(r.state);
        const text = successText ?? r.info;
        if (text) notify('ok', text);
      } else notify('error', r.error);
      return r;
    },
    [commit, notify],
  );

  const value = useMemo<Ctx>(
    () => ({
      state,
      loaded,
      role,
      user,
      sync,
      syncError,
      run,
      notify,
      toasts,
      setLocalMode: (on: boolean) => {
        if (on) localStorage.setItem(MODE_KEY, 'local');
        else localStorage.removeItem(MODE_KEY);
        setLocalModeState(on);
      },
      resetDemo: () => {
        if (roleRef.current === 'viewer') return;
        commit(demoState());
        notify('ok', 'Đã nạp lại dữ liệu mẫu.');
      },
      resetBlank: () => {
        if (roleRef.current === 'viewer') return;
        commit(blankFromSettings(stateRef.current.settings, stateRef.current.teams.length));
        notify('ok', 'Đã tạo giải trống (giữ nguyên thể thức). Hãy nhập đội và VĐV.');
      },
    }),
    [state, loaded, role, user, sync, syncError, run, notify, toasts, commit],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreProvider missing');
  return ctx;
}
