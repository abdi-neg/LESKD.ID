import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Video,
  FileText,
  PlayCircle,
  Copy,
  Check,
  ExternalLink,
  Calendar,
  User,
  Lock,
  Sparkles,
  CheckCircle2,
  MessageCircle,
  X,
  RefreshCw,
  Megaphone,
  BookOpen,
  Target,
  Key,
  Clock,
  ChevronRight
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useApp, packageTypeToExamType } from '../../context/AppContext';
import { ExamPackage, PackageType, USER_GROUP_OPTIONS } from '../../types';
import TokenGate from '../exam/TokenGate';

const ADMIN_WHATSAPP = '628175201122';

// Kolom aman untuk akun murni OFFLINE (TANPA recording_url dan TANPA token paket)
const SESSION_COLUMNS_OFFLINE =
  'id, target_groups, meeting_number, category, title, tutor_name, schedule_text, material_pdf_url, notes, is_published, linked_package_id, linked_package:exam_packages(id, name, description, package_type, duration_minutes, is_active, target_groups)';

// Kolom lengkap untuk akun ONLINE / Hybrid (tetap TANPA token paket)
const SESSION_COLUMNS_ONLINE =
  'id, target_groups, meeting_number, category, title, tutor_name, schedule_text, material_pdf_url, recording_url, notes, is_published, linked_package_id, linked_package:exam_packages(id, name, description, package_type, duration_minutes, is_active, target_groups)';

interface ClassroomSectionProps {
  userGroups?: string[];
  isOfflineOnly?: boolean;
}

interface ClassroomSetting {
  group_id: string;
  class_title: string;
  schedule_summary: string;
  zoom_url: string;
  zoom_meeting_id: string;
  zoom_passcode: string;
  announcement: string;
}

interface LinkedExamPackage {
  id: string;
  name: string;
  description?: string | null;
  package_type: PackageType;
  duration_minutes?: number | null;
  is_active: boolean;
  target_groups?: string[] | null;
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
  recording_url?: string;
  notes: string;
  is_published: boolean;
  linked_package_id?: string | null;
  linked_package?: LinkedExamPackage | LinkedExamPackage[] | null;
}

interface MediaPreview {
  title: string;
  type: 'pdf' | 'video';
  embedUrl: string;
  originalUrl: string;
}

const CATEGORY_STYLE: Record<string, { badge: string; accent: string }> = {
  TWK: { badge: 'bg-emerald-100 text-emerald-700 border-emerald-200', accent: 'bg-emerald-500' },
  TIU: { badge: 'bg-blue-100 text-blue-700 border-blue-200', accent: 'bg-blue-500' },
  TKP: { badge: 'bg-amber-100 text-amber-800 border-amber-200', accent: 'bg-amber-500' },
  TRYOUT: { badge: 'bg-purple-100 text-purple-700 border-purple-200', accent: 'bg-purple-600' },
  UMUM: { badge: 'bg-slate-100 text-slate-700 border-slate-200', accent: 'bg-slate-600' },
};

function normalizeGroups(groups?: string[] | null): string[] {
  if (!Array.isArray(groups) || groups.length === 0) return ['UMUM'];
  const cleaned = Array.from(
    new Set(groups.map((g) => String(g).trim().toUpperCase()).filter(Boolean))
  );
  return cleaned.length > 0 ? cleaned : ['UMUM'];
}

function extractLinkedPackage(raw?: LinkedExamPackage | LinkedExamPackage[] | null): LinkedExamPackage | null {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw[0] ?? null;
  return raw;
}

// Ubah tautan file Google Drive menjadi tautan embed /preview (kecuali link folder)
function getDrivePreviewUrl(rawUrl: string): string | null {
  const url = (rawUrl || '').trim();
  if (!url) return null;
  if (url.includes('/folders/')) return null;

  const driveMatch = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^&]*&)*id=)([a-zA-Z0-9_-]{10,})/);
  if (driveMatch && driveMatch[1]) {
    return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
  }

  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
  }

  return null;
}

