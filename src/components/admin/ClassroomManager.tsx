import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Edit3,
  Trash2,
  Video,
  FileText,
  PlayCircle,
  Save,
  X,
  RefreshCw,
  Eye,
  EyeOff,
  ExternalLink,
  Calendar,
  User,
  Tag,
  CheckCircle2,
  Megaphone,
  Target,
  AlertTriangle,
  Info,
  Copy
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../context/AppContext';
import { AccessGroup, PackageTargetGroup, PACKAGE_TARGET_OPTIONS } from '../../types';

interface ClassroomSetting {
  group_id: string;
  class_title: string;
  schedule_summary: string;
  zoom_url: string;
  zoom_meeting_id: string;
  zoom_passcode: string;
  announcement: string;
}

interface LinkablePackage {
  id: string;
  name: string;
  package_type: string;
  is_active: boolean;
  target_groups: string[] | null;
}

interface ClassSession {
  id: string;
  target_groups: string[];
  meeting_number: number;
  category: string;
  title: string;
  tutor_name: string;
  schedule_text: string;
  material_pdf_url: string;
  recording_url: string;
  notes: string;
  is_published: boolean;
  linked_package_id?: string | null;
}

const CLASS_GROUPS: { id: AccessGroup; label: string }[] = [
  { id: 'ONLINE_B1', label: 'Kelas Online Batch 1' },
  { id: 'OFFLINE', label: 'Kelas Offline' },
];

const SESSION_CATEGORIES = ['TWK', 'TIU', 'TKP', 'TRYOUT', 'UMUM'];

const emptySessionForm = {
  meeting_number: 1,
  category: 'TWK',
  title: '',
  tutor_name: '',
  schedule_text: '',
  target_groups: ['ONLINE_B1'] as PackageTargetGroup[],
  material_pdf_url: '',
  recording_url: '',
  linked_package_id: '',
  notes: '',
  is_published: true,
};

function formatPackageTypeShort(type: string): string {
  const norm = String(type || '').toUpperCase();
  if (norm === 'TO_SUBKATEGORI') return 'Drilling';
  if (norm === 'FULL') return 'Full CAT';
  return norm.replace('MINI_', 'Mini ');
}

// Hitung nomor pertemuan berikutnya secara terpisah berdasarkan target grup yang dipilih
function getNextMeetingNumber(
  allSessions: ClassSession[],
  targetGroups: PackageTargetGroup[]
): number {
  const normalizedTargets = (targetGroups.length > 0 ? targetGroups : ['ONLINE_B1']).map((g) =>
    String(g).trim().toUpperCase()
  );

  const matchingSessions = allSessions.filter((s) => {
    const sTargets = (s.target_groups || []).map((g) => String(g).trim().toUpperCase());
    if (normalizedTargets.includes('SEMUA')) {
      return sTargets.includes('SEMUA');
    }
    return normalizedTargets.some((t) => sTargets.includes(t));
  });

  const maxMeeting = matchingSessions.reduce(
    (max, s) => Math.max(max, Number(s.meeting_number) || 0),
    0
  );
  return maxMeeting + 1;
}

// Tentukan grup tujuan otomatis saat menyalin pertemuan (Online <-> Offline)
function resolveDuplicateTargets(sourceTargets?: string[]): PackageTargetGroup[] {
  const norm = (sourceTargets || []).map((g) => String(g).trim().toUpperCase());
  const hasOnline = norm.includes('ONLINE_B1');
  const hasOffline = norm.includes('OFFLINE');

  if (hasOnline && !hasOffline) return ['OFFLINE'];
  if (hasOffline && !hasOnline) return ['ONLINE_B1'];
  return (sourceTargets?.length ? sourceTargets : ['ONLINE_B1']) as PackageTargetGroup[];
}

