/**
 * Adaptateur OpenAI-compatible (/models, /chat/completions).
 * Sert à OpenAI, Groq, Mistral, xAI, DeepSeek, OpenRouter, Hugging Face, LM Studio, llama.cpp, vLLM…
 * Les différences entre fournisseurs sont décrites dans presets.ts.
 */
import { enrichModel } from './catalog';
import { joinUrl, readSSE, request, requestJson } from './http';
import { filesAsText, imagesOf, shouldSend, systemText } from './messages';
import { presetOf } from './presets';
import type { ChatAdapter, ChatResult, Message, ModelInfo, ParamKey, ProviderConfig, ToolCall } from './types';

const headersOf = (p: ProviderConfig) => {
  const h: Record<string, string> = { ...p.extraHeaders };
  if (p.apiKey) h.Authorization = `Bearer ${p.apiKey}`;
  if (p.baseUrl.includes('openrouter.ai')) {
    h['HTTP-Referer'] = h['HTTP-Referer'] || location.origin;
    h['X-Title'] = h['X-Title'] || 'DACS';
  }
  return h;
};

/** Le paramètre est-il accepté par ce fournisseur ? */
function accepts(p: ProviderConfig, key: ParamKey): boolean {
  const pr = presetOf(p.preset);
  if (pr?.unsupported?.includes(key)) return false;
  const std: ParamKey[] = ['temperature', 'top_p', 'max_tokens', 'frequency_penalty', 'presence_penalty', 'stop', 'seed'];
  return std.includes(key) || !!pr?.extraParams?.includes(key);
}

/** Modèles de raisonnement OpenAI qui refusent temperature/top_p/pénalités. */
const isReasoningOpenAI = (p: ProviderConfig, id: string) => p.preset === 'openai' && /^(o\d|gpt-5)/.test(id);

function toOpenAIMessages(messages: Message[], sys: string, vision: boolean) {
  const out: any[] = [];
  if (sys) out.push({ role: 'system', content: sys });
  for (const m of messages) {
    if (m.role === 'tool') {
      out.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
      continue;
    }
    const text = m.content + filesAsText(m.attachments);
    const imgs = imagesOf(m);
    let content: any = text;
    if (imgs.length && vision && m.role === 'user') {
      content = [{ type: 'text', text }, ...imgs.map((a) => ({ type: 'image_url', image_url: { url: a.dataUrl } }))];
    }
    const msg: any = { role: m.role, content };
    if (m.toolCalls?.length) {
      msg.tool_calls = m.toolCalls.map((t) => ({ id: t.id, type: 'function', function: { name: t.name, arguments: t.arguments || '{}' } }));
      if (!text) msg.content = null;
    }
    out.push(msg);
  }
  return out;
}

/** Interprète la liste de modèles (champs propres à OpenRouter, Groq, Mistral…). */
function parseModel(p: ProviderConfig, m: any): ModelInfo {
  const local = p.category === 'local';
  const info: Partial<ModelInfo> & { id: string; providerId: string } = { id: m.id, name: m.name || m.id, providerId: p.id };
  // OpenRouter
  if (m.context_length) info.contextLength = m.context_length;
  if (m.pricing && m.pricing.prompt !== undefined) {
    info.pricing = { input: Number(m.pricing.prompt) * 1e6, output: Number(m.pricing.completion) * 1e6 };
  }
  if (m.architecture) {
    const inMods: string[] = m.architecture.input_modalities || [];
    const outMods: string[] = m.architecture.output_modalities || [];
    info.capabilities = {
      text: true,
      vision: inMods.includes('image'),
      audio: inMods.includes('audio'),
      image: outMods.includes('image'),
      tools: (m.supported_parameters || []).includes('tools'),
      json: (m.supported_parameters || []).includes('response_format'),
      thinking: (m.supported_parameters || []).includes('reasoning'),
    };
  }
  // Groq
  if (m.context_window) info.contextLength = m.context_window;
  // Mistral
  if (m.max_context_length) info.contextLength = m.max_context_length;
  if (m.capabilities && typeof m.capabilities === 'object' && !Array.isArray(m.capabilities)) {
    info.capabilities = {
      text: m.capabilities.completion_chat !== false,
      vision: !!m.capabilities.vision,
      tools: !!m.capabilities.function_calling,
      json: true,
      image: false,
      audio: false,
    };
  }
  if (String(m.id).endsWith(':free')) info.free = true;
  return enrichModel(info, { local });
}

