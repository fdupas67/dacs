/**
 * Moteur de conversation : construit le contexte (mémoire, résumé automatique), appelle l'adaptateur,
 * diffuse la réponse, exécute les outils, calcule tokens et coûts, gère les erreurs.
 */
import { prepareImageParams } from '../providers/images/sizes';
import { chatAdapterOf, imageAdapterOf } from '../providers/registry';
import type { Attachment, ChatResult, Conversation, GenParams, Message, ModelInfo, ProviderConfig, ToolDef } from '../providers/types';
import { log } from '../lib/logs';
import { costOf, estimateTokens, messageTokens } from '../lib/tokens';
import { cancelScheduledPreload, isCloudModel, isModelLoaded, isPreloading } from '../lib/ollamaLoad';
import { applySkill, prefixFirstUser, skillOf, skillPromptText, supportsSystemPrompt } from '../lib/skills';
import { clampMaxTokens } from '../lib/tokenLimits';
import { BUILTIN_TOOLS, runTool } from '../lib/tools';
import { systemText } from '../providers/messages';
import { uid } from '../lib/util';
import { describeError, effectiveModelRef, resolveModel, useStore } from './store';

const st = () => useStore.getState();

/** Outils actifs pour des paramètres donnés. */
export function activeTools(params: GenParams, model?: ModelInfo): ToolDef[] {
  if (!params.toolsEnabled || !model?.capabilities.tools) return [];
  const all = [...BUILTIN_TOOLS, ...st().settings.customTools];
  return all.filter((t) => params.enabledTools.includes(t.id));
}

/** Messages réellement envoyés (mémoire limitée + messages après le résumé). */
export function contextMessages(c: Conversation): Message[] {
  let msgs = c.messages.filter((m) => !m.pending && !(m.role === 'assistant' && m.error && !m.content));
  if (c.summary && c.summaryUpTo) {
    const i = msgs.findIndex((m) => m.id === c.summaryUpTo);
    if (i >= 0) msgs = msgs.slice(i + 1);
  }
  const n = c.params.memoryMessages;
  if (n > 0 && msgs.length > n) {
    msgs = msgs.slice(-n);
    while (msgs.length && msgs[0].role === 'tool') msgs = msgs.slice(1); // ne pas commencer par un résultat d'outil orphelin
  }
  return msgs;
}

/** Estimation des tokens d'entrée de la prochaine requête. */
export function estimateContext(c: Conversation | null, draft: string, atts: Attachment[], params: GenParams): number {
  const skill = skillOf(st().settings.skills, c);
  const base = estimateTokens(params.systemPrompt) + estimateTokens(skill ? skillPromptText(skill) : '') + estimateTokens(c?.summary || '');
  const hist = c ? contextMessages(c).reduce((s, m) => s + messageTokens(m), 0) : 0;
  return base + hist + messageTokens({ id: '', role: 'user', content: draft, createdAt: 0, attachments: atts });
}

interface CallOpts {
  provider: ProviderConfig;
  model: ModelInfo;
  messages: Message[];
  params: GenParams;
  tools: ToolDef[];
  summary?: string;
  signal: AbortSignal;
  onDelta: (d: { content?: string; reasoning?: string }) => void;
}

/** Appel unique d'un modèle (utilisé par le chat et la comparaison). */
export async function callModel(o: CallOpts): Promise<ChatResult> {
  const adapter = chatAdapterOf(o.provider);
  if (!adapter) throw new Error(`Adaptateur inconnu : ${o.provider.adapter}`);
  // « Tokens max » toujours dans le plafond du fournisseur / modèle (jamais de valeur invalide envoyée)
  const params = clampMaxTokens(o.params, o.provider, o.model);
  return adapter.chat({ provider: o.provider, model: o.model, messages: o.messages, params, tools: o.tools, summary: o.summary, signal: o.signal, onDelta: o.onDelta });
}

/** Résume les anciens messages quand le contexte dépasse le seuil choisi. */
async function maybeSummarize(convId: string, provider: ProviderConfig, model: ModelInfo, signal: AbortSignal) {
  const c = st().conversations[convId];
  if (!c?.params.autoSummarize) return;
  const msgs = contextMessages(c);
  const limit = Math.min(model.contextLength || c.params.num_ctx, provider.adapter === 'ollama' ? c.params.num_ctx : Infinity);
  const used = msgs.reduce((s, m) => s + messageTokens(m), 0) + estimateTokens(c.summary || '');
  if (used < (limit * c.params.summarizeThreshold) / 100 || msgs.length < 6) return;
  // On résume la première moitié (en gardant les derniers échanges intacts)
  let cut = Math.floor(msgs.length / 2);
  while (cut < msgs.length && msgs[cut].role === 'tool') cut++;
  const older = msgs.slice(0, cut);
  const text = older.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n');
  log('info', `Résumé automatique : ${older.length} messages (${used} tokens ≈ / limite ${limit})`);
  const res = await callModel({
    provider,
    model,
    params: { ...c.params, stream: false, systemPrompt: '', responseFormat: 'text', max_tokens: 800, temperature: 0.2 },
    messages: [{ id: 's', role: 'user', createdAt: Date.now(), content: `Résume de façon dense et factuelle cette conversation (décisions, faits, préférences, code important) pour servir de mémoire :\n\n${c.summary ? `Résumé précédent : ${c.summary}\n\n` : ''}${text}` }],
    tools: [],
    signal,
    onDelta: () => {},
  });
  st().updateConversation(convId, (cv) => {
    cv.summary = res.content.trim();
    cv.summaryUpTo = older[older.length - 1].id;
  });
  st().toast('Contexte long résumé automatiquement', 'info');
}

