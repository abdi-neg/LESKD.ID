import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  FileText,
  X,
  Check,
  AlertCircle,
  Download,
  Loader2,
  ChevronDown,
  ChevronUp,
  Eye,
  Package,
  ClipboardPaste,
  Sparkles
} from 'lucide-react';
import mammoth from 'mammoth';
import { Category, AnswerOption, PackageType } from '../../types';
import { supabase } from '../../lib/supabase';
import MathText from '../common/MathText';

interface ParsedQuestion {
  category: Category;
  sub_category: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e: string;
  correct_answer: AnswerOption;
  explanation: string;
  package_id: string;
  points_a?: any;
  points_b?: any;
  points_c?: any;
  points_d?: any;
  points_e?: any;
}

const PKG_CATEGORIES: Record<PackageType, Category[]> = {
  MINI_TIU: ['TIU'],
  MINI_TWK: ['TWK'],
  MINI_TKP: ['TKP'],
  TO_SUBKATEGORI: ['TWK', 'TIU', 'TKP'],
  FULL: ['TIU', 'TWK', 'TKP'],
};

interface Props {
  packageId: string;
  packageType: PackageType;
  onImported: () => void;
}

const CATEGORY_LABELS: Record<Category, string> = {
  TIU: 'TIU',
  TWK: 'TWK',
  TKP: 'TKP',
};

const CAT_COLORS: Record<Category, string> = {
  TIU: 'bg-blue-100 text-blue-700',
  TWK: 'bg-emerald-100 text-emerald-700',
  TKP: 'bg-amber-100 text-amber-700',
};

// Karakter garis tegak (ASCII 124) dibuat via fungsi agar aman dari konversi teks LaTeX
const PIPE_CHAR = String.fromCharCode(124);
const MARKER_PATTERN = ['A', 'B', 'C', 'D', 'E', 'KUNCI', 'PEMBAHASAN', 'SOAL', 'SUB_KATEGORI'].join(PIPE_CHAR);