export const openaiCompatAdapter: ChatAdapter = {
  type: 'openai-compat',

  async listModels(p) {
    const pr = presetOf(p.preset);
    let list: any[] = [];
    try {
      const j = await requestJson(joinUrl(p.baseUrl, '/models'), { headers: headersOf(p), label: `${p.name} models` });
      list = j.data || j.models || (Array.isArray(j) ? j : []);
    } catch (e) {
      if (!pr?.defaultModels) throw e;
    }
    if (!list.length && pr?.defaultModels) list = pr.defaultModels.map((id) => ({ id }));
    let models = list.map((m) => parseModel(p, m));
    // Exclut les modèles non conversationnels évidents (embeddings, TTS, modération…)
    models = models.filter((m) => !/embed|tts|moderation|whisper|transcribe|audio-preview|realtime|search-preview/i.test(m.id));
    if (p.freeOnly) models = models.filter((m) => m.id.endsWith(':free') || m.free);
    return models.sort((a, b) => a.id.localeCompare(b.id));
  },

  async test(p) {
    const models = await this.listModels(p);
    return `Connexion réussie — ${models.length} modèle(s) disponible(s)`;
  },

  async chat(req): Promise<ChatResult> {
    const { provider: p, model, params: g } = req;
    const pr = presetOf(p.preset);
    const reasoning = isReasoningOpenAI(p, model.id);
    const body: any = {
      model: model.id,
      messages: toOpenAIMessages(req.messages, systemText(g, req.summary), model.capabilities.vision),
      stream: g.stream,
    };
    const send = (k: ParamKey) => shouldSend(g, k) && accepts(p, k);
    if (!reasoning) {
      if (send('temperature')) body.temperature = g.temperature;
      if (send('top_p')) body.top_p = g.top_p;
      if (send('frequency_penalty') && g.frequency_penalty !== 0) body.frequency_penalty = g.frequency_penalty;
      if (send('presence_penalty') && g.presence_penalty !== 0) body.presence_penalty = g.presence_penalty;
    }
    if (send('top_k')) body.top_k = g.top_k;
    if (send('repeat_penalty')) body[p.baseUrl.includes('openrouter') ? 'repetition_penalty' : 'repeat_penalty'] = g.repeat_penalty;
    if (send('max_tokens')) body[pr?.maxCompletionTokens ? 'max_completion_tokens' : 'max_tokens'] = g.max_tokens;
    if (send('stop') && g.stop.length) body.stop = g.stop.slice(0, 4);
    if (send('seed') && g.seed !== null) body[pr?.seedField || 'seed'] = g.seed;
    if (g.responseFormat === 'json') body.response_format = { type: 'json_object' };
    if (g.stream && pr?.streamUsage) body.stream_options = { include_usage: true };
    if (req.tools.length) {
      body.tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    }

    const url = joinUrl(p.baseUrl, '/chat/completions');
    let content = '';
    let reasoningText = '';
    let usage: ChatResult['usage'];
    const calls: Record<number, ToolCall> = {};
    const images: string[] = [];

    if (g.stream) {
      const res = await request(url, { body, headers: headersOf(p), signal: req.signal, label: `${p.name} chat` });
      await readSSE(
        res,
        (data) => {
          if (data === '[DONE]') return;
          let j: any;
          try {
            j = JSON.parse(data);
          } catch {
            return;
          }
          if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
          const d = j.choices?.[0]?.delta || {};
          if (d.content) {
            content += d.content;
            req.onDelta({ content: d.content });
          }
          const r = d.reasoning_content || d.reasoning;
          if (r) {
            reasoningText += r;
            req.onDelta({ reasoning: r });
          }
          for (const img of d.images || []) if (img.image_url?.url) images.push(img.image_url.url);
          for (const tc of d.tool_calls || []) {
            const i = tc.index ?? 0;
            calls[i] = calls[i] || { id: tc.id || 'call_' + i, name: '', arguments: '' };
            if (tc.id) calls[i].id = tc.id;
            if (tc.function?.name) calls[i].name += tc.function.name;
            if (tc.function?.arguments) calls[i].arguments += tc.function.arguments;
          }
          if (j.usage) usage = { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 };
        },
        req.signal,
      );
    } else {
      const j = await requestJson(url, { body, headers: headersOf(p), signal: req.signal, label: `${p.name} chat` });
      const msg = j.choices?.[0]?.message || {};
      content = msg.content || '';
      reasoningText = msg.reasoning_content || msg.reasoning || '';
      for (const img of msg.images || []) if (img.image_url?.url) images.push(img.image_url.url);
      (msg.tool_calls || []).forEach((tc: any, i: number) => (calls[i] = { id: tc.id, name: tc.function.name, arguments: tc.function.arguments }));
      if (j.usage) usage = { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 };
      if (content) req.onDelta({ content });
    }
    const toolCalls = Object.values(calls).filter((c) => c.name);
    return { content, reasoning: reasoningText || undefined, toolCalls: toolCalls.length ? toolCalls : undefined, usage, images: images.length ? images : undefined };
  },
};
