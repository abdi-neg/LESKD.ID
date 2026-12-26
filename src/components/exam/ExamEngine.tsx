import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Flag, Send, Menu, X, AlertCircle, ShieldAlert, CheckCircle2, ZoomIn } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AnswerOption } from '../../types';
import ExamTimer from './ExamTimer';
import QuestionNavigator from './QuestionNavigator';
import MathText from '../common/MathText';

const OPTIONS: AnswerOption[] = ['A', 'B', 'C', 'D', 'E'];
const MAX_VIOLATIONS = 3;
const VIOLATION_STORAGE_PREFIX = 'leskd_exam_violations_';
const RELOAD_GRACE_MS = 350;

function isOptionImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^data:image\//i.test(trimmed)) return true;
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return false;
  return (
    trimmed.includes('/storage/v1/object/public/') ||
    /\.(png|jpe?g|gif|webp|svg|bmp|avif)(\?.*)?$/i.test(trimmed)
  );
}

// Ambil label sub-kategori khusus soal TKP dengan pembersihan awalan duplikat & nilai kosong/'Umum'
function getTkpSubCategoryLabel(
  category?: string,
  subCategory?: string,
  subKategori?: string
): string | null {
  if (String(category || '').trim().toUpperCase() !== 'TKP') return null;

  const raw = String(subCategory || subKategori || '').trim();
  if (!raw) return null;

  const cleaned = raw.replace(/^tkp\s*[-:–—]\s*/i, '').trim();
  if (!cleaned || cleaned.toLowerCase() === 'umum' || cleaned === '-') return null;

  return cleaned;
}

