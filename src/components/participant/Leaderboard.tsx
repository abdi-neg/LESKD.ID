import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Trophy,
  Medal,
  Award,
  RefreshCw,
  Target,
  GraduationCap,
  ShieldCheck,
  Lock,
  CheckCircle2,
  Clock,
  EyeOff
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../context/AppContext';

interface RpcLeaderboardRow {
  rank: number;
  participant_id: string;
  participant_name: string;
  score_tiu: number;
  score_twk: number;
  score_tkp: number;
  total_score: number;
  passed: boolean;
  duration_seconds: number;
  completed_at: string;
}

interface PackageOption {
  id: string;
  name: string;
  package_type: string;
  allow_review?: boolean;
}

// Kolom aman untuk peserta (tanpa kolom token, menyertakan saklar kunci allow_review)
const SAFE_LEADERBOARD_PKG_COLUMNS = 'id, name, package_type, allow_review, created_at';

function normalizeGroups(groups?: string[] | null): string[] {
  if (!Array.isArray(groups) || groups.length === 0) return ['UMUM'];
  const cleaned = Array.from(
    new Set(groups.map((g) => String(g).trim().toUpperCase()).filter(Boolean))
  );
  return cleaned.length > 0 ? cleaned : ['UMUM'];
}

export default function Leaderboard() {
  const { state } = useApp();
  const [mode, setMode] = useState<'FULL' | 'TO_SUBKATEGORI'>('FULL');
  const [packageOptions, setPackageOptions] = useState<PackageOption[]>([]);
  const [selectedPkgId, setSelectedPkgId] = useState<string>('');
  const [rows, setRows] = useState<RpcLeaderboardRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isLockedForParticipant, setIsLockedForParticipant] = useState<boolean>(false);

  const requestIdRef = useRef<number>(0);

  const currentUserId = state.profile?.id ?? '';
  const userRole = String(state.profile?.role ?? 'participant').toLowerCase();
  const isAdmin = userRole === 'admin' || userRole === 'super_admin';

  // Tarik baris peringkat dari RPC hanya jika paket memang diizinkan tampil (atau user adalah Admin)
  async function fetchRowsForPackage(pkg: PackageOption, reqId: number) {
    const pkgLocked = pkg.allow_review === false;

    if (!isAdmin && pkgLocked) {
      if (reqId !== requestIdRef.current) return;
      setIsLockedForParticipant(true);
      setRows([]);
      setLoading(false);
      return;
    }

    setIsLockedForParticipant(false);

    const { data: lbData, error: lbError } = await supabase.rpc('get_package_leaderboard', {
      p_package_id: pkg.id,
      p_limit: 50,
    });

    if (reqId !== requestIdRef.current) return;

    if (lbError) {
      console.error('Gagal memuat peringkat RPC:', lbError);
      setRows([]);
    } else {
      const normalizedRows = ((lbData ?? []) as any[]).map((item, idx) => ({
        rank: Number(item.rank ?? idx + 1),
        participant_id: String(item.participant_id),
        participant_name: String(item.participant_name ?? 'Peserta'),
        score_tiu: Number(item.score_tiu ?? 0),
        score_twk: Number(item.score_twk ?? 0),
        score_tkp: Number(item.score_tkp ?? 0),
        total_score: Number(item.total_score ?? 0),
        passed: Boolean(item.passed),
        duration_seconds: Number(item.duration_seconds ?? 0),
        completed_at: String(item.completed_at ?? ''),
      }));
      setRows(normalizedRows);
    }

    setLoading(false);
  }

  // Muat daftar paket (sekaligus status allow_review terbaru) + peringkat paket terpilih dalam 1 alur tanpa double-fetch
  async function loadAll(activeMode = mode, preferredPkgId = selectedPkgId) {
    const reqId = ++requestIdRef.current;
    setLoading(true);

    try {
      const pkgTypes =
        activeMode === 'FULL'
          ? ['FULL', 'Full', 'full']
          : ['TO_SUBKATEGORI', 'to_subkategori'];

      let pkgQuery = supabase
        .from('exam_packages')
        .select(SAFE_LEADERBOARD_PKG_COLUMNS)
        .in('package_type', pkgTypes)
        .order('created_at', { ascending: false });

      if (!isAdmin) {
        let resolvedGroups = normalizeGroups(state.profile?.access_groups);

        if (currentUserId) {
          const { data: profData } = await supabase
            .from('profiles')
            .select('access_groups')
            .eq('id', currentUserId)
            .maybeSingle();

          if (Array.isArray(profData?.access_groups) && profData.access_groups.length > 0) {
            resolvedGroups = normalizeGroups(profData.access_groups);
          }
        }

        const allowedTargets = Array.from(new Set([...resolvedGroups, 'SEMUA']));
        pkgQuery = pkgQuery.overlaps('target_groups', allowedTargets);
      }

      const { data: pkgData, error: pkgError } = await pkgQuery;
      if (reqId !== requestIdRef.current) return;

      if (pkgError) {
        console.error('Gagal memuat daftar paket leaderboard:', pkgError);
        setPackageOptions([]);
        setSelectedPkgId('');
        setRows([]);
        setIsLockedForParticipant(false);
        setLoading(false);
        return;
      }

      const availablePkgs = (pkgData ?? []) as PackageOption[];
      setPackageOptions(availablePkgs);

      if (availablePkgs.length === 0) {
        setSelectedPkgId('');
        setRows([]);
        setIsLockedForParticipant(false);
        setLoading(false);
        return;
      }

      const chosenPkg =
        availablePkgs.find((p) => p.id === preferredPkgId) ?? availablePkgs[0];

      setSelectedPkgId(chosenPkg.id);
      await fetchRowsForPackage(chosenPkg, reqId);
    } catch (err) {
      console.error('Error tak terduga saat memuat leaderboard:', err);
      if (reqId === requestIdRef.current) {
        setRows([]);
        setIsLockedForParticipant(false);
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    loadAll(mode, '');
  }, [mode, currentUserId, isAdmin]);

  const handleSelectPackage = async (nextPkgId: string) => {
    setSelectedPkgId(nextPkgId);
    const chosenPkg = packageOptions.find((p) => p.id === nextPkgId);
    if (!chosenPkg) return;

    const reqId = ++requestIdRef.current;
    setLoading(true);
    await fetchRowsForPackage(chosenPkg, reqId);
  };

  const handleModeSwitch = (nextMode: 'FULL' | 'TO_SUBKATEGORI') => {
    if (nextMode === mode) return;
    setMode(nextMode);
  };

  const isDrilling = mode === 'TO_SUBKATEGORI';
  const activePkg = packageOptions.find((p) => p.id === selectedPkgId);
  const isAdminPreviewingLocked = isAdmin && activePkg?.allow_review === false;

  const topTwenty = rows.slice(0, 20);
  const myEntry = currentUserId ? rows.find((r) => r.participant_id === currentUserId) : undefined;
  const isMyEntryOutsideTopTwenty = Boolean(myEntry && myEntry.rank > 20);

  // Urutan podium klasik: Kiri (#2), Tengah (#1), Kanan (#3)
  const podiumOrder = topTwenty.length >= 3 ? [topTwenty[1], topTwenty[0], topTwenty[2]] : [];
  const podiumMeta = [
    {
      rank: 2,
      label: 'Peringkat 2',
      Icon: Medal,
      topBar: 'bg-slate-400',
      cardClass: 'bg-white border-slate-200',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      avatarClass: 'bg-slate-700 text-white',
      offsetClass: 'sm:mt-4',
    },
    {
      rank: 1,
      label: 'Peringkat 1',
      Icon: Trophy,
      topBar: 'bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500',
      cardClass: 'bg-gradient-to-b from-slate-50/90 to-white border-amber-300/90 shadow-md shadow-amber-900/5',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      avatarClass: 'bg-[#1e3a8a] text-white ring-2 ring-amber-300/80',
      offsetClass: 'sm:mt-0',
    },
    {
      rank: 3,
      label: 'Peringkat 3',
      Icon: Award,
      topBar: 'bg-amber-700/75',
      cardClass: 'bg-white border-slate-200',
      badgeClass: 'bg-orange-50/80 text-amber-900 border-orange-200/80',
      avatarClass: 'bg-slate-600 text-white',
      offsetClass: 'sm:mt-4',
    },
  ];

  return (
    <div className="bg-white rounded-3xl shadow-sm border border-slate-200/90 overflow-hidden">
      {/* Executive Header */}
      <div className="bg-gradient-to-r from-slate-900 via-[#1e3a8a] to-slate-900 px-5 sm:px-6 py-5 text-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center flex-shrink-0">
              {isDrilling ? (
                <Target className="w-5 h-5 text-blue-200" />
              ) : (
                <Trophy className="w-5 h-5 text-amber-300" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                  Papan Peringkat Resmi
                </h2>
                {isLockedForParticipant ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/30">
                    <Clock className="w-3 h-3" /> Rekapitulasi
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 border border-emerald-400/25">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Terverifikasi
                  </span>
                )}
              </div>
              <p className="text-slate-300 text-xs flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                <span>
                  {isDrilling
                    ? 'Skor percobaan pertama per paket drilling materi'
                    : 'Skor percobaan pertama • Urutan seri standar BKN (Total → TKP → TIU → TWK)'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5">
            {/* Toggle Tab: Full SKD vs Sub-Kategori */}
            <div className="flex bg-white/10 p-1 rounded-xl border border-white/15">
              <button
                type="button"
                onClick={() => handleModeSwitch('FULL')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  !isDrilling
                    ? 'bg-white text-[#1e3a8a] shadow-sm'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Full SKD</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('TO_SUBKATEGORI')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isDrilling
                    ? 'bg-white text-[#1e3a8a] shadow-sm'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Sub-Kategori</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => loadAll(mode, selectedPkgId)}
              disabled={loading}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-slate-200 hover:text-white transition-colors disabled:opacity-50"
              title="Muat Ulang Peringkat"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Pemilih Paket */}
      {packageOptions.length > 0 && (
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {isDrilling ? 'Pilih Paket Drilling:' : 'Pilih Paket Simulasi:'}
          </span>
          <select
            value={selectedPkgId}
            onChange={(e) => handleSelectPackage(e.target.value)}
            className="bg-white border border-slate-300/90 text-slate-800 text-xs font-semibold rounded-xl px-3.5 py-2 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a] sm:max-w-sm w-full shadow-sm"
          >
            {packageOptions.map((pkg) => (
              <option key={pkg.id} value={pkg.id}>
                {pkg.name}
                {pkg.allow_review === false ? ' (Dalam Rekapitulasi)' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Peringatan Khusus Admin saat Melihat Paket yang Masih Terkunci bagi Peserta */}
      {isAdminPreviewingLocked && !loading && (
        <div className="px-5 sm:px-6 py-2.5 bg-amber-50 border-b border-amber-200/80 flex items-center gap-2 text-xs font-medium text-amber-900">
          <EyeOff className="w-4 h-4 text-amber-700 flex-shrink-0" />
          <span>
            <strong>Pratinjau Admin:</strong> Papan peringkat paket ini masih terkunci bagi peserta. Buka saklar <em>Izinkan Pembahasan</em> di menu <strong>Paket Ujian</strong> untuk menayangkannya serentak.
          </span>
        </div>
      )}

      {loading ? (
        <div className="p-6 space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-slate-100 rounded-xl h-12 animate-pulse" />
          ))}
        </div>
      ) : isLockedForParticipant ? (
        <div className="px-6 py-12 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 text-[#1e3a8a] flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <span className="inline-block text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 mb-2.5">
            Mode Event Berlangsung
          </span>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 mb-2">
            Papan Peringkat Sedang Dalam Masa Rekapitulasi
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed mb-6">
            Untuk menjaga sportivitas dan validitas peringkat, papan peringkat resmi untuk{' '}
            <strong className="text-slate-700">{activePkg?.name ?? 'paket ini'}</strong> akan dibuka serentak setelah seluruh sesi Tryout berakhir dan diverifikasi Admin.
          </p>
          <button
            type="button"
            onClick={() => loadAll(mode, selectedPkgId)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-[#1e3a8a] text-white text-xs font-bold transition-colors shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Cek Pembaruan Peringkat</span>
          </button>
        </div>
      ) : topTwenty.length === 0 ? (
        <div className="text-center py-14 px-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
            <Trophy className="w-6 h-6 text-slate-400" />
          </div>
          <p className="text-slate-700 font-bold text-sm">Belum ada data peringkat untuk paket ini</p>
          <p className="text-slate-400 text-xs mt-1">
            {isDrilling
              ? 'Selesaikan paket Drilling Sub-Kategori untuk menjadi yang pertama di papan peringkat.'
              : 'Selesaikan Tryout Full SKD untuk mencatat skor Anda di papan peringkat resmi.'}
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Podium (Kartu Eksekutif Metalik Halus) */}
          {podiumOrder.length === 3 && (
            <div className="px-5 sm:px-6 pt-6 pb-5 bg-slate-50/50 border-b border-slate-100">
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 items-end">
                {podiumOrder.map((entry, podiumIdx) => {
                  const meta = podiumMeta[podiumIdx];
                  const IconComp = meta.Icon;
                  const isMe = entry.participant_id === currentUserId;

                  return (
                    <motion.div
                      key={entry.participant_id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: podiumIdx * 0.08 }}
                      className={`rounded-2xl border overflow-hidden flex flex-col items-center text-center ${meta.cardClass} ${meta.offsetClass}`}
                    >
                      <div className={`h-1.5 w-full ${meta.topBar}`} />
                      <div className="p-3 sm:p-4 w-full flex flex-col items-center">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border mb-2.5 ${meta.badgeClass}`}
                        >
                          <IconComp className="w-3 h-3" />
                          <span>#{meta.rank}</span>
                        </span>

                        <div
                          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center font-extrabold text-sm mb-2 shadow-sm ${meta.avatarClass}`}
                        >
                          {entry.participant_name.charAt(0).toUpperCase()}
                        </div>

                        <p className="text-xs font-bold text-slate-800 truncate w-full px-1">
                          {entry.participant_name.split(' ').slice(0, 2).join(' ')}
                        </p>
                        {isMe && (
                          <span className="text-[10px] font-bold text-[#1e3a8a] mt-0.5">
                            (Anda)
                          </span>
                        )}

                        <p className="text-lg sm:text-2xl font-black text-[#1e3a8a] tabular-nums mt-1.5 leading-none">
                          {entry.total_score}
                        </p>

                        {!isDrilling && (
                          <p className="hidden sm:block text-[10px] font-semibold text-slate-400 tabular-nums mt-1.5">
                            TWK {entry.score_twk} · TIU {entry.score_tiu} · TKP {entry.score_tkp}
                          </p>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tabel Peringkat Top 20 (Urutan Resmi BKN: TWK | TIU | TKP | Total) */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200/80 text-left">
                  <th className="px-4 sm:px-6 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider w-16">
                    Rank
                  </th>
                  <th className="px-4 sm:px-6 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Peserta
                  </th>
                  {!isDrilling && (
                    <>
                      <th className="px-3 sm:px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center">
                        TWK
                      </th>
                      <th className="px-3 sm:px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center">
                        TIU
                      </th>
                      <th className="px-3 sm:px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-center">
                        TKP
                      </th>
                    </>
                  )}
                  <th className="px-4 sm:px-6 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right">
                    {isDrilling ? 'Skor' : 'Total'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topTwenty.map((entry, i) => {
                  const isMe = entry.participant_id === currentUserId;
                  return (
                    <motion.tr
                      key={entry.participant_id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: Math.min(i * 0.02, 0.25) }}
                      className={`transition-colors ${
                        isMe ? 'bg-blue-50/70 hover:bg-blue-50' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-4 sm:px-6 py-3.5">
                        {entry.rank <= 3 ? (
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold tabular-nums border ${
                              entry.rank === 1
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : entry.rank === 2
                                  ? 'bg-slate-100 text-slate-700 border-slate-300'
                                  : 'bg-orange-50/80 text-amber-900 border-orange-200'
                            }`}
                          >
                            {entry.rank}
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-slate-500 tabular-nums pl-2">
                            {entry.rank}
                          </span>
                        )}
                      </td>

                      <td className="px-4 sm:px-6 py-3.5">
                        <div className="flex items-center gap-3 min-w-[160px]">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${
                              isMe ? 'bg-[#1e3a8a]' : 'bg-slate-700'
                            }`}
                          >
                            {entry.participant_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold text-slate-800 truncate">
                                {entry.participant_name}
                              </span>
                              {isMe && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#1e3a8a] text-white">
                                  Anda
                                </span>
                              )}
                            </div>
                            {!isDrilling && (
                              <div className="mt-0.5">
                                {entry.passed ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                    <CheckCircle2 className="w-2.5 h-2.5" />
                                    Lulus PG
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 border border-slate-200/80">
                                    Belum PG
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {!isDrilling && (
                        <>
                          <td className="px-3 sm:px-4 py-3.5 text-center text-sm font-medium text-slate-600 tabular-nums">
                            {entry.score_twk}
                          </td>
                          <td className="px-3 sm:px-4 py-3.5 text-center text-sm font-medium text-slate-600 tabular-nums">
                            {entry.score_tiu}
                          </td>
                          <td className="px-3 sm:px-4 py-3.5 text-center text-sm font-medium text-slate-600 tabular-nums">
                            {entry.score_tkp}
                          </td>
                        </>
                      )}

                      <td className="px-4 sm:px-6 py-3.5 text-right">
                        <span className="text-sm font-extrabold text-[#1e3a8a] tabular-nums">
                          {entry.total_score}
                        </span>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Kartu Peringkat Pribadi jika berada di urutan #21 - #50 */}
          {isMyEntryOutsideTopTwenty && myEntry && (
            <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white border-t border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="px-2.5 py-1 rounded-lg bg-white/15 border border-white/20 text-white text-xs font-extrabold tabular-nums">
                  #{myEntry.rank}
                </span>
                <div>
                  <p className="text-xs font-bold text-white">Posisi Peringkat Anda Saat Ini</p>
                  <p className="text-[11px] text-slate-300 tabular-nums">
                    {!isDrilling
                      ? `TWK ${myEntry.score_twk} • TIU ${myEntry.score_tiu} • TKP ${myEntry.score_tkp}`
                      : 'Berdasarkan percobaan pertama pada paket ini'}
                  </p>
                </div>
              </div>
              <span className="text-lg font-black text-amber-300 tabular-nums">
                {myEntry.total_score}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
