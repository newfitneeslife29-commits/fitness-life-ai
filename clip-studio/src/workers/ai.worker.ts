/// <reference lib="webworker" />
// Runs the open-source AI models (Transformers.js + ONNX Runtime) off the main
// thread. Models download once from the Hugging Face hub and stay cached.
import { pipeline, env, TextStreamer } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;

type Req = { id: number; task: string; model: string; input: unknown; options?: Record<string, unknown>; dtype?: string };

const pipes = new Map<string, Promise<any>>();
let gpu: boolean | null = null;

async function hasWebGPU() {
  if (gpu !== null) return gpu;
  try { gpu = !!(await (navigator as any).gpu?.requestAdapter()); } catch { gpu = false; }
  return gpu;
}

async function getPipe(task: string, model: string, id: number, dtype?: string) {
  const key = `${task}|${model}|${dtype ?? ''}`;
  if (!pipes.has(key)) {
    const p = (async () => {
      const device = (await hasWebGPU()) && task !== 'translation' ? 'webgpu' : 'wasm';
      const opts: any = {
        device,
        progress_callback: (e: any) => {
          if (e.status === 'progress') postMessage({ id, type: 'progress', file: e.file, loaded: e.loaded, total: e.total });
        },
      };
      if (dtype) opts.dtype = dtype;
      else if (task === 'text-generation') opts.dtype = device === 'webgpu' ? 'q4f16' : 'q4';
      else if (task === 'automatic-speech-recognition') opts.dtype = device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8';
      try {
        return await pipeline(task as any, model, opts);
      } catch (err) {
        if (device === 'webgpu') { opts.device = 'wasm'; if (!dtype) delete opts.dtype; return pipeline(task as any, model, opts); }
        throw err;
      }
    })();
    pipes.set(key, p);
    p.catch(() => pipes.delete(key));
  }
  return pipes.get(key)!;
}

self.onmessage = async (ev: MessageEvent<Req>) => {
  const { id, task, model, input, options, dtype } = ev.data;
  try {
    const pipe = await getPipe(task, model, id, dtype);
    postMessage({ id, type: 'status', status: 'running', device: gpu ? 'webgpu' : 'wasm' });
    let result: any;
    if (task === 'text-generation') {
      const streamer = new TextStreamer(pipe.tokenizer, {
        skip_prompt: true, skip_special_tokens: true,
        callback_function: (text: string) => postMessage({ id, type: 'token', text }),
      });
      const out = await pipe(input, { max_new_tokens: 512, do_sample: true, temperature: 0.8, top_p: 0.9, ...options, streamer });
      const gen = out[0].generated_text;
      result = Array.isArray(gen) ? gen[gen.length - 1].content : gen;
    } else if (task === 'background-removal' || task === 'depth-estimation') {
      const out = await pipe(input, options);
      const img = Array.isArray(out) ? out[0] : task === 'depth-estimation' ? out.depth : out;
      result = { width: img.width, height: img.height, channels: img.channels, data: img.data };
    } else {
      result = await pipe(input, options);
    }
    postMessage({ id, type: 'done', result });
  } catch (err: any) {
    postMessage({ id, type: 'error', error: String(err?.message ?? err) });
  }
};
