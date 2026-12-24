import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  UserCheck,
  UserX,
  RefreshCw,
  Users,
  Clock,
  CheckCircle,
  Search,
  Tag,
  Loader2,
  CheckCheck
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Profile, AccessGroup, USER_GROUP_OPTIONS } from '../../types';

function getUserGroups(p: Profile): AccessGroup[] {
  if (Array.isArray(p.access_groups) && p.access_groups.length > 0) {
    return p.access_groups as AccessGroup[];
  }
  return ['UMUM'];
}

export default function ManageParticipants() {
  const [participants, setParticipants] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [groupSavingId, setGroupSavingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [groupFilter, setGroupFilter] = useState<'ALL' | AccessGroup>('ALL');

  async function loadParticipants() {
    setLoading(true);
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'participant')
      .order('created_at', { ascending: false });
    if (data) setParticipants(data as Profile[]);
    setLoading(false);
  }

  useEffect(() => {
    loadParticipants();
  }, []);

  async function handleApprove(id: string) {
    setActionLoading(id);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('profiles')
      .update({ is_approved: true, approved_by: user?.id, approved_at: new Date().toISOString() })
      .eq('id', id);

    if (!error) {
      setParticipants((prev) => prev.map((p) => (p.id === id ? { ...p, is_approved: true } : p)));
    } else {
      console.error('Gagal menyetujui peserta:', error);
    }
    setActionLoading(null);
  }

  // Setujui seluruh pendaftar pending dalam 1 permintaan database (sangat efisien saat Tryout Akbar)
  async function handleApproveAllPending() {
    const pendingList = participants.filter((p) => !p.is_approved);
    if (pendingList.length === 0) return;

    const confirmed = window.confirm(
      `Setujui seluruh ${pendingList.length} akun peserta yang berstatus Pending sekaligus?`
    );
    if (!confirmed) return;

    setBulkApproving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const pendingIds = pendingList.map((p) => p.id);

      const { error } = await supabase
        .from('profiles')
        .update({
          is_approved: true,
          approved_by: user?.id,
          approved_at: new Date().toISOString(),
        })
        .in('id', pendingIds);

      if (error) throw error;

      const idSet = new Set(pendingIds);
      setParticipants((prev) =>
        prev.map((p) => (idSet.has(p.id) ? { ...p, is_approved: true } : p))
      );
    } catch (err) {
      console.error('Gagal menyetujui massal peserta pending:', err);
      alert('Terjadi kendala saat menyetujui massal. Silakan coba lagi.');
    } finally {
      setBulkApproving(false);
    }
  }

  async function handleRevoke(id: string) {
    setActionLoading(id);
    const { error } = await supabase
      .from('profiles')
      .update({ is_approved: false, approved_by: null, approved_at: null })
      .eq('id', id);

    if (!error) {
      setParticipants((prev) => prev.map((p) => (p.id === id ? { ...p, is_approved: false } : p)));
    } else {
      console.error('Gagal menonaktifkan peserta:', error);
    }
    setActionLoading(null);
  }

  async function handleToggleGroup(participant: Profile, targetGroup: AccessGroup) {
    const currentGroups = getUserGroups(participant);
    let nextGroups: AccessGroup[];

    if (currentGroups.includes(targetGroup)) {
      // Minimal harus memiliki 1 grup agar akun tidak yatim
      if (currentGroups.length === 1) return;
      nextGroups = currentGroups.filter((g) => g !== targetGroup);
    } else {
      // Jika sedang 'UMUM' saja lalu dipindahkan ke grup khusus (MITRA/ONLINE/OFFLINE),
      // otomatis lepas 'UMUM' agar tidak memicu tampilan teaser/promo akun umum
      if (targetGroup !== 'UMUM' && currentGroups.length === 1 && currentGroups[0] === 'UMUM') {
        nextGroups = [targetGroup];
      } else if (targetGroup === 'UMUM') {
        nextGroups = ['UMUM'];
      } else {
        nextGroups = [...currentGroups.filter((g) => g !== 'UMUM'), targetGroup];
      }
    }

    setGroupSavingId(participant.id);
    setParticipants((prev) =>
      prev.map((p) => (p.id === participant.id ? { ...p, access_groups: nextGroups } : p))
    );

    const { error } = await supabase
      .from('profiles')
      .update({ access_groups: nextGroups })
      .eq('id', participant.id);

    if (error) {
      console.error('Gagal memperbarui grup peserta:', error);
      // Rollback jika gagal simpan ke server
      setParticipants((prev) =>
        prev.map((p) => (p.id === participant.id ? { ...p, access_groups: currentGroups } : p))
      );
    }
    setGroupSavingId(null);
  }

  const filtered = participants.filter((p) => {
    const matchSearch =
      p.full_name.toLowerCase().includes(search.toLowerCase()) ||
      p.email.toLowerCase().includes(search.toLowerCase());
    const matchFilter =
      filter === 'all' ||
      (filter === 'pending' && !p.is_approved) ||
      (filter === 'approved' && p.is_approved);
    const groups = getUserGroups(p);
    const matchGroup = groupFilter === 'ALL' || groups.includes(groupFilter);
    return matchSearch && matchFilter && matchGroup;
  });

  const pendingCount = participants.filter((p) => !p.is_approved).length;
  const approvedCount = participants.filter((p) => p.is_approved).length;
  const mitraCount = participants.filter((p) => getUserGroups(p).includes('MITRA')).length;
  const onlineB1Count = participants.filter((p) => getUserGroups(p).includes('ONLINE_B1')).length;
  const offlineCount = participants.filter((p) => getUserGroups(p).includes('OFFLINE')).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Kelola Peserta</h1>
          <p className="text-gray-500 text-sm mt-0.5">
            Setujui akun dan atur grup akses (Umum / Tryout Akbar, Mitra, Offline, & Online)
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {pendingCount > 0 && (
            <button
              type="button"
              disabled={bulkApproving}
              onClick={handleApproveAllPending}
              className="flex items-center gap-1.5 text-xs font-bold text-white bg-[#10b981] hover:bg-[#059669] px-4 py-2.5 rounded-xl shadow-sm transition-colors disabled:opacity-60"
            >
              {bulkApproving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCheck className="w-4 h-4" />
              )}
              <span>
                {bulkApproving ? 'Menyetujui...' : `Setujui Semua Pending (${pendingCount})`}
              </span>
            </button>
          )}
          <button
            onClick={loadParticipants}
            className="p-2 text-gray-400 hover:text-gray-600 transition-colors"
            title="Muat ulang daftar peserta"
          >
            <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Peserta', value: participants.length, color: 'text-[#1e3a8a]', bg: 'bg-blue-50' },
          { label: 'Pending', value: pendingCount, color: 'text-amber-600', bg: 'bg-amber-50' },
          { label: 'Peserta Aktif', value: approvedCount, color: 'text-[#10b981]', bg: 'bg-emerald-50' },
          { label: 'Bimbel Mitra', value: mitraCount, color: 'text-violet-700', bg: 'bg-violet-50' },
          { label: 'Online Batch 1', value: onlineB1Count, color: 'text-indigo-700', bg: 'bg-indigo-50' },
          { label: 'Kelas Offline', value: offlineCount, color: 'text-teal-700', bg: 'bg-teal-50' },
        ].map((s, i) => (
          <div key={i} className={`${s.bg} rounded-2xl p-4`}>
            <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
            <p className="text-gray-600 text-xs mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filter & Search */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Cari nama atau email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/20 focus:border-[#1e3a8a]"
            />
          </div>
          <div className="flex gap-2">
            {(['all', 'pending', 'approved'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  filter === f ? 'bg-[#1e3a8a] text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {f === 'all' ? 'Semua' : f === 'pending' ? 'Pending' : 'Aktif'}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Grup Kelas */}
        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-gray-100">
          <span className="text-xs font-semibold text-gray-400 flex items-center gap-1 mr-1">
            <Tag className="w-3.5 h-3.5" /> Filter Kelas:
          </span>
          <button
            onClick={() => setGroupFilter('ALL')}
            className={`px-3 py-1 rounded-full text-xs font-bold transition-colors border ${
              groupFilter === 'ALL'
                ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
            }`}
          >
            Semua Grup
          </button>
          {USER_GROUP_OPTIONS.map((grp) => (
            <button
              key={grp.id}
              onClick={() => setGroupFilter(grp.id)}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-colors border ${
                groupFilter === grp.id
                  ? grp.activeBtnClass
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {grp.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-gray-100 rounded-2xl h-20 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 bg-gray-50 rounded-2xl border border-dashed border-gray-300">
          <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">Tidak ada peserta ditemukan</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((participant, i) => {
            const activeGroups = getUserGroups(participant);
            const isSavingGroup = groupSavingId === participant.id;

            return (
              <motion.div
                key={participant.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.3) }}
                className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col md:flex-row md:items-center gap-4"
              >
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div className="w-10 h-10 bg-[#10b981]/10 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Users className="w-5 h-5 text-[#10b981]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-800 truncate">{participant.full_name}</p>
                    <p className="text-gray-500 text-sm truncate">{participant.email}</p>
                    {participant.created_at && (
                      <p className="text-gray-400 text-xs mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Daftar {new Date(participant.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    )}

                    {/* Pengatur Grup Kelas 1-Klik */}
                    <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                      <span className="text-[11px] font-semibold text-gray-400 mr-0.5">Grup:</span>
                      {USER_GROUP_OPTIONS.map((grp) => {
                        const isSelected = activeGroups.includes(grp.id);
                        return (
                          <button
                            key={grp.id}
                            type="button"
                            disabled={isSavingGroup}
                            onClick={() => handleToggleGroup(participant, grp.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all disabled:opacity-60 ${
                              isSelected
                                ? grp.activeBtnClass
                                : 'bg-gray-50 text-gray-400 border-gray-200 hover:border-gray-300 hover:text-gray-600'
                            }`}
                            title={`Klik untuk atur akses ${grp.label}`}
                          >
                            {grp.shortLabel}
                          </button>
                        );
                      })}
                      {isSavingGroup && <Loader2 className="w-3.5 h-3.5 text-indigo-500 animate-spin ml-1" />}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 self-end md:self-center">
                  {participant.is_approved ? (
                    <>
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#10b981] bg-emerald-50 px-3 py-1.5 rounded-full">
                        <CheckCircle className="w-3.5 h-3.5" /> Aktif
                      </span>
                      <button
                        onClick={() => handleRevoke(participant.id)}
                        disabled={actionLoading === participant.id}
                        className="flex items-center gap-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-full transition-colors disabled:opacity-60"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Nonaktifkan
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 bg-amber-50 px-3 py-1.5 rounded-full">
                        <Clock className="w-3.5 h-3.5" /> Pending
                      </span>
                      <button
                        onClick={() => handleApprove(participant.id)}
                        disabled={actionLoading === participant.id}
                        className="flex items-center gap-1.5 text-xs font-semibold text-white bg-[#10b981] hover:bg-[#059669] px-3 py-1.5 rounded-full transition-colors disabled:opacity-60"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Setujui
                      </button>
                    </>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
