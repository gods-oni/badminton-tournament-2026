import { useEffect, useState } from 'react';

export interface Route {
  path: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [p, q = ''] = raw.split('?');
  return { path: p.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(hash: string) {
  window.location.hash = hash;
}

/** Trang quản lý nằm ở /manage; trang gốc là màn hình công khai */
export const MANAGE_PATH = '/manage';

export function isManagePath(): boolean {
  return /\/manage\/?$/.test(window.location.pathname);
}

/** URL tuyệt đối (dùng cho mã QR). Mặc định trỏ về trang gốc. */
export function absoluteUrl(hash: string, path = '/'): string {
  return `${window.location.origin}${path}#${hash.startsWith('/') ? hash : `/${hash}`}`;
}