/** Lance la génération de la réponse de l'assistant pour une conversation. */
export async function runAssistant(convId: string, modelRef?: string) {
  const s = st();
  const conv = s.conversations[convId];
  if (!conv || s.streaming[convId]) return;
  const ref = modelRef || effectiveModelRef(s.settings, conv);
  const { provider, model } = resolveModel(s.settings, ref);

  const ctrl = new AbortController();
  useStore.setState((x) => ({ streaming: { ...x.streaming, [convId]: ctrl } }));
  const maxIter = s.settings.advanced.maxToolIterations;

  try {
    if (!provider || !model) throw Object.assign(new Error('Aucun modèle sélectionné ou fournisseur supprimé. Choisissez un modèle en haut de la conversation.'), { kind: 'notfound' });
    if (!provider.enabled) throw Object.assign(new Error(`Le fournisseur « ${provider.name} » est désactivé (Réglages → Fournisseurs).`), { kind: 'unknown' });
    if (provider.kind === 'chat' && !provider.apiKey && ['anthropic', 'gemini'].includes(provider.adapter)) {
      throw Object.assign(new Error('Clé API manquante'), { kind: 'auth' });
    }

    await maybeSummarize(convId, provider, model, ctrl.signal).catch((e) => log('error', 'Résumé automatique impossible', String(e?.message || e)));

    for (let iter = 0; iter <= maxIter; iter++) {
      const c = st().conversations[convId];
      // Skill actif : ses instructions deviennent le prompt système de cet appel (relu à chaque
      // message, donc un changement de skill s'applique aux messages suivants)
      const skill = skillOf(st().settings.skills, c);
      let params = applySkill(c.params, skill);
      const tools = iter < maxIter ? activeTools(params, model) : [];
      let msgs = contextMessages(c);
      let summary = c.summary;
      if (params.systemPrompt && !supportsSystemPrompt(provider, model)) {
        // Fournisseur sans prompt système : instructions (et résumé) placés en tête du premier message
        msgs = prefixFirstUser(msgs, systemText(params, summary));
        params = { ...params, systemPrompt: '', responseFormat: 'text' };
        summary = undefined;
      }
      const msgId = uid();
      const started = performance.now();
      // Modèle Ollama local pas encore chargé en mémoire : indicateur de chargement dédié jusqu'au premier token
      let loadingModel = false;
      if (provider.adapter === 'ollama' && !isCloudModel(model.id)) {
        cancelScheduledPreload();
        if (isPreloading(provider, model.id)) loadingModel = true;
        else loadingModel = (await Promise.race([isModelLoaded(provider, model.id, ctrl.signal), new Promise<null>((r) => setTimeout(() => r(null), 1500))])) === false;
      }
      st().updateConversation(convId, (cv) => cv.messages.push({ id: msgId, role: 'assistant', content: '', createdAt: Date.now(), model: ref, pending: true, skillName: skill?.name, loadingModel: loadingModel || undefined }));

      // Regroupement des fragments (rafraîchissement ~20 fois/s pour rester fluide)
      let bufC = '';
      let bufR = '';
      let timer: ReturnType<typeof setTimeout> | null = null;
      const flush = () => {
        timer = null;
        if (!bufC && !bufR) return;
        const dc = bufC;
        const dr = bufR;
        bufC = bufR = '';
        st().updateConversation(convId, (cv) => {
          const i = cv.messages.findIndex((m) => m.id === msgId);
          // Premier token reçu : le modèle est chargé, l'indicateur de chargement laisse place au streaming
          if (i >= 0) cv.messages[i] = { ...cv.messages[i], content: cv.messages[i].content + dc, reasoning: dr ? (cv.messages[i].reasoning || '') + dr : cv.messages[i].reasoning, loadingModel: undefined };
        });
      };

      let result: ChatResult;
      try {
        result = await callModel({
          provider,
          model,
          messages: msgs,
          params,
          tools,
          summary,
          signal: ctrl.signal,
          onDelta: (d) => {
            bufC += d.content || '';
            bufR += d.reasoning || '';
            if (!timer) timer = setTimeout(flush, 50);
          },
        });
      } catch (e: any) {
        if (timer) clearTimeout(timer);
        flush();
        const aborted = e?.kind === 'aborted' || ctrl.signal.aborted;
        st().updateConversation(convId, (cv) => {
          const i = cv.messages.findIndex((m) => m.id === msgId);
          if (i < 0) return;
          const m = cv.messages[i];
          const out = estimateTokens(m.content);
          cv.messages[i] = {
            ...m,
            pending: false,
            loadingModel: undefined,
            durationMs: performance.now() - started,
            error: aborted ? (m.content ? undefined : 'Génération arrêtée.') : describeError(e, provider),
            errorKind: aborted ? 'aborted' : e?.kind || 'unknown',
            usage: m.content ? { input: msgs.reduce((x, y) => x + messageTokens(y), 0), output: out, estimated: true } : undefined,
          };
        });
        if (!aborted) log('error', `Chat — ${provider.name} / ${model.id}`, e?.detail || e?.message);
        return;
      }
      if (timer) clearTimeout(timer);
      flush();

      // Tokens : valeurs réelles de l'API si disponibles, sinon estimation
      const estimated = !result.usage || (!result.usage.input && !result.usage.output);
      const usage = estimated
        ? { input: msgs.reduce((x, y) => x + messageTokens(y), 0) + estimateTokens(params.systemPrompt), output: estimateTokens(result.content + (result.reasoning || '')), estimated: true }
        : { ...result.usage!, estimated: false };
      st().updateConversation(convId, (cv) => {
        const i = cv.messages.findIndex((m) => m.id === msgId);
        if (i < 0) return;
        cv.messages[i] = {
          ...cv.messages[i],
          content: result.content,
          reasoning: result.reasoning,
          toolCalls: result.toolCalls,
          images: result.images,
          pending: false,
          loadingModel: undefined,
          usage,
          cost: costOf(model, usage.input, usage.output),
          durationMs: performance.now() - started,
        };
        cv.updatedAt = Date.now();
      });

      if (!result.toolCalls?.length) break;
      // Exécution des outils puis nouvel appel du modèle avec les résultats
      const defs = [...BUILTIN_TOOLS, ...st().settings.customTools];
      for (const call of result.toolCalls) {
        const out = runTool(call, defs);
        log('info', `Outil ${call.name}(${call.arguments})`, out);
        st().updateConversation(convId, (cv) => cv.messages.push({ id: uid(), role: 'tool', toolCallId: call.id, toolName: call.name, content: out, createdAt: Date.now() }));
      }
    }
  } catch (e: any) {
    st().updateConversation(convId, (cv) => cv.messages.push({ id: uid(), role: 'assistant', content: '', createdAt: Date.now(), model: ref, error: describeError(e, provider), errorKind: e?.kind || 'unknown' }));
  } finally {
    useStore.setState((x) => {
      const { [convId]: _, ...rest } = x.streaming;
      return { streaming: rest };
    });
  }
  autoTitle(convId).catch(() => {});
}

