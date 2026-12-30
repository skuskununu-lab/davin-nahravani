/**
 * Gemini-Anbindung (kostenlose KI) – ohne echte Anfrage, fetch wird simuliert.
 * @jest-environment node
 */
import { chipsNamed } from '@/data/styleLibrary';
import { resetSubrequests } from '@/services/subrequests.server';
import { geminiStylist, parsePlan } from '@/services/ai/gemini-stylist.server';
import { demoProvider } from '@/services/products';
import { defaultRequest } from '@/services/types';

beforeEach(() => resetSubrequests());

const plan = {
  reply: 'Ich sehe Deutschrap-Streetwear.',
  suggestions: [],
  updatedRequest: {
    gender: 'men',
    age: null,
    size: null,
    occasion: null,
    styles: ['streetwear'],
    priceLevel: null,
    maxBudget: null,
    maxItemPrice: null,
    temperature: null,
    rain: false,
    fabrics: [],
    colors: [],
  },
  outfits: [
    {
      title: 'Berlin Night',
      description: 'Ganz in Schwarz.',
      pieces: [
        { type: 'hoodie', query: 'Herren Tech Fleece Hoodie schwarz', maxPrice: null },
        { type: 'trousers', query: 'Herren Trainingshose schwarz', maxPrice: null },
        { type: 'sneakers', query: 'Herren Air Max Plus schwarz', maxPrice: null },
      ],
    },
  ],
};

const reply = (text: string, status = 200) =>
  new Response(status === 200 ? JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) : 'bad', { status });

let fetchMock: jest.Mock;
beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-key';
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
});

it('erkennt erst den Style (mit Google-Suche) und plant dann 3 Outfits damit', async () => {
  fetchMock
    .mockResolvedValueOnce(reply('German rap street style: Tech Fleece, track pants, TNs.'))
    .mockResolvedValueOnce(reply(JSON.stringify(plan)));
  const res = await geminiStylist(
    { locale: 'de', request: { ...defaultRequest(), gender: 'men' }, images: [{ base64: 'AAAA', mimeType: 'image/png' }] },
    demoProvider,
  );
  const [researchUrl, researchInit] = fetchMock.mock.calls[0];
  expect(researchUrl).toContain('gemini-3.5-flash-lite:generateContent');
  expect(researchInit.headers['x-goog-api-key']).toBe('test-key');
  const research = JSON.parse(researchInit.body);
  expect(research.tools).toEqual([{ google_search: {} }]);
  expect(research.contents[0].parts).toContainEqual({ inline_data: { mime_type: 'image/png', data: 'AAAA' } });

  const [planUrl, planInit] = fetchMock.mock.calls[1];
  expect(planUrl).toContain('gemini-3.8-flash:generateContent');
  const body = JSON.parse(planInit.body);
  expect(body.systemInstruction.parts[0].text).toContain('German rap / Deutschrap');
  expect(JSON.stringify(body.contents)).toContain('German rap street style');
  expect(body.generationConfig.responseMimeType).toBe('application/json');
  expect(body.generationConfig.responseJsonSchema.properties.outfits).toBeTruthy();

  expect(res.mode).toBe('gemini');
  expect(res.outfits.length).toBeGreaterThan(0);
  expect(res.outfits[0].generatedBy).toBe('gemini');
  expect(res.request.gender).toBe('men');
});

