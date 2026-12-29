import { motion, AnimatePresence } from 'framer-motion';
import {
  LogOut,
  User,
  Target,
  TrendingUp,
  History,
  ChevronDown,
  ChevronUp,
  Loader2,
  Brain,
  Activity,
  PieChart,
  Award,
  Calendar,
  AlertCircle,
  Video,
  ClipboardList,
  BookOpen,
  MessageCircle,
  ExternalLink
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';
import {
  COMMUNITY_LINKS,
  isEligibleForPublicCommunity,
  normalizeAccessGroups
} from '../../config/communityLinks';
import ExamCards from './ExamCards';
import Leaderboard from './Leaderboard';
import ExamHistory from './ExamHistory';
import DiagnosticReport from '../exam/DiagnosticReport';
import ClassroomSection from './ClassroomSection';

const normalizeQuestionData = (q: any) => {
  const rawSub = q.sub_category ?? q.sub_kategori ?? q.subCategory ?? q.subKategori ?? q.SUB_KATEGORI ?? q.SUB_CATEGORY ?? 'Umum';
  return {
    ...q,
    sub_category: rawSub,
    sub_kategori: rawSub
  };
};

function generateGlobalSnapshot(examHistory: any[]) {
  const globalQuestions: any[] = [];
  const globalAnswers: Record<string, any> = {};

  examHistory.forEach((result) => {
    if (!result.review_snapshot) return;
    try {
      const snapshot = typeof result.review_snapshot === 'string'
        ? JSON.parse(result.review_snapshot)
        : result.review_snapshot;

      const questionsArray = Array.isArray(snapshot)
        ? snapshot
        : (snapshot?.questions ?? snapshot?.activeQuestions ?? []);

      const originalAnswers = Array.isArray(snapshot) ? {} : (snapshot?.answers ?? {});

      if (Array.isArray(questionsArray)) {
        questionsArray.forEach((q: any) => {
          const uniqueInstanceId = `${result.id}_${q.id}`;
          const normalizedQ = normalizeQuestionData(q);

          globalQuestions.push({
            ...normalizedQ,
            id: uniqueInstanceId
          });

          const directAns = originalAnswers[q.id];
          const foundAns = directAns
            ? directAns
            : Object.values(originalAnswers).find((a: any) => a?.questionId === q.id ? true : a?.question_id === q.id);
          if (foundAns) globalAnswers[uniqueInstanceId] = foundAns;
        });
      }
    } catch (err) {
      console.error('Gagal merakit akumulasi snapshot global:', err);
    }
  });
  return { questions: globalQuestions, answers: globalAnswers };
}

export default function ParticipantDashboard() {
  const { state, signOut, examHistory, fetchUserExamHistory, dispatch, fetchExamSnapshot } = useApp();
  const profile = state.profile;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [userGroups, setUserGroups] = useState<string[]>(() =>
    normalizeAccessGroups(profile?.access_groups)
  );

  const [showHistory, setShowHistory] = useState(searchParams.get('history') === '1');
  const [resultsLoading, setResultsLoading] = useState(true);

  const [selectedExam, setSelectedExam] = useState<any>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<any>(null);
  const [modalLoading, setModalLoading] = useState(false);

  const [globalSnapshot, setGlobalSnapshot] = useState<any>(null);
  const [loadingGlobal, setLoadingGlobal] = useState(false);

  const profileGroupsKey = normalizeAccessGroups(profile?.access_groups).join(',');

  // Sinkronkan dari state profile saat grup berubah di memori
  useEffect(() => {
    if (!profile?.id) return;
    if (Array.isArray(profile.access_groups) && profile.access_groups.length > 0) {
      setUserGroups(normalizeAccessGroups(profile.access_groups));
    }
  }, [profile?.id, profileGroupsKey]);

  // Tarik access_groups terbaru 1x per sesi/refresh agar perubahan grup oleh Admin langsung terbaca
  useEffect(() => {
    if (!profile?.id) return;

    let isMounted = true;
    (async () => {
      const { data: profData } = await supabase
        .from('profiles')
        .select('access_groups')
        .eq('id', profile.id)
        .maybeSingle();

      if (isMounted && Array.isArray(profData?.access_groups) && profData.access_groups.length > 0) {
        setUserGroups(normalizeAccessGroups(profData.access_groups));
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [profile?.id]);

  // Klasifikasi tampilan adaptif per segmen grup (mendukung UMUM, MITRA, OFFLINE, ONLINE_B1, ONLINE_B2)
  const hasOnlineGroup = userGroups.some((g) => g.startsWith('ONLINE'));
  const hasOfflineGroup = userGroups.some((g) => g.startsWith('OFFLINE'));
  const isMitraOnly = userGroups.length > 0 && userGroups.every((g) => g === 'MITRA');
  const isOfflineOnly = hasOfflineGroup && !hasOnlineGroup;

  // Banner Komunitas WA hanya untuk peserta UMUM (non-kelas berbayar & non-MITRA)
  const showPublicWaBanner =
    Boolean(COMMUNITY_LINKS.waGroupUrl) &&
    isEligibleForPublicCommunity(userGroups, profile?.role);

  // Akun murni MITRA dikunci ke tab 'tryout' agar tidak melihat tab Ruang Kelas / promo internal
  const activeDashboardTab =
    !isMitraOnly && searchParams.get('tab') === 'kelas' ? 'kelas' : 'tryout';

  useEffect(() => {
    if (!profile?.id) return;
    setResultsLoading(true);
    fetchUserExamHistory().finally(() => setResultsLoading(false));
  }, [profile?.id, fetchUserExamHistory]);

  const handleSwitchDashboardTab = (nextTab: 'tryout' | 'kelas') => {
    if (nextTab === 'kelas' && !isMitraOnly) {
      setSearchParams({ tab: 'kelas' }, { replace: true });
    } else {
      const nextParams: Record<string, string> = {};
      if (showHistory) nextParams.history = '1';
      setSearchParams(nextParams, { replace: true });
    }
  };

  const toggleHistory = () => {
    const nextState = !showHistory;
    setShowHistory(nextState);
    if (nextState) {
      setSearchParams({ history: '1' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const totalExams = examHistory.length;

  const mainExams = examHistory.filter((r) => r.package_type !== 'TO_SUBKATEGORI');
  const avgScore = mainExams.length > 0
    ? Math.round(mainExams.reduce((s, r) => s + (r.total_score ?? 0), 0) / mainExams.length)
    : 0;

  const passedCount = mainExams.filter((r) => r.passed).length;

  const handleLoadGlobalDiagnostic = async () => {
    if (!profile?.id) return;
    setLoadingGlobal(true);
    try {
      const { data, error } = await supabase
        .from('exam_results')
        .select('id, review_snapshot, package_type')
        .eq('participant_id', profile.id)
        .neq('package_type', 'TO_SUBKATEGORI')
        .not('review_snapshot', 'is', null)
        .order('completed_at', { ascending: false })
        .limit(10);

      if (error) throw error;

      if (data && data.length > 0) {
        const snap = generateGlobalSnapshot(data);
        setGlobalSnapshot(snap);
      } else {
        setGlobalSnapshot({ questions: [], answers: {} });
      }
    } catch (err) {
      console.error('Gagal memuat data diagnostik global', err);
    } finally {
      setLoadingGlobal(false);
    }
  };

  const handleViewDetails = async (rec: any) => {
    setSelectedExam(rec);
    setModalLoading(true);
    setSelectedSnapshot(null);

    const data = await fetchExamSnapshot(rec.id);

    if (data && data.review_snapshot) {
      try {
        const snapshot = typeof data.review_snapshot === 'string'
          ? JSON.parse(data.review_snapshot)
          : data.review_snapshot;

        const questionsArray = Array.isArray(snapshot)
          ? snapshot
          : (snapshot?.questions ?? snapshot?.activeQuestions ?? []);

        if (Array.isArray(questionsArray)) {
          const safeQuestions = questionsArray.map((q: any) => normalizeQuestionData(q));
          setSelectedSnapshot({
            questions: safeQuestions,
            answers: Array.isArray(snapshot) ? {} : (snapshot?.answers ?? {})
          });
        }
      } catch (e) {
        console.error('Gagal mem-parsing snapshot:', e);
      }
    }
    setModalLoading(false);
  };

  const handleOpenReview = (id: string) => {
    try {
      localStorage.setItem('leskd_saved_review_id', id);
    } catch {
      // Abaikan jika storage dibatasi
    }
    dispatch({ type: 'OPEN_REVIEW', payload: id });
    navigate(`/exam/review?id=${encodeURIComponent(id)}`);
  };

  const historyRecords = examHistory.map((r) => ({
    id: r.id,
    package_type: r.package_type,
    package_name: r.package_name,
    total_score: r.total_score,
    score_tiu: r.score_tiu,
    score_twk: r.score_twk,
    score_tkp: r.score_tkp,
    questions_correct: r.questions_correct,
    questions_total: r.questions_total,
    passed: r.passed,
    duration_seconds: r.duration_seconds,
    completed_at: r.completed_at,
  }));

  const isSelectedDrilling = String(selectedExam?.package_type ?? '').toUpperCase() === 'TO_SUBKATEGORI';

  const heroDescription = isMitraOnly
    ? 'Pantau progres latihan Anda secara real-time. Akses simulasi CAT, peta diagnostik sub-materi, dan pembahasan lengkap langsung dari satu dashboard.'
    : isOfflineOnly
      ? 'Pantau progres belajar Anda secara real-time. Akses simulasi CAT, modul materi PDF, dan latihan drilling langsung dari satu dashboard.'
      : 'Pantau progres belajar Anda secara real-time. Akses simulasi CAT maupun materi, rekaman, & drilling kelas langsung dari satu dashboard.';

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-800 antialiased">
      <nav className="bg-slate-900 border-b border-slate-800 py-3.5 px-6 md:px-10 flex items-center justify-between sticky top-0 z-50 shadow-xl shadow-slate-900/20">
        <div
          className="text-xl sm:text-2xl font-black text-white tracking-tight cursor-pointer hover:text-blue-100 transition-colors"
          onClick={() => navigate('/dashboard')}
        >
          LESKD.ID
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            className="flex items-center gap-2 bg-slate-800/60 hover:bg-slate-800 text-slate-200 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors border border-slate-700/60"
          >
            <User className="w-4 h-4 text-blue-300" />
            <span className="hidden sm:inline uppercase tracking-wide">{profile?.full_name ? profile.full_name : 'PESERTA'}</span>
          </button>
          <button
            type="button"
            onClick={signOut}
            title="Keluar dari Akun"
            className="p-2 bg-slate-800/60 hover:bg-rose-500/20 hover:text-rose-400 text-slate-400 rounded-xl transition-colors border border-slate-700/60"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-16">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">

          {/* HERO & STATS SECTION (Executive Navy-Slate — Selaras dengan Papan Peringkat) */}
          <section className="bg-gradient-to-r from-slate-900 via-[#1e3a8a] to-slate-900 rounded-3xl p-6 sm:p-8 md:p-10 text-white shadow-xl shadow-slate-900/15 relative overflow-hidden border border-slate-800/80">
            <div className="absolute top-0 right-0 w-80 h-80 bg-blue-400/10 rounded-full blur-3xl -mr-24 -mt-24 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-64 h-64 bg-amber-400/5 rounded-full blur-3xl -ml-20 -mb-20 pointer-events-none" />

            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-8 relative z-10">
              <div className="max-w-xl">
                <span className="inline-flex items-center gap-2 bg-white/10 px-3 py-1 rounded-full text-[10px] font-extrabold tracking-widest uppercase mb-4 border border-white/15 text-slate-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Dashboard Peserta
                </span>
                <h1 className="text-2xl sm:text-4xl md:text-[2.65rem] font-black mb-3.5 leading-[1.15] tracking-tight text-white">
                  Selamat Datang,
                  <br className="hidden sm:block" />{' '}
                  <span className="text-blue-200">{profile?.full_name}</span>
                </h1>
                <p className="text-slate-300 text-sm md:text-base leading-relaxed max-w-lg">
                  {heroDescription}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 w-full lg:w-auto">
                <div className="bg-white/[0.07] border border-white/15 backdrop-blur-md p-3.5 sm:p-5 rounded-2xl lg:min-w-[124px] flex flex-col items-center justify-center hover:bg-white/[0.12] transition-colors">
                  <Target className="w-5 h-5 sm:w-6 sm:h-6 text-blue-200 mb-2 sm:mb-2.5 opacity-95" />
                  <span className="text-2xl sm:text-3xl font-black text-white tabular-nums leading-none mb-1.5">
                    {resultsLoading ? '..' : totalExams}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-bold text-slate-300 uppercase tracking-widest text-center">
                    Selesai
                  </span>
                </div>

                <div className="bg-white/[0.07] border border-white/15 backdrop-blur-md p-3.5 sm:p-5 rounded-2xl lg:min-w-[124px] flex flex-col items-center justify-center hover:bg-white/[0.12] transition-colors">
                  <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6 text-amber-300 mb-2 sm:mb-2.5 opacity-95" />
                  <span className="text-2xl sm:text-3xl font-black text-white tabular-nums leading-none mb-1.5">
                    {resultsLoading ? '..' : avgScore}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-bold text-slate-300 uppercase tracking-widest text-center">
                    Rerata
                  </span>
                </div>

                <div className="bg-emerald-500/15 border border-emerald-400/25 backdrop-blur-md p-3.5 sm:p-5 rounded-2xl lg:min-w-[124px] flex flex-col items-center justify-center hover:bg-emerald-500/20 transition-colors">
                  <Award className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-300 mb-2 sm:mb-2.5 opacity-95" />
                  <span className="text-2xl sm:text-3xl font-black text-emerald-200 tabular-nums leading-none mb-1.5">
                    {resultsLoading ? '..' : passedCount}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-bold text-emerald-200/90 uppercase tracking-widest text-center">
                    Lulus PG
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* NAVIGASI TAB UTAMA (Disembunyikan untuk akun murni MITRA) */}
          {!isMitraOnly && (
            <div className="bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-sm grid grid-cols-2 sm:inline-grid sm:w-auto gap-1.5">
              <button
                type="button"
                onClick={() => handleSwitchDashboardTab('tryout')}
                className={`flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeDashboardTab === 'tryout'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>Simulasi &amp; Tryout</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchDashboardTab('kelas')}
                className={`flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  activeDashboardTab === 'kelas'
                    ? 'bg-[#1e3a8a] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {isOfflineOnly ? <BookOpen className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                <span>{isOfflineOnly ? 'Modul Materi' : 'Ruang Kelas'}</span>
              </button>
            </div>
          )}

          {activeDashboardTab === 'kelas' && !isMitraOnly ? (
            <section className="pt-1">
              <ClassroomSection userGroups={userGroups} isOfflineOnly={isOfflineOnly} />
            </section>
          ) : (
            <div className="space-y-10">
              {/* DIAGNOSTIC REPORT (ON-DEMAND) */}
              {!resultsLoading && totalExams > 0 && (
                <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div className="mb-6 px-2">
                    <span className="text-[10px] font-black text-[#1e3a8a] uppercase tracking-widest block mb-1.5 opacity-80">Smart Diagnostic</span>
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Peta Kekuatan Akumulatif</h2>
                  </div>

                  <div className="bg-white border border-slate-200/60 rounded-3xl p-8 md:p-12 shadow-sm relative overflow-hidden">
                    {!globalSnapshot ? (
                      <div className="text-center relative z-10 max-w-lg mx-auto">
                        <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-blue-100">
                          <PieChart className="w-8 h-8 text-blue-600 opacity-90" />
                        </div>

                        <h3 className="text-xl font-bold text-slate-800 mb-3">Analisis Progres Tryout</h3>
                        <p className="text-sm text-slate-500 mb-8 leading-relaxed">
                          Klik tombol di bawah untuk menganalisis dan memuat grafik diagram kompetensi gabungan dari riwayat tryout utama Anda.
                        </p>

                        <button
                          onClick={handleLoadGlobalDiagnostic}
                          disabled={loadingGlobal}
                          className="w-full sm:w-auto bg-[#1e3a8a] hover:bg-[#152961] text-white px-10 py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 mx-auto transition-all disabled:opacity-70 shadow-xl shadow-blue-900/20 active:scale-95"
                        >
                          {loadingGlobal ? <Loader2 className="w-4 h-4 animate-spin" /> : <Activity className="w-4 h-4" />}
                          {loadingGlobal ? 'Menganalisis Data...' : 'Muat Peta Kekuatan'}
                        </button>
                      </div>
                    ) : globalSnapshot.questions.length === 0 ? (
                      <div className="text-center relative z-10 py-8 max-w-md mx-auto">
                        <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                        <h3 className="font-bold text-slate-700 mb-1">Belum Ada Riwayat Tryout Utama</h3>
                        <p className="text-sm text-slate-500 leading-relaxed">
                          Peta Kekuatan Akumulatif hanya menganalisis paket Tryout Utama (tidak termasuk latihan per sub-kategori). Silakan selesaikan paket tryout utama terlebih dahulu.
                        </p>
                      </div>
                    ) : (
                      <div className="animate-in fade-in zoom-in-95 duration-500 relative z-10">
                        <DiagnosticReport questions={globalSnapshot.questions} answers={globalSnapshot.answers} />
                      </div>
                    )}

                    {!globalSnapshot && (
                      <div className="absolute top-0 right-0 p-12 opacity-5 pointer-events-none">
                        <Brain className="w-64 h-64 text-blue-900" />
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* EXAM CARDS */}
              <section className="space-y-6 pt-2">
                <div className="px-2">
                  <h2 className="text-2xl font-black text-slate-900 tracking-tight">Paket Simulasi Tersedia</h2>
                </div>
                <ExamCards />
              </section>

              {/* SLIM BANNER KOMUNITAS WA (KHUSUS PESERTA GRUP UMUM) */}
              {showPublicWaBanner && (
                <section>
                  <div className="bg-gradient-to-r from-emerald-50 via-white to-teal-50/70 border border-emerald-200/80 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-start sm:items-center gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm shadow-emerald-600/20">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                            Grup WA: {COMMUNITY_LINKS.waGroupName}
                          </h3>
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            Gratis
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                          Dapatkan informasi jadwal Tryout Akbar gratis, token latihan terbaru, &amp; update seleksi CPNS/Kedinasan langsung dari tim LESKD.ID.
                        </p>
                      </div>
                    </div>

                    <a
                      href={COMMUNITY_LINKS.waGroupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full sm:w-auto flex-shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition-colors shadow-sm"
                    >
                      <span>Gabung Grup WA</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </section>
              )}

              {/* HISTORY SECTION */}
              <section className="space-y-4 pt-4">
                <button
                  onClick={toggleHistory}
                  className="w-full bg-white hover:bg-blue-50/50 border border-slate-200 rounded-2xl p-5 flex items-center justify-between transition-all shadow-sm group"
                >
                  <div className="flex items-center gap-4">
                    <div className="bg-blue-100 p-2.5 rounded-xl group-hover:bg-blue-200 transition-colors">
                      <History className="w-5 h-5 text-[#1e3a8a]" />
                    </div>
                    <span className="font-bold text-sm text-slate-800 uppercase tracking-widest">Riwayat Pengerjaan</span>
                  </div>
                  {showHistory ? <ChevronUp className="w-5 h-5 text-slate-400 group-hover:text-blue-500" /> : <ChevronDown className="w-5 h-5 text-slate-400 group-hover:text-blue-500" />}
                </button>

                <AnimatePresence>
                  {showHistory && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <div className="pt-2 pb-6">
                        <ExamHistory
                          records={historyRecords}
                          onViewReview={handleOpenReview}
                          onViewDetails={handleViewDetails}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>

              {/* LEADERBOARD */}
              <section className="border-t border-slate-200 pt-12 pb-6">
                <Leaderboard />
              </section>
            </div>
          )}

        </motion.div>
      </main>

      {/* MODAL DETAIL */}
      <AnimatePresence>
        {selectedExam && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelectedExam(null)} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm" />
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} className="bg-white rounded-3xl p-8 w-full max-w-xl shadow-2xl relative z-10 border border-slate-100 max-h-[85vh] overflow-y-auto">
              <div className="mb-8 flex justify-between items-start">
                <div>
                  <h3 className="text-xl font-black text-slate-900 leading-tight mb-2">{selectedExam.package_name}</h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                    <Calendar className="w-3 h-3" />
                    Selesai: {new Date(selectedExam.completed_at).toLocaleDateString('id-ID')}
                  </p>
                </div>
                {isSelectedDrilling ? (
                  <span className="text-[10px] font-black px-3 py-1.5 rounded-lg uppercase tracking-widest bg-purple-100 text-purple-700 border border-purple-200">
                    Selesai Drilling
                  </span>
                ) : (
                  <span className={`text-[10px] font-black px-3 py-1.5 rounded-lg uppercase tracking-widest ${selectedExam.passed ? 'bg-emerald-100 text-emerald-700 border border-emerald-200' : 'bg-rose-100 text-rose-700 border border-rose-200'}`}>
                    {selectedExam.passed ? 'Lulus' : 'Belum Lulus'}
                  </span>
                )}
              </div>

              <div className="bg-slate-50 rounded-2xl p-6 text-center mb-8 border border-slate-100 shadow-inner">
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mb-2">Skor Akhir</p>
                <p className="text-5xl font-black text-[#1e3a8a] tracking-tighter tabular-nums">{selectedExam.total_score}</p>
              </div>

              {modalLoading ? (
                <div className="flex flex-col items-center justify-center py-12 gap-4 border-t border-slate-100 pt-10">
                  <Loader2 className="w-10 h-10 text-[#1e3a8a] animate-spin" />
                  <p className="text-sm font-semibold text-slate-500">Menganalisis hasil tryout...</p>
                </div>
              ) : selectedSnapshot ? (
                <div className="mb-8 border-t border-slate-100 pt-8">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6 text-center">Diagnosis Sesi Ini</p>
                  <DiagnosticReport questions={selectedSnapshot.questions} answers={selectedSnapshot.answers} />
                </div>
              ) : (
                <div className="mb-8 py-10 text-center text-slate-400 border-t border-slate-100 bg-slate-50 rounded-2xl">
                  <AlertCircle className="w-8 h-8 mx-auto mb-3 opacity-50" />
                  <p className="text-sm font-medium">Detail analisis tidak tersedia untuk sesi ini.</p>
                </div>
              )}

              <button
                onClick={() => setSelectedExam(null)}
                className="w-full bg-slate-900 hover:bg-black text-white font-black py-4 rounded-xl transition-all text-xs uppercase tracking-widest shadow-lg shadow-slate-900/20 active:scale-[0.98]"
              >
                Tutup Detail
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
