import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Trophy,
  CheckCircle,
  XCircle,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  TrendingUp,
  Target,
  BookOpen,
  KeyRound,
  X,
  Percent,
  Clock,
  Zap,
  AlertTriangle,
  Award,
  Lock,
  Sparkles,
  MessageCircle,
  ExternalLink
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { EXAM_CONFIGS } from '../../data/mockData';
import { supabase } from '../../lib/supabase';
import { buildReviewSnapshot, saveReviewSnapshot } from '../../lib/examPersistence';
import {
  COMMUNITY_LINKS,
  isEligibleForPublicCommunity
} from '../../config/communityLinks';
import DiagnosticReport from './DiagnosticReport';

interface MistakeBadge {
  num: number;
  detail: string;
  isTkp?: boolean;
}

interface VerifyTokenResponse {
  valid: boolean;
  code: string;
  message: string;
}

// Hanya ambil kolom metadata aman (TANPA kolom token) saat memulai ulang ujian
const SAFE_PACKAGE_COLUMNS =
  'id, name, description, package_type, duration_minutes, is_active, target_groups, is_teaser, allow_review, allow_retake, created_at';

export function ExamResults() {
  const { state, dispatch, startExam } = useApp();
  const session = state.examSession;
  const profile = state.profile;

  const [savedResultId, setSavedResultId] = useState<any>(() => (session as any)?.resultId ?? null);
  const savedRef = useRef(false);

  const [pkgRules, setPkgRules] = useState<{
    loaded: boolean;
    allowReview: boolean;
    allowRetake: boolean;
  }>(() => ({
    loaded: !session?.packageId,
    allowReview: true,
    allowRetake: true,
  }));

  const [isTokenModalOpen, setIsTokenModalOpen] = useState(false);
  const [inputToken, setInputToken] = useState('');
  const [tokenError, setTokenError] = useState('');
  const [isValidating, setIsValidating] = useState(false);

  // Tarik aturan terbaru allow_review & allow_retake paket (~25 Byte)
  useEffect(() => {
    if (!session?.packageId) {
      setPkgRules({ loaded: true, allowReview: true, allowRetake: true });
      return;
    }

    let isMounted = true;
    (async () => {
      const { data, error } = await supabase
        .from('exam_packages')
        .select('allow_review, allow_retake')
        .eq('id', session.packageId)
        .maybeSingle();

      if (!isMounted) return;
      if (error) {
        console.error('Gagal memeriksa aturan paket di ExamResults:', error);
        setPkgRules({ loaded: true, allowReview: true, allowRetake: true });
        return;
      }

      setPkgRules({
        loaded: true,
        allowReview: data?.allow_review !== false,
        allowRetake: data?.allow_retake !== false,
      });
    })();

    return () => {
      isMounted = false;
    };
  }, [session?.packageId]);

  // Pastikan skor & review_snapshot tersimpan di DB (fallback hanya jika dbResultId kosong)
  useEffect(() => {
    if (!session?.scores) return;
    if (!profile) return;
    if (savedRef.current) return;
    savedRef.current = true;

    const { scores, examType, questions, answers, startedAt, completedAt, packageId, packageName } = session;
    const dbResultId = (session as any).resultId;
    const rawPkgType = ((session as any).packageType ?? '').toUpperCase();
    const isSubKategori = rawPkgType === 'TO_SUBKATEGORI';

    if (dbResultId) {
      setSavedResultId(dbResultId);
      return;
    }

    const snapshot = buildReviewSnapshot(session);

    (async () => {
      const config = EXAM_CONFIGS[examType] ?? EXAM_CONFIGS.FULL;
      const twkCount = questions.filter((q) => q.category === 'TWK').length;
      const tiuCount = questions.filter((q) => q.category === 'TIU').length;
      const tkpCount = questions.filter((q) => q.category === 'TKP').length;

      let passed = scores.total >= config.passingScore;
      if (isSubKategori) {
        const minTwk = twkCount >= 20 ? 65 : Math.ceil(twkCount * 5 * (65 / 150));
        const minTiu = tiuCount >= 25 ? 80 : Math.ceil(tiuCount * 5 * (80 / 175));
        const minTkp = tkpCount >= 45 ? 166 : Math.ceil(tkpCount * 5 * (166 / 225));
        const passTwk = twkCount === 0 ? true : scores.twk >= minTwk;
        const passTiu = tiuCount === 0 ? true : scores.tiu >= minTiu;
        const passTkp = tkpCount === 0 ? true : scores.tkp >= minTkp;
        passed = passTwk && passTiu && passTkp;
      } else if (examType === 'FULL') {
        passed = scores.twk >= 65 && scores.tiu >= 80 && scores.tkp >= 166;
      }

      const durationSeconds = completedAt
        ? Math.floor((new Date(completedAt).getTime() - new Date(startedAt).getTime()) / 1000)
        : 0;

      let correctCount = 0;
      questions.forEach((q) => {
        const ans = answers[q.id];
        if (ans?.selectedAnswer && q.category !== 'TKP' && ans.selectedAnswer === q.correct_answer) {
          correctCount++;
        }
      });

      const pkgTypeMap: Record<string, string> = {
        TIU: 'MINI_TIU',
        TWK: 'MINI_TWK',
        TKP: 'MINI_TKP',
        FULL: 'FULL',
      };

      const resolvedPackageType = rawPkgType ? rawPkgType : (pkgTypeMap[examType] ?? 'FULL');

      const { data } = await supabase.from('exam_results').insert({
        participant_id: profile.id,
        package_id: packageId ?? null,
        package_name: packageName ?? examType,
        package_type: resolvedPackageType,
        score_tiu: scores.tiu,
        score_twk: scores.twk,
        score_tkp: scores.tkp,
        total_score: scores.total,
        questions_correct: correctCount,
        questions_total: questions.length,
        passed,
        duration_seconds: durationSeconds,
        completed_at: (completedAt ?? new Date()).toISOString(),
        review_snapshot: snapshot,
        status: 'completed'
      }).select('id').maybeSingle();

      if (data?.id) {
        setSavedResultId(data.id);
      }
    })();
  }, [session, profile]);

  // Simpan cache snapshot ke localStorage HANYA jika pembahasan memang diizinkan (anti-intip DevTools)
  useEffect(() => {
    if (!session?.scores || !savedResultId) return;
    if (!pkgRules.loaded || !pkgRules.allowReview) return;
    const snapshot = buildReviewSnapshot(session);
    saveReviewSnapshot(savedResultId, snapshot);
  }, [session, savedResultId, pkgRules.loaded, pkgRules.allowReview]);

  if (!session?.scores) return null;

  const { scores, examType, questions, answers, startedAt, completedAt } = session;
  const config = EXAM_CONFIGS[examType] ?? EXAM_CONFIGS.FULL;
  const rawPkgType = ((session as any).packageType ?? '').toUpperCase();
  const isSubKategori = rawPkgType === 'TO_SUBKATEGORI';

  const twkCount = questions.filter((q) => q.category === 'TWK').length;
  const tiuCount = questions.filter((q) => q.category === 'TIU').length;
  const tkpCount = questions.filter((q) => q.category === 'TKP').length;
  const nonTkpCount = twkCount + tiuCount;

  const isPureTkpDrilling = isSubKategori && tkpCount > 0 && nonTkpCount === 0;
  const isMixedWithTkp = isSubKategori && tkpCount > 0 && nonTkpCount > 0;
  const isMiniTryoutMix = isSubKategori && twkCount > 0 && tiuCount > 0 && tkpCount > 0;

  const maxTotalScore = questions.length * 5;
  const accuracyPercentage = maxTotalScore > 0
    ? Math.min(100, Math.round((scores.total / maxTotalScore) * 100))
    : 0;

  const endTimestamp = completedAt ? new Date(completedAt).getTime() : Date.now();
  const startTimestamp = startedAt ? new Date(startedAt).getTime() : endTimestamp;
  const totalDurationSeconds = Math.max(1, Math.floor((endTimestamp - startTimestamp) / 1000));
  const avgSecondsPerQuestion = questions.length > 0
    ? Math.round(totalDurationSeconds / questions.length)
    : 0;

  const paceEvaluation = avgSecondsPerQuestion <= 54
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

  const masteryEvaluation = accuracyPercentage >= 80
    ? {
        title: 'Menguasai Materi',
        badgeClass: 'bg-emerald-100 text-emerald-800',
        borderClass: 'border-emerald-200 bg-emerald-50/60',
        advice: isMiniTryoutMix
          ? 'Pemahaman dasar TWK, TIU, dan TKP sudah solid. Pertahankan ritme untuk simulasi 110 soal.'
          : 'Pemahaman konsep sudah solid. Anda siap lanjut ke sub-materi berikutnya.'
      }
    : accuracyPercentage >= 60
      ? {
          title: 'Cukup Baik',
          badgeClass: 'bg-amber-100 text-amber-800',
          borderClass: 'border-amber-200 bg-amber-50/60',
          advice: isMiniTryoutMix
            ? 'Pondasi cukup baik. Bedah nomor yang meleset di bawah ini untuk mendongkrak skor SKD Anda.'
            : 'Bedah nomor yang meleset di bawah ini untuk menutup celah ketelitian.'
        }
      : {
          title: 'Perlu Penguatan Konsep',
          badgeClass: 'bg-rose-100 text-rose-800',
          borderClass: 'border-rose-200 bg-rose-50/60',
          advice: isMiniTryoutMix
            ? 'Pelajari pembahasan tiap nomor di bawah ini dan perkuat konsep sub-materi yang masih lemah.'
            : 'Tinjau kembali konsep dasar bab ini melalui pembahasan lalu ulangi sesi drilling.'
        };

  const tiuMax = isSubKategori ? tiuCount * 5 : EXAM_CONFIGS.TIU.questionCount * 5;
  const twkMax = isSubKategori ? twkCount * 5 : EXAM_CONFIGS.TWK.questionCount * 5;
  const tkpMax = isSubKategori ? tkpCount * 5 : EXAM_CONFIGS.TKP.questionCount * 5;

  const tiuThreshold = EXAM_CONFIGS.TIU.passingScore;
  const twkThreshold = EXAM_CONFIGS.TWK.passingScore;
  const tkpThreshold = EXAM_CONFIGS.TKP.passingScore;

  let passed = scores.total >= config.passingScore;
  if (examType === 'FULL' && !isSubKategori) {
    passed = scores.twk >= 65 && scores.tiu >= 80 && scores.tkp >= 166;
  }

  const totalAnswered = Object.values(answers).filter((a) => a.selectedAnswer).length;
  const totalUnanswered = questions.length - totalAnswered;

  let correctCount = 0;
  let wrongCount = 0;
  const mistakeBadges: MistakeBadge[] = [];
  const unansweredNumbers: number[] = [];

  questions.forEach((q, idx) => {
    const qNumber = idx + 1;
    const ans = answers[q.id];
    const selected = ans?.selectedAnswer;

    if (!selected) {
      unansweredNumbers.push(qNumber);
      return;
    }

    if (q.category === 'TKP') {
      const pts = (q as any)[`points_${selected.toLowerCase()}`] ?? 0;
      if (pts <= 3) {
        mistakeBadges.push({ num: qNumber, detail: `Poin ${pts}`, isTkp: true });
      }
    } else {
      if (selected === q.correct_answer) {
        correctCount++;
      } else {
        wrongCount++;
        mistakeBadges.push({ num: qNumber, detail: selected, isTkp: false });
      }
    }
  });

  const currentDiagnostic = (() => {
    const breakdown: Record<string, { correct: number; total: number; percentage: number }> = {};

    questions.forEach((q) => {
      const subCat = q.sub_category ? q.sub_category : 'Umum';
      const ans = answers[q.id];
      const selected = ans?.selectedAnswer;

      if (!breakdown[subCat]) {
        breakdown[subCat] = { correct: 0, total: 0, percentage: 0 };
      }

      if (q.category === 'TKP') {
        const points = selected ? ((q as any)[`points_${selected.toLowerCase()}`] ?? 0) : 0;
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

  const subTopicCount = Object.keys(currentDiagnostic).length;
  const showDiagnosticChart = isSubKategori ? subTopicCount > 1 : true;

  const allCategoryStats = [
    { key: 'TWK', count: twkCount, score: scores.twk, max: twkMax, threshold: twkThreshold, color: 'bg-emerald-500', lightColor: 'bg-emerald-100', textColor: 'text-emerald-700' },
    { key: 'TIU', count: tiuCount, score: scores.tiu, max: tiuMax, threshold: tiuThreshold, color: 'bg-blue-500', lightColor: 'bg-blue-100', textColor: 'text-blue-700' },
    { key: 'TKP', count: tkpCount, score: scores.tkp, max: tkpMax, threshold: tkpThreshold, color: 'bg-amber-500', lightColor: 'bg-amber-100', textColor: 'text-amber-700' },
  ];

  const categoryStats = isSubKategori
    ? allCategoryStats.filter((c) => c.count > 0)
    : examType === 'FULL'
      ? allCategoryStats
      : allCategoryStats.filter((c) => c.key === examType);

  const showCategorySummaryCard = isSubKategori ? categoryStats.length > 1 : true;

  const statGridClass =
    categoryStats.length === 1
      ? 'grid-cols-1'
      : categoryStats.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-3';

  const heroGradient = isSubKategori
    ? 'bg-gradient-to-br from-purple-600 via-indigo-600 to-[#1e3a8a]'
    : passed
      ? 'bg-gradient-to-br from-[#10b981] to-emerald-600'
      : 'bg-gradient-to-br from-[#1e3a8a] to-blue-700';

  const isEligiblePublic = isEligibleForPublicCommunity(
    (profile as any)?.access_groups,
    profile?.role
  );
  const showWaGroupCta = isEligiblePublic && Boolean(COMMUNITY_LINKS.waGroupUrl);
  const showBatch2Cta = isEligiblePublic && Boolean(COMMUNITY_LINKS.batch2CtaUrl);
  const showCommunityCard = showWaGroupCta || showBatch2Cta;

  const handleCloseTokenModal = () => {
    if (isValidating) return;
    setIsTokenModalOpen(false);
  };

  // Validasi Token Ulangi Ujian via Supabase RPC (Anti-Intip Token & Cek access_groups)
  const handleVerifyTokenAndRepeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isValidating || !pkgRules.allowRetake) return;

    const inputTokenClean = inputToken.trim();

    if (inputTokenClean.length !== 6) {
      setTokenError('Masukkan 6 digit angka token dengan benar.');
      return;
    }

    if (!session.packageId) {
      setTokenError('Data paket tidak ditemukan. Silakan kembali ke Dashboard.');
      return;
    }

    setTokenError('');
    setIsValidating(true);

    try {
      const { data: verifyData, error: rpcError } = await supabase.rpc('verify_package_token', {
        p_package_id: session.packageId,
        p_token: inputTokenClean,
      });

      if (rpcError || !verifyData) {
        console.error('RPC verify_package_token error:', rpcError);
        setTokenError('Gagal terhubung ke server untuk verifikasi token.');
        setIsValidating(false);
        return;
      }

      const verifyResult = verifyData as VerifyTokenResponse;
      if (!verifyResult.valid) {
        setTokenError(
          verifyResult.message || 'Token tidak valid. Pastikan token 6-digit sesuai dengan yang dibagikan Admin.'
        );
        setIsValidating(false);
        return;
      }

      const { data: pkgData, error: pkgError } = await supabase
        .from('exam_packages')
        .select(SAFE_PACKAGE_COLUMNS)
        .eq('id', session.packageId)
        .single();

      if (pkgError || !pkgData) {
        setTokenError('Gagal memuat metadata paket ujian. Silakan coba lagi.');
        setIsValidating(false);
        return;
      }

      if ((pkgData as any).allow_retake === false) {
        setPkgRules((prev) => ({ ...prev, allowRetake: false }));
        setTokenError('Paket ini hanya dapat dikerjakan 1 kali per akun.');
        setIsValidating(false);
        return;
      }

      setIsTokenModalOpen(false);
      setInputToken('');
      await startExam(examType, pkgData as any);
    } catch (err) {
      console.error(err);
      setTokenError('Terjadi kendala sistem saat memproses token.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleOpenReview = () => {
    if (!savedResultId || !pkgRules.allowReview) return;
    try {
      localStorage.setItem('leskd_saved_review_id', String(savedResultId));
    } catch {
      // Abaikan jika browser membatasi storage
    }
    dispatch({ type: 'OPEN_REVIEW', payload: savedResultId });
  };

  const secondMiniCard = isPureTkpDrilling
    ? { label: 'Terjawab', value: `${totalAnswered}/${questions.length}` }
    : isMixedWithTkp
      ? { label: 'Benar (TWK+TIU)', value: `${correctCount}/${nonTkpCount}` }
      : { label: 'Benar', value: `${correctCount}/${questions.length}` };

  const miniStatsCards = isSubKategori
    ? [
        { icon: Percent, label: 'Tingkat Akurasi', value: `${accuracyPercentage}%`, color: 'text-purple-600', bg: 'bg-purple-50' },
        {
          icon: CheckCircle,
          label: secondMiniCard.label,
          value: secondMiniCard.value,
          color: 'text-[#10b981]',
          bg: 'bg-emerald-50'
        },
        { icon: Clock, label: 'Kecepatan', value: `${avgSecondsPerQuestion}d/soal`, color: 'text-[#1e3a8a]', bg: 'bg-blue-50' },
      ]
    : [
        { icon: CheckCircle, label: 'Benar', value: correctCount, color: 'text-[#10b981]', bg: 'bg-emerald-50' },
        { icon: XCircle, label: 'Salah', value: wrongCount, color: 'text-red-500', bg: 'bg-red-50' },
        { icon: Target, label: 'Kosong', value: totalUnanswered, color: 'text-gray-500', bg: 'bg-gray-50' },
      ];

  const formattedTotalTime = totalDurationSeconds >= 60
    ? `${Math.floor(totalDurationSeconds / 60)}m ${totalDurationSeconds % 60}d`
    : `${totalDurationSeconds}d`;

  const isSubmitDisabled = isValidating || inputToken.length !== 6;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 relative">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Result Hero Card */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`rounded-3xl p-8 text-white text-center relative overflow-hidden ${heroGradient}`}
        >
          <div className="absolute inset-0 bg-white/5 rounded-full scale-150" />
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2, type: 'spring' }}
            className="relative z-10"
          >
            <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <Trophy className="w-10 h-10 text-white" />
            </div>
            {isSubKategori && (
              <span className="inline-block bg-white/20 text-white text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full mb-2">
                {isMiniTryoutMix ? 'Mini Tryout SKD' : 'Drilling Sub-Kategori'}
              </span>
            )}
            <h1 className="text-3xl font-bold mb-1">{scores.total}</h1>
            <p className="text-white/80 text-sm mb-3">Total Skor</p>

            {isSubKategori ? (
              <>
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-semibold bg-white text-purple-700 shadow-sm">
                  <CheckCircle className="w-4 h-4" />
                  {isMiniTryoutMix ? 'SELESAI MINI TRYOUT' : 'SELESAI DRILLING'}
                </span>
                <p className="text-white/85 text-xs mt-2.5 font-medium">
                  Tingkat Akurasi: <span className="font-bold text-white">{accuracyPercentage}%</span> (dari {maxTotalScore} poin maksimal)
                </p>
              </>
            ) : (
              <>
                <span
                  className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-semibold ${
                    passed ? 'bg-white text-emerald-700' : 'bg-white/20 text-white border border-white/30'
                  }`}
                >
                  {passed ? (
                    <><CheckCircle className="w-4 h-4" /> LULUS</>
                  ) : (
                    <><XCircle className="w-4 h-4" /> BELUM LULUS</>
                  )}
                </span>
                <p className="text-white/70 text-xs mt-2">Nilai ambang batas: {config.passingScore}</p>
              </>
            )}
          </motion.div>
        </motion.div>

        {/* Stats Mini Cards */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="grid grid-cols-3 gap-3 sm:gap-4"
        >
          {miniStatsCards.map((s, i) => (
            <div key={i} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 text-center">
              <div className={`w-10 h-10 ${s.bg} rounded-xl flex items-center justify-center mx-auto mb-2`}>
                <s.icon className={`w-5 h-5 ${s.color}`} />
              </div>
              <p className="text-xl sm:text-2xl font-bold text-gray-800">{s.value}</p>
              <p className="text-gray-500 text-xs mt-0.5">{s.label}</p>
            </div>
          ))}
        </motion.div>

        {/* Evaluasi Taktis Khusus Drilling Sub-Kategori & Mini Tryout Campuran */}
        {isSubKategori && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 space-y-5"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-bold text-gray-800 flex items-center gap-2">
                <Zap className="w-5 h-5 text-purple-600" />
                {isMiniTryoutMix ? 'Evaluasi Taktis Mini Tryout' : 'Evaluasi Taktis Drilling'}
              </h2>
              <span className="text-xs text-gray-400 font-medium">
                Durasi total: {formattedTotalTime}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className={`rounded-2xl border p-4 ${masteryEvaluation.borderClass}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-purple-600" />
                    {isMiniTryoutMix ? 'Penguasaan SKD' : 'Penguasaan Bab'}
                  </span>
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${masteryEvaluation.badgeClass}`}>
                    {masteryEvaluation.title}
                  </span>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  {masteryEvaluation.advice}
                </p>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#1e3a8a]" /> Ritme CAT BKN
                  </span>
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${paceEvaluation.badgeClass}`}>
                    {paceEvaluation.label}
                  </span>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Rata-rata <span className={`font-bold ${paceEvaluation.textClass}`}>{avgSecondsPerQuestion} detik/soal</span>. {paceEvaluation.note}
                </p>
              </div>
            </div>

            {/* Daftar nomor keliru hanya tampil jika pembahasan diizinkan */}
            {pkgRules.loaded && pkgRules.allowReview && (
              <div className="pt-2 border-t border-gray-100">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    {isPureTkpDrilling ? 'Nomor Belum Optimal (Poin 1–3)' : 'Prioritas Nomor Perlu Dibahas'}
                  </span>
                  <span className="text-xs font-semibold text-gray-400">
                    {mistakeBadges.length + unansweredNumbers.length} butir
                  </span>
                </div>

                {mistakeBadges.length === 0 && unansweredNumbers.length === 0 ? (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-700 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 flex-shrink-0" />
                    Sempurna! Seluruh butir soal terjawab dengan hasil optimal.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {mistakeBadges.map((item) => (
                      <span
                        key={`m-${item.num}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200"
                      >
                        <span>No. {item.num}</span>
                        <span className="text-[10px] font-semibold bg-rose-100 px-1.5 py-0.5 rounded">
                          {item.isTkp ? item.detail : `Jawab ${item.detail}`}
                        </span>
                      </span>
                    ))}
                    {unansweredNumbers.map((num) => (
                      <span
                        key={`u-${num}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-gray-100 text-gray-600 border border-gray-200"
                      >
                        <span>No. {num}</span>
                        <span className="text-[10px] font-medium text-gray-400">(Kosong)</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}

        {/* Per-Category Score Summary */}
        {showCategorySummaryCard && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6"
          >
            <h2 className="font-bold text-gray-800 mb-5 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#1e3a8a]" />
              Ringkasan Nilai Per Kategori
            </h2>
            <div className={`grid ${statGridClass} gap-4`}>
              {categoryStats.map((cat) => {
                const pct = cat.max > 0 ? Math.min((cat.score / cat.max) * 100, 100) : 0;
                const roundedPct = Math.round(pct);
                const catPassed = cat.score >= cat.threshold;
                return (
                  <div key={cat.key} className={`${cat.lightColor} rounded-2xl p-4`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className={`text-sm font-bold ${cat.textColor}`}>{cat.key}</span>
                      {isSubKategori ? (
                        <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-purple-200/80 text-purple-800">
                          Akurasi {roundedPct}%
                        </span>
                      ) : (
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                            catPassed ? 'bg-emerald-200 text-emerald-800' : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {catPassed ? 'Lulus' : 'Belum'}
                        </span>
                      )}
                    </div>
                    <p className={`text-3xl font-extrabold ${cat.textColor}`}>{cat.score}</p>
                    <p className="text-xs text-gray-500 mt-0.5">dari {cat.max} poin</p>
                    <div className="mt-3 w-full h-2 bg-white/60 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ delay: 0.4, duration: 0.6 }}
                        className={`h-full rounded-full ${cat.color}`}
                      />
                    </div>
                    {isSubKategori ? (
                      <p className="text-xs text-gray-500 mt-1.5">Ketepatan skor: {roundedPct}%</p>
                    ) : (
                      <p className="text-xs text-gray-500 mt-1.5">Ambang batas: {cat.threshold}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Grafik Diagnosis Evaluasi Materi (Aman, hanya persentase per bab tanpa kunci) */}
        {showDiagnosticChart && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
          >
            <DiagnosticReport questions={questions} answers={answers} />
          </motion.div>
        )}

        {/* Actions Menu (Pembahasan & Navigasi Utama didahulukan agar tidak terasa memaksa) */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="space-y-3 pt-2"
        >
          {!pkgRules.loaded ? (
            <div className="w-full py-4 rounded-2xl bg-gray-100 text-gray-400 font-semibold text-center flex items-center justify-center gap-2">
              <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
              <div className="text-sm">Memeriksa akses pembahasan...</div>
            </div>
          ) : !pkgRules.allowReview ? (
            <div className="w-full rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Lock className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-amber-900">
                  Pembahasan &amp; Kunci Jawaban Dikunci Sementara
                </p>
                <p className="text-xs text-amber-800/90 leading-relaxed">
                  Untuk menjaga sportivitas selama periode Tryout berlangsung, kunci jawaban dan pembahasan belum dibuka. Setelah Tryout resmi berakhir, Anda dapat mengaksesnya melalui menu <strong>Riwayat Pengerjaan</strong> di Dashboard.
                </p>
              </div>
            </div>
          ) : savedResultId ? (
            <button
              onClick={handleOpenReview}
              className="w-full py-4 rounded-2xl bg-[#10b981] hover:bg-emerald-600 text-white font-bold transition-colors flex items-center justify-center gap-2 text-base shadow-sm"
            >
              <BookOpen className="w-5 h-5" />
              Lihat Pembahasan Lengkap
            </button>
          ) : (
            <div className="w-full py-4 rounded-2xl bg-gray-100 text-gray-400 font-semibold text-center flex items-center justify-center gap-2">
              <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
              <div className="text-sm">Menyiapkan Pembahasan...</div>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={() => dispatch({ type: 'CLEAR_EXAM' })}
              className="flex-1 py-3.5 rounded-2xl border border-gray-200 bg-white text-gray-700 font-semibold hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Dashboard
            </button>

            {pkgRules.loaded && pkgRules.allowRetake && (
              <button
                onClick={() => {
                  setTokenError('');
                  setInputToken('');
                  setIsTokenModalOpen(true);
                }}
                className="flex-1 py-3.5 rounded-2xl bg-[#1e3a8a] hover:bg-[#1e40af] text-white font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Ulangi
              </button>
            )}
          </div>

          {pkgRules.loaded && !pkgRules.allowRetake && (
            <p className="text-center text-xs text-gray-400 pt-1">
              Sesi ini hanya dapat dikerjakan <strong>1 kali</strong> per akun untuk menjaga keadilan peringkat.
            </p>
          )}
        </motion.div>

        {/* Kartu Komunitas WA & Info Batch 2 (Khusus Peserta Grup UMUM) */}
        {showCommunityCard && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="rounded-3xl bg-gradient-to-br from-[#1e3a8a] via-indigo-900 to-slate-900 text-white p-6 shadow-md border border-indigo-700/40 space-y-4"
          >
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 bg-emerald-400/20 text-emerald-300 border border-emerald-400/30 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full">
                <Sparkles className="w-3.5 h-3.5" />
                Komunitas Resmi LESKD.ID
              </span>
              <h3 className="text-lg sm:text-xl font-extrabold leading-snug pt-1">
                Mau Info Tryout Akbar Gratis &amp; Tips Lolos SKD Berikutnya?
              </h3>
              <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
                Gabung grup WhatsApp <strong>{COMMUNITY_LINKS.waGroupName}</strong> supaya tidak ketinggalan jadwal tryout gratis, token latihan, dan info pendaftaran <strong>Kelas Online Intensif Batch 2</strong> (mulai 4 Januari 2027).
              </p>
            </div>

            <div className={`grid grid-cols-1 gap-2.5 ${showWaGroupCta && showBatch2Cta ? 'sm:grid-cols-2' : ''}`}>
              {showWaGroupCta && (
                <a
                  href={COMMUNITY_LINKS.waGroupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Gabung Grup WA Gratis</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>
              )}

              {showBatch2Cta && (
                <a
                  href={COMMUNITY_LINKS.batch2CtaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  <span>Info Kelas Batch 2</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              )}
            </div>
          </motion.div>
        )}
      </div>

      {/* MODAL POP-UP TOKEN ULANGI UJIAN */}
      <AnimatePresence>
        {isTokenModalOpen && pkgRules.allowRetake && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleCloseTokenModal}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-3xl p-6 max-w-sm w-full relative z-10 shadow-xl border border-gray-100 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#1e3a8a]">
                  <KeyRound className="w-5 h-5" />
                  <h3 className="font-bold text-gray-800 text-lg">Verifikasi Token Ulang</h3>
                </div>
                <button
                  type="button"
                  disabled={isValidating}
                  onClick={handleCloseTokenModal}
                  className="p-1.5 hover:bg-gray-100 rounded-full text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-gray-500 text-sm leading-relaxed">
                Masukkan token 6-digit aktif dari Admin untuk memulai ulang paket <span className="font-semibold text-gray-700">{session.packageName ?? examType}</span>.
              </p>

              <form onSubmit={handleVerifyTokenAndRepeat} className="space-y-3">
                <div>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    autoFocus
                    value={inputToken}
                    onChange={(e) => {
                      if (tokenError) setTokenError('');
                      setInputToken(e.target.value.replace(/\D/g, '').slice(0, 6));
                    }}
                    placeholder="000000"
                    disabled={isValidating}
                    className={`w-full px-4 py-3 rounded-xl border font-mono font-bold text-center tracking-[0.45em] text-2xl focus:outline-none focus:ring-2 transition-all
                      ${tokenError ? 'border-red-300 focus:ring-red-200' : 'border-gray-200 focus:ring-blue-100 focus:border-[#1e3a8a]'}`}
                  />
                  {tokenError && (
                    <motion.p
                      initial={{ opacity: 0, y: -5 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-red-500 text-xs mt-1.5 font-medium flex items-start gap-1.5 leading-relaxed"
                    >
                      <XCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                      <span>{tokenError}</span>
                    </motion.p>
                  )}
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isValidating}
                    onClick={handleCloseTokenModal}
                    className="flex-1 py-2.5 rounded-xl border border-gray-200 font-semibold text-gray-600 hover:bg-gray-50 text-sm transition-colors disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitDisabled}
                    className="flex-1 py-2.5 rounded-xl bg-[#1e3a8a] hover:bg-[#1e40af] text-white font-bold text-sm transition-colors flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
                  >
                    {isValidating ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Validasi...</span>
                      </>
                    ) : (
                      'Mulai Ulang'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
