/**
 * Adaptateur Google Gemini (API generativelanguage, v1beta) : streamGenerateContent en SSE.
 */
import { enrichModel } from './catalog';
import { joinUrl, readSSE, request, requestJson, splitDataUrl } from './http';
import { filesAsText, imagesOf, shouldSend, systemText } from './messages';
import type { ChatAdapter, ChatResult, Message, ProviderConfig, ToolCall } from './types';

const headersOf = (p: ProviderConfig) => ({ 'x-goog-api-key': p.apiKey, ...p.extraHeaders });

/** Gemini n'accepte qu'un sous-ensemble de JSON Schema : on retire les champs non gérés. */
function cleanSchema(s: any): any {
  if (!s || typeof s !== 'object') return s;
  if (Array.isArray(s)) return s.map(cleanSchema);
  const out: any = {};
  for (const [k, v] of Object.entries(s)) {
    if (['$schema', 'additionalProperties', 'default', 'examples'].includes(k)) continue;
    out[k] = cleanSchema(v);
  }
  return out;
}

function toGemini(messages: Message[]) {
  const contents: any[] = [];
  const push = (role: string, parts: any[]) => {
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  };
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') {
      let response: any;
      try {
        response = JSON.parse(m.content);
      } catch {
        response = { result: m.content };
      }
      if (typeof response !== 'object' || Array.isArray(response)) response = { result: response };
      push('user', [{ functionResponse: { name: m.toolName, response } }]);
      continue;
    }
    const parts: any[] = [];
    for (const a of imagesOf(m)) {
      const { mime, data } = splitDataUrl(a.dataUrl!);
      parts.push({ inlineData: { mimeType: mime, data } });
    }
    for (const a of m.attachments || []) {
      if ((a.kind === 'pdf' || a.kind === 'audio') && a.dataUrl) {
        const { mime, data } = splitDataUrl(a.dataUrl);
        parts.push({ inlineData: { mimeType: mime, data } });
      }
    }
    const text = m.content + filesAsText(m.attachments, ['pdf', 'audio']);
    if (text) parts.push({ text });
    for (const t of m.toolCalls || []) {
      let args = {};
      try {
        args = JSON.parse(t.arguments || '{}');
      } catch {
        /* ignore */
      }
      parts.push({ functionCall: { name: t.name, args } });
    }
    if (parts.length) push(m.role === 'assistant' ? 'model' : 'user', parts);
  }
  return contents;
}

export const geminiAdapter: ChatAdapter = {
  type: 'gemini',

  async listModels(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/models?pageSize=200'), { headers: headersOf(p), label: 'Gemini models' });
    return (j.models || [])
      .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .filter((m: any) => !/embedding|aqa/i.test(m.name))
      .map((m: any) =>
        enrichModel(
          {
            id: m.name.replace(/^models\//, ''),
            name: m.displayName || m.name,
            providerId: p.id,
            contextLength: m.inputTokenLimit,
            capabilities: { vision: true, json: true, tools: true, audio: true, text: true, image: /image/.test(m.name), thinking: !!m.thinking },
          },
          { local: false },
        ),
      );
  },

  async test(p) {
    const models = await this.listModels(p);
    return `Clé valide — ${models.length} modèle(s) Gemini`;
  },

  async chat(req): Promise<ChatResult> {
    const { provider: p, model, params: g } = req;
    const generationConfig: any = {};
    if (shouldSend(g, 'temperature')) generationConfig.temperature = g.temperature;
    if (shouldSend(g, 'top_p')) generationConfig.topP = g.top_p;
    if (shouldSend(g, 'top_k') && g.top_k > 0) generationConfig.topK = g.top_k;
    if (shouldSend(g, 'max_tokens')) generationConfig.maxOutputTokens = g.max_tokens;
    if (shouldSend(g, 'stop') && g.stop.length) generationConfig.stopSequences = g.stop.slice(0, 5);
    if (shouldSend(g, 'seed') && g.seed !== null) generationConfig.seed = g.seed;
    if (shouldSend(g, 'presence_penalty') && g.presence_penalty !== 0) generationConfig.presencePenalty = g.presence_penalty;
    if (shouldSend(g, 'frequency_penalty') && g.frequency_penalty !== 0) generationConfig.frequencyPenalty = g.frequency_penalty;
    if (g.responseFormat === 'json') generationConfig.responseMimeType = 'application/json';
    if (model.capabilities.thinking) generationConfig.thinkingConfig = { includeThoughts: g.think };
    if (model.capabilities.image) generationConfig.responseModalities = ['TEXT', 'IMAGE'];

    const body: any = { contents: toGemini(req.messages), generationConfig };
    const sys = systemText(g, req.summary);
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    if (req.tools.length) {
      body.tools = [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: cleanSchema(t.parameters) })) }];
    }

    let content = '';
    let reasoning = '';
    const toolCalls: ToolCall[] = [];
    const images: string[] = [];
    let usage: ChatResult['usage'];
    const handle = (j: any) => {
      if (j.error) throw new Error(j.error.message);
      for (const part of j.candidates?.[0]?.content?.parts || []) {
        if (part.thought && part.text) {
          reasoning += part.text;
          req.onDelta({ reasoning: part.text });
        } else if (part.text) {
          content += part.text;
          req.onDelta({ content: part.text });
        }
        if (part.functionCall) toolCalls.push({ id: 'call_' + toolCalls.length, name: part.functionCall.name, arguments: JSON.stringify(part.functionCall.args || {}) });
        if (part.inlineData) images.push(`data:${part.inlineData.mimeType};base64,${part.inlineData.data}`);
      }
      const block = j.promptFeedback?.blockReason;
      if (block) throw new Error(`Requête bloquée par Gemini : ${block}`);
      if (j.usageMetadata) usage = { input: j.usageMetadata.promptTokenCount ?? 0, output: (j.usageMetadata.candidatesTokenCount ?? 0) + (j.usageMetadata.thoughtsTokenCount ?? 0) };
    };

    const base = joinUrl(p.baseUrl, `/models/${model.id}`);
    if (g.stream) {
      const res = await request(`${base}:streamGenerateContent?alt=sse`, { body, headers: headersOf(p), signal: req.signal, label: 'Gemini stream' });
      await readSSE(res, (d) => handle(JSON.parse(d)), req.signal);
    } else {
      handle(await requestJson(`${base}:generateContent`, { body, headers: headersOf(p), signal: req.signal, label: 'Gemini generate' }));
    }
    return { content, reasoning: reasoning || undefined, toolCalls: toolCalls.length ? toolCalls : undefined, usage, images: images.length ? images : undefined };
  },
};