it('nur Knöpfe getippt: die KI schreibt nur die Outfits, die Wünsche bleiben genau wie im Formular (Davin 22.12.)', async () => {
  fetchMock.mockImplementation(async () => reply(JSON.stringify({ outfits: plan.outfits })));
  const request = {
    ...defaultRequest(),
    gender: 'men' as const,
    occasion: 'office' as const,
    styles: ['minimal' as const],
    maxBudget: 900,
    rain: true,
  };
  const fields = () =>
    Object.keys(JSON.parse(fetchMock.mock.calls.at(-1)![1].body).generationConfig.responseJsonSchema.properties);
  const res = await geminiStylist({ locale: 'de', request }, { ...demoProvider, defer: true });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fields()).toEqual(['outfits']);
  expect(res.request).toMatchObject({ gender: 'men', occasion: 'office', styles: ['minimal'], maxBudget: 900, rain: true });
  expect(res.deferred?.plans).toHaveLength(1);
  // auch mit Worten im Formular (Davin 26.12.): sie stehen dort genau, das Stil-Wissen geht trotzdem mit
  resetSubrequests();
  await geminiStylist({ locale: 'de', request: { ...request, styleText: 'Dark Academia', extra: 'viel Tweed' } }, { ...demoProvider, defer: true });
  expect(fields()).toEqual(['outfits']);
  const sent = fetchMock.mock.calls.at(-1)![1].body as string;
  expect(sent).toContain('viel Tweed');
  expect(sent).toMatch(/Dark academia/i);
});

it('mit Fotos, Chat oder Rückfrage bleibt die ganze Antwort (auch die verstandenen Wünsche)', async () => {
  fetchMock.mockImplementation(async () => reply(JSON.stringify(plan)));
  const request = { ...defaultRequest(), gender: 'men' as const };
  const cases = [
    { request, message: 'etwas wärmer' },
    { request, message: 'so in der Art', images: [{ base64: 'AAAA', mimeType: 'image/png' }] },
    { request, askFirst: true },
    { request, history: [{ role: 'user' as const, text: 'bis 200 €' }] },
  ];
  for (const body of cases) {
    resetSubrequests();
    await geminiStylist({ locale: 'de', ...body }, { ...demoProvider, defer: true });
    const schema = JSON.parse(fetchMock.mock.calls.at(-1)![1].body).generationConfig.responseJsonSchema;
    // Fotos: erst aufschreiben, welcher Stil zu sehen ist, dann planen (Davin 24.12.)
    const seen = 'images' in body ? ['style'] : [];
    expect(Object.keys(schema.properties)).toEqual([...seen, 'reply', 'suggestions', 'updatedRequest', 'outfits']);
  }
});

it('nur Fotos und Knöpfe: Stil und Outfits, die Wünsche bleiben genau wie im Formular (Davin 24.12.)', async () => {
  const note = 'STYLE: Goth\nPalette: black. Shoes: platform boots.';
  fetchMock.mockImplementation(async (url: string) =>
    String(url).includes('3.5-flash-lite')
      ? reply(note)
      : reply(JSON.stringify({ style: 'Goth: black lace, platform boots', outfits: plan.outfits })),
  );
  const request = { ...defaultRequest(), gender: 'men' as const, maxBudget: 900, styles: ['minimal' as const] };
  const images = [{ base64: 'AAAA', mimeType: 'image/png' }];
  const res = await geminiStylist({ locale: 'de', request, images }, { ...demoProvider, defer: true });
  // genauso viele KI-Aufrufe wie vorher: Recherche und Plan
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const sent = JSON.parse(fetchMock.mock.calls[1][1].body);
  expect(Object.keys(sent.generationConfig.responseJsonSchema.properties)).toEqual(['style', 'outfits']);
  const system = sent.systemInstruction.parts[0].text;
  expect(system).toContain('THE STYLE OF THIS REQUEST');
  expect(system).toContain('- Goth');
  expect(system).not.toContain('Old money');
  expect(res.request).toMatchObject({ gender: 'men', maxBudget: 900 });
  // die Knöpfe folgen dem erkannten Stil
  expect(res.request.styles).toEqual(chipsNamed('Goth'));
  expect(res.deferred?.plans).toHaveLength(1);
});

