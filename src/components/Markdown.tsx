/**
 * Rendu Markdown complet : GFM (tableaux, cases, barré), maths LaTeX (KaTeX),
 * blocs de code avec coloration syntaxique (highlight.js) et bouton copier.
 */
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';
import { useT } from '../i18n';
import { copyText, download } from '../lib/util';
import { Icon } from './Icon';

/** Récupère le texte brut d'un arbre React (pour copier le code). */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object' && 'props' in (node as any)) return textOf((node as any).props.children);
  return '';
}

const EXT: Record<string, string> = { python: 'py', javascript: 'js', typescript: 'ts', bash: 'sh', shell: 'sh', markdown: 'md', rust: 'rs', ruby: 'rb', csharp: 'cs', kotlin: 'kt' };

function CodeBlock({ children, className }: { children: ReactNode; className?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const lang = /language-([\w+#-]+)/.exec(className || '')?.[1] || '';
  const code = textOf(children).replace(/\n$/, '');
  return (
    <div className="code-block">
      <div className="code-head">
        <span>{lang || 'texte'}</span>
        <span className="row" style={{ gap: 2 }}>
          <button className="btn ghost small" title={t('Télécharger')} onClick={() => download(`code.${EXT[lang] || lang || 'txt'}`, code)}>
            <Icon name="download" size={14} />
          </button>
          <button
            className="btn ghost small"
            onClick={async () => {
              await copyText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            <Icon name={copied ? 'check' : 'copy'} size={14} />
            {copied ? t('Copié') : t('Copier')}
          </button>
        </span>
      </div>
      <pre>
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

/**
 * Tableau dans un conteneur à défilement horizontal. Une ombre apparaît sur le bord gauche et/ou
 * droit seulement quand le tableau déborde vraiment (écrans étroits) : sur grand écran, rien ne change.
 */
function ScrollTable({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const left = max > 1 && el.scrollLeft > 1;
      const right = max > 1 && el.scrollLeft < max - 1;
      setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, []);
  return (
    <div className={`table-outer ${edges.left ? 'shadow-left' : ''} ${edges.right ? 'shadow-right' : ''}`}>
      <div className="table-wrap" ref={ref}>
        <table>{children}</table>
      </div>
    </div>
  );
}

/** Les modèles écrivent souvent \( \) et \[ \] : on convertit en $ et $$ pour remark-math. */
function normalizeMath(s: string) {
  return s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `\n$$\n${m}\n$$\n`).replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m}$`);
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: true }]]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }], [rehypeKatex, { throwOnError: false, strict: false }]]}
        components={{
          pre: ({ children }) => {
            const child: any = Array.isArray(children) ? children[0] : children;
            return <CodeBlock className={child?.props?.className}>{child?.props?.children}</CodeBlock>;
          },
          table: ({ children }) => <ScrollTable>{children}</ScrollTable>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {normalizeMath(text)}
      </ReactMarkdown>
    </div>
  );
});
