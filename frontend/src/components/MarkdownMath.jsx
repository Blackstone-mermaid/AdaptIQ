import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'

/**
 * Normalize common LLM LaTeX delimiters (\[...\], \(...\)) into
 * remark-math compatible $$...$$ and $...$ without touching fenced code blocks.
 */
function normalizeMath(raw = '') {
  if (!raw) return ''
  const parts = String(raw).split(/(```[\s\S]*?```)/g)
  return parts.map((chunk, idx) => {
    if (idx % 2 === 1) return chunk // leave fenced code blocks untouched
    return chunk
      // \[ ... \] -> $$ ... $$
      .replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => `\n$$\n${inner.trim()}\n$$\n`)
      // \( ... \) -> $ ... $
      .replace(/\\\(([\s\S]*?)\\\)/g, (_, inner) => `$${inner.trim()}$`)
      // LaTeX environments -> display math even if an LLM omitted delimiters.
      .replace(/\\begin\{(aligned|align|equation|gather)\*?\}([\s\S]*?)\\end\{\1\*?\}/g,
        (_, env, inner) => `\n$$\n\\begin{${env}}${inner}\\end{${env}}\n$$\n`)
  }).join('')
}

export default function MarkdownMath({ content = '', className = '' }) {
  const normalized = normalizeMath(content)
  return (
    <div className={`study-doc math-content ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false }]]}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  )
}