export default function ClassroomSection({
  userGroups: propUserGroups,
  isOfflineOnly: propIsOfflineOnly,
}: ClassroomSectionProps) {
  const { state, startExam, examHistory } = useApp();
  const profile = state.profile;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userGroups, setUserGroups] = useState<string[]>(() =>
    normalizeGroups(propUserGroups ?? profile?.access_groups)
  );
  const [settings, setSettings] = useState<ClassroomSetting[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [copiedField, setCopiedField] = useState<string>('');
  const [preview, setPreview] = useState<MediaPreview | null>(null);

  // State untuk memulai Drilling langsung dari kartu materi
  const [selectedPkg, setSelectedPkg] = useState<ExamPackage | null>(null);
  const [starting, setStarting] = useState(false);

  const latestRequestRef = useRef(0);
  const propGroupsKey = Array.isArray(propUserGroups) ? normalizeGroups(propUserGroups).join(',') : '';

  // Peta skor terbaik per package_id dari examHistory yang sudah tersedia di memori (0 egress tambahan)
  const bestScoreByPackageId = useMemo(() => {
    const map: Record<string, { bestScore: number; attempts: number }> = {};
    (examHistory || []).forEach((rec: any) => {
      if (!rec?.package_id) return;
      const score = Number(rec.total_score ?? 0);
      if (!map[rec.package_id]) {
        map[rec.package_id] = { bestScore: score, attempts: 1 };
      } else {
        map[rec.package_id].attempts += 1;
        if (score > map[rec.package_id].bestScore) {
          map[rec.package_id].bestScore = score;
        }
      }
    });
    return map;
  }, [examHistory]);

  async function loadClassroom(isManualRefresh = false) {
    if (!profile?.id) return;

    const requestId = ++latestRequestRef.current;
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      let resolvedGroups = normalizeGroups(propUserGroups ?? profile.access_groups);

      // Saat manual refresh (atau jika props belum dikirim), sinkronkan ulang access_groups terbaru
      if (isManualRefresh || !propUserGroups || propUserGroups.length === 0) {
        const { data: profData } = await supabase
          .from('profiles')
          .select('access_groups')
          .eq('id', profile.id)
          .maybeSingle();

        if (Array.isArray(profData?.access_groups) && profData.access_groups.length > 0) {
          resolvedGroups = normalizeGroups(profData.access_groups);
        }
      }

      if (requestId !== latestRequestRef.current) return;
      setUserGroups(resolvedGroups);

      const isUmumOnlyNow = resolvedGroups.every((g) => g === 'UMUM');
      if (isUmumOnlyNow) {
        setSettings([]);
        setSessions([]);
        return;
      }

      const isOfflineOnlyNow =
        resolvedGroups.length > 0 &&
        resolvedGroups.every((g) => g.startsWith('OFFLINE'));

      const allowedTargets = Array.from(new Set([...resolvedGroups, 'SEMUA']));

      if (isOfflineOnlyNow) {
        // Akun murni OFFLINE: 0 kueri Zoom & tidak mengambil kolom recording_url
        const { data: sessionsData, error: sessionsErr } = await supabase
          .from('class_sessions')
          .select(SESSION_COLUMNS_OFFLINE)
          .eq('is_published', true)
          .overlaps('target_groups', allowedTargets)
          .order('meeting_number', { ascending: true })
          .order('created_at', { ascending: true });

        if (requestId !== latestRequestRef.current) return;
        if (sessionsErr) console.error('Gagal memuat Modul Materi Offline:', sessionsErr);

        setSettings([]);
        setSessions((sessionsData ?? []) as unknown as ClassSession[]);
      } else {
        const [settingsRes, sessionsRes] = await Promise.all([
          supabase
            .from('classroom_settings')
            .select('*')
            .in('group_id', resolvedGroups),
          supabase
            .from('class_sessions')
            .select(SESSION_COLUMNS_ONLINE)
            .eq('is_published', true)
            .overlaps('target_groups', allowedTargets)
            .order('meeting_number', { ascending: true })
            .order('created_at', { ascending: true }),
        ]);

        if (requestId !== latestRequestRef.current) return;
        if (sessionsRes.error) console.error('Gagal memuat Ruang Kelas:', sessionsRes.error);

        setSettings((settingsRes.data ?? []) as ClassroomSetting[]);
        setSessions((sessionsRes.data ?? []) as unknown as ClassSession[]);
      }
    } catch (err) {
      console.error('Gagal memuat Ruang Kelas:', err);
    } finally {
      if (requestId === latestRequestRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    if (!profile?.id) return;
    loadClassroom(false);
  }, [profile?.id, propGroupsKey]);

  function copyText(key: string, value: string) {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    window.setTimeout(() => setCopiedField(''), 2000);
  }

  function handleOpenMedia(title: string, url: string, type: 'pdf' | 'video') {
    const cleanUrl = (url || '').trim();
    if (!cleanUrl) return;

    const embedUrl = getDrivePreviewUrl(cleanUrl);
    if (embedUrl) {
      setPreview({ title, type, embedUrl, originalUrl: cleanUrl });
    } else {
      window.open(cleanUrl, '_blank', 'noopener,noreferrer');
    }
  }

  async function handleTokenSuccess() {
    if (!selectedPkg) return;
    setStarting(true);
    const examType = packageTypeToExamType(selectedPkg.package_type as PackageType);
    await startExam(examType, selectedPkg);
    setStarting(false);
    setSelectedPkg(null);
  }

  function openWhatsAppRegister() {
    const message = `Halo Admin LESKD.ID, saya ${profile?.full_name || 'peserta'} tertarik mendaftar Kelas Intensif SKD untuk membuka akses Ruang Kelas (Live Zoom, Materi PDF, Rekaman, dan Drilling HOTS).`;
    window.open(`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }

  const isUmumOnly = userGroups.every((g) => g === 'UMUM');
  const isOfflineOnly =
    typeof propIsOfflineOnly === 'boolean'
      ? propIsOfflineOnly
      : userGroups.length > 0 && userGroups.every((g) => g.startsWith('OFFLINE'));

  const allowedTargets = useMemo(
    () => Array.from(new Set([...userGroups, 'SEMUA'])),
    [userGroups]
  );

  if (loading) {
    return (
      <div className="space-y-4">
        {!isOfflineOnly && <div className="h-44 rounded-3xl bg-slate-200/70 animate-pulse" />}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200/60 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  // Tampilan Teaser Terkunci khusus akun UMUM (Mendorong Konversi Kelas Berbayar)
  if (isUmumOnly) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-br from-slate-800 via-slate-900 to-[#1e3a8a] p-8 md:p-10 text-white relative overflow-hidden">
          <div className="max-w-2xl relative z-10 space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-400/20 text-amber-200 border border-amber-400/30">
              <Lock className="w-3.5 h-3.5" /> Akses Eksklusif Peserta Kelas Intensif
            </span>
            <h2 className="text-2xl md:text-3xl font-black tracking-tight">
              Ruang Kelas Live, Modul PDF, Rekaman, &amp; Drilling Terpadu
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Fasilitas Ruang Kelas ini khusus untuk peserta terdaftar pada program bimbingan intensif <strong>LESKD.ID</strong>. Seluruh akses Zoom, modul terstruktur, rekaman belajar, dan latihan CAT tersimpan rapi di satu tempat.
            </p>
          </div>
        </div>

        <div className="p-6 md:p-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              {
                icon: Video,
                title: '12 Pertemuan Live Zoom',
                desc: 'Bedah materi & strategi cepat TWK, TIU, dan TKP interaktif bersama tentor.',
              },
              {
                icon: FileText,
                title: 'Arsip Materi PDF + Drilling',
                desc: 'Ringkasan konsep, rumus cepat, dan paket latihan soal HOTS terhubung per pertemuan.',
              },
              {
                icon: PlayCircle,
                title: 'Rekaman Ulang Kelas',
                desc: 'Ketinggalan jadwal? Tonton ulang rekaman lengkap tiap pertemuan langsung dari HP.',
              },
            ].map((item, idx) => (
              <div key={idx} className="bg-slate-50 rounded-2xl p-5 border border-slate-100 space-y-2">
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-[#1e3a8a] flex items-center justify-center">
                  <item.icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-800 text-sm">{item.title}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-emerald-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Ingin membuka seluruh akses Ruang Kelas &amp; Paket Drilling HOTS?
              </p>
              <p className="text-xs text-emerald-700">
                Hubungi Admin untuk informasi jadwal kelas terdekat dan cara aktivasi akun kelas Anda.
              </p>
            </div>
            <button
              type="button"
              onClick={openWhatsAppRegister}
              className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors flex-shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              Daftar Kelas via WhatsApp
            </button>
          </div>
        </div>
      </div>
    );
  }

  const availableCategories = Array.from(new Set(sessions.map((s) => (s.category || 'UMUM').toUpperCase())));
  const filteredSessions =
    categoryFilter === 'ALL'
      ? sessions
      : sessions.filter((s) => (s.category || 'UMUM').toUpperCase() === categoryFilter);

  return (
    <div className="space-y-8">
      {/* Header Grup & Tombol Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {userGroups.map((g) => {
            const opt = USER_GROUP_OPTIONS.find((o) => o.id === g);
            return (
              <span
                key={g}
                className={`text-xs font-bold px-3 py-1 rounded-full border ${opt?.badgeClass ?? 'bg-indigo-50 text-indigo-700 border-indigo-200'}`}
              >
                {isOfflineOnly ? 'Modul Materi:' : 'Ruang Kelas:'} {opt?.label ?? g}
              </span>
            );
          })}
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => loadClassroom(true)}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#1e3a8a] bg-white border border-slate-200 px-3 py-1.5 rounded-xl transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Memuat...' : 'Segarkan Materi'}</span>
        </button>
      </div>

      {/* Kartu Info Zoom Live & Pengumuman Kelas (Khusus Non-Offline-Only) */}
      {!isOfflineOnly &&
        settings.map((cfg) => (
          <motion.div
            key={cfg.group_id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-gradient-to-br from-indigo-700 via-[#1e3a8a] to-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl shadow-indigo-900/20 border border-indigo-500/30 space-y-5"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-emerald-400/20 text-emerald-200 border border-emerald-400/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" /> Ruang Live Class
                  </span>
                  {cfg.schedule_summary && (
                    <span className="inline-flex items-center gap-1 text-xs text-blue-200 font-medium">
                      <Calendar className="w-3.5 h-3.5" /> {cfg.schedule_summary}
                    </span>
                  )}
                </div>
                <h2 className="text-xl md:text-2xl font-black tracking-tight">{cfg.class_title}</h2>

                {(cfg.zoom_meeting_id || cfg.zoom_passcode) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {cfg.zoom_meeting_id && (
                      <button
                        type="button"
                        onClick={() => copyText(`mid_${cfg.group_id}`, cfg.zoom_meeting_id)}
                        className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 rounded-xl text-xs font-mono transition-colors"
                        title="Klik untuk menyalin Meeting ID"
                      >
                        <span className="text-blue-200 font-sans">ID:</span>
                        <span className="font-bold">{cfg.zoom_meeting_id}</span>
                        {copiedField === `mid_${cfg.group_id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-blue-200" />
                        )}
                      </button>
                    )}
                    {cfg.zoom_passcode && (
                      <button
                        type="button"
                        onClick={() => copyText(`pass_${cfg.group_id}`, cfg.zoom_passcode)}
                        className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 rounded-xl text-xs font-mono transition-colors"
                        title="Klik untuk menyalin Passcode"
                      >
                        <span className="text-blue-200 font-sans">Passcode:</span>
                        <span className="font-bold">{cfg.zoom_passcode}</span>
                        {copiedField === `pass_${cfg.group_id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-blue-200" />
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {cfg.zoom_url ? (
                <a
                  href={cfg.zoom_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-sm px-6 py-3.5 rounded-2xl shadow-lg shadow-emerald-900/30 transition-all active:scale-95 flex-shrink-0"
                >
                  <Video className="w-5 h-5" />
                  Gabung Zoom Sekarang
                  <ExternalLink className="w-4 h-4 opacity-80" />
                </a>
              ) : (
                <div className="px-4 py-3 rounded-2xl bg-white/10 border border-white/15 text-xs text-blue-100 text-center">
                  Link Zoom akan aktif menjelang sesi dimulai
                </div>
              )}
            </div>

            {cfg.announcement && (
              <div className="bg-white/10 border border-white/15 rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs text-blue-50 leading-relaxed">
                <Megaphone className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
                <span>{cfg.announcement}</span>
              </div>
            )}
          </motion.div>
        ))}

      {/* Daftar Pertemuan (Modul PDF, Rekaman bagi Online, & Drilling Tertaut) */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xl font-black text-slate-900 tracking-tight">
              {isOfflineOnly ? 'Modul Materi & Drilling Pertemuan' : 'Materi, Rekaman & Drilling Pertemuan'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isOfflineOnly
                ? 'Pelajari ulang ringkasan PDF dan langsung kerjakan latihan drilling CAT per sesi'
                : 'Akses ulang modul PDF, video rekaman, dan latihan drilling CAT tiap sesi kapan saja'}
            </p>
          </div>

          {availableCategories.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setCategoryFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  categoryFilter === 'ALL'
                    ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Semua ({sessions.length})
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredSessions.length === 0 ? (
          <div className="text-center py-14 bg-white rounded-3xl border border-dashed border-slate-200">
            <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-600 font-semibold text-sm">
              {isOfflineOnly
                ? 'Belum ada modul materi yang dipublikasikan'
                : 'Belum ada materi pertemuan yang dipublikasikan'}
            </p>
            <p className="text-slate-400 text-xs mt-1">
              {isOfflineOnly
                ? 'Modul PDF dan latihan drilling akan muncul di sini setelah sesi kelas berlangsung.'
                : 'Materi PDF, rekaman, dan latihan drilling akan muncul di sini setelah sesi berlangsung.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredSessions.map((session, idx) => {
              const catKey = (session.category || 'UMUM').toUpperCase();
              const style = CATEGORY_STYLE[catKey] ?? CATEGORY_STYLE.UMUM;
              const hasPdf = Boolean(session.material_pdf_url?.trim());
              const hasVideo = !isOfflineOnly && Boolean(session.recording_url?.trim());

              // Validasi paket drilling tertaut
              const linkedPkg = extractLinkedPackage(session.linked_package);
              const hasLinkedId = Boolean(session.linked_package_id);
              const pkgTargets = normalizeGroups(linkedPkg?.target_groups);
              const pkgMatchesUser =
                Boolean(linkedPkg?.is_active) &&
                pkgTargets.some((t) => allowedTargets.includes(t));

              // Tampilkan tombol drilling aktif bila cocok grup; tampilkan "Belum Dibuka" bila linked_package_id ada tapi nonaktif (null akibat RLS)
              const showActiveDrilling = Boolean(linkedPkg && pkgMatchesUser);
              const showPendingDrilling = hasLinkedId && !linkedPkg;
              const completionInfo = linkedPkg ? bestScoreByPackageId[linkedPkg.id] : undefined;

              return (
                <motion.div
                  key={session.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx * 0.04, 0.25) }}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col justify-between"
                >
                  <div className={`h-1 w-full ${style.accent}`} />

                  <div className="p-5 space-y-3 flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-black px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                          Pertemuan {session.meeting_number}
                        </span>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${style.badge}`}>
                          {catKey}
                        </span>
                      </div>

                      {completionInfo ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Selesai • Skor {completionInfo.bestScore}
                        </span>
                      ) : hasPdf || hasVideo || showActiveDrilling ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Tersedia
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400">Segera Hadir</span>
                      )}
                    </div>

                    <h4 className="font-bold text-slate-900 text-base leading-snug">{session.title}</h4>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      {session.schedule_text && (
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {session.schedule_text}
                        </span>
                      )}
                      {session.tutor_name && (
                        <span className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          {session.tutor_name}
                        </span>
                      )}
                    </div>

                    {session.notes && (
                      <p className="text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2 border border-slate-100 leading-relaxed">
                        {session.notes}
                      </p>
                    )}
                  </div>

                  {/* Area Aksi: Materi PDF (+ Rekaman khusus Online) & Paket Drilling Tertaut */}
                  <div className="px-5 pb-5 pt-2 space-y-2.5">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="button"
                        disabled={!hasPdf}
                        onClick={() =>
                          handleOpenMedia(
                            `Materi PDF — Pertemuan ${session.meeting_number}: ${session.title}`,
                            session.material_pdf_url,
                            'pdf'
                          )
                        }
                        className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors ${
                          hasPdf
                            ? isOfflineOnly
                              ? 'bg-[#1e3a8a] hover:bg-[#152961] text-white border-[#1e3a8a] shadow-sm'
                              : 'bg-blue-50 hover:bg-blue-100 text-[#1e3a8a] border-blue-200'
                            : 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                        }`}
                      >
                        <FileText className="w-4 h-4" />
                        {hasPdf ? 'Buka Materi PDF' : 'PDF Belum Tersedia'}
                      </button>

                      {!isOfflineOnly && (
                        <button
                          type="button"
                          disabled={!hasVideo}
                          onClick={() =>
                            handleOpenMedia(
                              `Rekaman — Pertemuan ${session.meeting_number}: ${session.title}`,
                              session.recording_url || '',
                              'video'
                            )
                          }
                          className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            hasVideo
                              ? 'bg-[#1e3a8a] hover:bg-[#152961] text-white shadow-sm'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <PlayCircle className="w-4 h-4" />
                          {hasVideo ? 'Tonton Rekaman' : 'Rekaman Belum Tersedia'}
                        </button>
                      )}
                    </div>

                    {/* Kartu Mini Drilling Tertaut */}
                    {showActiveDrilling && linkedPkg && (
                      <div className="pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setSelectedPkg(linkedPkg as unknown as ExamPackage)}
                          className="w-full group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-indigo-50/80 hover:bg-indigo-600 border border-indigo-200/80 hover:border-indigo-600 transition-all text-left"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-white group-hover:bg-white/15 border border-indigo-100 group-hover:border-white/20 flex items-center justify-center flex-shrink-0 transition-colors">
                              <Target className="w-4 h-4 text-indigo-600 group-hover:text-white" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] font-black uppercase tracking-wider text-indigo-600 group-hover:text-indigo-100 flex items-center gap-1.5">
                                <span>{completionInfo ? 'Ulangi Latihan CAT' : 'Latihan Soal Terpadu'}</span>
                                {linkedPkg.duration_minutes ? (
                                  <span className="inline-flex items-center gap-0.5 font-semibold opacity-85">
                                    • <Clock className="w-2.5 h-2.5" /> {linkedPkg.duration_minutes}m
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-xs font-bold text-slate-800 group-hover:text-white truncate">
                                {linkedPkg.name}
                              </p>
                            </div>
                          </div>

                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white group-hover:bg-white/15 text-indigo-700 group-hover:text-white border border-indigo-200/70 group-hover:border-white/20 flex-shrink-0 transition-colors">
                            <Key className="w-3 h-3" />
                            <span>{completionInfo ? 'Ulangi' : 'Kerjakan'}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      </div>
                    )}

                    {showPendingDrilling && (
                      <div className="pt-2 border-t border-slate-100">
                        <div className="w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/70 text-slate-400 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <Lock className="w-3.5 h-3.5" />
                            Paket Drilling Pertemuan Ini Belum Dibuka
                          </span>
                          <span className="text-[10px] font-bold uppercase tracking-wider">Menunggu Admin</span>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Pratinjau Google Drive (PDF & Video) + Tombol Cadangan Buka di Tab Baru */}
      <AnimatePresence>
        {preview && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPreview(null)}
              className="fixed inset-0 bg-slate-900/75 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="bg-white rounded-3xl w-full max-w-4xl h-[82vh] flex flex-col overflow-hidden relative z-10 shadow-2xl border border-slate-200"
            >
              <div className="px-4 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {preview.type === 'video' ? (
                    <PlayCircle className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                  ) : (
                    <FileText className="w-5 h-5 text-blue-400 flex-shrink-0" />
                  )}
                  <h3 className="text-xs sm:text-sm font-bold truncate">{preview.title}</h3>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <a
                    href={preview.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Buka di Google Drive</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="p-1.5 bg-white/10 hover:bg-white/20 rounded-xl text-slate-200 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-slate-950 relative">
                <iframe
                  src={preview.embedUrl}
                  title={preview.title}
                  className="w-full h-full border-0"
                  allow="autoplay; fullscreen"
                  allowFullScreen
                />
              </div>

              <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Jika tampilan tidak muncul di HP, klik tombol &ldquo;Buka di Google Drive&rdquo; di pojok kanan atas.</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Token untuk Paket Drilling Tertaut */}
      <AnimatePresence>
        {selectedPkg && (
          <TokenGate
            pkg={selectedPkg}
            onSuccess={handleTokenSuccess}
            onClose={() => setSelectedPkg(null)}
          />
        )}
      </AnimatePresence>

      {/* Loading Overlay Saat Memuat Soal Drilling */}
      <AnimatePresence>
        {starting && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-white/80 backdrop-blur-sm z-50 flex flex-col items-center justify-center gap-4"
          >
            <div className="w-12 h-12 border-4 border-[#1e3a8a] border-t-transparent rounded-full animate-spin" />
            <p className="text-[#1e3a8a] font-semibold text-sm">Memuat soal latihan...</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
