/**
 * Adaptateur de démonstration : simule des modèles (streaming, vision, raisonnement, outils, JSON,
 * images, erreurs) pour tester toute l'interface sans clé API ni serveur.
 * Astuce : écrivez "/erreur quota", "/erreur cle" ou "/erreur modele" pour simuler une erreur.
 */
import { baseCaps } from './catalog';
import { drawMockImage } from './images/mockImage';
import { ProviderError, type ChatAdapter, type ChatResult, type ModelInfo } from './types';

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((res, rej) => {
    if (signal.aborted) return rej(new ProviderError('aborted', 'Génération arrêtée'));
    const t = setTimeout(res, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new ProviderError('aborted', 'Génération arrêtée'));
    });
  });

const estimate = (s: string) => Math.max(1, Math.ceil(s.length / 4));

const MODELS = (pid: string): ModelInfo[] => [
  { id: 'demo-rapide', name: 'Démo rapide', providerId: pid, contextLength: 32768, capabilities: baseCaps({ tools: true, json: true }), pricing: { input: 0, output: 0 }, free: true, details: 'Simulé' },
  { id: 'demo-vision', name: 'Démo vision', providerId: pid, contextLength: 128000, capabilities: baseCaps({ vision: true, tools: true, json: true }), pricing: { input: 0.5, output: 1.5 }, details: 'Simulé, prix fictif' },
  { id: 'demo-raisonnement', name: 'Démo raisonnement', providerId: pid, contextLength: 200000, capabilities: baseCaps({ thinking: true, json: true }), pricing: { input: 3, output: 15 }, details: 'Simulé, prix fictif' },
  { id: 'demo-images', name: 'Démo images', providerId: pid, contextLength: 8192, capabilities: baseCaps({ image: true, vision: true }), pricing: { input: 0, output: 0 }, free: true, details: 'Simulé' },
];

export const mockAdapter: ChatAdapter = {
  type: 'mock',
  async listModels(p) {
    return MODELS(p.id);
  },
  async test() {
    return 'Mode démo prêt — 4 modèles simulés';
  },
  async chat(req): Promise<ChatResult> {
    const { model, params: g, messages, signal } = req;
    const last = messages[messages.length - 1];
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    const q = (lastUser?.content || '').trim();
    const input = estimate((g.systemPrompt || '') + messages.map((m) => m.content + (m.attachments || []).map((a) => a.text || '').join('')).join('\n'));

    await sleep(350, signal);

    // Erreurs simulées
    const err = /^\/erreur\s+(\w+)/i.exec(q);
    if (err) {
      const k = err[1].toLowerCase();
      if (k.startsWith('quota')) throw new ProviderError('quota', 'Rate limit exceeded: quota dépassé (simulation)', 429);
      if (k.startsWith('cl')) throw new ProviderError('auth', 'Invalid API key (simulation)', 401);
      if (k.startsWith('mod')) throw new ProviderError('notfound', `Model "${model.id}" not found (simulation)`, 404);
      throw new ProviderError('server', 'Internal server error (simulation)', 500);
    }

    // Outils : réponse à un résultat d'outil
    if (last?.role === 'tool') {
      const text = `D'après l'outil **${last.toolName}**, voici le résultat :\n\n\`\`\`json\n${last.content}\n\`\`\`\n\nJe peux faire autre chose ?`;
      return streamText(text, req, input);
    }
    // Outils : décide d'appeler un outil selon la question
    if (req.tools.length) {
      const names = req.tools.map((t) => t.name);
      const calc = /(\d+[\s.,]*[-+*/^][\s\d.,+\-*/^()]*\d)/.exec(q);
      if (/heure|date|time|jour/i.test(q) && names.includes('get_current_time')) {
        return { content: '', toolCalls: [{ id: 'call_demo_time', name: 'get_current_time', arguments: JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }], usage: { input, output: 12 } };
      }
      if (calc && names.includes('calculator')) {
        return { content: '', toolCalls: [{ id: 'call_demo_calc', name: 'calculator', arguments: JSON.stringify({ expression: calc[1].replace(/,/g, '.') }) }], usage: { input, output: 14 } };
      }
      const custom = req.tools.find((t) => !t.builtin && q.toLowerCase().includes(t.name.toLowerCase()));
      if (custom) return { content: '', toolCalls: [{ id: 'call_demo_custom', name: custom.name, arguments: '{}' }], usage: { input, output: 10 } };
    }

    // Studio de prompts : prompt image simulé (affiné à chaque demande de modification)
    if (/prompts pour la génération d'images/.test(g.systemPrompt || '')) {
      const users = messages.filter((m) => m.role === 'user').map((m) => m.content);
      const idea = (users[0] || '').replace(/^Idée\s*:\s*/i, '').trim();
      const edits = users.slice(1).map((u) => (u.match(/Modification demandée\s*:\s*(.*)/i)?.[1] || u).trim());
      const tags = /liste de mots-clés|suivies de mots-clés/.test(g.systemPrompt || '');
      const base = tags ? `${idea}, highly detailed, sharp focus, soft light, masterpiece, best quality` : `A detailed image of ${idea}, with a clear composition, soft natural light and a harmonious color palette`;
      const prompt = [base, ...edits.map((e) => (tags ? e.toLowerCase() : `with a ${e.toLowerCase()} feel`))].join(tags ? ', ' : ', ');
      const negative = /negative_prompt vide/.test(g.systemPrompt || '') ? '' : 'blurry, lowres, deformed, watermark, text';
      return streamText(JSON.stringify({ prompt, negative_prompt: negative, notes: edits.length ? `Modification appliquée : ${edits[edits.length - 1]} (réponse simulée du mode démo).` : 'Prompt de départ (réponse simulée du mode démo).' }), req, input);
    }

    // Mode JSON
    if (g.responseFormat === 'json') {
      const obj = { modele: model.id, question: q.slice(0, 120), reponse: 'Ceci est une réponse JSON simulée.', mots: q.split(/\s+/).filter(Boolean).length, horodatage: new Date().toISOString() };
      return streamText(JSON.stringify(obj, null, 2), req, input);
    }

    // Raisonnement simulé
    if (model.capabilities.thinking && g.think) {
      const thought = `L'utilisateur demande : « ${q.slice(0, 80)} ». Je vais structurer la réponse en étapes, vérifier les hypothèses, puis conclure de façon concise.`;
      for (const w of thought.split(/(\s+)/)) {
        await sleep(12, signal);
        req.onDelta({ reasoning: w });
      }
    }

    // Génération d'image depuis le chat
    if (model.capabilities.image && /dessine|image|génère|genere|draw|paint/i.test(q)) {
      const img = drawMockImage(q, 768, 512, Math.floor(Math.random() * 1e6));
      const r = await streamText(`Voici une image de démonstration pour : *${q.slice(0, 100)}*`, req, input);
      return { ...r, images: [img] };
    }

    const imgs = (lastUser?.attachments || []).filter((a) => a.kind === 'image').length;
    const files = (lastUser?.attachments || []).filter((a) => a.kind !== 'image');
    const text = demoAnswer(q, model, g.temperature, imgs, files.map((f) => `${f.name} (${f.text ? f.text.length + ' caractères extraits' : f.mime})`));
    return streamText(text.slice(0, Math.max(200, g.max_tokens * 4)), req, input);
  },
};

