import { smallTalk } from '@/services/smallTalk';

test.each([
  ['Danke!', 'thanks'],
  ['vielen lieben Dank 🙏🏽', 'thanks'],
  ['ok, danke dir', 'thanks'],
  ['Thank you so much', 'thanks'],
  ['Ok', 'ok'],
  ['super 👍', 'ok'],
  ['Hallo', 'hello'],
])('%s ist kein Outfit-Wunsch', (text, kind) => expect(smallTalk(text)).toBe(kind));

test.each([
  'ja',
  'cool',
  'schön',
  'sehr',
  'top',
  '',
  '?',
  'Danke, aber günstiger',
  'ok und mit Mantel',
  'hi, ich brauche was fürs Büro',
  'Super elegant',
])('„%s“ geht wie immer an die KI', (text) => expect(smallTalk(text)).toBeNull());
