/**
 * Prompts rapides des panneaux Image et Vidéo : liste déroulante pour rappeler un prompt
 * enregistré en un clic, et bouton pour enregistrer le prompt en cours dans la collection.
 * Les prompts sont ceux de la bibliothèque (Réglages → Prompts) dont la cible est « image » ou « vidéo ».
 */
import { useState } from 'react';
import { Icon } from './Icon';
import { useT } from '../i18n';
import { uid } from '../lib/util';
import { useStore } from '../store/store';

export function QuickPrompts({ target, current, onPick }: { target: 'image' | 'video'; current: string; onPick: (content: string) => void }) {
  const t = useT();
  const s = useStore();
  const [selected, setSelected] = useState('');
  const list = s.settings.prompts.filter((p) => p.kind === 'prompt' && p.target === target);
  const selectedPrompt = list.find((p) => p.id === selected);

  async function pick(id: string) {
    setSelected(id);
    const p = list.find((x) => x.id === id);
    if (!p) return;
    if (current.trim() && current.trim() !== p.content.trim() && !(await s.confirm(t('Remplacer le prompt actuel par « {name} » ?', { name: p.name })))) return;
    onPick(p.content);
  }

  async function saveCurrent() {
    const name = (await s.ask(t('Nom du prompt rapide')))?.trim();
    if (!name) return;
    const id = uid();
    s.updateSettings((st) => void st.prompts.push({ id, kind: 'prompt', name, icon: target === 'video' ? '🎬' : '🖼️', content: current, target }));
    s.toast(t('Prompt rapide enregistré'), 'success');
    setSelected(id);
  }

  async function deleteSelected() {
    if (!selectedPrompt) return;
    if (!(await s.confirm(t('Supprimer le prompt rapide « {name} » ?', { name: selectedPrompt.name })))) return;
    s.updateSettings((st) => void (st.prompts = st.prompts.filter((x) => x.id !== selectedPrompt.id)));
    setSelected('');
    s.toast(t('Prompt rapide supprimé'), 'success');
  }

  return (
    <div className="row" style={{ gap: 6, marginBottom: 6 }}>
      <select className="select" data-field={`${target}-quick-prompts`} value={selected} onChange={(e) => void pick(e.target.value)} aria-label={t('Prompts rapides')}>
        <option value="">{list.length ? t('Prompts rapides…') : t('Aucun prompt rapide enregistré')}</option>
        {list.map((p) => (
          <option key={p.id} value={p.id}>
            {p.icon} {p.name}
          </option>
        ))}
      </select>
      <button className="btn small" disabled={!current.trim()} title={t('Enregistrer le prompt actuel dans les prompts rapides')} onClick={() => void saveCurrent()}>
        <Icon name="plus" size={13} /> {t('Enregistrer')}
      </button>
      {selectedPrompt && (
        <button className="icon-btn" title={t('Supprimer ce prompt rapide')} onClick={() => void deleteSelected()}>
          <Icon name="trash" size={16} />
        </button>
      )}
    </div>
  );
}
