/**
 * Bild melden (Davin 20.12., Apple 1.2 / Google Play KI-Inhalte): echte Meldung an den Posteingang.
 * @jest-environment node
 */
import { POST as feedback } from '@/app/api/feedback+api';
import { GET } from '@/app/api/inbox+api';
import { POST as report } from '@/app/api/report+api';
import { APP_HEADER, APP_TOKEN, DEVICE_HEADER } from '@/services/appAccess';
import { resetGuardMemory } from '@/services/guard.server';

const realFetch = global.fetch;
beforeEach(() => resetGuardMemory());
afterEach(() => {
  global.fetch = realFetch;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const post = (body: unknown, app = true) =>
  report(
    new Request('http://x/api/report', {
      method: 'POST',
      headers: app ? { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-1' } : {},
      body: JSON.stringify(body),
    }),
  );

test('ohne App-Zeichen 403, ohne Grund oder Bild 400', async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  expect((await post({ reason: 'sexual', image: IMG }, false)).status).toBe(403);
  expect((await post({ reason: 'quatsch', image: IMG })).status).toBe(400);
  expect((await post({ reason: 'sexual', image: 'javascript:alert(1)' })).status).toBe(400);
});

test('Meldung landet in Upstash (Liste inbox:report, gekürzt)', async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const bodies: unknown[] = [];
  global.fetch = jest.fn(async (_url: unknown, init?: RequestInit) => {
    const cmds = JSON.parse(String(init?.body)) as string[][];
    bodies.push(cmds);
    return new Response(JSON.stringify(cmds.map(() => ({ result: 1 }))));
  }) as unknown as typeof fetch;
  const res = await post({
    reason: 'offensive',
    note: 'x'.repeat(900),
    image: IMG,
    gender: 'men',
    items: [{ name: 'Hemd', brand: 'COS', url: 'http://unsicher' }],
  });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, stored: true });
  // höchstens 30 Bilder behalten, sonst ist der Gratis-Speicher voll und kein Zähler geht mehr
  expect((bodies as string[][][]).flat()).toContainEqual(['LTRIM', 'inbox:report', '0', '29']);
  const push = (bodies as string[][][]).flat().find((c) => c[0] === 'LPUSH')!;
  expect(push[1]).toBe('inbox:report');
  const entry = JSON.parse(push[2]);
  expect(entry).toMatchObject({ reason: 'offensive', gender: 'men', image: IMG });
  expect(entry.note).toHaveLength(500);
  expect(entry.items[0].url).toBeUndefined();
});

test('Posteingang nur mit geheimem Schlüssel, Texte werden entschärft', async () => {
  process.env.INBOX_TOKEN = 'geheim-geheim-geheim';
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const entry = JSON.stringify({ at: '2026-12-20', reason: '<script>x</script>', image: 'javascript:alert(1)' });
  global.fetch = jest.fn(async () => new Response(JSON.stringify([{ result: [entry] }]))) as unknown as typeof fetch;
  expect((await GET(new Request('http://x/api/inbox?token=falsch'))).status).toBe(404);
  const html = await (await GET(new Request('http://x/api/inbox?token=geheim-geheim-geheim'))).text();
  expect(html).toContain('&lt;script&gt;');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('javascript:');
  delete process.env.INBOX_TOKEN;
});

test('Feedback: Nachricht + Version/System/Modell, sonst nichts', async () => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  const send = (body: unknown) =>
    feedback(
      new Request('http://x/api/feedback', {
        method: 'POST',
        headers: { [APP_HEADER]: APP_TOKEN, [DEVICE_HEADER]: 'device-aaaa-1' },
        body: JSON.stringify(body),
      }),
    );
  expect((await send({ message: ' ' })).status).toBe(400);
  const res = await send({ message: 'Super App', appVersion: '1.0.0', os: 'iOS 26.1', model: 'iPhone 16', email: 'x@y.de' });
  expect(await res.json()).toEqual({ ok: true, stored: false });
  const logged = String((console.log as jest.Mock).mock.calls.at(-1)?.[1]);
  expect(logged).toContain('Super App');
  expect(logged).not.toContain('x@y.de');
});
