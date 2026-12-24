import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Target,
  CheckCircle,
  XCircle,
  ChevronUp,
  ChevronDown,
  BookOpen,
  Search,
  ArrowLeft,
  AlertTriangle,
  Loader2,
  Clock,
  Zap,
  Award,
  Percent,
  Trophy,
  ZoomIn,
  X,
  Lock
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';
import DiagnosticReport from './DiagnosticReport';
import MathText from '../common/MathText';

type AnswerOption = 'A' | 'B' | 'C' | 'D' | 'E';
const OPTIONS: AnswerOption[] = ['A', 'B', 'C', 'D', 'E'];
const IMAGE_EXTENSIONS = ['.jpeg', '.jpg', '.gif', '.png', '.webp', '.svg', '.avif'];

interface ReviewMeta {
  package_id?: string | null;
  user_name?: string;
  package_name?: string;
  package_type?: string;
  total_score?: number;
  score_tiu?: number;
  score_twk?: number;
  score_tkp?: number;
  questions_correct?: number;
  questions_total?: number;
  duration_seconds?: number;
  passed?: boolean;
  completed_at?: string;
}

interface MistakeBadge {
  num: number;
  detail: string;
}

function isImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (/^data:image\//i.test(trimmed)) return true;
  if (trimmed.includes('supabase.co/storage')) return true;
  const cleanPath = trimmed.toLowerCase().split('?')[0];
  return IMAGE_EXTENSIONS.some((ext) => cleanPath.endsWith(ext));
}

function formatDurationReadable(seconds: number): string {
  const safeSec = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  if (hrs > 0) return `${hrs}j ${mins}m ${secs}d`;
  if (mins > 0) return `${mins}m ${secs}d`;
  return `${secs}d`;
}

function renderTextWithImages(
  text: any,
  isOption = false,
  onZoomImage?: (url: string, label: string) => void,
  zoomLabel = 'Pratinjau Gambar'
) {
  if (!text) return null;
  if (typeof text !== 'string') return text;

  const cleanText = text.replace(/<\/?[a-z][a-z0-9-]*(?:\s[^>]*)?>/gi, '').trim();
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = cleanText.split(urlRegex);

  if (parts.length === 1) {
    if (isImageUrl(cleanText)) {
      return (
        <img
          src={cleanText}
          alt={zoomLabel}
          loading="lazy"
          onClick={(e) => {
            if (onZoomImage) {
              e.stopPropagation();
              onZoomImage(cleanText, zoomLabel);
            }
          }}
          className={`${
            isOption
              ? 'max-h-28 w-auto object-contain rounded-lg border border-gray-200 p-1 bg-white inline-block mt-1'
              : 'max-h-72 max-w-full object-contain rounded-xl border border-blue-200 p-1.5 bg-white block my-2'
          } ${onZoomImage ? 'cursor-zoom-in hover:border-indigo-400 transition-colors' : ''}`}
        />
      );
    }

    return (
      <span className="whitespace-pre-wrap leading-relaxed">
        <MathText text={cleanText} />
      </span>
    );
  }

  const imageClass = `${
    isOption
      ? 'max-h-28 w-auto object-contain rounded-lg border border-gray-200 p-1 bg-white inline-block mt-1.5'
      : 'max-h-72 max-w-full object-contain rounded-xl border border-blue-200 p-1.5 bg-white block my-2'
  } ${onZoomImage ? 'cursor-zoom-in hover:border-indigo-400 transition-colors' : ''}`;

  return (
    <span className="whitespace-pre-wrap leading-relaxed inline-block w-full">
      {parts.map((part, i) => {
        if (part.match(urlRegex)) {
          if (isImageUrl(part)) {
            return (
              <img
                key={i}
                src={part}
                alt={zoomLabel}
                loading="lazy"
                onClick={(e) => {
                  if (onZoomImage) {
                    e.stopPropagation();
                    onZoomImage(part, zoomLabel);
                  }
                }}
                className={imageClass}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  e.currentTarget.insertAdjacentHTML(
                    'afterend',
                    `<a href="${part}" target="_blank" class="text-blue-500 underline text-xs break-all">${part}</a>`
                  );
                }}
              />
            );
          }
          return (
            <a key={i} href={part} target="_blank" rel="noreferrer" className="text-blue-500 underline break-all">
              {part}
            </a>
          );
        }
        return <MathText key={i} text={part} />;
      })}
    </span>
  );
}

function resolveSelectedAnswer(answer: any): any {
  if (!answer) return null;
  if (typeof answer === 'string') return answer;
  return answer.selectedAnswer ?? answer.answer ?? answer.user_answer ?? answer.selected_answer ?? null;
}

