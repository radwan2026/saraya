// ===============================================================
//  اتصال مباشر مع OpenAI (GPT) — وحدة عامة قابلة لإعادة الاستخدام
//  تقرأ المفتاح من ملف .env (OPENAI_API_KEY) ولا تحفظه في أي مكان آخر.
// ===============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.openai.com/v1';

/** تحميل ملف .env من مجلد المشروع (إن وُجد) دون أي مكتبات إضافية. */
export function loadEnv(file = path.join(ROOT, '.env')) {
  if (!fs.existsSync(file)) return false;
  // إزالة BOM التي يضيفها Notepad أحياناً
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const [, key, raw] = m;
    const value = raw.replace(/^(['"])(.*)\1$/, '$2').trim();
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return true;
}

export function getApiKey() {
  return (process.env.OPENAI_API_KEY || '').trim();
}

export function hasApiKey() {
  return getApiKey().startsWith('sk-');
}

/** رسالة خطأ عربية واضحة حسب رمز الاستجابة. */
function explainError(status, body) {
  const detail = body?.error?.message || '';
  if (status === 401) return 'المفتاح غير صحيح أو تم حذفه. أنشئ مفتاحاً جديداً وضعه في ملف .env';
  if (status === 429 && /quota|billing|credit/i.test(detail)) return 'لا يوجد رصيد كافٍ في حساب OpenAI. أضف رصيداً من صفحة Billing.';
  if (status === 429) return 'طلبات كثيرة في وقت قصير. انتظر قليلاً ثم حاول مجدداً.';
  if (status === 404) return `النموذج غير متاح لحسابك. اختر نموذجاً آخر. (${detail})`;
  return `خطأ من OpenAI (${status}): ${detail || 'غير معروف'}`;
}

async function request(endpoint, { method = 'GET', body } = {}) {
  const key = getApiKey();
  if (!key) throw new Error('لم يُعثر على المفتاح. أنشئ ملف .env في مجلد المشروع وفيه: OPENAI_API_KEY=sk-...');
  const res = await fetch(`${API}${endpoint}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(explainError(res.status, data));
  return data;
}

/** قائمة نماذج GPT المتاحة لحسابك. */
export async function listModels() {
  const data = await request('/models');
  return (data.data || [])
    .map((m) => m.id)
    .filter((id) => /^(gpt|o\d|chatgpt)/i.test(id) && !/(audio|realtime|transcribe|tts|image|embedding|search)/i.test(id))
    .sort()
    .reverse();
}

/** يختار نموذجاً افتراضياً: من .env إن وُجد، وإلا أنسب نموذج متاح. */
export async function defaultModel() {
  if (process.env.OPENAI_MODEL) return process.env.OPENAI_MODEL;
  const models = await listModels();
  return models.find((id) => /sol/i.test(id)) || models.find((id) => !/mini|nano|luna/i.test(id)) || models[0];
}

/** استخراج النص من استجابة Responses API. */
export function extractText(response) {
  if (typeof response?.output_text === 'string') return response.output_text;
  return (response?.output || [])
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content || [])
    .filter((c) => c.type === 'output_text')
    .map((c) => c.text)
    .join('');
}

/**
 * إرسال محادثة إلى GPT والحصول على الرد.
 * @param {Array<{role:'user'|'assistant', content:string}>|string} messages
 * @param {{model?:string, instructions?:string}} [opts]
 */
export async function chat(messages, { model, instructions } = {}) {
  const input = typeof messages === 'string' ? [{ role: 'user', content: messages }] : messages;
  const data = await request('/responses', {
    method: 'POST',
    body: {
      model: model || (await defaultModel()),
      instructions: instructions || process.env.OPENAI_INSTRUCTIONS || undefined,
      input,
    },
  });
  return { text: extractText(data), model: data.model };
}

/** استخدام سريع: const reply = await ask('سؤالك'); */
export async function ask(question, opts) {
  return (await chat(question, opts)).text;
}