function readStoredViolations(sessionId?: string): number {
  if (!sessionId || typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(`${VIOLATION_STORAGE_PREFIX}${sessionId}`);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function saveStoredViolations(sessionId: string | undefined, count: number) {
  if (!sessionId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${VIOLATION_STORAGE_PREFIX}${sessionId}`, String(count));
  } catch {
    // Abaikan jika storage penuh atau dibatasi browser
  }
}

function cleanupOldViolationKeys(activeSessionId?: string) {
  if (typeof window === 'undefined') return;
  try {
    const activeKey = activeSessionId ? `${VIOLATION_STORAGE_PREFIX}${activeSessionId}` : '';
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(VIOLATION_STORAGE_PREFIX) && key !== activeKey) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Abaikan jika storage dibatasi
  }
}

export function ExamEngine() {
  const { state, dispatch, submitExamSession } = useApp();
  const session = state.examSession;
  const sessionId = session?.id;

  const initialViolations = readStoredViolations(sessionId);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [showCheatModal, setShowCheatModal] = useState(false);
  const [violationCount, setViolationCount] = useState(initialViolations);
  const [zoomImage, setZoomImage] = useState<{ url: string; label: string } | null>(null);

  const violationsRef = useRef(initialViolations);
  const autoSubmittedRef = useRef(false);
  const isUnloadingRef = useRef(false);
  const pendingViolationRef = useRef(false);
  const violationTimerRef = useRef<number | null>(null);

  // ==================================================
  // 🧠 MESIN UTAMA: KALKULATOR DIAGNOSTIC ANALYTICS
  // ==================================================
  const handleSubmit = useCallback(() => {
    console.log("⚡ [RADAR ENGINE] Fungsi handleSubmit di ExamEngine RESMI DIEKSEKUSI!");

    // Proses kalkulasi kelemahan sub-materi secara mikro sebelum dikirim ke database
    const diagnosticBreakdown = (() => {
      if (!session) return {};

      const breakdown: Record<string, { correct: number; total: number; percentage: number }> = {};

      session.questions.forEach((q) => {
        const subCat = q.sub_category || 'Umum';
        const userAnswer = session.answers[q.id];
        const selected = userAnswer?.selectedAnswer;

        if (!breakdown[subCat]) {
          breakdown[subCat] = { correct: 0, total: 0, percentage: 0 };
        }

        if (q.category === 'TKP') {
          const points = selected ? (q as any)[`points_${selected.toLowerCase()}`] || 0 : 0;
          breakdown[subCat].correct += points;
          breakdown[subCat].total += 5;
        } else {
          const isCorrect = selected === q.correct_answer;
          breakdown[subCat].correct += isCorrect ? 1 : 0;
          breakdown[subCat].total += 1;
        }
      });

      Object.keys(breakdown).forEach((key) => {
        const item = breakdown[key];
        item.percentage = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
      });

      return breakdown;
    })();

    submitExamSession(diagnosticBreakdown);
    setConfirmSubmit(false);
  }, [session, submitExamSession]);

  // Simpan referensi handleSubmit terbaru agar listener anti-curang tidak dilepas-pasang setiap detik
  const handleSubmitRef = useRef(handleSubmit);
  handleSubmitRef.current = handleSubmit;

  // Sinkronkan jumlah pelanggaran tersimpan saat sesi dimuat / dipulihkan pasca-refresh
  useEffect(() => {
    if (!sessionId) return;

    cleanupOldViolationKeys(sessionId);
    const stored = readStoredViolations(sessionId);
    violationsRef.current = stored;
    setViolationCount(stored);
    autoSubmittedRef.current = false;
    isUnloadingRef.current = false;
    pendingViolationRef.current = false;

    if (stored >= MAX_VIOLATIONS) {
      autoSubmittedRef.current = true;
      handleSubmitRef.current();
    }
  }, [sessionId]);

  // Tutup modal zoom otomatis jika berpindah nomor soal atau menekan Escape
  useEffect(() => {
    setZoomImage(null);
  }, [session?.currentQuestionIndex]);

  useEffect(() => {
    if (!zoomImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomImage(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [zoomImage]);

  // Deteksi anti-curang pindah tab/aplikasi yang kebal refresh (refresh tidak dihitung +1,
  // namun hitungan pelanggaran lama tetap terkunci di localStorage)
  useEffect(() => {
    if (!sessionId) return;

    const clearPendingViolation = () => {
      pendingViolationRef.current = false;
      if (violationTimerRef.current !== null) {
        window.clearTimeout(violationTimerRef.current);
        violationTimerRef.current = null;
      }
    };

    const commitViolation = () => {
      if (autoSubmittedRef.current || isUnloadingRef.current) {
        clearPendingViolation();
        return;
      }

      clearPendingViolation();
      const nextViolations = violationsRef.current + 1;
      violationsRef.current = nextViolations;
      setViolationCount(nextViolations);
      saveStoredViolations(sessionId, nextViolations);

      if (nextViolations >= MAX_VIOLATIONS) {
        autoSubmittedRef.current = true;
        handleSubmitRef.current();
      } else {
        setShowCheatModal(true);
      }
    };

    const handleBeforeUnload = () => {
      isUnloadingRef.current = true;
      clearPendingViolation();
    };

    const handlePageHide = (e: PageTransitionEvent) => {
      if (!e.persisted) {
        isUnloadingRef.current = true;
        clearPendingViolation();
      }
    };

    const handlePageShow = () => {
      isUnloadingRef.current = false;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (autoSubmittedRef.current || isUnloadingRef.current || pendingViolationRef.current) {
          return;
        }
        pendingViolationRef.current = true;
        violationTimerRef.current = window.setTimeout(() => {
          commitViolation();
        }, RELOAD_GRACE_MS);
      } else {
        isUnloadingRef.current = false;
        // Jika OS HP langsung membekukan timer saat pindah aplikasi, catat pelanggaran begitu peserta kembali
        if (pendingViolationRef.current) {
          commitViolation();
        }
      }
    };

    const blockEvent = (e: Event) => e.preventDefault();

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('contextmenu', blockEvent);
    document.addEventListener('copy', blockEvent);
    document.addEventListener('cut', blockEvent);
    document.addEventListener('selectstart', blockEvent);

    return () => {
      clearPendingViolation();
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('contextmenu', blockEvent);
      document.removeEventListener('copy', blockEvent);
      document.removeEventListener('cut', blockEvent);
      document.removeEventListener('selectstart', blockEvent);
    };
  }, [sessionId]);

  function dismissCheatModal() {
    setShowCheatModal(false);
  }

  if (!session || !session.questions || session.questions.length === 0) return null;

  const { questions, answers, currentQuestionIndex, examType } = session;
  const currentQuestion = questions[currentQuestionIndex];
  if (!currentQuestion) return null;

  const currentAnswer = answers[currentQuestion.id];
  const tkpSubCategory = getTkpSubCategoryLabel(
    currentQuestion.category,
    currentQuestion.sub_category,
    currentQuestion.sub_kategori
  );

  const totalQuestions = questions.length;
  const answeredCount = Object.values(answers).filter((a) => a.selectedAnswer).length;
  const unansweredCount = totalQuestions - answeredCount;

  function handleAnswer(option: AnswerOption) {
    dispatch({
      type: 'ANSWER_QUESTION',
      payload: {
        questionId: currentQuestion.id,
        answers: {
          ...answers,
          [currentQuestion.id]: { ...currentAnswer, selectedAnswer: option },
        },
      },
    });
  }

  function handleToggleMark() {
    dispatch({ type: 'TOGGLE_MARK', payload: currentQuestion.id });
  }

  function goNext() {
    if (currentQuestionIndex < totalQuestions - 1) {
      dispatch({ type: 'NAVIGATE_QUESTION', payload: currentQuestionIndex + 1 });
    }
  }

  function goPrev() {
    if (currentQuestionIndex > 0) {
      dispatch({ type: 'NAVIGATE_QUESTION', payload: currentQuestionIndex - 1 });
    }
  }

  const optionLabels: Record<AnswerOption, string> = {
    A: currentQuestion.option_a,
    B: currentQuestion.option_b,
    C: currentQuestion.option_c,
    D: currentQuestion.option_d,
    E: currentQuestion.option_e,
  };

  const categoryColors: Record<string, string> = {
    TIU: 'bg-blue-100 text-blue-700 font-semibold',
    TWK: 'bg-emerald-100 text-emerald-700 font-semibold',
    TKP: 'bg-amber-100 text-amber-700 font-semibold',
  };

  return (
    <div className="h-screen bg-gray-50 flex flex-col select-none antialiased text-gray-800 overflow-hidden">

      {/* HEADER NAVIGASI UJIAN */}
      <header className="bg-white border-b border-gray-200 shrink-0 px-4 h-16 flex items-center justify-between shadow-sm z-40">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 hover:bg-gray-100 rounded-lg lg:hidden transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-lg font-bold tracking-tight text-indigo-600">LESKD.ID</span>
          <div className="hidden sm:flex items-center gap-2 border-l pl-3 border-gray-200">
            <span className="text-sm font-medium text-gray-500">Sesi Tryout:</span>
            <span className="text-xs bg-gray-100 px-2 py-0.5 rounded font-mono uppercase text-gray-700">{examType}</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <ExamTimer />
          <button
            onClick={() => setConfirmSubmit(true)}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-semibold shadow-sm transition-all"
          >
            <Send className="w-4 h-4" />
            <span>Selesai</span>
          </button>
        </div>
      </header>

      {/* AREA UTAMA */}
      <div className="flex-1 flex overflow-hidden relative">

        {/* AREA UTAMA: SOAL & JAWABAN */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          <div className="max-w-3xl mx-auto space-y-6">

            {/* ATRIBUT SOAL DAN KATEGORI */}
            <div className="flex items-center justify-between bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-2xl font-bold text-gray-900">Soal {currentQuestionIndex + 1}</span>
                <span className={`text-xs px-2.5 py-1 rounded-full uppercase tracking-wider ${categoryColors[currentQuestion.category] || 'bg-gray-100 text-gray-700'}`}>
                  {currentQuestion.category}
                </span>
                {tkpSubCategory && (
                  <span className="text-xs px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200/90 font-semibold">
                    {tkpSubCategory}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {violationCount > 0 && (
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200"
                    title="Total peringatan keamanan yang tercatat pada sesi ini"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Peringatan {Math.min(violationCount, MAX_VIOLATIONS)}/{MAX_VIOLATIONS}</span>
                  </span>
                )}
                <button
                  onClick={handleToggleMark}
                  className={`flex items-center gap-2 text-sm px-3 py-1.5 rounded-lg border transition-all ${
                    currentAnswer?.isMarked
                      ? 'bg-amber-50 border-amber-300 text-amber-700 font-medium'
                      : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  <Flag className={`w-4 h-4 ${currentAnswer?.isMarked ? 'fill-amber-500 text-amber-500' : ''}`} />
                  <span>Ragu-Ragu</span>
                </button>
              </div>
            </div>

            {/* AREA UTAMA TEKS SOAL & GAMBAR (TEKS DI ATAS GAMBAR + TAP-TO-ZOOM) */}
            <div className="bg-white p-5 sm:p-6 md:p-8 rounded-2xl shadow-sm border border-gray-100 space-y-5">
              <div className="text-gray-800 text-[15px] sm:text-[16px] leading-relaxed whitespace-pre-wrap font-medium overflow-x-auto">
                <MathText text={currentQuestion.question_text} />
              </div>

              {currentQuestion.image_url && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomImage({
                        url: currentQuestion.image_url!,
                        label: `Gambar Soal No. ${currentQuestionIndex + 1}`,
                      })
                    }
                    className="group relative w-full rounded-2xl overflow-hidden bg-white border border-gray-200 hover:border-indigo-300 flex justify-center p-2.5 sm:p-4 transition-colors cursor-zoom-in"
                    title="Ketuk gambar untuk memperbesar"
                  >
                    <img
                      src={currentQuestion.image_url}
                      alt={`Ilustrasi Soal ${currentQuestionIndex + 1}`}
                      decoding="async"
                      className="max-h-[400px] w-auto max-w-full object-contain rounded-lg"
                    />
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-semibold backdrop-blur-sm group-hover:bg-indigo-600 transition-colors">
                      <ZoomIn className="w-3.5 h-3.5" />
                      Perbesar
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* DAFTAR PILIHAN JAWABAN */}
            <div className="space-y-3">
              {OPTIONS.map((option) => {
                const isSelected = currentAnswer?.selectedAnswer === option;
                const optionText = optionLabels[option] || '';
                const trimmedOption = optionText.trim();
                const isImage = currentQuestion.option_type === 'image' || isOptionImageUrl(trimmedOption);

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => handleAnswer(option)}
                    className={`w-full text-left p-4 rounded-xl border flex items-start gap-4 transition-all shadow-none group ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600'
                        : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <span className={`flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center border font-bold text-sm transition-colors ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-gray-50 border-gray-200 text-gray-600 group-hover:bg-gray-100'
                    }`}>
                      {option}
                    </span>

                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                      {!isImage ? (
                        <span className={`text-[15px] leading-relaxed pt-0.5 overflow-x-auto max-w-full ${isSelected ? 'text-indigo-900 font-medium' : 'text-gray-700'}`}>
                          <MathText text={optionText} />
                        </span>
                      ) : (
                        <div className="flex items-end gap-2 flex-wrap mt-1">
                          <div className="rounded-lg overflow-hidden bg-white border border-gray-200 max-w-full sm:max-w-md flex justify-start p-2">
                            <img
                              src={trimmedOption}
                              alt={`Gambar Opsi ${option}`}
                              decoding="async"
                              className="max-h-40 object-contain rounded"
                              onError={() => {
                                console.error(`Gagal memuat gambar opsi ${option}`, trimmedOption);
                              }}
                            />
                          </div>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setZoomImage({ url: trimmedOption, label: `Opsi ${option} (Soal No. ${currentQuestionIndex + 1})` });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setZoomImage({ url: trimmedOption, label: `Opsi ${option} (Soal No. ${currentQuestionIndex + 1})` });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-gray-100 hover:bg-indigo-100 text-gray-600 hover:text-indigo-700 transition-colors cursor-zoom-in"
                            title={`Perbesar gambar opsi ${option}`}
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                            Zoom
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* BOTTOM NAVIGASI */}
            <div className="flex items-center justify-between pt-4">
              <button
                onClick={goPrev}
                disabled={currentQuestionIndex === 0}
                className="flex items-center gap-1 text-sm font-semibold px-4 py-2.5 rounded-xl border border-gray-200 bg-white shadow-sm disabled:opacity-40 disabled:hover:bg-white text-gray-700 hover:bg-gray-50 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Sebelumnya</span>
              </button>
              <span className="text-xs font-mono text-gray-400">LESKD Engine v1.2</span>
              <button
                onClick={goNext}
                disabled={currentQuestionIndex === totalQuestions - 1}
                className="flex items-center gap-1 text-sm font-semibold px-4 py-2.5 rounded-xl border border-gray-200 bg-white shadow-sm disabled:opacity-40 disabled:hover:bg-white text-gray-700 hover:bg-gray-50 transition-colors"
              >
                <span>Selanjutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

          </div>
        </main>

        {/* SIDEBAR NOMOR SOAL */}
        <aside className={`fixed top-16 bottom-0 right-0 w-80 bg-white border-l border-gray-200 p-4 transform transition-transform duration-300 lg:static lg:h-full lg:translate-x-0 z-30 flex flex-col justify-between ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}>
          <div className="space-y-4 overflow-y-auto flex-1 pr-1">
            <div className="flex items-center justify-between lg:hidden">
              <span className="font-bold text-gray-700">Daftar Soal</span>
              <button onClick={() => setSidebarOpen(false)} className="p-1 rounded-md hover:bg-gray-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center text-xs border-b pb-4 border-gray-100">
              <div className="bg-indigo-50 text-indigo-700 p-2 rounded-lg font-medium">
                <div className="text-lg font-bold">{answeredCount}</div> Soal Terjawab
              </div>
              <div className="bg-amber-50 text-amber-700 p-2 rounded-lg font-medium">
                <div className="text-lg font-bold">{unansweredCount}</div> Belum Diisi
              </div>
            </div>

            <QuestionNavigator closeSidebar={() => setSidebarOpen(false)} />
          </div>
        </aside>
      </div>

      {/* MODAL GLOBAL & LIGHTBOX ZOOM GAMBAR (AMAN DARI ANTI-CURANG) */}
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

        {confirmSubmit && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100 space-y-5">
              <div className="flex items-center gap-3 text-indigo-600">
                <CheckCircle2 className="w-6 h-6 flex-shrink-0" />
                <h3 className="text-lg font-bold text-gray-900">Konfirmasi Selesai Ujian</h3>
              </div>
              <p className="text-sm text-gray-600 leading-relaxed">
                Apakah Anda yakin ingin mengakhiri sesi tryout ini? Pastikan seluruh butir pertanyaan telah Anda teliti dengan baik. Sesi yang telah ditutup tidak dapat dibuka kembali.
              </p>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button onClick={() => setConfirmSubmit(false)} className="px-4 py-2 rounded-xl text-sm font-semibold border text-gray-600 hover:bg-gray-50 transition-colors">Batal</button>
                <button onClick={handleSubmit} className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors">Ya, Kumpulkan</button>
              </div>
            </motion.div>
          </div>
        )}

        {showCheatModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border-t-4 border-rose-500 space-y-4">
              <div className="flex items-center gap-3 text-rose-600">
                <ShieldAlert className="w-7 h-7 flex-shrink-0" />
                <h3 className="text-lg font-bold text-gray-900">Peringatan Keamanan!</h3>
              </div>
              <p className="text-sm text-gray-600 leading-relaxed">
                Sistem mendeteksi bahwa Anda mencoba meninggalkan area ujian (berpindah tab atau membuka aplikasi lain). Aktivitas ini dicatat sebagai pelanggaran prosedur ujian.
              </p>
              <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-xl flex items-center gap-3 text-sm font-medium">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <span>Pelanggaran saat ini: <strong className="text-lg">{violationCount}</strong> dari {MAX_VIOLATIONS} kesempatan.</span>
              </div>
              <p className="text-xs text-gray-400">
                *Catatan: Jika batas maksimal pelanggaran terlampaui, lembar ujian Anda akan otomatis dikumpulkan paksa oleh server.
              </p>
              <div className="flex justify-end pt-2">
                <button onClick={dismissCheatModal} className="w-full sm:w-auto bg-rose-600 hover:bg-rose-700 text-white px-5 py-2 rounded-xl text-sm font-semibold shadow-md transition-colors">Saya Mengerti & Kembali Ujian</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
