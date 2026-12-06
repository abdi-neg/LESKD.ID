import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { motion } from 'framer-motion';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import {
  LogOut, LayoutDashboard, BookOpen, Activity, History,
  Package, Users, Shield, UserCheck, BarChart3, Video, RefreshCw
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';

// Lazy-load 10 sub-modul tab agar muatan awal Dashboard Ringkasan jauh lebih ringan
const QuestionManager = lazy(() => import('./QuestionManager'));
const LiveScoreMonitor = lazy(() => import('./LiveScoreMonitor'));
const ExamHistoryMonitor = lazy(() => import('./ExamHistoryMonitor'));
const PackageManager = lazy(() => import('./PackageManager'));
const ManageAdmins = lazy(() => import('./ManageAdmins'));
const ManageParticipants = lazy(() => import('./ManageParticipants'));
const ExamReview = lazy(() => import('../exam/ExamReview'));
const ParticipantDiagnostic = lazy(() => import('./ParticipantDiagnostic'));
const ClassReviewMode = lazy(() => import('./ClassReviewMode'));
const ClassroomManager = lazy(() => import('./ClassroomManager'));

type TabPath = string;

interface DashboardStats {
  totalQuestions: number;
  totalParticipants: number;
  totalResults: number;
  pendingAdmins: number;
  pendingParticipants: number;
}

const INITIAL_STATS: DashboardStats = {
  totalQuestions: 0,
  totalParticipants: 0,
  totalResults: 0,
  pendingAdmins: 0,
  pendingParticipants: 0,
};

function TabLoadingFallback() {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-10 flex items-center justify-center gap-3 text-gray-500">
      <div className="w-5 h-5 border-2 border-[#1e3a8a] border-t-transparent rounded-full animate-spin" />
      <span className="text-sm font-medium">Memuat modul...</span>
    </div>
  );
}

