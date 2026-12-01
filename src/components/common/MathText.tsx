import { useEffect, useMemo, useState } from 'react';

interface KatexGlobal {
  renderToString: (tex: string, options?: Record<string, unknown>) => string;
}

interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

interface MathTextProps {
  text: string | null | undefined;
  className?: string;
}

const KATEX_CSS_URL = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
const KATEX_JS_URL = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';

function getKatex(): KatexGlobal | undefined {
  return (window as unknown as { katex?: KatexGlobal }).katex;
}

function ensureKatexLoaded(onReady: () => void) {
  if (typeof window === 'undefined') return;
  if (getKatex()) {
    onReady();
    return;
  }

  // Pastikan CSS KaTeX terpasang jika belum dimasukkan di index.html
  if (!document.querySelector('link[href*="katex"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = KATEX_CSS_URL;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }

  let script = document.querySelector<HTMLScriptElement>('script[src*="katex"]');
  if (!script) {
    script = document.createElement('script');
    script.src = KATEX_JS_URL;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    document.head.appendChild(script);
  }

  const handleLoad = () => {
    if (getKatex()) onReady();
  };

  script.addEventListener('load', handleLoad);

  // Cadangan apabila script selesai dimuat tepat sebelum listener terpasang
  const timer = window.setInterval(() => {
    if (getKatex()) {
      window.clearInterval(timer);
      onReady();
    }
  }, 120);

  return () => {
    script?.removeEventListener('load', handleLoad);
    window.clearInterval(timer);
  };
}

// Tokenizer aman (tanpa regex lookbehind) untuk memisahkan teks biasa, $...$, dan $$...$$
function parseMathSegments(input: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let textBuffer = '';
  let i = 0;
  const len = input.length;

  const flushText = () => {
    if (textBuffer) {
      segments.push({ type: 'text', content: textBuffer });
      textBuffer = '';
    }
  };

  while (i < len) {
    // Tanda \$ yang di-escape ditampilkan sebagai karakter $ biasa
    if (input[i] === '\\' && i + 1 < len && input[i + 1] === '$') {
      textBuffer += '$';
      i += 2;
      continue;
    }

    // Mode Display Math: $$...$$
    if (input[i] === '$' && i + 1 < len && input[i + 1] === '$') {
      let end = -1;
      let j = i + 2;
      while (j < len - 1) {
        if (input[j] === '\\') {
          j += 2;
          continue;
        }
        if (input[j] === '$' && input[j + 1] === '$') {
          end = j;
          break;
        }
        j++;
      }

      if (end !== -1 && end > i + 2) {
        flushText();
        segments.push({ type: 'display', content: input.slice(i + 2, end).trim() });
        i = end + 2;
        continue;
      }
    }

    // Mode Inline Math: $...$ (tidak diawali/diakhiri spasi & tidak lintas baris baru)
    if (input[i] === '$' && i + 1 < len && input[i + 1] !== '$' && !/\s/.test(input[i + 1])) {
      let end = -1;
      let j = i + 1;
      while (j < len) {
        if (input[j] === '\\') {
          j += 2;
          continue;
        }
        if (input[j] === '\n') {
          break;
        }
        if (input[j] === '$' && !/\s/.test(input[j - 1])) {
          end = j;
          break;
        }
        j++;
      }

      if (end !== -1 && end > i + 1) {
        flushText();
        segments.push({ type: 'inline', content: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    textBuffer += input[i];
    i++;
  }

  flushText();
  return segments;
}

export default function MathText({ text, className = '' }: MathTextProps) {
  const safeText = typeof text === 'string' ? text : '';
  const hasMathSyntax = safeText.includes('$');
  const [katexReady, setKatexReady] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(getKatex()) : false
  );

  useEffect(() => {
    if (!hasMathSyntax || katexReady) return;
    return ensureKatexLoaded(() => setKatexReady(true));
  }, [hasMathSyntax, katexReady]);

  const segments = useMemo(() => {
    if (!hasMathSyntax) return null;
    return parseMathSegments(safeText);
  }, [safeText, hasMathSyntax]);

  if (!safeText) return null;

  if (!hasMathSyntax || !segments) {
    return <span className={className}>{safeText}</span>;
  }

  const katex = katexReady ? getKatex() : undefined;

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <span key={idx}>{seg.content}</span>;
        }

        if (!katex) {
          return (
            <code key={idx} className="font-mono text-[0.9em] text-slate-600">
              {seg.content}
            </code>
          );
        }

        try {
          const html = katex.renderToString(seg.content, {
            displayMode: seg.type === 'display',
            throwOnError: false,
            strict: 'ignore',
            trust: false,
          });

          if (seg.type === 'display') {
            return (
              <span
                key={idx}
                className="block my-2 overflow-x-auto max-w-full py-1"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }

          return (
            <span
              key={idx}
              className="mx-0.5 align-baseline [&_.katex]:text-[1.06em]"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <span key={idx}>{seg.content}</span>;
        }
      })}
    </span>
  );
}