/** Envoie un message utilisateur. */
export async function sendMessage(convId: string, text: string, attachments: Attachment[] = []) {
  st().updateConversation(convId, (c) => {
    c.messages.push({ id: uid(), role: 'user', content: text, createdAt: Date.now(), attachments: attachments.length ? attachments : undefined });
    c.updatedAt = Date.now();
  });
  await runAssistant(convId);
}

/** Régénère une réponse (option : avec un autre modèle). */
export async function regenerate(convId: string, msgId: string, modelRef?: string) {
  const c = st().conversations[convId];
  if (!c) return;
  const i = c.messages.findIndex((m) => m.id === msgId);
  // Remonte jusqu'au dernier message utilisateur avant cette réponse (la chaîne d'outils est rejouée)
  let u = i;
  while (u >= 0 && c.messages[u].role !== 'user') u--;
  st().updateConversation(convId, (cv) => {
    cv.messages = cv.messages.slice(0, u + 1);
    if (modelRef) cv.model = modelRef;
  });
  await runAssistant(convId);
}

/** Modifie un message utilisateur puis relance la génération. */
export async function editAndResend(convId: string, msgId: string, text: string) {
  st().updateConversation(convId, (cv) => {
    const i = cv.messages.findIndex((m) => m.id === msgId);
    if (i < 0) return;
    cv.messages[i] = { ...cv.messages[i], content: text };
    cv.messages = cv.messages.slice(0, i + 1);
  });
  await runAssistant(convId);
}