function parseDocxText(rawText: string, category: Category): { questions: ParsedQuestion[]; errors: string[] } {
  const questions: ParsedQuestion[] = [];
  const errors: string[] = [];

  const normalizedText = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim();

  const rawBlocks = normalizedText.split(/\[SOAL\]/i);
  const questionBlocks = rawBlocks.filter((b) => b.includes('[A]') && b.includes('[B]') && b.includes('[C]'));

  if (questionBlocks.length === 0) {
    errors.push('Tidak ada soal valid yang ditemukan. Pastikan format dokumen menggunakan penanda [SOAL] dan pilihan jawaban [A] sampai [E].');
    return { questions, errors };
  }

  questionBlocks.forEach((block, idx) => {
    const lineNum = idx + 1;
    try {
      const extract = (marker: string): string => {
        const regex = new RegExp(`\\[${marker}\\]([\\s\\S]*?)(?=\\[(?:${MARKER_PATTERN})\\]${PIPE_CHAR}$)`, 'i');
        const match = block.match(regex);
        return match ? match[1].trim() : '';
      };

      const extractedSub = extract('SUB_KATEGORI');
      const rawSub = extractedSub ? extractedSub : 'Umum';
      const sub_category = rawSub.split('\n')[0].trim();

      let question_text = block.split(/\[A\]/i)[0].trim();
      question_text = question_text.replace(/\[SUB_KATEGORI\][^\n]*/i, '').trim();

      let rawA = extract('A');
      let rawB = extract('B');
      let rawC = extract('C');
      let rawD = extract('D');
      let rawE = extract('E');
      const rawKunci = extract('KUNCI').toUpperCase().trim();
      const explanation = extract('PEMBAHASAN');

      if (!question_text) {
        errors.push(`Soal #${lineNum}: teks soal tidak ditemukan.`);
        return;
      }

      const allOptionsPresent = Boolean(rawA && rawB && rawC && rawD && rawE);
      if (!allOptionsPresent) {
        errors.push(`Soal #${lineNum}: satu atau lebih pilihan jawaban (A-E) tidak lengkap.`);
        return;
      }

      if (category !== 'TKP' && !['A', 'B', 'C', 'D', 'E'].includes(rawKunci)) {
        errors.push(`Soal #${lineNum}: kunci jawaban "${rawKunci}" tidak valid untuk TIU/TWK. Gunakan A, B, C, D, atau E.`);
        return;
      }

      let pA: any = null;
      let pB: any = null;
      let pC: any = null;
      let pD: any = null;
      let pE: any = null;

      if (category === 'TKP') {
        const parseOpsiPoin = (rawOpsi: string, label: string) => {
          if (rawOpsi.includes(PIPE_CHAR)) {
            const parts = rawOpsi.split(PIPE_CHAR);
            const teks = parts[0].trim();
            const matchPoin = parts[1].match(/\d+/);
            const poin = matchPoin ? parseInt(matchPoin[0], 10) : 0;
            return { teks, poin };
          }
          errors.push(`Soal #${lineNum} (Opsi ${label}): Format poin pemisah tidak ditemukan. Diatur otomatis ke 0 poin.`);
          return { teks: rawOpsi, poin: 0 };
        };

        const resA = parseOpsiPoin(rawA, 'A'); rawA = resA.teks; pA = resA.poin;
        const resB = parseOpsiPoin(rawB, 'B'); rawB = resB.teks; pB = resB.poin;
        const resC = parseOpsiPoin(rawC, 'C'); rawC = resC.teks; pC = resC.poin;
        const resD = parseOpsiPoin(rawD, 'D'); rawD = resD.teks; pD = resD.poin;
        const resE = parseOpsiPoin(rawE, 'E'); rawE = resE.teks; pE = resE.poin;
      }

      const resolvedAnswer = category === 'TKP' ? (rawKunci ? rawKunci : 'A') : rawKunci;

      questions.push({
        category,
        sub_category,
        question_text,
        option_a: rawA,
        option_b: rawB,
        option_c: rawC,
        option_d: rawD,
        option_e: rawE,
        correct_answer: resolvedAnswer as AnswerOption,
        explanation,
        package_id: '',
        points_a: pA,
        points_b: pB,
        points_c: pC,
        points_d: pD,
        points_e: pE,
      });
    } catch {
      errors.push(`Soal #${lineNum}: gagal diparse.`);
    }
  });

  return { questions, errors };
}

function detectSuggestedCategory(rawText: string): Category | null {
  // 1. Rumus LaTeX matematika -> indikasi kuat TIU
  if (/\\(?:frac|sqrt|times|div|cdot|pm|leq|geq)\b/.test(rawText)) {
    return 'TIU';
  }

  // 2. Prioritaskan tag [SUB_KATEGORI] agar tidak salah tebak dari kosakata umum (misal "Deretan")
  const subRegex = /\[SUB_KATEGORI\]\s*([^\n]+)/gi;
  const subCategories: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = subRegex.exec(rawText)) !== null) {
    subCategories.push(match[1].trim());
  }

  if (subCategories.length > 0) {
    const joinedSub = subCategories.join(' ');
    if (/\b(?:berhitung|numerik|silogisme|deret|analogi|figural|analitis|perbandingan|aritmetika|aljabar|eksponen|pecahan|kecepatan|peluang|statistika)\b/i.test(joinedSub)) {
      return 'TIU';
    }
    if (/\b(?:bahasa negara|bahasa indonesia|nasionalisme|integritas|bela negara|pilar negara|pancasila|uud|nkri|bhinneka|bhineka|sejarah|tata negara)\b/i.test(joinedSub)) {
      return 'TWK';
    }
    if (/\b(?:pelayanan publik|jejaring kerja|sosial budaya|profesionalisme|anti\s*radikalisme|teknologi informasi|tik)\b/i.test(joinedSub)) {
      return 'TKP';
    }
  }

  // 3. Fallback pemeriksaan isi soal dengan batas kata & frasa spesifik TIU
  if (/\b(?:berhitung cepat|silogisme|deret angka|deret bilangan|deret huruf|kemampuan numerik|eksponen|aljabar|aritmetika)\b/i.test(rawText)) {
    return 'TIU';
  }

  return null;
}

