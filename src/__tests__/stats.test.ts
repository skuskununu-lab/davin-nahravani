/**
 * Anonyme Statistik (Davin 20.12.): nur Tages-Summen bekannter Ereignisse, nichts Persönliches.
 * @jest-environment node
 */
import { GET as inbox } from '@/app/api/inbox+api';
import { POST } from '@/app/api/stats+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetGuardMemory } from '@/services/guard.server';

const realFetch = global.fetch;
beforeEach(() => resetGuardMemory());
afterEach(() => {
  global.fetch = realFetch;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.INBOX_TOKEN;
});

test('zählt nur bekannte Ereignisse, ohne Gerät oder Person; Posteingang zeigt die Summen', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  process.env.INBOX_TOKEN = 'x'.repeat(20);
  const sent: string[][][] = [];
  const hash = new Map<string, Record<string, number>>();
  global.fetch = jest.fn(async (_u: string | URL | Request, init?: RequestInit) => {
    const cmds = JSON.parse(String(init?.body)) as string[][];
    sent.push(cmds);
    return Response.json(
      cmds.map(([cmd, key, field, n]) => {
        if (cmd === 'HINCRBY') {
          const h = hash.get(key) ?? {};
          h[field] = (h[field] ?? 0) + Number(n);
          hash.set(key, h);
        }
        if (cmd === 'HGETALL') return { result: Object.entries(hash.get(key) ?? {}).flat().map(String) };
        if (cmd === 'LRANGE') return { result: [] };
        return { result: 'OK' };
      }),
    );
  }) as typeof fetch;
  const res = await POST(
    new Request('http://x/api/stats', {
      method: 'POST',
      headers: { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-1' },
      body: JSON.stringify({ platform: 'ios', events: { app_open: 1, outfits_created: 3, email: 'a@b.c', evil: 5 } }),
    }),
  );
  expect(res.status).toBe(200);
  const stats = sent.find((c) => c.some(([cmd, key]) => cmd === 'HINCRBY' && !key.startsWith('rl:')))!;
  const text = JSON.stringify(stats);
  expect(text).toContain('outfits_created');
  expect(text).toContain('app_open:ios');
  expect(text).not.toContain('device-aaaa-1');
  expect(text).not.toContain('a@b.c');
  expect(text).not.toContain('evil');
  const page = await (await inbox(new Request(`http://x/api/inbox?token=${'x'.repeat(20)}`))).text();
  expect(page).toContain('Nutzung (anonym');
  expect(page).toContain('<td>3</td>');
});