/** Crée une branche (copie de la conversation jusqu'à ce message). */
export function forkConversation(convId: string, msgId: string) {
  const c = st().conversations[convId];
  if (!c) return;
  const i = c.messages.findIndex((m) => m.id === msgId);
  const id = st().newConversation({
    title: `${c.title} (branche)`,
    model: c.model,
    params: structuredClone(c.params),
    folder: c.folder,
    tags: [...c.tags],
    personaId: c.personaId,
    skillId: c.skillId,
    skillName: c.skillName,
    messages: structuredClone(c.messages.slice(0, i + 1)).map((m) => ({ ...m, pending: false })),
  });
  st().toast('Branche créée', 'success');
  return id;
}

export function deleteMessage(convId: string, msgId: string) {
  st().updateConversation(convId, (cv) => {
    cv.messages = cv.messages.filter((m) => m.id !== msgId);
  });
}

export function stopGeneration(convId: string) {
  st().streaming[convId]?.abort();
}

/** Titre automatique (premier message ou généré par le modèle). */
async function autoTitle(convId: string) {
  const s = st();
  const c = s.conversations[convId];
  if (!c || c.title !== 'Nouvelle conversation' || s.settings.behavior.autoTitle === 'off') return;
  const first = c.messages.find((m) => m.role === 'user');
  if (!first) return;
  let title = first.content.replace(/\s+/g, ' ').trim().slice(0, 60) || first.attachments?.[0]?.name || 'Conversation';
  if (s.settings.behavior.autoTitle === 'ai') {
    const { provider, model } = resolveModel(s.settings, effectiveModelRef(s.settings, c));
    if (provider && model) {
      try {
        const r = await callModel({
          provider,
          model,
          params: { ...c.params, stream: false, systemPrompt: '', max_tokens: 30, temperature: 0.3, responseFormat: 'text', think: false },
          messages: [{ id: 't', role: 'user', createdAt: 0, content: `Donne un titre très court (max 6 mots, sans guillemets ni ponctuation finale) pour une conversation qui commence par :\n\n${first.content.slice(0, 1000)}` }],
          tools: [],
          signal: new AbortController().signal,
          onDelta: () => {},
        });
        const t = r.content.replace(/^["'«\s]+|["'»\s.]+$/g, '').split('\n')[0].slice(0, 70);
        if (t) title = t;
      } catch {
        /* garde le titre basé sur le premier message */
      }
    }
  }
  st().updateConversation(convId, (cv) => {
    if (cv.title === 'Nouvelle conversation') cv.title = title;
  });
}

/** Génère une image depuis le chat avec le fournisseur d'images par défaut. */
export async function generateImageInChat(convId: string, prompt: string) {
  const s = st();
  const p = s.settings.providers.find((x) => x.id === s.settings.imageProvider && x.enabled);
  st().updateConversation(convId, (c) => c.messages.push({ id: uid(), role: 'user', content: `🎨 ${prompt}`, createdAt: Date.now() }));
  const msgId = uid();
  st().updateConversation(convId, (c) => c.messages.push({ id: msgId, role: 'assistant', content: '', createdAt: Date.now(), pending: true, model: p ? `${p.id}::${s.settings.imageDefaults.model || 'image'}` : undefined }));
  const ctrl = new AbortController();
  useStore.setState((x) => ({ streaming: { ...x.streaming, [convId]: ctrl } }));
  const started = performance.now();
  try {
    if (!p) throw new Error("Aucun fournisseur d'images actif. Configurez-en un dans Réglages → Fournisseurs (section Images).");
    const params = prepareImageParams({ ...s.settings.imageDefaults, prompt }, p, s.settings.comfyWorkflows, s.refImages);
    const imgs = await imageAdapterOf(p).generate(p, params, ctrl.signal);
    st().addImages(imgs.map((d) => ({ id: uid(), dataUrl: d, prompt, params: { ...params, workflow: undefined, refImages: undefined, mask: undefined }, providerId: p.id, providerName: p.name, createdAt: Date.now() })));
    st().updateConversation(convId, (c) => {
      const i = c.messages.findIndex((m) => m.id === msgId);
      const notice = (imgs as string[] & { notice?: string }).notice;
      c.messages[i] = {
        ...c.messages[i],
        pending: false,
        images: [...imgs],
        content: `Image(s) générée(s) avec **${p.name}**${params.model ? ` · ${params.model}` : ''} (${params.width}×${params.height}).${notice ? `\n\n> ℹ️ ${notice}` : ''}`,
        durationMs: performance.now() - started,
      };
    });
  } catch (e: any) {
    st().updateConversation(convId, (c) => {
      const i = c.messages.findIndex((m) => m.id === msgId);
      c.messages[i] = { ...c.messages[i], pending: false, error: describeError(e, p), errorKind: e?.kind || 'unknown' };
    });
  } finally {
    useStore.setState((x) => {
      const { [convId]: _, ...rest } = x.streaming;
      return { streaming: rest };
    });
  }
  autoTitle(convId).catch(() => {});
}
