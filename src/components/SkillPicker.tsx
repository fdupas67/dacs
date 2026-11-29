/**
 * Sélecteur de skill du chat (à côté du sélecteur de modèle) : « Aucun skill » par défaut, un seul
 * skill actif à la fois. Quand un skill est actif : badge cliquable pour le désactiver et, si le
 * skill recommande un autre modèle, un bouton pour basculer dessus en un clic (jamais imposé).
 */
import { useT } from '../i18n';
import type { Conversation } from '../providers/types';
import { schedulePreload } from '../lib/ollamaLoad';
import { skillOf } from '../lib/skills';
import { allChatModels, effectiveModelRef, useStore } from '../store/store';
import { Icon } from './Icon';
import { MenuButton, type MenuItem } from './ui';

/** Active (ou désactive avec null) un skill dans une conversation — mécanisme commun au sélecteur et au menu « / ». */
export function activateSkill(id: string | null, convId: string, t: (s: string, v?: Record<string, string | number>) => string) {
  const s = useStore.getState();
  const sk = id ? s.settings.skills.find((x) => x.id === id) : null;
  s.updateConversation(convId, (c) => {
    c.skillId = sk?.id;
    c.skillName = sk?.name;
  });
  if (sk) s.toast(t('Skill « {name} » activé : ses instructions guident les prochaines réponses.', { name: sk.name }), 'info');
}

export function SkillPicker({ conv, ensureConv }: { conv: Conversation | null; ensureConv: () => string }) {
  const t = useT();
  const s = useStore();
  const { skills, skillDomains } = s.settings;
  const active = skillOf(skills, conv);
  // Skill supprimé de la bibliothèque : la conversation garde son nom en mémoire
  const missing = !active && conv?.skillId ? conv.skillName || t('skill supprimé') : '';

  const setSkill = (id: string | null) => activateSkill(id, conv?.id || ensureConv(), t);

  const items = (): MenuItem[] => {
    const out: MenuItem[] = [{ label: t('Aucun skill'), icon: !conv?.skillId ? 'check' : 'x', onClick: () => setSkill(null) }];
    const domains = [...skillDomains, ...new Set(skills.map((x) => x.domain).filter((d) => d && !skillDomains.includes(d))), ''];
    for (const d of domains) {
      const list = skills.filter((x) => (x.domain || '') === d).sort((a, b) => a.name.localeCompare(b.name));
      if (!list.length) continue;
      out.push({ header: d || t('Sans domaine') });
      for (const x of list) out.push({ label: x.name, icon: active?.id === x.id ? 'check' : 'skill', onClick: () => setSkill(x.id) });
    }
    out.push({ separator: true });
    if (active) out.push({ label: t('Modifier ce skill…'), icon: 'edit', onClick: () => (useStore.setState({ skillEdit: active.id }), s.setView('skills')) });
    out.push({ label: t('Gérer les skills…'), icon: 'book', onClick: () => s.setView('skills') });
    return out;
  };

  // Modèle recommandé différent du modèle courant (et réellement disponible)
  const ref = effectiveModelRef(s.settings, conv);
  const rec = active?.model && active.model !== ref ? allChatModels(s.settings).find((m) => `${m.providerId}::${m.id}` === active.model) : undefined;

  return (
    <>
      <MenuButton className="btn small skill-btn" items={items} title={t('Choisir un skill (rôle d\'expert)')}>
        <Icon name="skill" size={15} />
        <span className="hide-mobile">{active || missing ? t('Skill') : t('Aucun skill')}</span>
        <Icon name="chevronDown" size={13} />
      </MenuButton>
      {(active || missing) && (
        <button className="skill-badge" title={t('Désactiver le skill')} onClick={() => setSkill(null)} data-active-skill={active?.name || missing}>
          <span className="ellipsis">{active?.name || missing}</span>
          <Icon name="x" size={12} />
        </button>
      )}
      {rec && (
        <button
          className="btn small ghost skill-switch"
          title={t('Ce skill recommande ce modèle ; cliquez pour basculer (facultatif).')}
          onClick={() => {
            const cid = conv?.id || ensureConv();
            s.updateConversation(cid, (c) => void (c.model = active!.model!));
            schedulePreload(s.settings.providers.find((p) => p.id === rec.providerId), rec.id);
            s.toast(t('Modèle changé pour {m}', { m: rec.name }), 'success');
          }}
        >
          <Icon name="cpu" size={13} /> <span className="ellipsis">{t('Basculer vers {m}', { m: rec.name })}</span>
        </button>
      )}
    </>
  );
}