function QuestionCard({ question, answer, displayNumber, forceExpand, anchorId, onZoomImage }: any) {
  const [localExpanded, setLocalExpanded] = useState(false);

  useEffect(() => {
    if (forceExpand) {
      setLocalExpanded(true);
    }
  }, [forceExpand]);

  const expanded = forceExpand ? true : localExpanded;

  const qText = question?.question_text ?? question?.soal ?? question?.text ?? `Soal Nomor ${displayNumber}`;
  const rawCategory = question?.category ?? question?.kategori ?? 'TIU';
  const category = String(rawCategory).toUpperCase();
  const correctAns = question?.correct_answer ?? question?.kunci_jawaban ?? question?.kunci ?? '';

  const isTKP = category === 'TKP';
  const selected = resolveSelectedAnswer(answer);

  const isCorrect = !isTKP && selected !== null && String(selected).toUpperCase() === String(correctAns).toUpperCase();
  const isUnanswered = selected === null ? true : selected === undefined;

  const getOptionPoints = (opt: AnswerOption) => {
    const key = `points_${opt.toLowerCase()}`;
    const keyIndo = `poin_${opt.toLowerCase()}`;
    return Number(question?.[key] ?? question?.[keyIndo] ?? 0);
  };

  const userGainedPoints = selected ? getOptionPoints(selected as AnswerOption) : 0;

  const optionTexts: Record<AnswerOption, string> = {
    A: question?.option_a ?? question?.opsi_a ?? question?.option_a_text ?? '',
    B: question?.option_b ?? question?.opsi_b ?? question?.option_b_text ?? '',
    C: question?.option_c ?? question?.opsi_c ?? question?.option_c_text ?? '',
    D: question?.option_d ?? question?.opsi_d ?? question?.option_d_text ?? '',
    E: question?.option_e ?? question?.opsi_e ?? question?.option_e_text ?? '',
  };

  const optionImages: Record<AnswerOption, any> = {
    A: question?.option_a_image ?? question?.option_a_image_url ?? question?.opsi_a_gambar,
    B: question?.option_b_image ?? question?.option_b_image_url ?? question?.opsi_b_gambar,
    C: question?.option_c_image ?? question?.option_c_image_url ?? question?.opsi_c_gambar,
    D: question?.option_d_image ?? question?.option_d_image_url ?? question?.opsi_d_gambar,
    E: question?.option_e_image ?? question?.option_e_image_url ?? question?.opsi_e_gambar,
  };

  const mainImage = question?.image_url ?? question?.gambar ?? question?.gambar_soal;
  const explanationText = question?.explanation ?? question?.pembahasan ?? question?.Pembahasan ?? '';
  const explanationImage = question?.explanation_image ?? question?.explanation_image_url ?? question?.pembahasan_gambar ?? '';
  const subTopicLabel = question?.sub_category ?? question?.sub_kategori ?? question?.SUB_CATEGORY ?? 'Umum';
  const hasExplanation = Boolean(explanationText ? true : explanationImage);

  return (
    <div id={anchorId} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden scroll-mt-6">
      <button
        onClick={() => setLocalExpanded((v) => !v)}
        className="w-full p-4 flex items-start gap-3 text-left hover:bg-gray-50/50 transition-colors"
      >
        <div
          className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
            isUnanswered
              ? 'bg-gray-100'
              : isTKP
                ? userGainedPoints === 5
                  ? 'bg-emerald-500'
                  : 'bg-amber-500'
                : isCorrect
                  ? 'bg-emerald-500'
                  : 'bg-red-500'
          }`}
        >
          {isUnanswered ? (
            <Target className="w-3.5 h-3.5 text-gray-400" />
          ) : isTKP ? (
            <span className="text-[10px] font-extrabold text-white">+{userGainedPoints}</span>
          ) : isCorrect ? (
            <CheckCircle className="w-3.5 h-3.5 text-white" />
          ) : (
            <XCircle className="w-3.5 h-3.5 text-white" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-gray-800">
            <span className="text-gray-400 mr-1.5 font-bold">#{displayNumber}</span>
            <div className={`inline ${expanded ? '' : 'line-clamp-2'}`}>
              {renderTextWithImages(qText, false)}
            </div>
          </div>

          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-md uppercase tracking-widest border ${
                category === 'TKP'
                  ? 'bg-amber-100/50 text-amber-700 border-amber-200'
                  : category === 'TWK'
                    ? 'bg-emerald-100/50 text-emerald-700 border-emerald-200'
                    : 'bg-[#1e3a8a]/10 text-[#1e3a8a] border-[#1e3a8a]/20'
              }`}
            >
              {category}
            </span>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-gray-100 text-gray-700 border border-gray-200 shadow-sm flex items-center gap-1">
              {subTopicLabel}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-gray-50 text-gray-600 ml-1">
              Jawaban: {selected ? selected : 'Kosong'}
            </span>
            {!isTKP && correctAns && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                Kunci: {correctAns}
              </span>
            )}
          </div>
        </div>

        {expanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="px-4 pb-4 border-t border-gray-50 bg-white">
              {mainImage && (
                <button
                  type="button"
                  onClick={() => onZoomImage?.(mainImage, `Gambar Soal #${displayNumber}`)}
                  className="group relative w-full rounded-xl overflow-hidden bg-gray-50 border border-gray-200 hover:border-indigo-300 p-3 mt-3 flex justify-center cursor-zoom-in transition-colors"
                  title="Ketuk untuk memperbesar gambar"
                >
                  <img
                    src={mainImage}
                    alt={`Gambar Soal #${displayNumber}`}
                    loading="lazy"
                    className="max-h-[380px] w-auto max-w-full object-contain rounded-lg bg-white"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-semibold group-hover:bg-indigo-600 transition-colors">
                    <ZoomIn className="w-3.5 h-3.5" />
                    Perbesar
                  </span>
                </button>
              )}

              <div className="mt-3 space-y-2">
                {OPTIONS.map((opt) => {
                  const text = String(optionTexts[opt] ?? '').trim();
                  const separateImg = String(optionImages[opt] ?? '').trim();
                  const isKey = !isTKP && String(opt).toUpperCase() === String(correctAns).toUpperCase();
                  const isChosen = selected !== null && String(selected).toUpperCase() === String(opt).toUpperCase();
                  const optPts = getOptionPoints(opt);

                  return (
                    <div
                      key={opt}
                      className={`p-3 flex items-start gap-3 rounded-xl text-sm border ${
                        isKey
                          ? 'bg-emerald-50 border-emerald-200'
                          : isChosen
                            ? isTKP && optPts >= 4
                              ? 'bg-amber-50 border-amber-200'
                              : 'bg-red-50 border-red-200'
                            : 'bg-gray-50 border-transparent'
                      }`}
                    >
                      <span className="font-bold mt-0.5">{opt}.</span>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        {text &&
                          renderTextWithImages(text, true, onZoomImage, `Opsi ${opt} — Soal #${displayNumber}`)}

                        {separateImg && separateImg !== text && (
                          <img
                            src={separateImg}
                            alt={`Opsi ${opt} Soal #${displayNumber}`}
                            loading="lazy"
                            onClick={() => onZoomImage?.(separateImg, `Opsi ${opt} — Soal #${displayNumber}`)}
                            className="max-h-28 w-auto object-contain rounded-lg border border-gray-200 p-1 bg-white block cursor-zoom-in hover:border-indigo-400 transition-colors"
                          />
                        )}

                        {isTKP && optPts > 0 && (
                          <div className="mt-2">
                            <span className="text-xs text-amber-700 font-bold bg-amber-100/50 px-2 py-0.5 rounded border border-amber-200/50">
                              {optPts} Poin
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {hasExplanation ? (
                <div className="mt-4 bg-blue-50/70 border border-blue-100 rounded-xl p-4">
                  <p className="text-xs font-bold text-blue-700 mb-3 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4" /> PEMBAHASAN RESMI:
                  </p>

                  {explanationImage && (
                    <button
                      type="button"
                      onClick={() => onZoomImage?.(explanationImage, `Gambar Pembahasan #${displayNumber}`)}
                      className="group relative inline-block mb-3 rounded-xl border border-blue-200 hover:border-indigo-400 p-1.5 bg-white cursor-zoom-in transition-colors"
                      title="Ketuk untuk memperbesar gambar pembahasan"
                    >
                      <img
                        src={explanationImage}
                        alt={`Gambar Pembahasan #${displayNumber}`}
                        loading="lazy"
                        className="max-h-72 max-w-full object-contain rounded-lg block"
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-semibold group-hover:bg-indigo-600 transition-colors">
                        <ZoomIn className="w-3 h-3" />
                        Perbesar
                      </span>
                    </button>
                  )}

                  {explanationText && (
                    <div className="text-sm text-gray-700 w-full overflow-x-auto">
                      {renderTextWithImages(
                        explanationText,
                        false,
                        onZoomImage,
                        `Pembahasan Soal #${displayNumber}`
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-5 py-4 border border-dashed border-gray-200 rounded-xl bg-gray-50 flex items-center justify-center">
                  <p className="text-xs text-gray-400 font-medium italic flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> Belum ada pembahasan untuk soal ini.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function extractMetaFromRow(row: any): ReviewMeta | null {
  if (!row || typeof row !== 'object') return null;
  const hasAnyMeta =
    row.package_id !== undefined ||
    row.duration_seconds !== undefined ||
    row.total_score !== undefined ||
    row.package_name !== undefined ||
    row.package_type !== undefined;
  if (!hasAnyMeta) return null;

  return {
    package_id: row.package_id ?? null,
    user_name: row.user_name,
    package_name: row.package_name,
    package_type: row.package_type,
    total_score: row.total_score !== undefined && row.total_score !== null ? Number(row.total_score) : undefined,
    score_tiu: row.score_tiu !== undefined && row.score_tiu !== null ? Number(row.score_tiu) : undefined,
    score_twk: row.score_twk !== undefined && row.score_twk !== null ? Number(row.score_twk) : undefined,
    score_tkp: row.score_tkp !== undefined && row.score_tkp !== null ? Number(row.score_tkp) : undefined,
    questions_correct: row.questions_correct !== undefined && row.questions_correct !== null ? Number(row.questions_correct) : undefined,
    questions_total: row.questions_total !== undefined && row.questions_total !== null ? Number(row.questions_total) : undefined,
    duration_seconds: row.duration_seconds !== undefined && row.duration_seconds !== null ? Number(row.duration_seconds) : undefined,
    passed: typeof row.passed === 'boolean' ? row.passed : undefined,
    completed_at: row.completed_at,
  };
}

export function ExamReview({ questions: propQuestions, answers: propAnswers }: any) {
  const { state, dispatch, fetchExamSnapshot, examHistory } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const userRole = (state as any)?.profile?.role?.toLowerCase() ?? 'participant';
  const isAdmin = userRole !== 'participant';

  const [reviewAccessState, setReviewAccessState] = useState<'checking' | 'allowed' | 'locked'>(() =>
    isAdmin ? 'allowed' : 'checking'
  );
  const [lockedPackageName, setLockedPackageName] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [globalExpand, setGlobalExpand] = useState(false);
  const [focusedNumber, setFocusedNumber] = useState<number | null>(null);
  const [zoomImage, setZoomImage] = useState<{ url: string; label: string } | null>(null);

  const [fetchedQuestions, setFetchedQuestions] = useState<any[]>([]);
  const [fetchedAnswers, setFetchedAnswers] = useState<any>({});
  const [fetchedMeta, setFetchedMeta] = useState<ReviewMeta | null>(null);
  const [isFetchingDb, setIsFetchingDb] = useState(false);

  const examSession = (state as any)?.examSession;
  const memoryQuestions = examSession?.questions ?? (state as any)?.activeQuestions ?? (state as any)?.questions ?? [];
  const memoryAnswers = examSession?.answers ?? (state as any)?.activeAnswers ?? (state as any)?.answers ?? {};

  const urlReviewId = new URLSearchParams(location.search).get('id');
  const stateReviewId =
    (state as any)?.reviewResultId ??
    (state as any)?.activeReviewId ??
    (state as any)?.activeResultId ??
    (state as any)?.selectedResultId ??
    (state as any)?.reviewId;

  const resolvedResultId = urlReviewId ?? stateReviewId ?? localStorage.getItem('leskd_saved_review_id');

  useEffect(() => {
    if (!zoomImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomImage(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoomImage]);

  const memoryMeta: ReviewMeta | null = (() => {
    if (!examSession || memoryQuestions.length === 0) return null;
    const endMs = examSession.completedAt ? new Date(examSession.completedAt).getTime() : Date.now();
    const startMs = examSession.startedAt ? new Date(examSession.startedAt).getTime() : endMs;
    const durSec = Math.max(1, Math.floor((endMs - startMs) / 1000));
    return {
      package_id: examSession.packageId ?? null,
      user_name: examSession.userName ?? state.profile?.full_name,
      package_name: examSession.packageName,
      package_type: examSession.packageType ?? examSession.examType,
      total_score: examSession.scores?.total,
      score_tiu: examSession.scores?.tiu,
      score_twk: examSession.scores?.twk,
      score_tkp: examSession.scores?.tkp,
      questions_total: memoryQuestions.length,
      duration_seconds: durSec,
      completed_at: examSession.completedAt ? new Date(examSession.completedAt).toISOString() : undefined,
    };
  })();

  const historyMatchMeta: ReviewMeta | null = (() => {
    if (!resolvedResultId || !Array.isArray(examHistory)) return null;
    const found = examHistory.find((item) => String(item.id) === String(resolvedResultId));
    return found ? extractMetaFromRow(found) : null;
  })();

  // 0. PENJAGA GERBANG ANTI-BYPASS: cek allow_review paket SEBELUM mengunduh review_snapshot
  useEffect(() => {
    if (isAdmin) {
      setReviewAccessState('allowed');
      return;
    }

    let isMounted = true;
    setReviewAccessState('checking');

    (async () => {
      try {
        let targetPkgId: string | null =
          examSession?.packageId ?? historyMatchMeta?.package_id ?? null;
        let pkgTitle: string =
          examSession?.packageName ?? historyMatchMeta?.package_name ?? '';

        if (!targetPkgId && resolvedResultId) {
          const { data: resRow } = await supabase
            .from('exam_results')
            .select('package_id, package_name')
            .eq('id', resolvedResultId)
            .maybeSingle();

          if (!isMounted) return;
          targetPkgId = resRow?.package_id ?? null;
          if (!pkgTitle && resRow?.package_name) pkgTitle = resRow.package_name;
        }

        if (!targetPkgId) {
          if (isMounted) setReviewAccessState('allowed');
          return;
        }

        const { data: pkgRow, error: pkgErr } = await supabase
          .from('exam_packages')
          .select('name, allow_review')
          .eq('id', targetPkgId)
          .maybeSingle();

        if (!isMounted) return;

        if (pkgErr) {
          console.error('Gagal memeriksa status kunci pembahasan:', pkgErr);
          setReviewAccessState('allowed');
          return;
        }

        if (pkgRow?.allow_review === false) {
          setLockedPackageName(pkgRow.name || pkgTitle || 'Paket Tryout');
          // Bersihkan sisa cache sessionStorage jika ada agar tidak tersimpan di browser
          try {
            if (resolvedResultId) {
              sessionStorage.removeItem(`leskd_review_cache_${resolvedResultId}`);
            }
            sessionStorage.removeItem('leskd_review_fallback');
          } catch {
            // Abaikan
          }
          setReviewAccessState('locked');
          return;
        }

        setReviewAccessState('allowed');
      } catch (err) {
        console.error('Error cek izin pembahasan:', err);
        if (isMounted) setReviewAccessState('allowed');
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [isAdmin, resolvedResultId, examSession?.packageId, historyMatchMeta?.package_id]);

  // 1. Kunci ID tinjauan ke URL (?id=...) & localStorage
  useEffect(() => {
    if (!resolvedResultId) return;
    const idStr = String(resolvedResultId);
    try {
      localStorage.setItem('leskd_saved_review_id', idStr);
    } catch {
      // Abaikan
    }
    const currentParams = new URLSearchParams(location.search);
    if (currentParams.get('id') !== idStr) {
      currentParams.set('id', idStr);
      navigate(`${location.pathname}?${currentParams.toString()}`, { replace: true });
    }
  }, [resolvedResultId, location.pathname, location.search, navigate]);

  // 2. Simpan cadangan ke sessionStorage HANYA jika akses pembahasan diizinkan
  useEffect(() => {
    if (reviewAccessState !== 'allowed') return;
    if (memoryQuestions.length === 0) return;
    const cacheKey = resolvedResultId ? `leskd_review_cache_${resolvedResultId}` : 'leskd_review_fallback';
    try {
      sessionStorage.setItem(
        cacheKey,
        JSON.stringify({ questions: memoryQuestions, answers: memoryAnswers, meta: memoryMeta })
      );
    } catch {
      // Abaikan
    }
  }, [reviewAccessState, memoryQuestions, memoryAnswers, resolvedResultId]);

  // 3. Muat data + metadata evaluasi HANYA setelah reviewAccessState === 'allowed' (0 Byte bocor saat terkunci)
  useEffect(() => {
    if (reviewAccessState !== 'allowed') return;

    const hasPropQuestions = Boolean(propQuestions && propQuestions.length > 0);
    if (hasPropQuestions ? true : memoryQuestions.length > 0) {
      return;
    }

    async function loadLazySnapshot() {
      const cacheKey = resolvedResultId ? `leskd_review_cache_${resolvedResultId}` : 'leskd_review_fallback';
      let loadedFromCache = false;
      let cacheHasMeta = false;

      try {
        const cachedRaw = sessionStorage.getItem(cacheKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached && Array.isArray(cached.questions) && cached.questions.length > 0) {
            setFetchedQuestions(cached.questions);
            setFetchedAnswers(cached.answers ?? {});
            loadedFromCache = true;
            if (cached.meta) {
              setFetchedMeta(cached.meta);
              cacheHasMeta = true;
            }
          }
        }
      } catch {
        sessionStorage.removeItem(cacheKey);
      }

      if (loadedFromCache && (cacheHasMeta || Boolean(historyMatchMeta))) {
        return;
      }

      if (!resolvedResultId) {
        console.warn('ExamReview: Tidak ada result ID yang ditemukan.');
        return;
      }

      if (!loadedFromCache) {
        setIsFetchingDb(true);
      }

      try {
        const data = await fetchExamSnapshot(resolvedResultId);
        const extractedMeta = extractMetaFromRow(data);
        if (extractedMeta) {
          setFetchedMeta(extractedMeta);
        }

        if (data && data.review_snapshot) {
          let snapshot = data.review_snapshot;

          if (typeof snapshot === 'string') {
            try {
              snapshot = JSON.parse(snapshot);
              if (typeof snapshot === 'string') {
                snapshot = JSON.parse(snapshot);
              }
            } catch (e) {
              console.error('Gagal parse snapshot JSON di ExamReview:', e);
            }
          }

          if (snapshot && Array.isArray(snapshot.questions)) {
            const safeQuestions = snapshot.questions.map((q: any) => {
              const verifiedSub = q.sub_category ?? q.sub_kategori ?? q.SUB_KATEGORI ?? q.SUB_CATEGORY ?? 'Umum';
              return {
                ...q,
                sub_category: verifiedSub,
                sub_kategori: verifiedSub
              };
            });
            const safeAnswers = snapshot.answers ?? {};
            setFetchedQuestions(safeQuestions);
            setFetchedAnswers(safeAnswers);

            try {
              sessionStorage.setItem(
                cacheKey,
                JSON.stringify({ questions: safeQuestions, answers: safeAnswers, meta: extractedMeta })
              );
            } catch {
              // Abaikan
            }
          }
        }
      } catch (err) {
        console.error('ExamReview: Gagal memuat snapshot secara Lazy Load', err);
      } finally {
        setIsFetchingDb(false);
      }
    }

    loadLazySnapshot();
  }, [reviewAccessState, resolvedResultId, propQuestions?.length, memoryQuestions.length, Boolean(historyMatchMeta)]);

  const handleGoBack = () => {
    try {
      localStorage.removeItem('leskd_saved_review_id');
      sessionStorage.removeItem('leskd_review_fallback');
    } catch {
      // Abaikan
    }

    if ((state as any)?.reviewResultId) {
      dispatch({ type: 'DELETE_EXAM_RESULT', payload: (state as any).reviewResultId });
    }

    if (isAdmin) {
      dispatch({ type: 'SET_VIEW', payload: 'admin-dashboard' });
      navigate('/admin/results', { replace: true });
    } else if ((state as any)?.examSession) {
      dispatch({ type: 'SET_VIEW', payload: 'exam-results' });
      navigate('/exam/results', { replace: true });
    } else {
      dispatch({ type: 'SET_VIEW', payload: 'participant-dashboard' });
      navigate('/dashboard', { replace: true });
    }
  };

  // Tampilan saat memeriksa izin pembahasan (peserta tidak pernah melihat kilasan soal)
  if (reviewAccessState === 'checking') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-10 text-center flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-[#1e3a8a] animate-spin" />
          <p className="text-sm font-semibold text-gray-600">Memeriksa akses pembahasan...</p>
        </div>
      </div>
    );
  }

  // Tampilan blokir total jika pembahasan paket sedang dikunci oleh Admin
  if (reviewAccessState === 'locked') {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-3xl border border-amber-200 shadow-sm p-8 text-center space-y-5"
        >
          <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="inline-block text-[11px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Mode Tryout Aktif
            </span>
            <h1 className="text-xl font-extrabold text-gray-900">
              Pembahasan & Kunci Jawaban Dikunci Sementara
            </h1>
            {lockedPackageName && (
              <p className="text-xs font-bold text-[#1e3a8a]">{lockedPackageName}</p>
            )}
            <p className="text-sm text-gray-600 leading-relaxed pt-1">
              Untuk menjaga sportivitas selama periode pengerjaan berlangsung, kunci jawaban dan pembahasan lengkap belum dapat diakses. Setelah Tryout resmi berakhir, Anda dapat membukanya kembali dari menu <strong>Riwayat Pengerjaan</strong>.
            </p>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleGoBack}
              className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-[#1e3a8a] hover:bg-[#1e40af] text-white font-bold text-sm transition-colors inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Dashboard
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const rawQuestions = propQuestions && propQuestions.length > 0
    ? propQuestions
    : memoryQuestions.length > 0
      ? memoryQuestions
      : fetchedQuestions;

  const finalAnswers = propQuestions && propQuestions.length > 0
    ? propAnswers
    : memoryQuestions.length > 0
      ? memoryAnswers
      : fetchedAnswers;

  const resolvedMeta: ReviewMeta | null = memoryMeta ?? fetchedMeta ?? historyMatchMeta;

  const numberedQuestions = [...rawQuestions].map((q: any, idx: number) => ({
    ...q,
    originalNumber: idx + 1,
  }));

  const getAnswerForQuestion = (qId: any) => {
    if (!finalAnswers) return undefined;
    if (Array.isArray(finalAnswers)) {
      return finalAnswers.find((ans) => ans?.question_id == qId ? true : ans?.questionId == qId);
    }
    if (typeof finalAnswers === 'object') {
      return finalAnswers[qId] !== undefined
        ? finalAnswers[qId]
        : Object.values(finalAnswers).find((ans: any) => ans?.questionId == qId ? true : ans?.question_id == qId);
    }
    return undefined;
  };

  const isQuestionNeedsReview = (q: any, ansObj: any) => {
    const selected = resolveSelectedAnswer(ansObj);
    if (!selected) return false;
    const cat = String(q?.category ?? q?.kategori ?? 'TIU').toUpperCase();
    if (cat === 'TKP') {
      const pts = Number(q?.[`points_${String(selected).toLowerCase()}`] ?? q?.[`poin_${String(selected).toLowerCase()}`] ?? 0);
      return pts <= 3;
    }
    const correctAns = q?.correct_answer ?? q?.kunci_jawaban ?? q?.kunci ?? '';
    return String(selected).toUpperCase() !== String(correctAns).toUpperCase();
  };

  const stats = (() => {
    let totalScore = 0;
    let correctCount = 0;
    let answeredCount = 0;
    let twkCount = 0;
    let tiuCount = 0;
    let tkpCount = 0;
    const mistakeBadges: MistakeBadge[] = [];
    const unansweredNumbers: number[] = [];

    numberedQuestions.forEach((q: any) => {
      const cat = String(q?.category ?? q?.kategori ?? 'TIU').toUpperCase();
      if (cat === 'TWK') twkCount++;
      else if (cat === 'TKP') tkpCount++;
      else tiuCount++;

      const selected = resolveSelectedAnswer(getAnswerForQuestion(q.id));
      if (!selected) {
        unansweredNumbers.push(q.originalNumber);
        return;
      }

      answeredCount++;
      const selUpper = String(selected).toUpperCase();

      if (cat === 'TKP') {
        const pts = Number(q?.[`points_${selUpper.toLowerCase()}`] ?? q?.[`poin_${selUpper.toLowerCase()}`] ?? 0);
        totalScore += pts;
        if (pts <= 3) {
          mistakeBadges.push({ num: q.originalNumber, detail: `${pts}p` });
        }
      } else {
        const correctAns = String(q?.correct_answer ?? q?.kunci_jawaban ?? q?.kunci ?? '').toUpperCase();
        if (selUpper === correctAns) {
          correctCount++;
          totalScore += 5;
        } else {
          mistakeBadges.push({ num: q.originalNumber, detail: selUpper });
        }
      }
    });

    const finalTotalScore = resolvedMeta?.total_score !== undefined ? resolvedMeta.total_score : totalScore;
    const maxScore = numberedQuestions.length * 5;
    const accuracyPct = maxScore > 0 ? Math.min(100, Math.round((finalTotalScore / maxScore) * 100)) : 0;
    const isPureTkp = tkpCount > 0 && twkCount === 0 && tiuCount === 0;

    return {
      finalTotalScore,
      maxScore,
      accuracyPct,
      correctCount,
      answeredCount,
      isPureTkp,
      mistakeBadges,
      unansweredNumbers,
    };
  })();

  const durationSeconds =
    typeof resolvedMeta?.duration_seconds === 'number' && resolvedMeta.duration_seconds > 0
      ? resolvedMeta.duration_seconds
      : null;

  const avgSecondsPerQuestion =
    durationSeconds !== null && numberedQuestions.length > 0
      ? Math.round(durationSeconds / numberedQuestions.length)
      : null;

  const paceEvaluation =
    avgSecondsPerQuestion === null
      ? null
      : avgSecondsPerQuestion <= 54
        ? {
            label: 'Ideal (Standar CAT BKN)',
            badgeClass: 'bg-emerald-100 text-emerald-800',
            textClass: 'text-emerald-700',
            note: 'Ritme pengerjaan sudah memenuhi batas aman 54 detik/soal.'
          }
        : avgSecondsPerQuestion <= 70
          ? {
              label: 'Cukup (Perlu Akselerasi)',
              badgeClass: 'bg-amber-100 text-amber-800',
              textClass: 'text-amber-700',
              note: 'Sedikit di atas rata-rata CAT BKN (54 detik/soal). Latih pemindaian kata kunci.'
            }
          : {
              label: 'Terlalu Lama',
              badgeClass: 'bg-rose-100 text-rose-800',
              textClass: 'text-rose-700',
              note: 'Berisiko kehabisan waktu pada simulasi 110 soal. Biasakan lewati soal buntu.'
            };

  const masteryEvaluation =
    stats.accuracyPct >= 80
      ? {
          title: 'Menguasai Materi',
          badgeClass: 'bg-emerald-100 text-emerald-800',
          borderClass: 'border-emerald-200 bg-emerald-50/60',
          advice: 'Pemahaman konsep sudah solid. Pertahankan ketelitian dan kecepatan eksekusi.'
        }
      : stats.accuracyPct >= 60
        ? {
            title: 'Cukup Baik',
            badgeClass: 'bg-amber-100 text-amber-800',
            borderClass: 'border-amber-200 bg-amber-50/60',
            advice: 'Klik nomor yang meleset di bawah untuk langsung membedah pembahasan soalnya.'
          }
        : {
            title: 'Perlu Penguatan Konsep',
            badgeClass: 'bg-rose-100 text-rose-800',
            borderClass: 'border-rose-200 bg-rose-50/60',
            advice: 'Tinjau kembali konsep dasar bab ini melalui pembahasan lalu ulangi sesi latihan.'
          };

  const isDrillingPackage = String(resolvedMeta?.package_type ?? '').toUpperCase() === 'TO_SUBKATEGORI';

  const uniqueSubTopics = new Set(
    numberedQuestions.map((q: any) => String(q?.sub_category ?? q?.sub_kategori ?? 'Umum').trim())
  );
  const showDiagnosticChart = uniqueSubTopics.size > 1;

  const wrongOnlyCount = numberedQuestions.filter((q: any) => isQuestionNeedsReview(q, getAnswerForQuestion(q.id))).length;
  const blankOnlyCount = numberedQuestions.filter((q: any) => !resolveSelectedAnswer(getAnswerForQuestion(q.id))).length;

  const filteredQuestions = numberedQuestions.filter((q: any) => {
    if (!q) return false;
    const qText = String(q.question_text ?? q.soal ?? q.text ?? '');
    const subText = String(q.sub_category ?? q.sub_kategori ?? '');
    const category = String(q.category ?? q.kategori ?? 'TIU').toUpperCase();

    const matchesQuery =
      qText.toLowerCase().includes(searchQuery.toLowerCase())
        ? true
        : subText.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesQuery) return false;

    if (selectedCategory !== 'ALL' && category !== selectedCategory) return false;

    const ansObj = getAnswerForQuestion(q.id);
    const selected = resolveSelectedAnswer(ansObj);
    if (statusFilter === 'WRONG') return isQuestionNeedsReview(q, ansObj);
    if (statusFilter === 'BLANK') return !selected;
    if (statusFilter === 'CORRECT') return Boolean(selected) && !isQuestionNeedsReview(q, ansObj);

    return true;
  });

  const handleJumpToQuestion = (qNum: number) => {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setStatusFilter('ALL');
    setFocusedNumber(qNum);
    window.setTimeout(() => {
      const el = document.getElementById(`review-q-${qNum}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto px-2 py-4">
      <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-gray-100 shadow-sm gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={handleGoBack}
            className="p-2 hover:bg-gray-100 rounded-xl border transition-colors flex-shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-gray-800 truncate">
              {resolvedMeta?.package_name ? resolvedMeta.package_name : 'Pembahasan & Review Ujian'}
            </h1>
            <p className="text-xs text-gray-500 truncate">
              {isAdmin
                ? `Mode Tinjauan Admin${resolvedMeta?.user_name ? ` • ${resolvedMeta.user_name}` : ''}`
                : 'Lembar Evaluasi Pribadi'}{' '}
              - Menampilkan {filteredQuestions.length} dari {numberedQuestions.length} soal
            </p>
          </div>
        </div>
        {numberedQuestions.length > 0 && (
          <button
            onClick={() => setGlobalExpand(!globalExpand)}
            className="text-xs font-semibold bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-xl text-gray-700 transition-colors flex-shrink-0"
          >
            {globalExpand ? 'Tutup Semua' : 'Buka Semua'}
          </button>
        )}
      </div>

      {/* KARTU PERMANEN: EVALUASI TAKTIS & KECEPATAN PENGERJAAN */}
      {!isFetchingDb && numberedQuestions.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-3xl shadow-sm border border-gray-100 p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-bold text-gray-800 flex items-center gap-2 text-sm sm:text-base">
              <Zap className={`w-5 h-5 ${isDrillingPackage ? 'text-purple-600' : 'text-[#1e3a8a]'}`} />
              {isDrillingPackage ? 'Evaluasi Taktis Drilling' : 'Ringkasan Skor & Kecepatan Pengerjaan'}
            </h2>
            {durationSeconds !== null && (
              <span className="text-xs font-semibold text-gray-500 bg-gray-50 border border-gray-200/70 px-3 py-1 rounded-full flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#1e3a8a]" />
                Durasi total: {formatDurationReadable(durationSeconds)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-blue-50/70 border border-blue-100 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-[#1e3a8a] uppercase tracking-wider mb-1">
                <Trophy className="w-3.5 h-3.5" /> Skor
              </div>
              <p className="text-xl font-extrabold text-[#1e3a8a]">{stats.finalTotalScore}</p>
              <p className="text-[11px] text-gray-500">dari {stats.maxScore} maks</p>
            </div>

            <div className="rounded-2xl bg-purple-50/70 border border-purple-100 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-purple-700 uppercase tracking-wider mb-1">
                <Percent className="w-3.5 h-3.5" /> Akurasi
              </div>
              <p className="text-xl font-extrabold text-purple-700">{stats.accuracyPct}%</p>
              <p className="text-[11px] text-gray-500">
                {stats.isPureTkp
                  ? `${stats.answeredCount}/${numberedQuestions.length} terjawab`
                  : `${stats.correctCount}/${numberedQuestions.length} benar`}
              </p>
            </div>

            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-100 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-emerald-700 uppercase tracking-wider mb-1">
                <Clock className="w-3.5 h-3.5" /> Kecepatan
              </div>
              <p className={`text-xl font-extrabold ${paceEvaluation ? paceEvaluation.textClass : 'text-gray-700'}`}>
                {avgSecondsPerQuestion !== null ? `${avgSecondsPerQuestion}d/soal` : '-'}
              </p>
              <p className="text-[11px] text-gray-500">Target BKN ≤ 54d</p>
            </div>

            <div className="rounded-2xl bg-rose-50/60 border border-rose-100 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-rose-700 uppercase tracking-wider mb-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Perlu Bedah
              </div>
              <p className="text-xl font-extrabold text-rose-700">
                {stats.mistakeBadges.length + stats.unansweredNumbers.length}
              </p>
              <p className="text-[11px] text-gray-500">
                {stats.mistakeBadges.length} keliru • {stats.unansweredNumbers.length} kosong
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className={`rounded-2xl border p-4 ${masteryEvaluation.borderClass}`}>
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-purple-600" /> Penguasaan Materi
                </span>
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${masteryEvaluation.badgeClass}`}>
                  {masteryEvaluation.title}
                </span>
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">{masteryEvaluation.advice}</p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4">
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#1e3a8a]" /> Ritme CAT BKN
                </span>
                {paceEvaluation ? (
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${paceEvaluation.badgeClass}`}>
                    {paceEvaluation.label}
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-gray-200 text-gray-600">
                    Data Durasi Tidak Tercatat
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-600 leading-relaxed">
                {paceEvaluation && avgSecondsPerQuestion !== null ? (
                  <>
                    Rata-rata <span className={`font-bold ${paceEvaluation.textClass}`}>{avgSecondsPerQuestion} detik/soal</span>. {paceEvaluation.note}
                  </>
                ) : (
                  'Durasi pengerjaan tidak tersedia untuk riwayat lama ini.'
                )}
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100">
            <div className="flex items-center justify-between mb-2.5 gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                {stats.isPureTkp ? 'Nomor Belum Optimal (Poin <= 3)' : 'Prioritas Nomor Perlu Dibahas (Klik untuk lompat)'}
              </span>
              <span className="text-xs font-semibold text-gray-400">
                {stats.mistakeBadges.length + stats.unansweredNumbers.length} butir
              </span>
            </div>

            {stats.mistakeBadges.length === 0 && stats.unansweredNumbers.length === 0 ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-700 flex items-center gap-2">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />
                Sempurna! Seluruh butir soal terjawab dengan hasil optimal.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {stats.mistakeBadges.map((item) => (
                  <button
                    key={`m-${item.num}`}
                    type="button"
                    onClick={() => handleJumpToQuestion(item.num)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                  >
                    <span>No. {item.num}</span>
                    <span className="text-[10px] font-semibold bg-rose-100 px-1.5 py-0.5 rounded">
                      {stats.isPureTkp ? item.detail : `Jawab ${item.detail}`}
                    </span>
                  </button>
                ))}
                {stats.unansweredNumbers.map((num) => (
                  <button
                    key={`u-${num}`}
                    type="button"
                    onClick={() => handleJumpToQuestion(num)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-gray-100 hover:bg-gray-200 text-gray-600 border border-gray-200 transition-colors cursor-pointer"
                  >
                    <span>No. {num}</span>
                    <span className="text-[10px] font-medium text-gray-400">(Kosong)</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}

      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
          <input
            type="text"
            placeholder="Cari kata kunci soal atau sub-materi..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex flex-wrap gap-2 items-center text-xs">
          {['ALL', 'TWK', 'TIU', 'TKP'].map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1 rounded-full font-semibold transition-colors ${
                selectedCategory === cat ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {cat === 'ALL' ? 'Semua Bidang' : cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 items-center text-xs pt-2 border-t border-gray-100">
          {[
            { key: 'ALL', label: 'Semua Status' },
            { key: 'WRONG', label: `Perlu Dibahas (${wrongOnlyCount})` },
            { key: 'BLANK', label: `Kosong (${blankOnlyCount})` },
            { key: 'CORRECT', label: 'Sudah Tepat' },
          ].map((st) => (
            <button
              key={st.key}
              onClick={() => setStatusFilter(st.key)}
              className={`px-3 py-1 rounded-full font-semibold transition-colors ${
                statusFilter === st.key
                  ? st.key === 'WRONG'
                    ? 'bg-rose-600 text-white'
                    : 'bg-purple-600 text-white'
                  : 'bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {!isFetchingDb && numberedQuestions.length > 0 && showDiagnosticChart && (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="clear-both"
        >
          <DiagnosticReport questions={numberedQuestions} answers={finalAnswers} />
        </motion.div>
      )}

      <div className="space-y-4">
        {isFetchingDb ? (
          <div className="text-center py-12 bg-white rounded-2xl border flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
            <p className="text-xs text-gray-500 font-medium animate-pulse">Menarik lembar jawaban peserta dari database...</p>
          </div>
        ) : filteredQuestions.length > 0 ? (
          filteredQuestions.map((q: any, idx: number) => (
            <QuestionCard
              key={q.id ?? idx}
              question={q}
              answer={getAnswerForQuestion(q.id)}
              displayNumber={q.originalNumber}
              forceExpand={globalExpand || focusedNumber === q.originalNumber}
              anchorId={`review-q-${q.originalNumber}`}
              onZoomImage={(url: string, label: string) => setZoomImage({ url, label })}
            />
          ))
        ) : (
          <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200 p-6 flex flex-col items-center justify-center gap-2">
            <AlertTriangle className="w-8 h-8 text-amber-500" />
            <h3 className="text-sm font-bold text-gray-700">Tidak Ada Soal yang Cocok</h3>
            <p className="text-xs text-gray-400 max-w-sm leading-relaxed">
              {numberedQuestions.length === 0
                ? 'Sistem tidak dapat menampilkan detail. Pastikan kolom "review_snapshot" tersedia di Supabase.'
                : 'Tidak ada butir soal yang sesuai dengan filter status atau kata kunci pencarian saat ini.'}
            </p>
          </div>
        )}
      </div>

      {/* LIGHTBOX ZOOM GAMBAR PEMBAHASAN */}
      <AnimatePresence>
        {zoomImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoomImage(null)}
            className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-3 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3 bg-gray-50">
                <span className="text-xs sm:text-sm font-bold text-gray-800 truncate">{zoomImage.label}</span>
                <button
                  type="button"
                  onClick={() => setZoomImage(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-gray-100 border border-gray-200 text-xs font-semibold text-gray-600 transition-colors"
                >
                  <X className="w-4 h-4" />
                  Tutup
                </button>
              </div>
              <div className="p-3 sm:p-5 overflow-auto flex items-center justify-center bg-white">
                <img
                  src={zoomImage.url}
                  alt={zoomImage.label}
                  className="max-h-[78vh] w-auto max-w-full object-contain rounded-lg"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default ExamReview;
