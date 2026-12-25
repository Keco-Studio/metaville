import { fakeDeepSeek } from '../../minds/test/fake';

// The real server, thinking with a stand-in for DeepSeek on this machine.
const fake = await fakeDeepSeek();
fake.reply({ text: JSON.stringify({ thought: `<b>Grain</b> is dear today. ${'I must find a better price before the evening comes. '.repeat(4)}`, actions: [{ type: 'wait', ticks: 3000 }] }) });
Object.assign(process.env, { DEEPSEEK_API_KEY: 'not-a-real-key', METAVILLE_DEEPSEEK_URL: fake.url, METAVILLE_KEY_FILES: 'off' });
await import('../../server/src/run');
