import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { TournamentState } from '../logic/types';
import type { OpResult } from '../logic/tournament';
import { emptyState } from '../logic/tournament';
import { demoState } from '../logic/demo';

export const STORAGE_KEY = 'tbc2026:state:v1';

function load(): TournamentState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TournamentState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.teams)) return parsed;
    }
  } catch {
    /* dữ liệu hỏng → dùng dữ liệu mẫu */
  }
  return demoState();
}

export interface Toast {
  id: number;
  kind: 'ok' | 'error';
  text: string;
}

interface Ctx {
  state: TournamentState;
  /** Chạy một thao tác thuần; trả về lỗi (nếu có) và hiện thông báo */
  run: (op: (s: TournamentState) => OpResult, successText?: string) => OpResult;
  resetDemo: () => void;
  resetBlank: () => void;
  toasts: Toast[];
  notify: (kind: Toast['kind'], text: string) => void;
}

const StoreContext = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TournamentState>(load);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 3000);
  }, []);

  const commit = useCallback((next: TournamentState) => {
    stateRef.current = next;
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* hết dung lượng – bỏ qua */
    }
  }, []);

  // Lưu ngay dữ liệu ban đầu để mã truy cập trận (token) ổn định sau khi tải lại trang
  useEffect(() => {
    if (!localStorage.getItem(STORAGE_KEY)) commit(stateRef.current);
  }, [commit]);

  // Đồng bộ giữa các tab/cửa sổ trên CÙNG trình duyệt (vd: tab BTC + cửa sổ trình chiếu TV)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const next = JSON.parse(e.newValue) as TournamentState;
        stateRef.current = next;
        setState(next);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const run = useCallback(
    (op: (s: TournamentState) => OpResult, successText?: string) => {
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
      run,
      notify,
      toasts,
      resetDemo: () => {
        commit(demoState());
        notify('ok', 'Đã nạp lại dữ liệu mẫu.');
      },
      resetBlank: () => {
        commit(emptyState());
        notify('ok', 'Đã tạo giải trống. Hãy nhập 12 đội và 24 VĐV.');
      },
    }),
    [state, run, notify, toasts, commit],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreProvider missing');
  return ctx;
}
