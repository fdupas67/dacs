/**
 * Rendu Markdown complet : GFM (tableaux, cases, barré), maths LaTeX (KaTeX),
 * blocs de code avec coloration syntaxique (highlight.js) et bouton copier.
 */
import { memo, useState, type ReactNode } from 'react';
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
          table: ({ children }) => (
            <div className="table-wrap">
              <table>{children}</table>
            </div>
          ),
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
