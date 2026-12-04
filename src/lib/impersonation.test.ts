import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE = 'https://abcdefghijklmnopqrst.supabase.co';

describe('impersonation fetch', () => {
  let calls: { url: string; headers: Headers }[];
  let events: string[];

  beforeEach(() => {
    calls = [];
    events = [];
    vi.stubGlobal('window', { dispatchEvent: (e: Event) => events.push(e.type) });
    vi.stubGlobal('CustomEvent', class extends Event {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) => {
        calls.push({ url: input, headers: new Headers(init?.headers) });
        const expired = input.includes('expired');
        return new Response(expired ? '{"message":"IMPERSONATION_EXPIRED"}' : '[]', { status: expired ? 403 : 200 });
      }),
    );
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async () => {
    const m = await import('./impersonation');
    return { ...m, f: m.createImpersonationFetch(BASE) };
  };

  it('no header without an active session', async () => {
    const { f, IMPERSONATION_HEADER } = await load();
    await f(`${BASE}/rest/v1/revenues`, { headers: { apikey: 'k' } });
    expect(calls[0].headers.get(IMPERSONATION_HEADER)).toBeNull();
    expect(calls[0].headers.get('apikey')).toBe('k');
  });

  it('adds the session header to REST/RPC and functions only — never to Auth or Storage', async () => {
    const { f, setImpersonation, IMPERSONATION_HEADER } = await load();
    setImpersonation({ sessionId: 'sid-1', adminId: 'a', targetId: 't', targetName: 'x', targetRole: 'shop_user', startedAt: '' });
    await f(`${BASE}/rest/v1/rpc/save_revenue`, { headers: { apikey: 'k' } });
    await f(`${BASE}/functions/v1/admin-users`, {});
    await f(`${BASE}/auth/v1/token`, {});
    await f(`${BASE}/storage/v1/object/apk/a.apk`, {});
    expect(calls.map((c) => c.headers.get(IMPERSONATION_HEADER))).toEqual(['sid-1', 'sid-1', null, null]);
    expect(calls[0].headers.get('apikey')).toBe('k');
    setImpersonation(null);
    await f(`${BASE}/rest/v1/revenues`, {});
    expect(calls[4].headers.get(IMPERSONATION_HEADER)).toBeNull();
  });

  it('fires the expired event when the database rejects the session', async () => {
    const { f, setImpersonation, IMPERSONATION_EXPIRED_EVENT } = await load();
    setImpersonation({ sessionId: 'sid-2', adminId: 'a', targetId: 't', targetName: 'x', targetRole: 'owner', startedAt: '' });
    await f(`${BASE}/rest/v1/expired`, {});
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual([IMPERSONATION_EXPIRED_EVENT]);
  });
});