function downloadTemplate(category: Category) {
  const fileUrl = `/templates/Template_${category}.docx`;
  const a = document.createElement('a');
  a.href = fileUrl;
  a.download = `Template_${category}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export default function DocxImporter({ packageId, packageType, onImported }: Props) {
  const allowedCategories = PKG_CATEGORIES[packageType] ?? ['TWK', 'TIU', 'TKP'];
  const [category, setCategory] = useState<Category>(allowedCategories[0]);
  const [inputMode, setInputMode] = useState<'paste' | 'file'>('paste');
  const [pastedText, setPastedText] = useState('');
  const [lastRawText, setLastRawText] = useState('');
  const [parsedQuestions, setParsedQuestions] = useState<ParsedQuestion[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [parsing, setParsing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const nextAllowed = PKG_CATEGORIES[packageType] ?? ['TWK', 'TIU', 'TKP'];
    if (!nextAllowed.includes(category)) {
      setCategory(nextAllowed[0]);
    }
  }, [packageType, category]);

  function runParse(rawText: string, targetCategory: Category) {
    if (!rawText.trim()) {
      setParsedQuestions([]);
      setParseErrors([]);
      return;
    }

    const { questions, errors } = parseDocxText(rawText, targetCategory);
    const withPkg = questions.map((q) => ({ ...q, package_id: packageId }));
    setParsedQuestions(withPkg);
    setParseErrors(errors);
    setSavedCount(null);
  }

  function handleCategoryChange(nextCat: Category) {
    setCategory(nextCat);
    if (lastRawText.trim()) {
      runParse(lastRawText, nextCat);
    } else {
      setParsedQuestions([]);
      setParseErrors([]);
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParsedQuestions([]);
    setParseErrors([]);
    setSavedCount(null);
    setParsing(true);

    try {
      let extractedText = '';
      if (file.name.toLowerCase().endsWith('.txt')) {
        extractedText = await file.text();
      } else {
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        extractedText = result.value;
      }

      setLastRawText(extractedText);
      runParse(extractedText, category);
    } catch {
      setParseErrors(['Gagal membaca file. Pastikan format file adalah .docx atau .txt yang valid.']);
    } finally {
      setParsing(false);
    }
  }

  function handleParsePastedText() {
    setLastRawText(pastedText);
    runParse(pastedText, category);
  }

  async function handleSave() {
    if (parsedQuestions.length === 0) return;
    if (parseErrors.length > 0) {
      if (!window.confirm('Ada beberapa kesalahan format. Tetap simpan soal yang berhasil dibaca?')) {
        return;
      }
    }
    setSaving(true);
    const { error } = await supabase.from('questions').insert(parsedQuestions);
    if (!error) {
      setSavedCount(parsedQuestions.length);
      setParsedQuestions([]);
      setParseErrors([]);
      setFileName('');
      setPastedText('');
      setLastRawText('');
      setExpandedIdx(null);
      if (fileRef.current) fileRef.current.value = '';
      onImported();
    } else {
      setParseErrors([`Gagal menyimpan ke database: ${error.message}`]);
    }
    setSaving(false);
  }

  function reset() {
    setParsedQuestions([]);
    setParseErrors([]);
    setFileName('');
    setPastedText('');
    setLastRawText('');
    setSavedCount(null);
    setExpandedIdx(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  const suggestedCategory = lastRawText.length > 0 ? detectSuggestedCategory(lastRawText) : null;
  const showCategoryWarning =
    suggestedCategory !== null &&
    allowedCategories.includes(suggestedCategory) &&
    category !== suggestedCategory;

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-[#1e3a8a]/10 rounded-xl flex items-center justify-center">
            <FileText className="w-5 h-5 text-[#1e3a8a]" />
          </div>
          <div>
            <h3 className="font-bold text-gray-800">Import Soal (Teks LaTeX / Word)</h3>
            <p className="text-xs text-gray-500">Mendukung rumus matematika $...$ (pecahan, akar, pangkat) secara otomatis</p>
          </div>
        </div>

        {/* Switch Mode: Tempel Teks vs Upload File Word */}
        <div className="flex bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setInputMode('paste')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              inputMode === 'paste'
                ? 'bg-white text-[#1e3a8a] shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Tempel Teks
          </button>
          <button
            type="button"
            onClick={() => setInputMode('file')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              inputMode === 'file'
                ? 'bg-white text-[#1e3a8a] shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Word (.docx)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Package className="w-4 h-4 text-gray-400" />
          <span className="text-sm font-medium text-gray-700">Kategori soal:</span>
          {allowedCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => handleCategoryChange(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors
                ${category === cat ? CAT_COLORS[cat] + ' ring-2 ring-offset-1 ring-current' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
          {allowedCategories.length === 1 && (
            <span className="text-xs text-gray-400">(sesuai tipe paket)</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => downloadTemplate(category)}
          className="flex items-center gap-1.5 text-xs font-semibold text-[#1e3a8a] bg-[#1e3a8a]/10 hover:bg-[#1e3a8a]/20 px-3 py-1.5 rounded-lg transition-colors ml-auto"
        >
          <Download className="w-3.5 h-3.5" />
          Unduh Template
        </button>
      </div>

      {/* Peringatan pintar berbasis [SUB_KATEGORI] & simbol matematika */}
      {showCategoryWarning && suggestedCategory && (
        <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-800">
            <Sparkles className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>
              Terdeteksi materi <strong>{suggestedCategory}</strong>, tetapi kategori terpilih saat ini masih <strong>{category}</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleCategoryChange(suggestedCategory)}
            className="text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 rounded-lg transition-colors"
          >
            Ubah ke {suggestedCategory}
          </button>
        </div>
      )}

      {inputMode === 'paste' ? (
        <div className="space-y-3">
          <textarea
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            rows={7}
            placeholder={'Tempel blok soal berformat [SOAL], [SUB_KATEGORI], [A]-[E], [KUNCI], [PEMBAHASAN] di sini...\nRumus seperti $\\frac{3}{4}$ atau $4\\sqrt{5}$ akan langsung dirender otomatis.'}
            className="w-full border border-gray-200 rounded-2xl p-4 text-xs font-mono text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a] bg-slate-50/50"
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-[11px] text-gray-400">
              Tips: Untuk soal matematika, cukup tempel format <code>$...$</code> tanpa perlu mengubah ke Equation Word.
            </p>
            <div className="flex gap-2">
              {pastedText && (
                <button
                  type="button"
                  onClick={reset}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Bersihkan
                </button>
              )}
              <button
                type="button"
                disabled={!pastedText.trim()}
                onClick={handleParsePastedText}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1e3a8a] hover:bg-[#1e40af] text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                <Eye className="w-3.5 h-3.5" />
                Proses & Pratinjau Soal
              </button>
            </div>
          </div>
        </div>
      ) : !fileName ? (
        <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-gray-300 rounded-2xl cursor-pointer hover:border-[#1e3a8a] hover:bg-blue-50/30 transition-colors">
          <Upload className="w-8 h-8 text-gray-300 mb-2" />
          <span className="text-sm font-medium text-gray-500">Klik untuk upload file Word atau Teks</span>
          <span className="text-xs text-gray-400 mt-0.5">.docx / .txt — gunakan teks $...$ untuk rumus (bukan Equation Word)</span>
          <input ref={fileRef} type="file" accept=".docx,.doc,.txt" onChange={handleFile} className="hidden" />
        </label>
      ) : (
        <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3">
          <FileText className="w-5 h-5 text-[#1e3a8a] flex-shrink-0" />
          <span className="text-sm font-medium text-gray-700 flex-1 truncate">{fileName}</span>
          <button type="button" onClick={reset} className="text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {parsing && (
        <div className="flex items-center gap-2 mt-3 text-sm text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Membaca file...
        </div>
      )}

      {parseErrors.length > 0 && (
        <div className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
            <span className="text-sm font-semibold text-red-700">{parseErrors.length} peringatan/kesalahan</span>
          </div>
          {parseErrors.map((err, i) => (
            <p key={i} className="text-xs text-red-600 pl-6">{err}</p>
          ))}
        </div>
      )}

      {savedCount !== null && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-2"
        >
          <Check className="w-4 h-4 text-[#10b981]" />
          <span className="text-sm font-semibold text-emerald-700">{savedCount} soal berhasil disimpan ke database!</span>
        </motion.div>
      )}

      {parsedQuestions.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-gray-500" />
              <span className="text-sm font-semibold text-gray-700">
                Pratinjau — {parsedQuestions.length} soal berhasil dibaca
              </span>
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${CAT_COLORS[category]}`}>
                {category}
              </span>
            </div>
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {parsedQuestions.map((q, i) => (
              <div key={i} className="bg-gray-50 border border-gray-200 rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}
                  className="w-full flex items-center gap-3 p-3 text-left hover:bg-gray-100 transition-colors"
                >
                  <span className="w-6 h-6 bg-[#1e3a8a] text-white rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0">
                    {i + 1}
                  </span>
                  <div className="text-sm text-gray-700 font-medium flex-1 line-clamp-2">
                    <MathText text={q.question_text} />
                  </div>

                  <span className="text-xs font-bold bg-gray-200 text-gray-600 px-2 py-0.5 rounded border border-gray-300 flex-shrink-0 uppercase tracking-wide">
                    {q.sub_category}
                  </span>

                  <span className="text-xs font-bold bg-[#10b981] text-white px-2 py-0.5 rounded-md flex-shrink-0">
                    {category === 'TKP' ? 'TKP Poin' : q.correct_answer}
                  </span>
                  {expandedIdx === i
                    ? <ChevronUp className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    : <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                </button>

                <AnimatePresence>
                  {expandedIdx === i && (
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: 'auto' }}
                      exit={{ height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="px-3 pb-3 border-t border-gray-200 pt-2 space-y-1.5">
                        {(['A', 'B', 'C', 'D', 'E'] as AnswerOption[]).map((opt) => {
                          const val = q[`option_${opt.toLowerCase()}` as keyof ParsedQuestion] as string;
                          const poinVal = q[`points_${opt.toLowerCase()}` as keyof ParsedQuestion];
                          const isCorrect = category !== 'TKP' && opt === q.correct_answer;

                          return (
                            <div key={opt} className={`flex gap-2 text-xs p-2 rounded-lg items-center ${isCorrect ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'text-gray-600'}`}>
                              <span className={`font-bold w-4 flex-shrink-0 ${isCorrect ? 'text-[#10b981]' : 'text-gray-400'}`}>{opt}.</span>
                              <span className="flex-1">
                                <MathText text={val} />
                              </span>
                              {category === 'TKP' && poinVal !== undefined && (
                                <span className="bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded border border-amber-200">
                                  {poinVal} Poin
                                </span>
                              )}
                            </div>
                          );
                        })}
                        {q.explanation && (
                          <div className="mt-2 bg-[#1e3a8a]/5 rounded-lg p-2.5 text-xs text-gray-700 leading-relaxed whitespace-pre-wrap">
                            <span className="font-semibold text-[#1e3a8a]">Pembahasan: </span>
                            <MathText text={q.explanation} />
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
          </div>

          <div className="mt-4 flex gap-3 justify-end">
            <button
              type="button"
              onClick={reset}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-colors"
            >
              Batal
            </button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10b981] hover:bg-[#059669] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {saving ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Menyimpan...</>
              ) : (
                <><Check className="w-4 h-4" /> Simpan {parsedQuestions.length} Soal ke Database</>
              )}
            </motion.button>
          </div>
        </div>
      )}
    </div>
  );
}
