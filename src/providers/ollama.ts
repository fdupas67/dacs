/**
 * Adaptateur Ollama (API native : /api/tags, /api/show, /api/chat).
 * Documentation : https://github.com/ollama/ollama/blob/main/docs/api.md
 */
import { enrichModel } from './catalog';
import { joinUrl, readNDJSON, request, requestJson, splitDataUrl } from './http';
import { filesAsText, imagesOf, shouldSend, systemText } from './messages';
import type { ChatAdapter, ChatResult, Message, ModelInfo, ProviderConfig, ToolCall } from './types';

const headersOf = (p: ProviderConfig) => ({
  ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}),
  ...p.extraHeaders,
});

/** Interroge /api/show pour connaître contexte et capacités (anciennes versions d'Ollama). */
async function showModel(p: ProviderConfig, name: string) {
  try {
    const j = await requestJson(joinUrl(p.baseUrl, '/api/show'), { body: { model: name }, headers: headersOf(p), label: 'Ollama show' });
    const info = j.model_info || {};
    const ctxKey = Object.keys(info).find((k) => k.endsWith('.context_length'));
    return { ctx: ctxKey ? Number(info[ctxKey]) : undefined, caps: j.capabilities as string[] | undefined };
  } catch {
    return {};
  }
}

function toOllamaMessages(messages: Message[], sys: string) {
  const out: any[] = [];
  if (sys) out.push({ role: 'system', content: sys });
  for (const m of messages) {
    if (m.role === 'tool') {
      out.push({ role: 'tool', content: m.content, tool_name: m.toolName });
      continue;
    }
    const msg: any = { role: m.role, content: m.content + filesAsText(m.attachments) };
    const imgs = imagesOf(m);
    if (imgs.length) msg.images = imgs.map((a) => splitDataUrl(a.dataUrl!).data);
    if (m.toolCalls?.length) {
      msg.tool_calls = m.toolCalls.map((t) => ({ function: { name: t.name, arguments: safeParse(t.arguments) } }));
    }
    out.push(msg);
  }
  return out;
}

const safeParse = (s: string) => {
  try {
    return JSON.parse(s || '{}');
  } catch {
    return {};
  }
};

export const ollamaAdapter: ChatAdapter = {
  type: 'ollama',

  async listModels(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/api/tags'), { headers: headersOf(p), label: 'Ollama tags' });
    const list: any[] = j.models || [];
    const models: ModelInfo[] = [];
    for (const m of list) {
      let caps: string[] | undefined = m.capabilities;
      let ctx: number | undefined = m.details?.context_length;
      // Les versions récentes renvoient capacités et contexte directement ; sinon on interroge /api/show
      if (!caps || !ctx) {
        const s = await showModel(p, m.name);
        caps = caps || s.caps;
        ctx = ctx || s.ctx;
      }
      const d = m.details || {};
      models.push(
        enrichModel(
          {
            id: m.name,
            name: m.name,
            providerId: p.id,
            contextLength: ctx,
            details: [d.parameter_size, d.quantization_level, m.size ? (m.size / 1e9).toFixed(1) + ' Go' : ''].filter(Boolean).join(' · '),
            capabilities: caps
              ? {
                  text: caps.includes('completion'),
                  vision: caps.includes('vision'),
                  tools: caps.includes('tools'),
                  thinking: caps.includes('thinking'),
                  json: true,
                  image: false,
                  audio: caps.includes('audio'),
                }
              : { json: true },
          },
          { local: true },
        ),
      );
    }
    return models;
  },

  async test(p) {
    const v = await requestJson(joinUrl(p.baseUrl, '/api/version'), { headers: headersOf(p), label: 'Ollama version' });
    const t = await requestJson(joinUrl(p.baseUrl, '/api/tags'), { headers: headersOf(p), label: 'Ollama tags' });
    return `Ollama ${v.version} — ${t.models?.length ?? 0} modèle(s) installé(s)`;
  },

  async chat(req): Promise<ChatResult> {
    const { provider: p, model, params: g } = req;
    const options: Record<string, unknown> = {};
    if (shouldSend(g, 'temperature')) options.temperature = g.temperature;
    if (shouldSend(g, 'top_p')) options.top_p = g.top_p;
    if (shouldSend(g, 'top_k')) options.top_k = g.top_k;
    if (shouldSend(g, 'max_tokens')) options.num_predict = g.max_tokens;
    if (shouldSend(g, 'frequency_penalty')) options.frequency_penalty = g.frequency_penalty;
    if (shouldSend(g, 'presence_penalty')) options.presence_penalty = g.presence_penalty;
    if (shouldSend(g, 'repeat_penalty')) options.repeat_penalty = g.repeat_penalty;
    if (shouldSend(g, 'stop') && g.stop.length) options.stop = g.stop;
    if (shouldSend(g, 'seed') && g.seed !== null) options.seed = g.seed;
    if (shouldSend(g, 'num_ctx')) options.num_ctx = g.num_ctx;

    const body: any = {
      model: model.id,
      messages: toOllamaMessages(req.messages, systemText(g, req.summary)),
      stream: g.stream,
      options,
    };
    if (g.responseFormat === 'json') body.format = 'json';
    if (model.capabilities.thinking) body.think = g.think;
    if (req.tools.length) {
      body.tools = req.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    }

    const url = joinUrl(p.baseUrl, '/api/chat');
    let content = '';
    let reasoning = '';
    const toolCalls: ToolCall[] = [];
    let usage: ChatResult['usage'];
    const handle = (j: any) => {
      if (j.error) throw new Error(j.error);
      const msg = j.message || {};
      if (msg.content) {
        content += msg.content;
        req.onDelta({ content: msg.content });
      }
      if (msg.thinking) {
        reasoning += msg.thinking;
        req.onDelta({ reasoning: msg.thinking });
      }
      if (msg.tool_calls) {
        for (const tc of msg.tool_calls) {
          toolCalls.push({ id: 'call_' + Math.random().toString(36).slice(2, 10), name: tc.function.name, arguments: JSON.stringify(tc.function.arguments ?? {}) });
        }
      }
      if (j.done) {
        usage = { input: j.prompt_eval_count ?? 0, output: j.eval_count ?? 0 };
        // Limite atteinte pendant la réflexion : on l'explique plutôt que d'afficher une réponse vide
        if (j.done_reason === 'length' && !content && !toolCalls.length) {
          const note = '_(Réponse interrompue : la limite « Tokens max » a été atteinte pendant le raisonnement. Augmentez-la dans les paramètres ou désactivez le raisonnement visible.)_';
          content = note;
          req.onDelta({ content: note });
        }
      }
    };

    if (g.stream) {
      const res = await request(url, { body, headers: headersOf(p), signal: req.signal, label: 'Ollama chat' });
      await readNDJSON(res, handle, req.signal);
    } else {
      const j = await requestJson(url, { body, headers: headersOf(p), signal: req.signal, label: 'Ollama chat' });
      handle(j);
    }
    return { content, reasoning: reasoning || undefined, toolCalls: toolCalls.length ? toolCalls : undefined, usage };
  },
};
