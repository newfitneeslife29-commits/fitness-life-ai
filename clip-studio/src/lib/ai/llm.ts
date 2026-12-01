import { MODELS, runAi, type AiProgress } from './worker';

// Text AI providers, all free:
//  - browser: Qwen2.5 Instruct (Apache-2.0) running on the device via Transformers.js.
//  - ollama: any open model on the user's own computer (https://ollama.com).
//  - templates: instant offline generator, no download.
export type LlmProvider = 'browser' | 'ollama' | 'templates';
export interface LlmSettings { provider: LlmProvider; ollamaUrl: string; ollamaModel: string; big: boolean }

const KEY = 'cs-llm';
export function getLlmSettings(): LlmSettings {
  const def: LlmSettings = { provider: 'templates', ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.2', big: false };
  try { return { ...def, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return def; }
}
export function setLlmSettings(s: LlmSettings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }

export interface ChatMsg { role: 'system' | 'user' | 'assistant'; content: string }

export async function chat(messages: ChatMsg[], opts: { maxTokens?: number; onToken?: (t: string) => void; onProgress?: (p: AiProgress) => void; settings?: LlmSettings } = {}): Promise<string> {
  const s = opts.settings ?? getLlmSettings();
  if (s.provider === 'ollama') {
    const res = await fetch(`${s.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: s.ollamaModel, messages, stream: true, options: { num_predict: opts.maxTokens ?? 800, temperature: 0.8 } }),
    });
    if (!res.ok || !res.body) throw new Error(`Ollama respondió ${res.status}. ¿Está abierto y con OLLAMA_ORIGINS="*"?`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let out = '', buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() ?? '';
      for (const l of lines) {
        if (!l.trim()) continue;
        const piece = JSON.parse(l).message?.content ?? '';
        out += piece; opts.onToken?.(piece);
      }
    }
    return out;
  }
  return runAi<string>('text-generation', s.big ? MODELS.llmBig : MODELS.llm, messages, { max_new_tokens: opts.maxTokens ?? 700 }, { onProgress: opts.onProgress, onToken: opts.onToken });
}

/** Extracts the first JSON value from a model answer (small models add chatter). */
export function parseJsonLoose<T>(text: string): T | null {
  const clean = text.replace(/```(?:json)?/g, '');
  for (const [open, close] of [['[', ']'], ['{', '}']] as const) {
    const a = clean.indexOf(open), b = clean.lastIndexOf(close);
    if (a >= 0 && b > a) {
      const chunk = clean.slice(a, b + 1);
      try { return JSON.parse(chunk) as T; } catch {
        try { return JSON.parse(chunk.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')) as T; } catch { /* try next */ }
      }
    }
  }
  return null;
}
