/**
 * Gestion des workflows ComfyUI (Réglages → Fournisseurs → ComfyUI) : import d'un JSON au FORMAT API,
 * puis correspondances par rôle, mémorisées par workflow :
 *   « Prompt positif » → nœud + champ, « Prompt négatif » → nœud + champ, « Graine » → nœud + champ.
 * Chaque rôle peut rester en détection automatique. Tous les champs éditables (texte et graine) de tous
 * les nœuds sont listés, avec l'ID du nœud (ex. 459:474), son titre et le nom du champ.
 */
import { useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { uid } from '../lib/util';
import { isVideoWorkflow } from '../providers/video/comfyVideo';
import { type ComfyWorkflow, type EditableField, type FieldRef, type ImageMap, candidateFields, describeTargets, detectImageInputs, editableFields, parseWorkflowJson, resolveImageMaps, resolveTargets } from '../providers/images/comfyWorkflow';
import { RefImagesPicker } from './RefImagesPicker';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { Modal, Switch } from './ui';

type Draft = Omit<ComfyWorkflow, 'graph'> & { graph: ComfyWorkflow['graph'] | null; json: string };
type Role = 'promptMap' | 'negativeMap' | 'seedMap';

const SEP = '\u0001';
const enc = (r: FieldRef) => `${r.nodeId}${SEP}${r.field}`;
const dec = (v: string): FieldRef => {
  const [nodeId, field] = v.split(SEP);
  return { nodeId, field };
};
const same = (a: FieldRef, b: FieldRef) => a.nodeId === b.nodeId && a.field === b.field;

const emptyDraft = (): Draft => ({
  id: uid(),
  name: '',
  graph: null,
  json: '',
  promptMode: 'auto',
  promptNodeId: '',
  promptField: 'text',
  negativeNodeId: '',
  negativeField: 'text',
  promptMap: null,
  negativeMap: null,
  seedMap: null,
  applySize: true,
  passStepsCfg: true,
  createdAt: Date.now(),
});

/** Correspondances d'un workflow enregistré, en reprenant l'ancien « choix manuel » global s'il existe. */
function mapsOf(w: ComfyWorkflow) {
  const legacy = w.promptMode === 'manual' && !w.promptMap;
  return {
    promptMap: w.promptMap ?? (legacy && w.promptNodeId ? { nodeId: w.promptNodeId, field: w.promptField || 'text' } : null),
    negativeMap: w.negativeMap ?? (legacy ? { nodeId: w.negativeNodeId || '', field: w.negativeField || 'text' } : null),
    seedMap: w.seedMap ?? null,
  };
}

export function ComfyWorkflowsEditor({ kind = 'image' }: { kind?: 'image' | 'video' }) {
  const t = useT();
  const s = useStore();
  // N'afficher que les workflows de ce type de fournisseur (image ou vidéo) : un workflow vidéo
  // n'apparaît plus dans le fournisseur Images, et sa suppression ne touche pas l'autre.
  const workflows = s.settings.comfyWorkflows.filter((w) => (w.kind || (isVideoWorkflow(w.graph) ? 'video' : 'image')) === kind);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const loadJson = (text: string, name?: string) => {
    if (!draft) return;
    setErr('');
    try {
      const graph = parseWorkflowJson(text);
      setDraft({ ...draft, json: text, graph, name: draft.name || name || '', promptMap: null, negativeMap: null, seedMap: null, imageMaps: undefined });
    } catch (e) {
      setDraft({ ...draft, json: text, graph: null });
      setErr((e as Error).message);
    }
  };

  const save = () => {
    if (!draft?.graph) return setErr(t("Importez d'abord un workflow valide au format API."));
    if (!draft.name.trim()) return setErr(t('Donnez un nom au workflow.'));
    const { json: _j, ...rest } = draft;
    // promptMode « auto » : les choix manuels sont désormais portés par promptMap / negativeMap / seedMap
    const wf: ComfyWorkflow = { ...rest, kind, promptMode: 'auto', name: draft.name.trim(), graph: draft.graph };
    const tg = resolveTargets(wf);
    // Workflow vidéo (Wan, LTX, MiniMax…) : piloté par le panneau Vidéo (marqueurs, nœud vidéo principal)
    const isVideo = kind === 'video';
    if (!isVideo && !tg.positive && !tg.usesMarker) return setErr(t('Aucun champ de prompt détecté : choisissez « Prompt positif » dans la liste.'));
    s.updateSettings((st) => {
      const i = st.comfyWorkflows.findIndex((w) => w.id === wf.id);
      if (i >= 0) st.comfyWorkflows[i] = wf;
      else st.comfyWorkflows.push(wf);
      if (isVideo) {
        if (!st.videoDefaults.workflowId) st.videoDefaults.workflowId = wf.id;
      } else if (!st.imageDefaults.workflowId) st.imageDefaults.workflowId = wf.id;
    });
    setDraft(null);
    s.toast(t('Workflow « {name} » enregistré', { name: wf.name }), 'success');
  };

  const fields = useMemo(() => (draft?.graph ? editableFields(draft.graph) : []), [draft?.graph]);
  const cands = useMemo(() => (draft?.graph ? candidateFields(draft.graph) : { positive: [], negative: [], seed: [] }), [draft?.graph]);
  const preview = draft?.graph ? resolveTargets({ ...draft, promptMode: 'auto', graph: draft.graph }) : null;
  const setRole = (role: Role, v: FieldRef | null) => draft && setDraft({ ...draft, [role]: v });
  const label = (f: EditableField) => `${f.nodeId} · ${f.title} · ${f.field}${f.preview ? ` = « ${f.preview} »` : ''}`;

  /** Menu de correspondance d'un rôle : automatique, (aucun), candidats détectés, puis tous les champs du bon type. */
  const roleSelect = (role: Role, title: string, kind: 'text' | 'seed') => {
    if (!draft) return null;
    const cur = draft[role];
    const value = cur === null || cur === undefined ? '' : cur.nodeId === '' ? '__none__' : enc(cur);
    const roleCands = role === 'promptMap' ? cands.positive : role === 'negativeMap' ? cands.negative : cands.seed;
    const pool = fields.filter((f) => f.kind === kind);
    const isCand = (f: EditableField) => roleCands.some((c) => same(c, f));
    const autoText = (() => {
      if (!preview) return '';
      const x = role === 'promptMap' ? preview.positive : role === 'negativeMap' ? preview.negative : null;
      if (role === 'seedMap') return roleCands[0] ? `${roleCands[0].nodeId} → ${roleCands[0].field}` : t('aucune trouvée');
      return x ? `${x.nodeId} → ${x.fields.join(' + ')}` : t('aucun trouvé');
    })();
    return (
      <div className="field">
        <label>{title}</label>
        <select
          className="select"
          data-field={`wf-${role}`}
          value={value}
          onChange={(e) => setRole(role, e.target.value === '' ? null : e.target.value === '__none__' ? { nodeId: '', field: '' } : dec(e.target.value))}
        >
          <option value="">{t('Automatique')} ({t('détecté')} : {autoText})</option>
          {role === 'negativeMap' && <option value="__none__">{t('Aucun prompt négatif')}</option>}
          {roleCands.length > 0 && (
            <optgroup label={t('Candidats détectés')}>
              {pool.filter(isCand).map((f) => (
                <option key={'c' + enc(f)} value={enc(f)}>
                  ★ {label(f)}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={kind === 'seed' ? t('Tous les champs de graine') : t('Tous les champs texte')}>
            {pool.map((f) => (
              <option key={enc(f)} value={enc(f)}>
                {label(f)}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
    );
  };

  const shown = fields.filter((f) => !filter || `${f.nodeId} ${f.title} ${f.classType} ${f.field}`.toLowerCase().includes(filter.toLowerCase()));
  const roleOf = (f: EditableField): string => {
    if (!draft) return '';
    const m = (r: FieldRef | null | undefined) => !!r && r.nodeId !== '' && same(r, f);
    if (m(draft.promptMap)) return t('positif');
    if (m(draft.negativeMap)) return t('négatif');
    if (m(draft.seedMap)) return t('graine');
    return '';
  };

  return (
    <div>
      <div className="section-title" style={{ marginTop: 18 }}>
        {t('Workflows')}
      </div>
      <p className="hint" style={{ marginTop: 0 }}>
        {t("Dans ComfyUI, exportez votre workflow avec « Save (API Format) » (Workflow → Export (API)), puis importez le fichier ici. À chaque génération, DACS écrit votre prompt, le prompt négatif et une graine neuve dans les champs choisis, puis envoie une requête neuve.")}
      </p>
      {workflows.map((w) => (
        <div key={w.id} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
          <Icon name="columns" size={15} style={{ marginTop: 3 }} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600 }} className="ellipsis">
              {w.name}
            </div>
            <div className="hint" data-field="wf-target">
              {Object.keys(w.graph).length} {t('nœuds')} · {t('prompt')} → {describeTargets(resolveTargets(w))}
            </div>
          </div>
          <button className="icon-btn sm" title={t('Modifier')} onClick={() => (setErr(''), setFilter(''), setDraft({ ...w, ...mapsOf(w), passStepsCfg: w.passStepsCfg !== false, json: JSON.stringify(w.graph, null, 1) }))}>
            <Icon name="edit" size={14} />
          </button>
          <button
            className="icon-btn sm"
            title={t('Supprimer')}
            onClick={async () => {
              if (await s.confirm(t('Supprimer le workflow « {name} » ?', { name: w.name }), true))
                s.updateSettings((st) => {
                  st.comfyWorkflows = st.comfyWorkflows.filter((x) => x.id !== w.id);
                  if (st.imageDefaults.workflowId === w.id) st.imageDefaults.workflowId = '';
                  if (st.videoDefaults.workflowId === w.id) st.videoDefaults.workflowId = '';
                });
            }}
          >
            <Icon name="trash" size={14} />
          </button>
        </div>
      ))}
      <button className="btn small" style={{ marginTop: 8 }} onClick={() => (setErr(''), setFilter(''), setDraft(emptyDraft()))}>
        <Icon name="upload" size={14} /> {t('Importer un workflow (format API)')}
      </button>

      {draft && (
        <Modal
          title={workflows.some((w) => w.id === draft.id) ? t('Modifier le workflow') : t('Importer un workflow ComfyUI')}
          icon="columns"
          wide
          onClose={() => setDraft(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDraft(null)}>
                {t('Annuler')}
              </button>
              <button className="btn primary" disabled={!draft.graph} onClick={save}>
                {t('Enregistrer')}
              </button>
            </>
          }
        >
          <div className="field">
            <label>{t('Nom')}</label>
            <input className="input" data-field="wf-name" value={draft.name} placeholder={t('Ex. : Qwen-Image, SDXL portrait, Flux dev…')} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <div className="field">
            <label>
              {t('JSON du workflow (format API)')}
              <span>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) loadJson(await f.text(), f.name.replace(/\.json$/i, ''));
                  }}
                />
                <button className="btn small" onClick={() => fileRef.current?.click()}>
                  <Icon name="upload" size={14} /> {t('Choisir un fichier…')}
                </button>
              </span>
            </label>
            <textarea className="textarea mono" data-field="wf-json" rows={5} value={draft.json} placeholder='{ "3": { "class_type": "KSampler", "inputs": { … } }, … }' onChange={(e) => loadJson(e.target.value)} />
            {draft.graph && (
              <div className="hint" style={{ color: 'var(--success)' }}>
                ✓ {t('Workflow valide : {n} nœuds, {f} champs éditables.', { n: Object.keys(draft.graph).length, f: fields.length })}
              </div>
            )}
          </div>

          {draft.graph && preview && (
            <>
              <div className="section-title">{t('Correspondances (mémorisées pour ce workflow)')}</div>
              <div className="grid-2">
                {roleSelect('promptMap', t('Prompt positif'), 'text')}
                {roleSelect('negativeMap', t('Prompt négatif'), 'text')}
              </div>
              <div className="grid-2">
                {roleSelect('seedMap', t('Graine'), 'seed')}
                <div className="field">
                  <label>{t('Options')}</label>
                  <Switch checked={draft.applySize} onChange={(v) => setDraft({ ...draft, applySize: v })} label={t('Appliquer la taille choisie (nœuds width/height)')} />
                  <Switch checked={draft.passStepsCfg !== false} onChange={(v) => setDraft({ ...draft, passStepsCfg: v })} label={t('Transmettre steps et CFG de DACS au sampler')} />
                </div>
              </div>
              <div className="hint" data-field="wf-detected" style={{ color: preview.positive || preview.usesMarker ? 'var(--success)' : 'var(--danger)' }}>
                {preview.positive || preview.usesMarker ? '✓ ' : '⚠ '}
                {describeTargets(preview)}
              </div>
              <div className="hint">{t('À chaque génération : graine neuve (aléatoire, ou celle saisie dans le panneau Image) dans le champ « Graine » et dans tous les champs seed / noise_seed.')}</div>

              {/* Images de référence → nœuds « Load Image » (même logique que le prompt), mémorisé par workflow */}
              <div className="section-title" style={{ marginTop: 18 }}>
                {t('Images de référence → nœuds image')}
              </div>
              {(() => {
                const detected = detectImageInputs(draft.graph);
                const maps: ImageMap[] = resolveImageMaps({ ...draft, promptMode: 'auto', graph: draft.graph });
                const auto = !draft.imageMaps?.length;
                const setMaps = (m: ImageMap[] | undefined) => setDraft({ ...draft, imageMaps: m });
                const slotLabel = (n: number) => (n < 0 ? t("Garder l'image du workflow") : t('Réf. {n}', { n: n + 1 }));
                const textFields = fields.filter((f) => f.kind === 'text' && !maps.some((m) => same(m, f)));
                return (
                  <div data-field="wf-image-maps">
                    {!detected.length && !maps.length && <div className="hint">{t('Aucun nœud « Load Image » détecté. Vous pouvez mapper un champ à la main ci-dessous.')}</div>}
                    {maps.map((m, i) => (
                      <div key={m.nodeId + m.field} className="row" style={{ marginBottom: 6 }}>
                        <span className="mono small" style={{ minWidth: 70 }}>
                          {m.nodeId}
                        </span>
                        <span className="small grow ellipsis">
                          {draft.graph![m.nodeId]?._meta?.title || draft.graph![m.nodeId]?.class_type} · {m.field}
                          <span className="muted"> = « {String(draft.graph![m.nodeId]?.inputs?.[m.field] ?? '')} »</span>
                        </span>
                        <select
                          className="select"
                          style={{ width: 'auto' }}
                          data-field={`wf-image-slot-${i}`}
                          value={m.slot}
                          onChange={(e) => setMaps(maps.map((x, j) => (j === i ? { ...x, slot: Number(e.target.value) } : x)))}
                        >
                          {[-1, 0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                            <option key={n} value={n}>
                              {slotLabel(n)}
                            </option>
                          ))}
                        </select>
                        {!auto && (
                          <button className="icon-btn sm" title={t('Retirer')} onClick={() => setMaps(maps.filter((_, j) => j !== i))}>
                            <Icon name="x" size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                    <div className="row wrap" style={{ marginTop: 4 }}>
                      <select
                        className="select"
                        style={{ maxWidth: 360 }}
                        value=""
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const r = dec(e.target.value);
                          setMaps([...maps, { ...r, slot: maps.length }]);
                        }}
                      >
                        <option value="">{t('Mapper un autre champ à une image…')}</option>
                        {textFields.map((f) => (
                          <option key={enc(f)} value={enc(f)}>
                            {label(f)}
                          </option>
                        ))}
                      </select>
                      <span className="badge">{auto ? t('automatique') : t('manuel')}</span>
                      {!auto && (
                        <button className="btn small ghost" onClick={() => setMaps(undefined)}>
                          <Icon name="reset" size={12} /> {t('Revenir à l\'automatique')}
                        </button>
                      )}
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <RefImagesPicker ids={draft.refImageIds || []} onChange={(ids) => setDraft({ ...draft, refImageIds: ids })} hint={t('Images de référence mémorisées avec ce workflow (Réf. 1, Réf. 2…). À la génération, chacune est téléversée dans ComfyUI puis placée dans son nœud.')} />
                    </div>
                  </div>
                );
              })()}

              <details style={{ marginTop: 14 }} open={fields.length <= 40}>
                <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('Tous les champs éditables ({n})', { n: fields.length })}</summary>
                <input className="input" style={{ margin: '8px 0', maxWidth: 320 }} placeholder={t('Filtrer (ID, titre, champ)…')} value={filter} onChange={(e) => setFilter(e.target.value)} />
                <div className="table-scroll" style={{ maxHeight: 300 }}>
                  <table className="model-table" data-field="wf-fields">
                    <thead>
                      <tr>
                        <th>{t('Nœud')}</th>
                        <th>{t('Titre / type')}</th>
                        <th>{t('Champ')}</th>
                        <th>{t('Valeur')}</th>
                        <th>{t('Utiliser comme')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((f) => (
                        <tr key={enc(f)}>
                          <td className="mono">{f.nodeId}</td>
                          <td>
                            {f.title}
                            {f.title !== f.classType && <div className="hint">{f.classType}</div>}
                          </td>
                          <td className="mono">{f.field}</td>
                          <td className="hint" style={{ maxWidth: 200, wordBreak: 'break-word' }}>
                            {f.preview}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {roleOf(f) ? (
                              <span className="badge green">{roleOf(f)}</span>
                            ) : f.kind === 'seed' ? (
                              <button className="btn small" onClick={() => setRole('seedMap', { nodeId: f.nodeId, field: f.field })}>
                                → {t('graine')}
                              </button>
                            ) : (
                              <>
                                <button className="btn small" onClick={() => setRole('promptMap', { nodeId: f.nodeId, field: f.field })}>
                                  → {t('positif')}
                                </button>{' '}
                                <button className="btn small" onClick={() => setRole('negativeMap', { nodeId: f.nodeId, field: f.field })}>
                                  → {t('négatif')}
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <div className="hint" style={{ marginTop: 8 }}>{t('Marqueurs possibles dans le workflow : %prompt%, %negative%, %seed%, %width%, %height%, %steps%, %cfg%, %count%.')}</div>
            </>
          )}
          {err && <div className="error-box" style={{ marginTop: 10 }}>{err}</div>}
        </Modal>
      )}
    </div>
  );
}
