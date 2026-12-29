/**
 * Réglages > Modèles & paramètres par défaut, Bibliothèque de prompts/personas, Outils.
 */
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { CATEGORY_COLOR, ModelPicker } from '../../components/ModelPicker';
import { ParamsPanel } from '../../components/ParamsPanel';
import { Modal, Segmented } from '../../components/ui';
import { useT } from '../../i18n';
import { BUILTIN_TOOLS } from '../../lib/tools';
import { uid } from '../../lib/util';
import type { PromptItem, RefCategory, RefImage, ToolDef } from '../../providers/types';
import { DEFAULT_PARAMS, DEFAULT_PROMPTS } from '../../store/defaults';
import { resolveModel, useStore } from '../../store/store';
import { COMMON_REFS_ID, projectOf, refVisibleIn, sortedProjects } from '../../lib/projects';

export function ModelsTab() {
  const t = useT();
  const s = useStore();
  const [picker, setPicker] = useState(false);
  const { provider, model } = resolveModel(s.settings, s.settings.defaultModel);
  const imageProviders = s.settings.providers.filter((p) => p.kind === 'image' && p.enabled);
  return (
    <div className="settings-inner">
      <h2>{t('Modèles & paramètres par défaut')}</h2>
      <p className="lead">{t('Valeurs utilisées par chaque nouvelle conversation. Chaque conversation peut ensuite les modifier (bouton ⚙ du chat).')}</p>
      <div className="card">
        <div className="setting-row">
          <div>
            <div className="label">{t('Modèle de chat global')}</div>
            <div className="desc">{t('Utilisé par défaut ; chaque conversation peut choisir le sien.')}</div>
          </div>
          <button className="btn" onClick={() => setPicker(true)}>
            {provider && <span className="status-dot" style={{ background: CATEGORY_COLOR[provider.category] }} />}
            {model ? `${model.name} · ${provider?.name}` : t('Choisir…')} <Icon name="chevronDown" size={14} />
          </button>
        </div>
        <div className="setting-row">
          <div>
            <div className="label">{t('Fournisseur d\'images par défaut')}</div>
            <div className="desc">{t('Utilisé par le panneau Image et le bouton 🎨 du chat.')}</div>
          </div>
          <select className="select" style={{ width: 'auto' }} value={s.settings.imageProvider} onChange={(e) => s.updateSettings((st) => void (st.imageProvider = e.target.value))}>
            <option value="">{t('(aucun)')}</option>
            {imageProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', margin: '20px 0 8px' }}>
        <h3 style={{ margin: 0 }}>{t('Paramètres de génération par défaut')}</h3>
        <button
          className="btn small"
          onClick={async () => {
            if (await s.confirm(t('Réinitialiser tous les paramètres par défaut ?'))) s.updateSettings((st) => void (st.defaultParams = structuredClone(DEFAULT_PARAMS)));
          }}
        >
          <Icon name="reset" size={14} /> {t('Réinitialiser')}
        </button>
      </div>
      <div className="card">
        <ParamsPanel params={s.settings.defaultParams} onChange={(fn) => s.updateSettings((st) => fn(st.defaultParams))} model={model} provider={provider} />
      </div>
      {picker && <ModelPicker value={s.settings.defaultModel} title={t('Modèle global')} onSelect={(r) => s.updateSettings((st) => void (st.defaultModel = r))} onClose={() => setPicker(false)} />}
    </div>
  );
}

export function PromptsTab() {
  const t = useT();
  const s = useStore();
  const [edit, setEdit] = useState<PromptItem | null>(null);
  const [kind, setKind] = useState<'all' | 'persona' | 'prompt'>('all');
  const [picker, setPicker] = useState(false);
  const list = s.settings.prompts.filter((p) => kind === 'all' || p.kind === kind);
  const save = (p: PromptItem) => {
    s.updateSettings((st) => {
      const i = st.prompts.findIndex((x) => x.id === p.id);
      if (i >= 0) st.prompts[i] = p;
      else st.prompts.push(p);
    });
    setEdit(null);
  };
  return (
    <div className="settings-inner">
      <h2>{t('Bibliothèque de prompts et personas')}</h2>
      <p className="lead">{t('Les personas remplacent le prompt système d\'une conversation ; les prompts s\'insèrent dans la zone de saisie. Tapez « / » dans le chat pour y accéder.')}</p>
      <div className="row wrap" style={{ marginBottom: 14 }}>
        <button className="btn primary" onClick={() => setEdit({ id: uid(), kind: 'persona', name: '', icon: '🤖', content: '' })}>
          <Icon name="plus" size={16} /> {t('Nouvelle persona')}
        </button>
        <button className="btn" onClick={() => setEdit({ id: uid(), kind: 'prompt', name: '', icon: '📝', content: '' })}>
          <Icon name="plus" size={16} /> {t('Nouveau prompt')}
        </button>
        <span className="grow" />
        <Segmented value={kind} onChange={setKind} options={[{ value: 'all', label: t('Tous') }, { value: 'persona', label: t('Personas') }, { value: 'prompt', label: t('Prompts') }]} />
      </div>
      {list.map((p) => (
        <div key={p.id} className="card">
          <div className="card-head">
            <span style={{ fontSize: '1.3em' }}>{p.icon}</span>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="card-title">
                {p.name} <span className="badge">{p.kind === 'persona' ? t('persona') : t('prompt')}</span>
                {p.temperature !== undefined && <span className="badge">T° {p.temperature}</span>}
                {p.model && <span className="badge">{p.model.split('::')[1]}</span>}
              </div>
              <div className="hint ellipsis">{p.content}</div>
            </div>
            <button
              className="btn small"
              title={t('Utiliser')}
              onClick={() => {
                if (p.kind === 'persona') {
                  s.newConversation({ params: { ...structuredClone(s.settings.defaultParams), systemPrompt: p.content, ...(p.temperature !== undefined ? { temperature: p.temperature } : {}) }, personaId: p.id, ...(p.model ? { model: p.model } : {}) });
                } else {
                  s.setView('chat');
                  setTimeout(() => window.dispatchEvent(new CustomEvent('studio:insert', { detail: p.content })), 50);
                }
              }}
            >
              <Icon name="chat" size={14} /> {t('Utiliser')}
            </button>
            <button className="icon-btn" onClick={() => setEdit(p)} title={t('Modifier')}>
              <Icon name="edit" size={16} />
            </button>
            <button className="icon-btn" onClick={() => s.updateSettings((st) => void (st.prompts = st.prompts.filter((x) => x.id !== p.id)))} title={t('Supprimer')}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        </div>
      ))}
      <button className="btn small" style={{ marginTop: 8 }} onClick={async () => (await s.confirm(t('Restaurer la bibliothèque par défaut (vos ajouts seront conservés) ?'))) && s.updateSettings((st) => void (st.prompts = [...st.prompts.filter((x) => !DEFAULT_PROMPTS.some((d) => d.id === x.id)), ...structuredClone(DEFAULT_PROMPTS)]))}>
        <Icon name="reset" size={14} /> {t('Restaurer les exemples')}
      </button>

      {edit && (
        <Modal
          title={edit.name || (edit.kind === 'persona' ? t('Nouvelle persona') : t('Nouveau prompt'))}
          onClose={() => setEdit(null)}
          footer={
            <>
              <button className="btn" onClick={() => setEdit(null)}>
                {t('Annuler')}
              </button>
              <button className="btn primary" disabled={!edit.name.trim() || !edit.content.trim()} onClick={() => save(edit)}>
                {t('Enregistrer')}
              </button>
            </>
          }
        >
          <div className="row">
            <div className="field" style={{ width: 70 }}>
              <label>{t('Icône')}</label>
              <input className="input" value={edit.icon} maxLength={4} onChange={(e) => setEdit({ ...edit, icon: e.target.value })} />
            </div>
            <div className="field grow">
              <label>{t('Nom')}</label>
              <input className="input" autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label>{t('Type')}</label>
            <Segmented value={edit.kind} onChange={(v) => setEdit({ ...edit, kind: v })} options={[{ value: 'persona', label: t('Persona (prompt système)') }, { value: 'prompt', label: t('Prompt (texte à insérer)') }]} />
          </div>
          <div className="field">
            <label>{edit.kind === 'persona' ? t('Instructions système') : t('Texte du prompt')}</label>
            <textarea className="textarea" rows={8} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
          </div>
          {edit.kind === 'persona' && (
            <div className="grid-2">
              <div className="field">
                <label>{t('Température (optionnelle)')}</label>
                <input className="input" type="number" step="0.05" min={0} max={2} value={edit.temperature ?? ''} onChange={(e) => setEdit({ ...edit, temperature: e.target.value === '' ? undefined : Number(e.target.value) })} />
              </div>
              <div className="field">
                <label>{t('Modèle préféré (optionnel)')}</label>
                <div className="row">
                  <button className="btn small grow" onClick={() => setPicker(true)}>
                    <span className="ellipsis">{edit.model ? edit.model.split('::')[1] : t('Aucun')}</span>
                  </button>
                  {edit.model && (
                    <button className="btn small" onClick={() => setEdit({ ...edit, model: undefined })}>
                      <Icon name="x" size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          {picker && <ModelPicker value={edit.model || ''} onSelect={(r) => setEdit({ ...edit, model: r })} onClose={() => setPicker(false)} />}
        </Modal>
      )}
    </div>
  );
}

export function ToolsTab() {
  const t = useT();
  const s = useStore();
  const [edit, setEdit] = useState<(ToolDef & { schemaText: string }) | null>(null);
  const [err, setErr] = useState('');
  const save = () => {
    if (!edit) return;
    let parameters: any;
    try {
      parameters = JSON.parse(edit.schemaText);
    } catch {
      return setErr(t('Schéma JSON invalide'));
    }
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(edit.name)) return setErr(t('Nom invalide : lettres, chiffres, _ ou - uniquement'));
    const { schemaText: _, ...tool } = edit;
    s.updateSettings((st) => {
      const i = st.customTools.findIndex((x) => x.id === tool.id);
      const v = { ...tool, parameters };
      if (i >= 0) st.customTools[i] = v;
      else st.customTools.push(v);
    });
    setEdit(null);
  };
  return (
    <div className="settings-inner">
      <h2>{t('Outils (function calling)')}</h2>
      <p className="lead">{t('Les modèles compatibles peuvent appeler ces outils. Les outils intégrés s\'exécutent dans votre navigateur ; les outils personnalisés renvoient une réponse simulée que vous définissez (utile pour tester le function calling). Activez-les par conversation dans le panneau des paramètres.')}</p>
      <div className="section-title">{t('Outils intégrés')}</div>
      {BUILTIN_TOOLS.map((tool) => (
        <div key={tool.id} className="card">
          <div className="card-title mono">{tool.name}</div>
          <div className="hint">{tool.description}</div>
          <details>
            <summary className="hint" style={{ cursor: 'pointer' }}>{t('Schéma')}</summary>
            <pre className="mono small" style={{ overflowX: 'auto' }}>{JSON.stringify(tool.parameters, null, 2)}</pre>
          </details>
        </div>
      ))}
      <div className="section-title">{t('Outils personnalisés')}</div>
      {s.settings.customTools.map((tool) => (
        <div key={tool.id} className="card">
          <div className="card-head">
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="card-title mono">{tool.name}</div>
              <div className="hint">{tool.description}</div>
            </div>
            <button className="icon-btn" onClick={() => setEdit({ ...tool, schemaText: JSON.stringify(tool.parameters, null, 2) })} title={t('Modifier')}>
              <Icon name="edit" size={16} />
            </button>
            <button className="icon-btn" onClick={() => s.updateSettings((st) => void (st.customTools = st.customTools.filter((x) => x.id !== tool.id)))} title={t('Supprimer')}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        </div>
      ))}
      <button
        className="btn primary"
        onClick={() => {
          setErr('');
          setEdit({ id: uid(), name: 'mon_outil', description: '', parameters: {}, schemaText: '{\n  "type": "object",\n  "properties": {\n    "query": { "type": "string" }\n  },\n  "required": ["query"]\n}', mockResponse: '{"result": "réponse simulée pour {{query}}"}' });
        }}
      >
        <Icon name="plus" size={16} /> {t('Nouvel outil')}
      </button>
      {edit && (
        <Modal
          title={t('Outil personnalisé')}
          onClose={() => setEdit(null)}
          footer={
            <>
              <button className="btn" onClick={() => setEdit(null)}>
                {t('Annuler')}
              </button>
              <button className="btn primary" onClick={save}>
                {t('Enregistrer')}
              </button>
            </>
          }
        >
          <div className="field">
            <label>{t('Nom de la fonction')}</label>
            <input className="input mono" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          </div>
          <div className="field">
            <label>{t('Description (lue par le modèle)')}</label>
            <textarea className="textarea" rows={2} style={{ minHeight: 50 }} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          </div>
          <div className="field">
            <label>{t('Paramètres (JSON Schema)')}</label>
            <textarea className="textarea mono" rows={8} value={edit.schemaText} onChange={(e) => setEdit({ ...edit, schemaText: e.target.value })} />
          </div>
          <div className="field">
            <label>{t('Réponse simulée')}</label>
            <textarea className="textarea mono" rows={3} value={edit.mockResponse || ''} onChange={(e) => setEdit({ ...edit, mockResponse: e.target.value })} />
            <div className="hint">{t('{{args}} = tous les arguments en JSON ; {{nom}} = valeur d\'un argument.')}</div>
          </div>
          {err && <div className="error-box">{err}</div>}
        </Modal>
      )}
    </div>
  );
}


export function RefLibraryTab() {
  const t = useT();
  const s = useStore();
  const [filter, setFilter] = useState<'all' | RefCategory | 'none'>('all');
  // Portée : références du projet actif + Communes (défaut), ou seulement Communes, ou tous les projets
  const [scope, setScope] = useState<'project' | 'common' | 'every'>('project');
  const active = s.settings.activeProjectId;
  const projects = sortedProjects(s.settings.projects);
  const activeName = projects.find((p) => p.id === active)?.name || t('Général');
  const inScope = (r: RefImage) =>
    scope === 'every' ? true : scope === 'common' ? r.projectId === COMMON_REFS_ID : refVisibleIn(r.projectId, active);
  const list = Object.values(s.refImages)
    .filter((r) => filter === 'all' || (filter === 'none' ? !r.category : r.category === filter))
    .filter(inScope)
    .sort((a, b) => b.createdAt - a.createdAt);

  const remove = async (r: RefImage) => {
    const ok = await s.confirm(t('Supprimer « {n} » de la bibliothèque ? Elle sera aussi retirée de tous les panneaux qui l\'utilisent (Images, Vidéo, Studio de prompts, Storyboard, workflows ComfyUI).', { n: r.name }), true);
    if (ok) s.removeRefImageEverywhere(r.id);
  };

  return (
    <div className="settings-inner">
      <h2>{t('Bibliothèque de référence')}</h2>
      <p className="lead">{t('Les images ajoutées ici ou depuis un panneau de génération (Images, Vidéo, Storyboard, Studio de prompts) sont rangées par catégorie et réutilisables partout. Renommez-les pour qu\'elles soient reconnaissables dans les listes (« Marguerite », « Chambre de Grand-père »…). Chaque référence appartient à un projet ou est « Commune » (visible dans tous les projets).')}</p>
      <div className="row wrap" style={{ marginBottom: 14, gap: 10 }}>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('Toutes') },
            { value: 'personnage', label: t('Personnages') },
            { value: 'lieu', label: t('Lieux') },
            { value: 'objet', label: t('Objets') },
            { value: 'none', label: t('Non classées') },
          ]}
        />
        <span className="grow" />
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'project', label: t('Projet actif') },
            { value: 'common', label: t('Communes') },
            { value: 'every', label: t('Tous les projets') },
          ]}
        />
      </div>
      {scope === 'project' && <div className="hint" style={{ marginTop: -6, marginBottom: 12 }}>{t('Projet actif : {name} (plus les références communes).', { name: activeName })}</div>}
      {!list.length && <div className="hint">{t('Aucune image de référence pour l\'instant.')}</div>}
      <div className="gallery">
        {list.map((r) => (
          <div key={r.id} className="gallery-item">
            <img src={r.dataUrl} alt={r.name} />
            <div style={{ padding: '8px 10px' }}>
              <input
                className="input"
                style={{ width: '100%', marginBottom: 6 }}
                value={r.name}
                onChange={(e) => s.updateRefImage(r.id, { name: e.target.value })}
              />
              <div className="row" style={{ gap: 6 }}>
                <select
                  className="select grow"
                  value={r.category || ''}
                  onChange={(e) => s.updateRefImage(r.id, { category: (e.target.value || undefined) as RefCategory | undefined })}
                >
                  <option value="">{t('Non classée')}</option>
                  <option value="personnage">{t('Personnage')}</option>
                  <option value="lieu">{t('Lieu')}</option>
                  <option value="objet">{t('Objet')}</option>
                </select>
                <button className="icon-btn" title={t('Supprimer')} onClick={() => remove(r)}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
              <select
                className="select"
                style={{ width: '100%', marginTop: 6 }}
                value={r.projectId === COMMON_REFS_ID ? COMMON_REFS_ID : projectOf(r.projectId)}
                onChange={(e) => s.setRefProject(r.id, e.target.value)}
                title={t('Projet de cette référence')}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
                <option value={COMMON_REFS_ID}>★ {t('Communes (tous les projets)')}</option>
              </select>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