export default function AdminDashboard() {
  const { state, dispatch, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const profile = state.profile;
  const isSuperAdmin = profile?.role === 'super_admin';
  const isProjectorMode = new URLSearchParams(location.search).get('mode') === 'projector';

  // Simpan stats di induk AdminDashboard agar tidak reset jadi "..." setiap pindah tab
  const [stats, setStats] = useState<DashboardStats>(INITIAL_STATS);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsRefreshing, setStatsRefreshing] = useState(false);
  const hasLoadedStatsRef = useRef(false);

  const loadStats = useCallback(async (isManualRefresh = false) => {
    if (!profile?.id) return;

    if (isManualRefresh) {
      setStatsRefreshing(true);
    } else if (!hasLoadedStatsRef.current) {
      setStatsLoading(true);
    }

    try {
      // Jalur utama: 1 panggilan RPC super cepat (tanpa scan RLS per baris)
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_admin_dashboard_stats');

      if (!rpcError && rpcData) {
        const parsed = rpcData as Partial<DashboardStats>;
        setStats({
          totalQuestions: Number(parsed.totalQuestions ?? 0),
          totalParticipants: Number(parsed.totalParticipants ?? 0),
          totalResults: Number(parsed.totalResults ?? 0),
          pendingAdmins: Number(parsed.pendingAdmins ?? 0),
          pendingParticipants: Number(parsed.pendingParticipants ?? 0),
        });
        hasLoadedStatsRef.current = true;
        return;
      }

      if (rpcError) {
        console.warn('RPC get_admin_dashboard_stats belum tersedia/gagal, memakai fallback kueri langsung:', rpcError.message);
      }

      // Fallback otomatis jika fungsi SQL belum dijalankan
      const [q, p, r, pa, pp] = await Promise.all([
        supabase.from('questions').select('id', { count: 'exact', head: true }),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'participant').eq('is_approved', true),
        supabase.from('exam_results').select('id', { count: 'exact', head: true }).eq('is_deleted', false),
        isSuperAdmin
          ? supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('is_approved', false)
          : Promise.resolve({ count: 0, error: null }),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'participant').eq('is_approved', false),
      ]);

      setStats({
        totalQuestions: q.count ?? 0,
        totalParticipants: p.count ?? 0,
        totalResults: r.count ?? 0,
        pendingAdmins: pa.count ?? 0,
        pendingParticipants: pp.count ?? 0,
      });
      hasLoadedStatsRef.current = true;
    } catch (err) {
      console.error('Gagal memperbarui ringkasan:', err);
    } finally {
      setStatsLoading(false);
      setStatsRefreshing(false);
    }
  }, [profile?.id, isSuperAdmin]);

  // Lewati pemuatan RPC statistik saat jendela dibuka dalam Mode Proyektor (?mode=projector)
  useEffect(() => {
    if (profile?.id && !isProjectorMode && !hasLoadedStatsRef.current) {
      loadStats(false);
    }
  }, [profile?.id, isProjectorMode, loadStats]);

  const rawSubPath = location.pathname.split('/admin/')[1];
  const currentSubPath = rawSubPath ? rawSubPath : 'overview';

  const allTabs: { id: TabPath; label: string; icon: React.ElementType; superAdminOnly?: boolean }[] = [
    { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
    { id: 'classroom', label: 'Ruang Kelas', icon: Video },
    { id: 'packages', label: 'Paket Ujian', icon: Package },
    { id: 'questions', label: 'Kelola Soal', icon: BookOpen },
    { id: 'participants', label: 'Peserta', icon: Users },
    { id: 'diagnostic', label: 'Diagram Kompetensi', icon: BarChart3 },
    { id: 'results', label: 'Hasil Ujian', icon: History },
    { id: 'live', label: 'Monitor Live', icon: Activity },
    { id: 'admins', label: 'Kelola Admin', icon: Shield, superAdminOnly: true },
  ];

  const tabs = allTabs.filter((t) => (t.superAdminOnly ? isSuperAdmin : true));

  const isTabActive = (tabId: string): boolean => {
    if (currentSubPath === tabId) return true;
    if (tabId === 'results' && currentSubPath.startsWith('results')) return true;
    if (tabId === 'diagnostic' && currentSubPath.startsWith('diagnostic')) return true;
    if (tabId === 'packages' && currentSubPath.startsWith('pembahasan-kelas')) return true;
    if (tabId === 'classroom' && currentSubPath.startsWith('classroom')) return true;
    return false;
  };

  const handleTabChange = (targetPath: TabPath) => {
    if (state.currentView === 'exam-review') {
      try {
        localStorage.removeItem('leskd_saved_review_id');
      } catch {
        // Abaikan
      }
      dispatch({ type: 'SET_VIEW', payload: 'admin-dashboard' });
    }

    if (targetPath === 'overview') {
      navigate('/admin');
    } else {
      navigate(`/admin/${targetPath}`);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {!isProjectorMode && (
        <header className="bg-[#1e3a8a] text-white shadow-lg sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span
                className="text-white font-extrabold text-lg cursor-pointer"
                onClick={() => handleTabChange('overview')}
              >
                LESKD.ID
              </span>
              <span className="hidden sm:inline text-xs font-semibold px-2.5 py-1 rounded-full bg-white/20 text-white">
                {isSuperAdmin ? 'Super Admin' : 'Admin'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden sm:block text-blue-200 text-sm truncate max-w-[160px]">{profile?.full_name}</span>
              <button
                onClick={signOut}
                className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white text-sm font-medium px-3 py-2 rounded-xl transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 border-t border-white/10 overflow-x-auto">
            <div className="flex gap-1 -mb-px">
              {tabs.map((tab) => {
                const isActive = isTabActive(tab.id);

                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    className={`flex items-center gap-2 px-3 sm:px-4 py-3 text-sm font-medium transition-colors border-b-2 whitespace-nowrap
                      ${isActive
                        ? 'text-white border-[#10b981]'
                        : 'text-blue-300 border-transparent hover:text-white'
                      }`}
                  >
                    <tab.icon className="w-4 h-4" />
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>
      )}

      <main
        className={`flex-1 mx-auto w-full ${
          isProjectorMode ? 'max-w-[1600px] px-4 sm:px-8 py-5' : 'max-w-7xl px-4 sm:px-6 py-8'
        }`}
      >
        <motion.div
          key={currentSubPath}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <Suspense fallback={<TabLoadingFallback />}>
            <Routes>
              <Route
                path="/"
                element={
                  <AdminOverview
                    onNavigate={handleTabChange}
                    isSuperAdmin={isSuperAdmin}
                    stats={stats}
                    loading={statsLoading}
                    refreshing={statsRefreshing}
                    onRefresh={() => loadStats(true)}
                  />
                }
              />
              <Route path="classroom" element={<ClassroomManager />} />
              <Route path="packages" element={<PackageManager />} />
              <Route path="pembahasan-kelas/:packageId" element={<ClassReviewMode />} />
              <Route path="questions" element={<QuestionManager />} />
              <Route path="participants" element={<ManageParticipants />} />
              <Route path="diagnostic" element={<ParticipantDiagnostic />} />
              <Route path="results" element={<ExamHistoryMonitor />} />
              <Route path="results/review" element={<ExamReview />} />
              <Route path="live" element={<LiveScoreMonitor />} />
              <Route
                path="admins"
                element={isSuperAdmin ? <ManageAdmins /> : <Navigate to="/admin" replace />}
              />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </Suspense>
        </motion.div>
      </main>
    </div>
  );
}

function AdminOverview({
  onNavigate,
  isSuperAdmin,
  stats,
  loading,
  refreshing,
  onRefresh,
}: {
  onNavigate: (tab: TabPath) => void;
  isSuperAdmin: boolean;
  stats: DashboardStats;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const statCards = [
    { label: 'Total Soal', value: loading ? '...' : stats.totalQuestions.toString(), tab: 'questions' as TabPath },
    { label: 'Peserta Aktif', value: loading ? '...' : stats.totalParticipants.toString(), tab: 'participants' as TabPath },
    { label: 'Total Hasil Ujian', value: loading ? '...' : stats.totalResults.toString(), tab: 'results' as TabPath },
    { label: 'Peserta Pending', value: loading ? '...' : stats.pendingParticipants.toString(), tab: 'participants' as TabPath },
  ];

  const hasPendingApproval = stats.pendingParticipants > 0 ? true : (isSuperAdmin && stats.pendingAdmins > 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Ringkasan Sistem</h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1e3a8a] hover:text-blue-700 bg-white border border-gray-200 hover:border-blue-200 px-3 py-1.5 rounded-xl shadow-sm transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Memperbarui...' : 'Perbarui Data'}
        </button>
      </div>

      {hasPendingApproval && (
        <div className="space-y-2">
          {isSuperAdmin && stats.pendingAdmins > 0 && (
            <motion.button
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => onNavigate('admins')}
              className="w-full flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-left hover:bg-amber-100 transition-colors"
            >
              <Shield className="w-5 h-5 text-amber-600 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-amber-800">{stats.pendingAdmins} Admin menunggu persetujuan</p>
                <p className="text-xs text-amber-600">Klik untuk tinjau dan setujui akun Admin baru</p>
              </div>
              <UserCheck className="w-4 h-4 text-amber-600" />
            </motion.button>
          )}
          {stats.pendingParticipants > 0 && (
            <motion.button
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 }}
              onClick={() => onNavigate('participants')}
              className="w-full flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 text-left hover:bg-blue-100 transition-colors"
            >
              <Users className="w-5 h-5 text-blue-600 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-blue-800">{stats.pendingParticipants} Peserta menunggu persetujuan</p>
                <p className="text-xs text-blue-600">Klik untuk tinjau dan aktifkan akun Peserta baru</p>
              </div>
              <UserCheck className="w-4 h-4 text-blue-600" />
            </motion.button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat, i) => (
          <motion.button
            key={i}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08 }}
            onClick={() => onNavigate(stat.tab)}
            className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 text-left hover:shadow-md transition-shadow"
          >
            <p className="text-gray-500 text-sm mb-1">{stat.label}</p>
            <p className="text-3xl font-bold text-gray-800">{stat.value}</p>
          </motion.button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.button
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          onClick={() => onNavigate('classroom')}
          className="bg-gradient-to-br from-indigo-600 to-indigo-800 rounded-3xl p-6 text-white hover:shadow-lg transition-shadow text-left"
        >
          <Video className="w-8 h-8 mb-3 opacity-85" />
          <h3 className="text-xl font-bold mb-1">Ruang Kelas</h3>
          <p className="text-indigo-100 text-sm">Atur Link Zoom, PDF materi, &amp; rekaman kelas</p>
        </motion.button>

        <motion.button
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          onClick={() => onNavigate('packages')}
          className="bg-gradient-to-br from-[#1e3a8a] to-blue-700 rounded-3xl p-6 text-white hover:shadow-lg transition-shadow text-left"
        >
          <Package className="w-8 h-8 mb-3 opacity-80" />
          <h3 className="text-xl font-bold mb-1">Paket Ujian</h3>
          <p className="text-blue-200 text-sm">Buat dan kelola paket tryout beserta token akses</p>
        </motion.button>

        <motion.button
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          onClick={() => onNavigate('questions')}
          className="bg-gradient-to-br from-[#10b981] to-emerald-600 rounded-3xl p-6 text-white hover:shadow-lg transition-shadow text-left"
        >
          <BookOpen className="w-8 h-8 mb-3 opacity-80" />
          <h3 className="text-xl font-bold mb-1">Kelola Soal</h3>
          <p className="text-emerald-100 text-sm">Tambah, edit, dan atur soal ujian per kategori</p>
        </motion.button>

        <motion.button
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          onClick={() => onNavigate('live')}
          className="bg-gradient-to-br from-rose-500 to-rose-600 rounded-3xl p-6 text-white hover:shadow-lg transition-shadow text-left"
        >
          <Activity className="w-8 h-8 mb-3 opacity-80" />
          <h3 className="text-xl font-bold mb-1">Monitor Live</h3>
          <p className="text-rose-100 text-sm">Pantau peserta yang sedang mengerjakan ujian</p>
        </motion.button>
      </div>
    </div>
  );
}