async function streamText(text: string, req: Parameters<ChatAdapter['chat']>[0], input: number): Promise<ChatResult> {
  // Arrêt sur séquence d'arrêt
  let out = text;
  for (const s of req.params.stop) {
    const i = s ? out.indexOf(s) : -1;
    if (i >= 0) out = out.slice(0, i);
  }
  if (req.params.stream) {
    const parts = out.match(/\s*\S+/g) || [];
    for (const p of parts) {
      await sleep(14 + Math.random() * 18, req.signal);
      req.onDelta({ content: p });
    }
  } else {
    await sleep(500, req.signal);
    req.onDelta({ content: out });
  }
  return { content: out, usage: { input, output: estimate(out) } };
}

function demoAnswer(q: string, model: ModelInfo, temp: number, imgs: number, files: string[]) {
  const seen = imgs ? `\n\n> 👁️ J'ai bien reçu **${imgs} image(s)**${model.capabilities.vision ? ' (analyse simulée : couleurs dominantes, formes, texte éventuel).' : ', mais ce modèle ne gère pas la vision.'}` : '';
  const f = files.length ? `\n\n> 📎 Fichiers lus : ${files.join(', ')}` : '';
  return `Bonjour ! Je suis **${model.name}**, un modèle *simulé* du mode démo (température ${temp}).${seen}${f}

Vous avez écrit : « ${q.slice(0, 300) || '…'} »

Voici un aperçu de ce que l'interface sait afficher :

### 1. Liste et tableau
- Rendu **Markdown** complet, ~~barré~~, \`code en ligne\`
- [x] Cases à cocher
- [ ] Liens : [documentation Ollama](https://ollama.com)

| Fournisseur | Type | Clé requise |
|---|---|:---:|
| Ollama | Local | Non |
| OpenRouter :free | Cloud gratuit | Oui |
| Anthropic | Payant | Oui |

### 2. Code avec coloration
\`\`\`python
def fibonacci(n: int) -> list[int]:
    """Renvoie les n premiers termes de la suite."""
    a, b, suite = 0, 1, []
    for _ in range(n):
        suite.append(a)
        a, b = b, a + b
    return suite

print(fibonacci(10))
\`\`\`

### 3. Mathématiques
L'énergie de masse : $E = mc^2$, et une intégrale :

$$
\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

Branchez Ollama ou une clé API dans **Réglages → Fournisseurs** pour de vraies réponses. Astuce : tapez \`/erreur quota\` pour voir la gestion des erreurs.`;
}