export default function ClassroomManager() {
  const { state } = useApp();
  const formSectionRef = useRef<HTMLDivElement | null>(null);

  // State Pengaturan Zoom per Grup
  const [selectedConfigGroup, setSelectedConfigGroup] = useState<AccessGroup>('ONLINE_B1');
  const [zoomForm, setZoomForm] = useState<ClassroomSetting>({
    group_id: 'ONLINE_B1',
    class_title: 'Kelas Online Intensif SKD — Batch 1',
    schedule_summary: 'Senin, Rabu, Jumat • 19.45 WITA',
    zoom_url: '',
    zoom_meeting_id: '',
    zoom_passcode: '',
    announcement: '',
  });
  const [savingZoom, setSavingZoom] = useState(false);
  const [zoomSavedToast, setZoomSavedToast] = useState(false);

  // State Daftar Pertemuan & Daftar Paket Drilling
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [packages, setPackages] = useState<LinkablePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [groupFilter, setGroupFilter] = useState<'ALL' | AccessGroup>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string>('');
  const [duplicateInfo, setDuplicateInfo] = useState<string>('');
  const [isMeetingManual, setIsMeetingManual] = useState(false);
  const [form, setForm] = useState(emptySessionForm);
  const [savingSession, setSavingSession] = useState(false);
  const [deleteId, setDeleteId] = useState<string>('');

  function scrollToForm() {
    window.setTimeout(() => {
      formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  async function loadZoomConfig(groupId: AccessGroup) {
    const { data } = await supabase
      .from('classroom_settings')
      .select('*')
      .eq('group_id', groupId)
      .maybeSingle();

    if (data) {
      setZoomForm({
        group_id: data.group_id,
        class_title: data.class_title ?? '',
        schedule_summary: data.schedule_summary ?? '',
        zoom_url: data.zoom_url ?? '',
        zoom_meeting_id: data.zoom_meeting_id ?? '',
        zoom_passcode: data.zoom_passcode ?? '',
        announcement: data.announcement ?? '',
      });
    } else {
      const grpLabel = CLASS_GROUPS.find((g) => g.id === groupId)?.label ?? groupId;
      setZoomForm({
        group_id: groupId,
        class_title: grpLabel,
        schedule_summary: '',
        zoom_url: '',
        zoom_meeting_id: '',
        zoom_passcode: '',
        announcement: '',
      });
    }
  }

  async function loadData() {
    setLoading(true);
    const [sessionsRes, packagesRes] = await Promise.all([
      supabase
        .from('class_sessions')
        .select('*')
        .order('meeting_number', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('exam_packages')
        .select('id, name, package_type, is_active, target_groups')
        .order('created_at', { ascending: false }),
    ]);

    if (sessionsRes.data) setSessions(sessionsRes.data as ClassSession[]);
    if (packagesRes.data) setPackages(packagesRes.data as LinkablePackage[]);
    setLoading(false);
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    loadZoomConfig(selectedConfigGroup);
  }, [selectedConfigGroup]);

  async function handleSaveZoom(e: React.FormEvent) {
    e.preventDefault();
    setSavingZoom(true);
    setZoomSavedToast(false);

    const { error } = await supabase.from('classroom_settings').upsert(
      {
        ...zoomForm,
        group_id: selectedConfigGroup,
        updated_at: new Date().toISOString(),
        updated_by: state.profile?.id ?? null,
      },
      { onConflict: 'group_id' }
    );

    setSavingZoom(false);
    if (!error) {
      setZoomSavedToast(true);
      window.setTimeout(() => setZoomSavedToast(false), 3000);
    } else {
      console.error('Gagal menyimpan pengaturan Zoom:', error);
    }
  }

  function toggleTargetGroup(target: PackageTargetGroup) {
    setForm((prev) => {
      let nextTargets: PackageTargetGroup[];
      if (target === 'SEMUA') {
        nextTargets = ['SEMUA'];
      } else {
        const withoutAll = prev.target_groups.filter((g) => g !== 'SEMUA');
        if (withoutAll.includes(target)) {
          const filtered = withoutAll.filter((g) => g !== target);
          nextTargets = filtered.length > 0 ? filtered : ['ONLINE_B1'];
        } else {
          nextTargets = [...withoutAll, target];
        }
      }

      // Perbarui nomor pertemuan otomatis sesuai grup baru selama mode tambah/duplikat dan belum diubah manual
      const nextMeetingNumber =
        !editId && !isMeetingManual
          ? getNextMeetingNumber(sessions, nextTargets)
          : prev.meeting_number;

      return {
        ...prev,
        target_groups: nextTargets,
        meeting_number: nextMeetingNumber,
      };
    });
  }

  function openNewForm() {
    const defaultGroup: PackageTargetGroup =
      groupFilter !== 'ALL' ? groupFilter : selectedConfigGroup;
    const initialTargets: PackageTargetGroup[] = [defaultGroup];

    setEditId('');
    setDuplicateInfo('');
    setIsMeetingManual(false);
    setForm({
      ...emptySessionForm,
      meeting_number: getNextMeetingNumber(sessions, initialTargets),
      target_groups: initialTargets,
    });
    setShowForm(true);
    scrollToForm();
  }

  function openEditForm(session: ClassSession) {
    setEditId(session.id);
    setDuplicateInfo('');
    setIsMeetingManual(true);
    setForm({
      meeting_number: session.meeting_number || 1,
      category: session.category || 'TWK',
      title: session.title || '',
      tutor_name: session.tutor_name || '',
      schedule_text: session.schedule_text || '',
      target_groups: (session.target_groups?.length ? session.target_groups : ['ONLINE_B1']) as PackageTargetGroup[],
      material_pdf_url: session.material_pdf_url || '',
      recording_url: session.recording_url || '',
      linked_package_id: session.linked_package_id || '',
      notes: session.notes || '',
      is_published: Boolean(session.is_published),
    });
    setShowForm(true);
    scrollToForm();
  }

  function openDuplicateForm(session: ClassSession) {
    const nextTargets = resolveDuplicateTargets(session.target_groups);
    const nextNumber = getNextMeetingNumber(sessions, nextTargets);
    const sourceLabel = (session.target_groups || []).join(', ') || 'ONLINE_B1';
    const destLabel = nextTargets.join(', ');

    setEditId('');
    setIsMeetingManual(false);
    setDuplicateInfo(
      `Salinan dari P${session.meeting_number} (${sourceLabel}) — Target otomatis diarahkan ke ${destLabel} sebagai P${nextNumber}. Jadwal & link rekaman dikosongkan agar tidak tertukar.`
    );
    setForm({
      meeting_number: nextNumber,
      category: session.category || 'TWK',
      title: session.title || '',
      tutor_name: session.tutor_name || '',
      schedule_text: '',
      target_groups: nextTargets,
      material_pdf_url: session.material_pdf_url || '',
      recording_url: '',
      linked_package_id: session.linked_package_id || '',
      notes: session.notes || '',
      is_published: true,
    });
    setShowForm(true);
    scrollToForm();
  }

  async function handleSubmitSession(e: React.FormEvent) {
    e.preventDefault();
    setSavingSession(true);

    const payload = {
      meeting_number: Number(form.meeting_number) || 1,
      category: form.category,
      title: form.title.trim(),
      tutor_name: form.tutor_name.trim(),
      schedule_text: form.schedule_text.trim(),
      target_groups: form.target_groups.length > 0 ? form.target_groups : ['ONLINE_B1'],
      material_pdf_url: form.material_pdf_url.trim(),
      recording_url: form.recording_url.trim(),
      linked_package_id: form.linked_package_id ? form.linked_package_id : null,
      notes: form.notes.trim(),
      is_published: form.is_published,
      created_by: state.profile?.id ?? null,
    };

    const { error } = editId
      ? await supabase.from('class_sessions').update(payload).eq('id', editId)
      : await supabase.from('class_sessions').insert(payload);

    setSavingSession(false);
    if (error) {
      console.error('Gagal menyimpan pertemuan:', error);
      alert('Gagal menyimpan pertemuan. Pastikan kolom linked_package_id sudah ditambahkan di Supabase.');
      return;
    }

    setShowForm(false);
    setEditId('');
    setDuplicateInfo('');
    loadData();
  }

  async function togglePublished(session: ClassSession) {
    const nextStatus = !session.is_published;
    setSessions((prev) => prev.map((s) => (s.id === session.id ? { ...s, is_published: nextStatus } : s)));
    await supabase.from('class_sessions').update({ is_published: nextStatus }).eq('id', session.id);
  }

  async function confirmDelete() {
    if (!deleteId) return;
    await supabase.from('class_sessions').delete().eq('id', deleteId);
    setDeleteId('');
    loadData();
  }

  const packageMap: Record<string, LinkablePackage> = {};
  packages.forEach((p) => {
    packageMap[p.id] = p;
  });

  const selectedLinkedPkg = form.linked_package_id ? packageMap[form.linked_package_id] : undefined;
  const linkedPkgGroupMismatch = (() => {
    if (!selectedLinkedPkg) return false;
    const pkgTargets = (selectedLinkedPkg.target_groups || []).map((g) => String(g).toUpperCase());
    const sessionTargets = (form.target_groups || []).map((g) => String(g).toUpperCase());
    if (pkgTargets.includes('SEMUA') || sessionTargets.includes('SEMUA')) return false;
    return !sessionTargets.some((sg) => pkgTargets.includes(sg));
  })();

  const isFormOfflineOnly =
    form.target_groups.length > 0 &&
    form.target_groups.every((g) => String(g).toUpperCase().startsWith('OFFLINE'));

  const filteredSessions = sessions.filter((s) => {
    if (groupFilter === 'ALL') return true;
    const targets = s.target_groups || [];
    return targets.includes('SEMUA') || targets.includes(groupFilter);
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <Video className="w-6 h-6 text-[#1e3a8a]" />
            Kelola Ruang Kelas &amp; Modul Materi
          </h2>
          <p className="text-gray-500 text-sm mt-1">
            Atur Link Zoom rutin, materi PDF, rekaman Google Drive, dan tautan paket drilling per pertemuan
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="text-gray-400 hover:text-gray-600 transition-colors p-2"
          title="Muat Ulang Data"
        >
          <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* PANEL 1: PENGATURAN ZOOM & PENGUMUMAN PER GRUP */}
      <form onSubmit={handleSaveZoom} className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h3 className="font-bold text-gray-800 text-base">Banner Info Zoom &amp; Pengumuman Kelas</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Cukup diatur sekali untuk tautan Zoom berulang (Senin, Rabu, Jumat) pada kelas daring.
            </p>
          </div>
          <div className="flex gap-1.5 bg-gray-100 p-1 rounded-xl w-fit">
            {CLASS_GROUPS.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => setSelectedConfigGroup(grp.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  selectedConfigGroup === grp.id
                    ? 'bg-white text-[#1e3a8a] shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {grp.label}
              </button>
            ))}
          </div>
        </div>

        {selectedConfigGroup === 'OFFLINE' && (
          <div className="flex items-start gap-2 text-xs text-blue-800 bg-blue-50 border border-blue-200/80 rounded-xl px-3.5 py-2.5">
            <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
            <span>
              <strong>Catatan Kelas Offline:</strong> Banner Zoom &amp; tombol Rekaman otomatis disembunyikan untuk akun murni <strong>OFFLINE</strong>. Peserta Offline hanya melihat tab <strong>Modul Materi (PDF + Drilling)</strong>.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Judul Kelas</label>
            <input
              value={zoomForm.class_title}
              onChange={(e) => setZoomForm({ ...zoomForm, class_title: e.target.value })}
              required
              placeholder="Contoh: Kelas Online Intensif SKD — Batch 1"
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Ringkasan Jadwal Rutin</label>
            <input
              value={zoomForm.schedule_summary}
              onChange={(e) => setZoomForm({ ...zoomForm, schedule_summary: e.target.value })}
              placeholder="Contoh: Senin, Rabu, Jumat • 19.45 WITA"
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Link Zoom Live (URL Lengkap)</label>
            <input
              type="url"
              value={zoomForm.zoom_url}
              onChange={(e) => setZoomForm({ ...zoomForm, zoom_url: e.target.value })}
              placeholder="https://us06web.zoom.us/j/..."
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Meeting ID (Opsional)</label>
            <input
              value={zoomForm.zoom_meeting_id}
              onChange={(e) => setZoomForm({ ...zoomForm, zoom_meeting_id: e.target.value })}
              placeholder="Contoh: 862 6525 1201"
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">Passcode Zoom (Opsional)</label>
            <input
              value={zoomForm.zoom_passcode}
              onChange={(e) => setZoomForm({ ...zoomForm, zoom_passcode: e.target.value })}
              placeholder="Contoh: LESKD1"
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1.5">
              <Megaphone className="w-3.5 h-3.5 text-amber-500" />
              Pengumuman Singkat di Atas Ruang Kelas (Opsional)
            </label>
            <input
              value={zoomForm.announcement}
              onChange={(e) => setZoomForm({ ...zoomForm, announcement: e.target.value })}
              placeholder="Contoh: Pertemuan 2 besok membahas TKP Pelayanan Publik. Siapkan diri sebelum 19.45 WITA."
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25 focus:border-[#1e3a8a]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div>
            {zoomSavedToast && (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Info Zoom &amp; Pengumuman tersimpan!
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={savingZoom}
            className="flex items-center gap-2 bg-[#1e3a8a] hover:bg-[#1e40af] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition-colors disabled:opacity-60"
          >
            {savingZoom ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Simpan Info Zoom
          </button>
        </div>
      </form>

      {/* PANEL 2: DAFTAR PERTEMUAN (MATERI PDF, REKAMAN & DRILLING TERTAUT) */}
      <div ref={formSectionRef} className="space-y-4 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-lg font-bold text-gray-800 mr-2">Daftar Pertemuan ({filteredSessions.length})</h3>
            <button
              type="button"
              onClick={() => setGroupFilter('ALL')}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                groupFilter === 'ALL'
                  ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              Semua
            </button>
            {CLASS_GROUPS.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => setGroupFilter(grp.id)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                  groupFilter === grp.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {grp.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openNewForm}
            className="flex items-center gap-2 bg-[#10b981] hover:bg-[#059669] text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Tambah Pertemuan
          </button>
        </div>

        {/* Form Tambah / Edit / Duplikat Pertemuan */}
        <AnimatePresence>
          {showForm && (
            <motion.form
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              onSubmit={handleSubmitSession}
              className="bg-white rounded-3xl border border-indigo-200 shadow-md p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-gray-800">
                  {editId
                    ? 'Edit Materi Pertemuan'
                    : duplicateInfo
                      ? 'Duplikat Pertemuan ke Kelas Lain'
                      : 'Tambah Pertemuan Baru'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setDuplicateInfo('');
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {duplicateInfo && (
                <div className="flex items-start gap-2 text-xs text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-xl px-3.5 py-2.5">
                  <Copy className="w-4 h-4 text-indigo-600 flex-shrink-0 mt-0.5" />
                  <span>{duplicateInfo}</span>
                </div>
              )}

              {/* Target Grup di bagian atas agar nomor pertemuan otomatis langsung menyesuaikan */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                    <Tag className="w-3.5 h-3.5 text-[#1e3a8a]" /> Target Grup Kelas
                  </label>
                  {!editId && (
                    <span className="text-[11px] text-slate-500">
                      Nomor pertemuan otomatis mengikuti grup terpilih
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {PACKAGE_TARGET_OPTIONS.filter((o) => o.id !== 'UMUM').map((opt) => {
                    const isSelected = form.target_groups.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleTargetGroup(opt.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                          isSelected
                            ? opt.activeBtnClass
                            : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Pertemuan Ke-</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.meeting_number}
                    onChange={(e) => {
                      setIsMeetingManual(true);
                      setForm({ ...form, meeting_number: parseInt(e.target.value, 10) || 1 });
                    }}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-center focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Kategori</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                  >
                    {SESSION_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Judul Materi Pertemuan</label>
                  <input
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required
                    placeholder="Contoh: TWK — Nasionalisme & Bela Negara"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Jadwal / Tanggal {isFormOfflineOnly ? '(Opsional untuk Kelas Offline)' : ''}
                  </label>
                  <input
                    value={form.schedule_text}
                    onChange={(e) => setForm({ ...form, schedule_text: e.target.value })}
                    placeholder={
                      isFormOfflineOnly
                        ? 'Contoh: Modul Inti • Kelas Tatap Muka (atau kosongkan)'
                        : 'Contoh: Rabu, 25 Nov 2026 • 19.45 WITA'
                    }
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Nama Tentor</label>
                  <input
                    value={form.tutor_name}
                    onChange={(e) => setForm({ ...form, tutor_name: e.target.value })}
                    placeholder="Contoh: Kak Abdi"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className={isFormOfflineOnly ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Link Google Drive — Materi PDF (Opsional)
                  </label>
                  <input
                    type="url"
                    value={form.material_pdf_url}
                    onChange={(e) => setForm({ ...form, material_pdf_url: e.target.value })}
                    placeholder="https://drive.google.com/file/d/.../view"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                  />
                </div>
                {!isFormOfflineOnly && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                      Link Google Drive — Video Rekaman (Khusus Online)
                    </label>
                    <input
                      type="url"
                      value={form.recording_url}
                      onChange={(e) => setForm({ ...form, recording_url: e.target.value })}
                      placeholder="https://drive.google.com/file/d/.../view"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                    />
                  </div>
                )}
              </div>

              {/* Dropdown Tautkan Paket Drilling / Tryout */}
              <div className="bg-indigo-50/60 border border-indigo-200/80 rounded-2xl p-4 space-y-2.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                  <Target className="w-3.5 h-3.5 text-indigo-600" />
                  Tautkan Paket Drilling / Latihan CAT (Opsional)
                </label>
                <select
                  value={form.linked_package_id}
                  onChange={(e) => setForm({ ...form, linked_package_id: e.target.value })}
                  className="w-full bg-white border border-indigo-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                >
                  <option value="">— Tanpa paket latihan tertaut —</option>
                  {packages.map((pkg) => {
                    const groupsLabel = (pkg.target_groups || []).join(', ') || 'UMUM';
                    const typeLabel = formatPackageTypeShort(pkg.package_type);
                    const statusLabel = pkg.is_active ? 'Aktif' : 'Nonaktif';
                    return (
                      <option key={pkg.id} value={pkg.id}>
                        [{typeLabel}] {pkg.name} ({groupsLabel}) — {statusLabel}
                      </option>
                    );
                  })}
                </select>

                {selectedLinkedPkg && !selectedLinkedPkg.is_active && (
                  <p className="flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
                    <span>
                      Paket <strong>{selectedLinkedPkg.name}</strong> saat ini berstatus <strong>Nonaktif</strong>. Di kartu peserta akan tampil keterangan <em>&ldquo;Belum Dibuka&rdquo;</em> sampai Anda mengaktifkannya di menu Kelola Paket.
                    </span>
                  </p>
                )}

                {selectedLinkedPkg && linkedPkgGroupMismatch && (
                  <p className="flex items-start gap-1.5 text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 flex-shrink-0 mt-0.5" />
                    <span>
                      Target grup paket ({(selectedLinkedPkg.target_groups || []).join(', ')}) belum mencakup target pertemuan ({form.target_groups.join(', ')}). Sesuaikan target paket di menu Kelola Paket agar tombol Drilling tampil di grup tersebut.
                    </span>
                  </p>
                )}
              </div>

              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2">
                Pastikan izin file di Google Drive sudah diset ke <strong>&ldquo;Siapa saja yang memiliki tautan (Pelihat/Viewer)&rdquo;</strong> agar peserta bisa langsung membacanya di dalam web.
              </p>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Catatan Singkat (Opsional)</label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Contoh: Baca modul PDF dulu sebelum menekan tombol Kerjakan Drilling."
                  className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/25"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_published}
                    onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
                    className="rounded border-gray-300 text-[#1e3a8a] focus:ring-[#1e3a8a]"
                  />
                  Tampilkan langsung di dashboard peserta
                </label>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      setDuplicateInfo('');
                    }}
                    className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingSession}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#10b981] hover:bg-[#059669] text-white text-xs font-bold disabled:opacity-60"
                  >
                    {savingSession ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    {editId ? 'Simpan Perubahan' : 'Simpan Pertemuan'}
                  </button>
                </div>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* List Pertemuan */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400 text-sm">
            Belum ada pertemuan. Klik &ldquo;Tambah Pertemuan&rdquo; untuk memasukkan jadwal dan link Google Drive.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSessions.map((session) => {
              const linkedPkg = session.linked_package_id ? packageMap[session.linked_package_id] : undefined;
              const isSessionOfflineOnly =
                (session.target_groups || []).length > 0 &&
                (session.target_groups || []).every((g) => String(g).toUpperCase().startsWith('OFFLINE'));

              return (
                <div
                  key={session.id}
                  className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-lg bg-slate-900 text-white">
                        P{session.meeting_number}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                        {session.category}
                      </span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${session.is_published ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                        {session.is_published ? 'Tayang' : 'Draft'}
                      </span>
                      {(session.target_groups || []).map((t) => (
                        <span key={t} className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {t}
                        </span>
                      ))}
                    </div>

                    <p className="font-bold text-gray-800 text-sm">{session.title}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
                      {session.schedule_text && (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-gray-400" /> {session.schedule_text}
                        </span>
                      )}
                      {session.tutor_name && (
                        <span className="flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-gray-400" /> {session.tutor_name}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {session.material_pdf_url ? (
                        <a
                          href={session.material_pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1e3a8a] bg-blue-50 hover:bg-blue-100 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          <FileText className="w-3 h-3" /> PDF Siap <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ) : (
                        <span className="text-[11px] text-gray-400 bg-gray-50 px-2.5 py-1 rounded-lg">PDF belum diisi</span>
                      )}

                      {!isSessionOfflineOnly && (
                        session.recording_url ? (
                          <a
                            href={session.recording_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg transition-colors"
                          >
                            <PlayCircle className="w-3 h-3" /> Rekaman Siap <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-gray-400 bg-gray-50 px-2.5 py-1 rounded-lg">Rekaman belum diisi</span>
                        )
                      )}

                      {linkedPkg ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                            linkedPkg.is_active
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          <Target className="w-3 h-3" />
                          Drilling: {linkedPkg.name} ({linkedPkg.is_active ? 'Aktif' : 'Nonaktif'})
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-400 bg-gray-50 px-2.5 py-1 rounded-lg">
                          Tanpa Drilling tertaut
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end md:self-center flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => openDuplicateForm(session)}
                      className="p-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-600 transition-colors"
                      title="Duplikat ke kelas lain (salin judul, PDF & drilling)"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePublished(session)}
                      className={`p-2 rounded-xl transition-colors ${
                        session.is_published
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-600'
                          : 'bg-gray-100 hover:bg-gray-200 text-gray-500'
                      }`}
                      title={session.is_published ? 'Sembunyikan (Draft)' : 'Tayangkan ke peserta'}
                    >
                      {session.is_published ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditForm(session)}
                      className="p-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-600 transition-colors"
                      title="Edit pertemuan"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(session.id)}
                      className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-500 transition-colors"
                      title="Hapus pertemuan"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Konfirmasi Hapus */}
      <AnimatePresence>
        {deleteId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.92 }}
              className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 text-center"
            >
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <Trash2 className="w-6 h-6 text-red-500" />
              </div>
              <h3 className="font-bold text-gray-800 text-base mb-1">Hapus Pertemuan?</h3>
              <p className="text-gray-500 text-xs mb-5">File asli di Google Drive dan paket soal Anda tetap aman; hanya daftar pertemuan ini yang dihapus.</p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeleteId('')}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-xs font-semibold hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={confirmDelete}
                  className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-bold"
                >
                  Hapus
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