it('bis zu 10 Stilfotos gehen an die KI, jedes mit eigener Nummer (Davin 25.12.: 5, auf Wunsch bis zu 10)', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    String(url).includes('3.5-flash-lite')
      ? reply('STYLE: Goth')
      : reply(JSON.stringify({ style: 'Goth', outfits: plan.outfits })),
  );
  const images = Array.from({ length: 12 }, (_, i) => ({ base64: `FOTO${i}`, mimeType: 'image/jpeg' }));
  const request = { ...defaultRequest(), gender: 'men' as const };
  await geminiStylist({ locale: 'de', request, images }, { ...demoProvider, defer: true });
  // gleich viele KI-Aufrufe wie mit einem Foto
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const { parts } = JSON.parse(fetchMock.mock.calls[1][1].body).contents[0];
  const data = parts.flatMap((part: { inline_data?: { data: string } }) => part.inline_data?.data ?? []);
  expect(data).toEqual(images.slice(0, 10).map((i) => i.base64));
  expect(parts).toContainEqual({ text: 'Reference photo 10:' });
});

it('fehlt in der Antwort nur der Stil-Name, gibt es keinen zweiten bezahlten Versuch', async () => {
  fetchMock.mockResolvedValueOnce(reply('STYLE: Goth')).mockResolvedValueOnce(reply(JSON.stringify({ outfits: plan.outfits })));
  const images = [{ base64: 'AAAA', mimeType: 'image/png' }];
  await geminiStylist(
    { locale: 'de', request: { ...defaultRequest(), gender: 'men' }, images },
    { ...demoProvider, defer: true },
  );
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('versucht es ohne Schema-Zwang noch einmal, wenn das Modell das Schema ablehnt', async () => {
  fetchMock.mockResolvedValueOnce(reply('', 400)).mockResolvedValueOnce(reply('```json\n' + JSON.stringify(plan) + '\n```'));
  const res = await geminiStylist({ locale: 'de', request: { ...defaultRequest(), gender: 'men' } }, demoProvider);
  expect(fetchMock).toHaveBeenCalledTimes(2); // keine Fotos/Nachricht → keine Recherche
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).generationConfig).toEqual({
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingLevel: 'low' },
  });
  expect(res.outfits.length).toBeGreaterThan(0);
});

it('nimmt bei leerem Kontingent noch das andere Modell und gibt dann auf, damit die Demo-KI einspringt', async () => {
  fetchMock.mockImplementation(async () => reply('', 429));
  await expect(geminiStylist({ locale: 'de', request: defaultRequest() }, demoProvider)).rejects.toMatchObject({ status: 429 });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][0]).toContain('gemini-3.5-flash-lite');
});

it('springt bei überlastetem Modell gleich auf das andere Modell', async () => {
  fetchMock.mockResolvedValueOnce(reply('', 503)).mockResolvedValueOnce(reply(JSON.stringify(plan)));
  const res = await geminiStylist({ locale: 'de', request: { ...defaultRequest(), gender: 'men' } }, demoProvider);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][0]).toContain('gemini-3.5-flash-lite');
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'minimal' });
  expect(res.outfits.length).toBeGreaterThan(0);
});

it('liest kaputte Antworten nicht als Plan', () => {
  expect(parsePlan('kein json')).toBeNull();
  expect(parsePlan(JSON.stringify({ reply: 'x' }))).toBeNull();
});

it('liest den Style ohne Google-Suche, wenn die Suche im Gratis-Kontingent nicht erlaubt ist', async () => {
  fetchMock
    .mockResolvedValueOnce(reply('', 400))
    .mockResolvedValueOnce(reply('German rap street style.'))
    .mockResolvedValueOnce(reply(JSON.stringify(plan)));
  const res = await geminiStylist(
    { locale: 'de', request: { ...defaultRequest(), gender: 'men' }, message: 'Deutschrap Style' },
    demoProvider,
  );
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).tools).toEqual([{ google_search: {} }]);
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).tools).toBeUndefined();
  expect(JSON.stringify(JSON.parse(fetchMock.mock.calls[2][1].body).contents)).toContain('German rap street style');
  expect(res.mode).toBe('gemini');
});

