import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js';
import { Check, Copy } from 'lucide-react';

function CodeBlock({ language, code }: { language?: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const highlighted = (() => {
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(code, { language }).value;
      }
      return hljs.highlightAuto(code).value;
    } catch {
      return code
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
  })();

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-white/10 bg-[#05050b]">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 bg-white/[0.03] text-xs text-slate-400">
        <span className="font-mono lowercase">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono studio-scrollbar">
        <code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted }} />
      </pre>
    </div>
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="text-[14.5px] leading-7 text-slate-200 space-y-2.5 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className="text-xl font-semibold text-white mt-4 mb-2 font-display">{children}</h1>,
          h2: ({ children }) => <h2 className="text-lg font-semibold text-white mt-3.5 mb-1.5 font-display">{children}</h2>,
          h3: ({ children }) => <h3 className="text-base font-semibold text-white mt-3 mb-1 font-display">{children}</h3>,
          p: ({ children }) => <p className="text-slate-200 leading-7">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 text-slate-200">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1 text-slate-200">{children}</ol>,
          blockquote: ({ children }) => (
            <blockquote className="px-4 py-2 my-2 rounded-lg bg-white/[0.04] border border-white/10 text-slate-300 italic">
              {children}
            </blockquote>
          ),
          a: ({ href, children }) => {
            const safe = href && /^(https?:|mailto:)/i.test(href) ? href : '#';
            return (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="text-violet-400 hover:text-violet-300 underline underline-offset-2"
              >
                {children}
              </a>
            );
          },
          table: ({ children }) => (
            <div className="overflow-x-auto my-3 rounded-lg border border-white/10">
              <table className="w-full text-sm text-left border-collapse">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="px-3 py-2 bg-white/[0.06] font-semibold text-white border-b border-white/10">{children}</th>,
          td: ({ children }) => <td className="px-3 py-2 border-b border-white/[0.06] text-slate-300">{children}</td>,
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || '');
            const text = String(children ?? '').replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1]} code={text} />;
            }
            return (
              <code
                {...props}
                className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-200 font-mono text-[13px]"
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
