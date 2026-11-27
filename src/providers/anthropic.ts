/**
 * Adaptateur Anthropic (API Messages). Appel direct depuis le navigateur grâce à l'en-tête
 * "anthropic-dangerous-direct-browser-access" (la clé reste dans votre navigateur).
 */
import { enrichModel } from './catalog';
import { joinUrl, readSSE, request, requestJson, splitDataUrl } from './http';
import { filesAsText, imagesOf, shouldSend, systemText } from './messages';
import type { ChatAdapter, ChatResult, Message, ProviderConfig, ToolCall } from './types';

const headersOf = (p: ProviderConfig) => ({
  'x-api-key': p.apiKey,
  'anthropic-version': '2023-06-01',
  'anthropic-dangerous-direct-browser-access': 'true',
  ...p.extraHeaders,
});

function toAnthropic(messages: Message[]) {
  const out: { role: 'user' | 'assistant'; content: any[] }[] = [];
  const push = (role: 'user' | 'assistant', blocks: any[]) => {
    const last = out[out.length - 1];
    // Anthropic exige l'alternance user/assistant : on fusionne les messages consécutifs du même rôle
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }]);
      continue;
    }
    if (m.role === 'system') continue;
    const blocks: any[] = [];
    for (const a of imagesOf(m)) {
      const { mime, data } = splitDataUrl(a.dataUrl!);
      blocks.push({ type: 'image', source: { type: 'base64', media_type: mime, data } });
    }
    // Les PDF sont envoyés nativement (Claude lit texte + mise en page)
    for (const a of m.attachments || []) {
      if (a.kind === 'pdf' && a.dataUrl) blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: splitDataUrl(a.dataUrl).data } });
    }
    const text = m.content + filesAsText(m.attachments, ['pdf']);
    if (text) blocks.push({ type: 'text', text });
    for (const t of m.toolCalls || []) {
      let input = {};
      try {
        input = JSON.parse(t.arguments || '{}');
      } catch {
        /* arguments invalides */
      }
      blocks.push({ type: 'tool_use', id: t.id, name: t.name, input });
    }
    if (blocks.length) push(m.role as 'user' | 'assistant', blocks);
  }
  return out;
}

export const anthropicAdapter: ChatAdapter = {
  type: 'anthropic',

  async listModels(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/models?limit=100'), { headers: headersOf(p), label: 'Anthropic models' });
    return (j.data || []).map((m: any) => enrichModel({ id: m.id, name: m.display_name || m.id, providerId: p.id }));
  },

  async test(p) {
    const models = await this.listModels(p);
    return `Clé valide — ${models.length} modèle(s) Claude`;
  },

  async chat(req): Promise<ChatResult> {
    const { provider: p, model, params: g } = req;
    const sys = systemText(g, req.summary);
    const thinking = g.think && model.capabilities.thinking && !req.tools.length;
    const body: any = {
      model: model.id,
      messages: toAnthropic(req.messages),
      max_tokens: shouldSend(g, 'max_tokens') ? g.max_tokens : 4096,
      stream: g.stream,
    };
    if (sys) body.system = sys;
    if (thinking) {
      // Le raisonnement étendu impose temperature = 1 et un budget < max_tokens
      body.max_tokens = Math.max(body.max_tokens, 2048);
      body.thinking = { type: 'enabled', budget_tokens: Math.min(Math.max(1024, Math.floor(body.max_tokens / 2)), 16000) };
    } else {
      if (shouldSend(g, 'temperature')) body.temperature = Math.min(g.temperature, 1);
      // Les modèles récents refusent temperature et top_p ensemble : top_p seulement s'il diffère de 1
      if (shouldSend(g, 'top_p') && g.top_p < 1 && !shouldSend(g, 'temperature')) body.top_p = g.top_p;
      if (shouldSend(g, 'top_k') && g.top_k > 0) body.top_k = g.top_k;
    }
    if (shouldSend(g, 'stop') && g.stop.length) body.stop_sequences = g.stop;
    if (req.tools.length) body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));

    const url = joinUrl(p.baseUrl, '/messages');
    let content = '';
    let reasoning = '';
    const usage = { input: 0, output: 0 };
    const tools: Record<number, ToolCall> = {};

    if (g.stream) {
      const res = await request(url, { body, headers: headersOf(p), signal: req.signal, label: 'Anthropic messages' });
      await readSSE(
        res,
        (data) => {
          let j: any;
          try {
            j = JSON.parse(data);
          } catch {
            return;
          }
          switch (j.type) {
            case 'message_start':
              usage.input = j.message?.usage?.input_tokens ?? 0;
              break;
            case 'content_block_start':
              if (j.content_block?.type === 'tool_use') tools[j.index] = { id: j.content_block.id, name: j.content_block.name, arguments: '' };
              break;
            case 'content_block_delta':
              if (j.delta.type === 'text_delta') {
                content += j.delta.text;
                req.onDelta({ content: j.delta.text });
              } else if (j.delta.type === 'thinking_delta') {
                reasoning += j.delta.thinking;
                req.onDelta({ reasoning: j.delta.thinking });
              } else if (j.delta.type === 'input_json_delta' && tools[j.index]) {
                tools[j.index].arguments += j.delta.partial_json;
              }
              break;
            case 'message_delta':
              usage.output = j.usage?.output_tokens ?? usage.output;
              break;
            case 'error':
              throw new Error(j.error?.message || 'Erreur Anthropic');
          }
        },
        req.signal,
      );
    } else {
      const j = await requestJson(url, { body, headers: headersOf(p), signal: req.signal, label: 'Anthropic messages' });
      (j.content || []).forEach((b: any, i: number) => {
        if (b.type === 'text') content += b.text;
        if (b.type === 'thinking') reasoning += b.thinking;
        if (b.type === 'tool_use') tools[i] = { id: b.id, name: b.name, arguments: JSON.stringify(b.input) };
      });
      usage.input = j.usage?.input_tokens ?? 0;
      usage.output = j.usage?.output_tokens ?? 0;
      if (content) req.onDelta({ content });
    }
    const toolCalls = Object.values(tools);
    return { content, reasoning: reasoning || undefined, toolCalls: toolCalls.length ? toolCalls : undefined, usage };
  },
};