it('springt weiter, wenn ein Modell nicht mehr angeboten wird (404), und nennt alle Gründe', async () => {
  fetchMock.mockImplementation(async () => reply('', 404));
  await expect(geminiStylist({ locale: 'de', request: defaultRequest() }, demoProvider)).rejects.toMatchObject({
    status: 404,
    message: expect.stringContaining('gemini-3.8-flash'),
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('Neu mischen mit denselben Fotos: nimmt die Stil-Recherche von eben (schneller, kein zweites Mal Google-Suche)', async () => {
  fetchMock
    .mockResolvedValueOnce(reply('Old money: navy, cream, loafers.'))
    .mockResolvedValueOnce(reply(JSON.stringify(plan)))
    .mockResolvedValueOnce(reply(JSON.stringify(plan)))
    .mockResolvedValueOnce(reply('Streetwear: hoodies.'))
    .mockResolvedValueOnce(reply(JSON.stringify(plan)));
  const ask = {
    locale: 'de' as const,
    request: { ...defaultRequest(), gender: 'men' as const },
    images: [{ base64: 'AAAA', mimeType: 'image/png' }],
  };
  const first = await geminiStylist(ask, demoProvider);
  expect(first.research?.text).toContain('Old money');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  // zweites Mal: nur planen, die Recherche steht trotzdem im Plan
  await geminiStylist({ ...ask, research: first.research }, demoProvider);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(JSON.parse(fetchMock.mock.calls[2][1].body).contents)).toContain('Old money');
  // anderes Foto: neu recherchieren
  await geminiStylist({ ...ask, images: [{ base64: 'BBBB', mimeType: 'image/png' }], research: first.research }, demoProvider);
  expect(fetchMock).toHaveBeenCalledTimes(5);
  expect(fetchMock.mock.calls[3][0]).toContain('gemini-3.5-flash-lite');
});

it('„Günstiger“ im Chat: keine neue Stil-Suche, der Stil von eben gilt weiter', async () => {
  fetchMock.mockImplementation(async (url: string) =>
    String(url).includes('3.5-flash-lite') ? reply('Gorpcore: shell jacket.') : reply(JSON.stringify(plan)),
  );
  const ask = { locale: 'de' as const, request: { ...defaultRequest(), gender: 'men' as const } };
  const first = await geminiStylist({ ...ask, message: 'Gorpcore für Herbst' }, demoProvider);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const history = [{ role: 'user' as const, text: 'Gorpcore für Herbst' }];
  await geminiStylist({ ...ask, message: 'Günstiger', history, research: first.research }, demoProvider);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(fetchMock.mock.calls[2][1].body).toContain('shell jacket');
  // ohne Stil davor wird gar nicht gesucht (vorher hat die KI einen Stil erfunden)
  await geminiStylist({ ...ask, message: 'Günstiger' }, demoProvider);
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

it('Stil, den die Sammlung nicht kennt: ein Aufruf, und was ihn ausmacht, zählt auch bei der Auswahl der Teile (Davin 26.12.)', async () => {
  const style = 'STYLE: Weirdcore; oversized striped knit, patent boots, tulle; avoid: tailored blazers';
  fetchMock.mockImplementation(async () => reply(JSON.stringify({ style, outfits: plan.outfits })));
  const request = { ...defaultRequest(), gender: 'men' as const, styleText: 'Weirdcore, viel Spitze' };
  const res = await geminiStylist({ locale: 'de', request }, { ...demoProvider, defer: true });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(Object.keys(sent.generationConfig.responseJsonSchema.properties)).toEqual(['style', 'outfits']);
  expect(res.deferred?.plans[0].style).toMatchObject({
    typical: expect.arrayContaining(['lace', 'striped', 'oversized', 'patent']),
    avoid: ['tailored'],
  });
  // es waren keine Fotos dabei: nichts davon zählt als „auf Fotos gesehen“
  expect([res.seenLook, res.seenStyles, res.reading]).toEqual([undefined, undefined, undefined]);
});
