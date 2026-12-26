import { Fragment, useEffect, useMemo, useState } from 'react';

interface KatexGlobal {
  renderToString: (tex: string, options?: Record<string, unknown>) => string;
}

interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

interface PlainMathToken {
  text: string;
  italic: boolean;
}

interface MathTextProps {
  text: string | null | undefined;
  className?: string;
}

const KATEX_CSS_URL = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
const KATEX_JS_URL = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';

const PLAIN_MATH_ALLOWED_RE = /^[0-9a-zA-Z\s.,;:()[\]+\-*/=<>%!?'"×÷±≤≥≠≈·−]+$/;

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

// Cek apakah isi $...$ hanya angka/variabel/operator sederhana (termasuk koma {,} & titik {.})
// yang aman dirender memakai font Sans-Serif UI. Jika mengandung \frac, \sqrt, ^, _, dll.,
// kembalikan null agar tetap dirender KaTeX.
function tryNormalizePlainInlineMath(raw: string): string | null {
  const cleanedBraces = raw
    .replace(/\{,\}/g, ',')
    .replace(/\{\.\}/g, '.');

  if (/[\^_{}&~#]/.test(cleanedBraces)) return null;

  const normalized = cleanedBraces
    .replace(/\\%/g, '%')
    .replace(/\\times(?![a-zA-Z])/g, '×')
    .replace(/\\div(?![a-zA-Z])/g, '÷')
    .replace(/\\pm(?![a-zA-Z])/g, '±')
    .replace(/\\cdot(?![a-zA-Z])/g, '·')
    .replace(/\\leq?(?![a-zA-Z])/g, '≤')
    .replace(/\\geq?(?![a-zA-Z])/g, '≥')
    .replace(/\\neq?(?![a-zA-Z])/g, '≠')
    .replace(/\\approx(?![a-zA-Z])/g, '≈')
    .replace(/\\(?:qquad|quad|[,;: ])/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized.includes('\\')) return null;
  if (!normalized) return '';
  if (!PLAIN_MATH_ALLOWED_RE.test(normalized)) return null;

  return normalized;
}

// Pisahkan variabel huruf tunggal (mis. p, x, y) agar tetap miring tipis, sedangkan angka & satuan (Rp, cm) tegak
function tokenizePlainMath(text: string): PlainMathToken[] {
  const tokens: PlainMathToken[] = [];
  let i = 0;

  while (i < text.length) {
    if (/[a-zA-Z]/.test(text[i])) {
      let j = i;
      while (j < text.length && /[a-zA-Z]/.test(text[j])) {
        j++;
      }
      const word = text.slice(i, j);
      tokens.push({ text: word, italic: word.length === 1 });
      i = j;
    } else {
      let j = i;
      while (j < text.length && !/[a-zA-Z]/.test(text[j])) {
        j++;
      }
      tokens.push({ text: text.slice(i, j), italic: false });
      i = j;
    }
  }

  return tokens;
}

// Render KaTeX kompleks (pecahan, pangkat, akar) memakai font resmi KaTeX_SansSerif (\mathsf)
// dengan pengaman fallback otomatis jika rumus mengandung lingkungan khusus (matriks/aligned/cases)
function renderKatexSansSerif(katex: KatexGlobal, tex: string, isDisplay: boolean): string {
  const hasUnsupportedEnvOrFont =
    /\\begin\{|\\\\|&|\\(mathbf|mathit|mathcal|mathbb|mathfrak|mathscr|mathsf|mathrm)\b/.test(tex);

  if (!hasUnsupportedEnvOrFont) {
    try {
      const sansTex = `\\mathsf{${tex.replace(/\\text\{/g, '\\textsf{')}}`;
      return katex.renderToString(sansTex, {
        displayMode: isDisplay,
        throwOnError: true,
        strict: 'ignore',
        trust: false,
      });
    } catch {
      // Fallback aman ke render standar bila ekspresi tidak kompatibel dengan \mathsf
    }
  }

  return katex.renderToString(tex, {
    displayMode: isDisplay,
    throwOnError: false,
    strict: 'ignore',
    trust: false,
  });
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

  const segments = useMemo(() => {
    if (!hasMathSyntax) return null;
    return parseMathSegments(safeText);
  }, [safeText, hasMathSyntax]);

  // Hanya muat skrip KaTeX CDN bila benar-benar ada rumus kompleks (hemat kecepatan render di HP)
  const needsKatex = useMemo(() => {
    if (!segments) return false;
    return segments.some(
      (seg) =>
        seg.type === 'display' ||
        (seg.type === 'inline' && tryNormalizePlainInlineMath(seg.content) === null)
    );
  }, [segments]);

  const [katexReady, setKatexReady] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(getKatex()) : false
  );

  useEffect(() => {
    if (!needsKatex || katexReady) return;
    return ensureKatexLoaded(() => setKatexReady(true));
  }, [needsKatex, katexReady]);

  if (!safeText) return null;

  if (!hasMathSyntax || !segments) {
    return <span className={className}>{safeText}</span>;
  }

  const katex = katexReady ? getKatex() : undefined;

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <Fragment key={idx}>{seg.content}</Fragment>;
        }

        if (seg.type === 'inline') {
          const plainNormalized = tryNormalizePlainInlineMath(seg.content);
          if (plainNormalized !== null) {
            const tokens = tokenizePlainMath(plainNormalized);
            return (
              <span key={idx}>
                {tokens.map((tok, tIdx) =>
                  tok.italic ? (
                    <em key={tIdx} className="italic">
                      {tok.text}
                    </em>
                  ) : (
                    <Fragment key={tIdx}>{tok.text}</Fragment>
                  )
                )}
              </span>
            );
          }
        }

        if (!katex) {
          return (
            <code key={idx} className="font-mono text-[0.9em] text-slate-600">
              {seg.content}
            </code>
          );
        }

        try {
          const html = renderKatexSansSerif(katex, seg.content, seg.type === 'display');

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
              className="mx-[1px] align-baseline [&_.katex]:text-[1.03em]"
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
