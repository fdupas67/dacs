/**
 * Sélecteur de modèle : recherche, filtres par capacité/catégorie, regroupement par fournisseur,
 * avec contexte, capacités et coût estimé par token pour chaque modèle.
 */
import { useEffect, useMemo, useState } from 'react';
import { useT } from '../i18n';
import { formatPrice, formatTokens } from '../lib/tokens';
import type { ModelInfo, ProviderCategory } from '../providers/types';
import { makeRef } from '../providers/types';
import { allChatModels, useStore } from '../store/store';
import { Icon } from './Icon';
import { Modal } from './ui';

export const CATEGORY_LABEL: Record<ProviderCategory, string> = { local: 'Local / gratuit', 'cloud-free': 'Cloud gratuit', paid: 'API payante', demo: 'Démo' };
export const CATEGORY_COLOR: Record<ProviderCategory, string> = { local: '#2e7d4f', 'cloud-free': '#2f6db5', paid: '#c96442', demo: '#8e6bbf' };

export function CapBadges({ m }: { m: ModelInfo }) {
  const t = useT();
  const c = m.capabilities;
  return (
    <span className="caps">
      {c.text && <span className="cap">{t('texte')}</span>}
      {c.vision && <span className="cap">👁 {t('vision')}</span>}
      {c.image && <span className="cap">🎨 {t('image')}</span>}
      {c.audio && <span className="cap">🔊 {t('audio')}</span>}
      {c.tools && <span className="cap">🔧 {t('outils')}</span>}
      {c.json && <span className="cap">{'{ }'} JSON</span>}
      {c.thinking && <span className="cap">🧠 {t('raisonnement')}</span>}
    </span>
  );
}

type Filter = 'vision' | 'tools' | 'image' | 'free' | 'thinking';

