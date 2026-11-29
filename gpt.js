#!/usr/bin/env node
// ===============================================================
//  محادثة مع GPT من الطرفية
//    سؤال واحد:   npm run gpt -- "اكتب لي فكرة بث"
//    محادثة:      npm run gpt
//    النماذج:     npm run gpt -- --models
// ===============================================================
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { loadEnv, hasApiKey, chat, listModels, defaultModel } from './src/openai.js';

loadEnv();

const args = process.argv.slice(2);
const modelArg = args.find((a) => a.startsWith('--model='))?.split('=')[1];
const question = args.filter((a) => !a.startsWith('--')).join(' ').trim();

async function main() {
  if (!hasApiKey()) {
    console.error('❌ لم يُعثر على المفتاح. أنشئ ملف .env في مجلد المشروع وفيه السطر:\n   OPENAI_API_KEY=sk-...');
    process.exit(1);
  }

  if (args.includes('--models')) {
    console.log((await listModels()).join('\n'));
    return;
  }

  const model = modelArg || (await defaultModel());

  if (question) {
    console.log((await chat(question, { model })).text);
    return;
  }

  // وضع المحادثة: تُحفظ الرسائل السابقة ليتذكّر GPT السياق
  console.log(`🤖 متصل بـ ${model}. اكتب سؤالك (أو "خروج" للإنهاء، "جديد" لمحادثة جديدة)\n`);
  const rl = readline.createInterface({ input: stdin, output: stdout });
  const history = [];
  for (;;) {
    const line = (await rl.question('أنت: ')).trim();
    if (!line) continue;
    if (['خروج', 'exit', 'quit'].includes(line)) break;
    if (['جديد', 'new'].includes(line)) { history.length = 0; console.log('— محادثة جديدة —\n'); continue; }
    history.push({ role: 'user', content: line });
    try {
      const { text } = await chat(history, { model });
      history.push({ role: 'assistant', content: text });
      console.log(`\nGPT: ${text}\n`);
    } catch (err) {
      history.pop();
      console.error(`\n❌ ${err.message}\n`);
    }
  }
  rl.close();
}

main().catch((err) => {
  console.error(`❌ ${err.message}`);
  process.exit(1);
});
