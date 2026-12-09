import { useState } from 'react';
import { useStore } from '../state/store';
import { login, logout } from '../cloud/firebase';
import { Button, Notice, Panel, ShuttleMark, cx } from './ui';

export function SyncBadge({ dark = true }: { dark?: boolean }) {
  const { role, sync } = useStore();
  let text: string;
  let tone: 'ok' | 'warn' | 'err' | 'muted';
  if (role === 'local') {
    text = 'Ngoại tuyến · chỉ máy này';
    tone = 'muted';
  } else if (sync === 'offline') {
    text = 'Mất mạng · sẽ gửi lại';
    tone = 'warn';
  } else if (sync === 'error') {
    text = 'Lỗi đồng bộ';
    tone = 'err';
  } else if (sync === 'saving') {
    text = 'Đang lưu…';
    tone = 'warn';
  } else if (sync === 'connecting') {
    text = 'Đang kết nối…';
    tone = 'muted';
  } else {
    text = role === 'admin' ? 'Đã đồng bộ' : 'Trực tiếp';
    tone = 'ok';
  }
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-1 text-[11px] font-semibold uppercase tracking-wider',
        dark ? 'text-slate-300' : 'text-slate-600',
      )}
      title="Trạng thái đồng bộ dữ liệu"
    >
      <span
        className={cx(
          'h-2 w-2 rounded-full',
          tone === 'ok' && 'bg-lime-400',
          tone === 'warn' && 'animate-pulse-live bg-amber-400',
          tone === 'err' && 'bg-red-500',
          tone === 'muted' && 'bg-slate-500',
        )}
      />
      {text}
    </span>
  );
}

export function LoginForm() {
  const { notify } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await login(email, password);
          notify('ok', 'Đã đăng nhập.');
        } catch (err) {
          const code = (err as { code?: string }).code ?? '';
          setError(
            /invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)
              ? 'Email hoặc mật khẩu không đúng.'
              : /operation-not-allowed|configuration-not-found/.test(code)
                ? 'Firebase chưa bật đăng nhập Email/Mật khẩu (Authentication → Sign-in method).'
                : /network/.test(code)
                  ? 'Không có mạng.'
                  : `Không đăng nhập được (${code || 'lỗi'}).`,
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="text-xs font-semibold text-slate-600">
        Email Ban tổ chức
        <input type="email" required autoComplete="username" className="mt-1 block w-full" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Mật khẩu
        <input type="password" required autoComplete="current-password" className="mt-1 block w-full" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" variant="primary" size="lg" disabled={busy}>
        {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
      </Button>
    </form>
  );
}

/** Màn hình chặn trang quản trị khi chưa đăng nhập */
export function LoginGate() {
  const { setLocalMode, syncError, user } = useStore();
  return (
    <div className="mx-auto max-w-md space-y-5 py-6">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center bg-navy-900 text-lime-400">
          <ShuttleMark className="h-8 w-8" />
        </div>
        <div>
          <h1 className="font-display text-3xl font-extrabold uppercase">Khu vực Ban tổ chức</h1>
          <p className="text-sm text-slate-600">Đăng nhập để quản lý giải. Dữ liệu được đồng bộ tới mọi thiết bị.</p>
        </div>
      </div>
      {user && syncError && <Notice tone="error">{syncError}</Notice>}
      <Panel title={user ? `Đang đăng nhập: ${user.email}` : 'Đăng nhập'}>
        <div className="p-4">
          {user ? (
            <Button onClick={() => logout()}>Đăng xuất</Button>
          ) : (
            <LoginForm />
          )}
        </div>
      </Panel>
      <div className="grid gap-2 text-sm">
        <a href="#/tv" className="border border-slate-300 bg-white px-4 py-3 font-semibold hover:border-navy-700">
          Xem màn hình công khai (không cần đăng nhập) →
        </a>
        <button
          type="button"
          onClick={() => setLocalMode(true)}
          className="border border-dashed border-slate-300 px-4 py-3 text-left text-slate-600 hover:border-navy-700"
        >
          Dùng ngoại tuyến trên máy này (không đồng bộ, khi không có mạng) →
        </button>
      </div>
    </div>
  );
}