export function ModelPicker({ value, onSelect, onClose, title }: { value: string; onSelect: (ref: string) => void; onClose: () => void; title?: string }) {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const refreshModels = useStore((s) => s.refreshModels);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Filter[]>([]);
  const [cat, setCat] = useState<ProviderCategory | 'all'>('all');
  const [loading, setLoading] = useState<Record<string, boolean>>({});

  // Auto-détection : charge la liste des fournisseurs activés qui n'en ont pas encore
  useEffect(() => {
    for (const p of settings.providers) {
      if (p.enabled && p.kind === 'chat' && !p.models.length && (!p.lastRefresh || Date.now() - p.lastRefresh > 30000)) {
        if (p.category !== 'demo' && (p.preset === 'ollama' || p.category === 'local' || p.apiKey)) {
          setLoading((l) => ({ ...l, [p.id]: true }));
          refreshModels(p.id, true)
            .catch(() => useStore.getState().updateProvider(p.id, { lastRefresh: Date.now() }))
            .finally(() => setLoading((l) => ({ ...l, [p.id]: false })));
        } else if (p.category === 'demo') refreshModels(p.id, true).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const models = useMemo(() => allChatModels(settings), [settings]);
  const filtered = models.filter((m) => {
    const p = settings.providers.find((x) => x.id === m.providerId)!;
    if (cat !== 'all' && p.category !== cat) return false;
    if (q && !`${m.id} ${m.name} ${p.name}`.toLowerCase().includes(q.toLowerCase())) return false;
    for (const f of filters) {
      if (f === 'free' && !m.free) return false;
      if (f !== 'free' && !m.capabilities[f]) return false;
    }
    return true;
  });

  const groups = settings.providers
    .filter((p) => p.enabled && p.kind === 'chat')
    .map((p) => ({ p, items: filtered.filter((m) => m.providerId === p.id) }))
    .filter((g) => g.items.length || (!q && !filters.length && (cat === 'all' || g.p.category === cat)));

  const toggle = (f: Filter) => setFilters((fs) => (fs.includes(f) ? fs.filter((x) => x !== f) : [...fs, f]));

  return (
    <Modal title={title || t('Choisir un modèle')} icon="cpu" onClose={onClose} wide>
      <div className="search-box" style={{ margin: 0 }}>
        <Icon name="search" size={16} />
        <input className="input" autoFocus placeholder={t('Rechercher un modèle ou un fournisseur…')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="picker-filters">
        <div className="segmented">
          {(['all', 'local', 'cloud-free', 'paid', 'demo'] as const).map((c) => (
            <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
              {c === 'all' ? t('Tous') : t(CATEGORY_LABEL[c])}
            </button>
          ))}
        </div>
        {(
          [
            ['vision', '👁 ' + t('Vision')],
            ['tools', '🔧 ' + t('Outils')],
            ['image', '🎨 ' + t('Image')],
            ['thinking', '🧠 ' + t('Raisonnement')],
            ['free', t('Gratuit')],
          ] as [Filter, string][]
        ).map(([f, l]) => (
          <button key={f} className={`tag-chip ${filters.includes(f) ? 'on' : ''}`} onClick={() => toggle(f)}>
            {l}
          </button>
        ))}
      </div>
      {groups.map(({ p, items }) => (
        <div key={p.id}>
          <div className="picker-group-title">
            <span className="status-dot" style={{ background: CATEGORY_COLOR[p.category] }} />
            <span className="ellipsis">{p.name}</span>
            <span className="badge">{t(CATEGORY_LABEL[p.category])}</span>
            <span className="grow" />
            <button
              className="icon-btn sm"
              title={t('Rafraîchir la liste des modèles')}
              onClick={() => {
                setLoading((l) => ({ ...l, [p.id]: true }));
                refreshModels(p.id)
                  .catch(() => {})
                  .finally(() => setLoading((l) => ({ ...l, [p.id]: false })));
              }}
            >
              <Icon name={loading[p.id] ? 'loader' : 'refresh'} size={14} className={loading[p.id] ? 'spin' : ''} />
            </button>
          </div>
          {!items.length && (
            <div className="hint" style={{ padding: '4px 10px 8px' }}>
              {loading[p.id]
                ? t('Recherche des modèles…')
                : p.lastTest && !p.lastTest.ok
                  ? `⚠ ${p.lastTest.message}`
                  : p.kind === 'chat' && !p.apiKey && p.category !== 'local' && p.category !== 'demo'
                    ? t('Clé API manquante — ajoutez-la dans Réglages → Fournisseurs.')
                    : t('Aucun modèle trouvé. Cliquez sur ↻ ou ajoutez un modèle à la main dans les réglages.')}
            </div>
          )}
          {items.map((m) => {
            const ref = makeRef(m.providerId, m.id);
            return (
              <button
                key={ref}
                className={`model-row ${ref === value ? 'on' : ''}`}
                data-model={m.id}
                onClick={() => {
                  onSelect(ref);
                  onClose();
                }}
              >
                <div className="info">
                  <div className="mname">{m.name !== m.id ? `${m.name}` : m.id}</div>
                  <div className="msub">
                    {m.name !== m.id && <span className="mono ellipsis">{m.id}</span>}
                    {m.contextLength && <span>{formatTokens(m.contextLength)} {t('contexte')}</span>}
                    {m.details && <span>{m.details}</span>}
                    <span title={t('Prix par million de tokens (entrée / sortie)')}>
                      {formatPrice(m.pricing)}
                      {m.pricing && (m.pricing.input > 0 || m.pricing.output > 0) ? ' /M' : ''}
                    </span>
                  </div>
                  <div style={{ marginTop: 3 }}>
                    <CapBadges m={m} />
                  </div>
                </div>
                {ref === value && <Icon name="check" />}
              </button>
            );
          })}
        </div>
      ))}
      {!groups.length && <div className="empty-state">{t('Aucun modèle ne correspond.')}</div>}
      <div className="row" style={{ marginTop: 16 }}>
        <button
          className="btn"
          onClick={() => {
            onClose();
            useStore.getState().setView('settings', 'providers');
          }}
        >
          <Icon name="plug" size={16} /> {t('Gérer les fournisseurs')}
        </button>
      </div>
    </Modal>
  );
}
