import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Trash2,
  CreditCard as Edit3,
  Check,
  X,
  RefreshCw,
  Copy,
  Files,
  ToggleLeft,
  ToggleRight,
  CheckCircle2,
  BarChart2,
  ChevronDown,
  GraduationCap,
  BookOpen,
  Calculator,
  Users,
  MonitorPlay,
  Clock,
  Target,
  Lock,
  Unlock,
  Tag,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldCheck,
  Layers,
  AlertCircle
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ExamPackage,
  PackageType,
  PackageTargetGroup,
  AccessGroup,
  PACKAGE_TARGET_OPTIONS,
  USER_GROUP_OPTIONS
} from '../../types';
import { supabase } from '../../lib/supabase';
import { useApp } from '../../context/AppContext';
import { EXAM_CONFIGS } from '../../data/mockData';

interface QuestionCounts {
  TIU: number;
  TWK: number;
  TKP: number;
}

type PerPackageCounts = Record<string, QuestionCounts>;

interface PackageStatRow {
  package_id: string;
  tiu_count: number | string;
  twk_count: number | string;
  tkp_count: number | string;
}

interface CloneRpcRow {
  id: string;
  name: string;
  token: string;
  target_groups: string[];
  is_active: boolean;
  allow_review: boolean;
  copied_questions: number;
}

interface CloneSuccessInfo {
  id: string;
  name: string;
  token: string;
  targetGroups: string[];
  isActive: boolean;
  copiedQuestions: number;
}

const PKG_TYPES: PackageType[] = ['FULL', 'MINI_TWK', 'MINI_TIU', 'MINI_TKP', 'TO_SUBKATEGORI'];

const TYPE_LABELS: Record<string, string> = {
  MINI_TIU: 'Mini Tryout TIU',
  TIU: 'Mini Tryout TIU',
  MINI_TWK: 'Mini Tryout TWK',
  TWK: 'Mini Tryout TWK',
  MINI_TKP: 'Mini Tryout TKP',
  TKP: 'Mini Tryout TKP',
  TO_SUBKATEGORI: 'Drilling Sub-Kategori',
  FULL: 'Full CAT Simulation',
};

const TYPE_COLORS: Record<string, string> = {
  MINI_TIU: 'bg-blue-100 text-blue-700',
  TIU: 'bg-blue-100 text-blue-700',
  MINI_TWK: 'bg-emerald-100 text-emerald-700',
  TWK: 'bg-emerald-100 text-emerald-700',
  MINI_TKP: 'bg-amber-100 text-amber-700',
  TKP: 'bg-amber-100 text-amber-700',
  TO_SUBKATEGORI: 'bg-purple-100 text-purple-700',
  FULL: 'bg-[#1e3a8a]/10 text-[#1e3a8a]',
};

function normalizePkgType(rawType?: string): PackageType {
  const upper = String(rawType ?? 'FULL').toUpperCase();
  if (upper === 'MINI_TIU' || upper === 'TIU') return 'MINI_TIU';
  if (upper === 'MINI_TWK' || upper === 'TWK') return 'MINI_TWK';
  if (upper === 'MINI_TKP' || upper === 'TKP') return 'MINI_TKP';
  if (upper === 'TO_SUBKATEGORI') return 'TO_SUBKATEGORI';
  return 'FULL';
}

function getPkgTargetGroups(pkg: ExamPackage): PackageTargetGroup[] {
  if (Array.isArray(pkg.target_groups) && pkg.target_groups.length > 0) {
    return pkg.target_groups as PackageTargetGroup[];
  }
  return ['SEMUA'];
}

function isPkgVisibleToGroup(pkg: ExamPackage, group: AccessGroup): boolean {
  const targets = getPkgTargetGroups(pkg);
  return targets.includes('SEMUA') || targets.includes(group);
}

function getDefaultDurationForType(type: PackageType): number {
  if (type === 'MINI_TIU') return EXAM_CONFIGS.TIU.timeMinutes;
  if (type === 'MINI_TWK') return EXAM_CONFIGS.TWK.timeMinutes;
  if (type === 'MINI_TKP') return EXAM_CONFIGS.TKP.timeMinutes;
  if (type === 'TO_SUBKATEGORI') return 25;
  return EXAM_CONFIGS.FULL.timeMinutes;
}

function generateToken() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function getSuggestedCloneTargets(pkg: ExamPackage): PackageTargetGroup[] {
  const current = getPkgTargetGroups(pkg);
  const hasB2Option = PACKAGE_TARGET_OPTIONS.some((o) => String(o.id) === 'ONLINE_B2');
  if (
    hasB2Option &&
    current.length === 1 &&
    String(current[0]).toUpperCase() === 'ONLINE_B1'
  ) {
    return ['ONLINE_B2' as PackageTargetGroup];
  }
  return current;
}

const emptyForm = {
  name: '',
  description: '',
  package_type: 'FULL' as PackageType,
  token: generateToken(),
  auto_refresh_token: false,
  is_active: true,
  duration_minutes: EXAM_CONFIGS.FULL.timeMinutes,
  target_groups: ['SEMUA'] as PackageTargetGroup[],
  is_teaser: false,
  allow_review: true,
  allow_retake: true,
  is_locked: false,
};

const CATEGORY_GROUPS: {
  type: PackageType;
  label: string;
  Icon: LucideIcon;
  iconBg: string;
  iconColor: string;
  color: string;
  border: string;
  headerBg: string;
}[] = [
  { type: 'FULL', label: 'Full Simulasi CAT', Icon: GraduationCap, iconBg: 'bg-[#1e3a8a]/10', iconColor: 'text-[#1e3a8a]', color: 'text-[#1e3a8a]', border: 'border-[#1e3a8a]/20', headerBg: 'bg-[#1e3a8a]/5' },
  { type: 'MINI_TWK', label: 'Mini Tryout TWK', Icon: BookOpen, iconBg: 'bg-emerald-100', iconColor: 'text-emerald-600', color: 'text-emerald-700', border: 'border-emerald-200', headerBg: 'bg-emerald-50' },
  { type: 'MINI_TIU', label: 'Mini Tryout TIU', Icon: Calculator, iconBg: 'bg-blue-100', iconColor: 'text-blue-600', color: 'text-blue-700', border: 'border-blue-200', headerBg: 'bg-blue-50' },
  { type: 'MINI_TKP', label: 'Mini Tryout TKP', Icon: Users, iconBg: 'bg-amber-100', iconColor: 'text-amber-600', color: 'text-amber-700', border: 'border-amber-200', headerBg: 'bg-amber-50' },
  { type: 'TO_SUBKATEGORI', label: 'Drilling Sub-Kategori (Mikro)', Icon: Target, iconBg: 'bg-purple-100', iconColor: 'text-purple-600', color: 'text-purple-700', border: 'border-purple-200', headerBg: 'bg-purple-50' },
];

interface ActivePackagesSummaryProps {
  packages: ExamPackage[];
  toggleActive: (pkg: ExamPackage) => void;
  toggleLocked: (pkg: ExamPackage) => void;
  toggleAllowReview: (pkg: ExamPackage) => void;
  startEdit: (pkg: ExamPackage) => void;
  startClone: (pkg: ExamPackage) => void;
}

function ActivePackagesSummary({
  packages,
  toggleActive,
  toggleLocked,
  toggleAllowReview,
  startEdit,
  startClone,
}: ActivePackagesSummaryProps) {
  const [open, setOpen] = useState(true);
  const [groupFilter, setGroupFilter] = useState<'ALL' | AccessGroup>('ALL');

  const activePackages = packages.filter((p) => p.is_active);
  const filteredActive =
    groupFilter === 'ALL'
      ? activePackages
      : activePackages.filter((p) => isPkgVisibleToGroup(p, groupFilter));

  const categoryCounts = CATEGORY_GROUPS.map((cat) => ({
    ...cat,
    count: filteredActive.filter((p) => normalizePkgType(p.package_type) === cat.type).length,
  })).filter((c) => c.count > 0);

  return (
    <div className="bg-white rounded-2xl border border-emerald-200/80 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-4 bg-emerald-50/50 hover:bg-emerald-50/80 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 flex items-center justify-center flex-shrink-0">
            <Layers className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-left min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-bold text-gray-800">Ringkasan Paket Aktif &amp; Target Peserta</p>
              <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
                {activePackages.length} Aktif
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Pantau cepat paket apa saja yang sedang tampil di dashboard masing-masing grup peserta
            </p>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-gray-500 flex-shrink-0 transition-transform duration-300 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="active-summary-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 pt-4 border-t border-emerald-100 space-y-4">
              {/* Filter Simulasi Pandangan per Grup Peserta */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mr-1 flex items-center gap-1">
                    <Tag className="w-3 h-3" /> Lihat per Grup:
                  </span>
                  <button
                    type="button"
                    onClick={() => setGroupFilter('ALL')}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                      groupFilter === 'ALL'
                        ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    Semua Aktif ({activePackages.length})
                  </button>
                  {USER_GROUP_OPTIONS.map((grp) => {
                    const countForGrp = activePackages.filter((p) => isPkgVisibleToGroup(p, grp.id)).length;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => setGroupFilter(grp.id)}
                        className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                          groupFilter === grp.id
                            ? grp.activeBtnClass
                            : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        {grp.shortLabel} ({countForGrp})
                      </button>
                    );
                  })}
                </div>
                {groupFilter !== 'ALL' && (
                  <p className="text-[11px] text-gray-500">
                    Menampilkan seluruh paket aktif yang saat ini terlihat oleh akun{' '}
                    <strong>{USER_GROUP_OPTIONS.find((g) => g.id === groupFilter)?.label}</strong>{' '}
                    (termasuk paket bertarget <em>Semua Peserta</em>).
                  </p>
                )}
              </div>

              {/* Ringkasan Hitungan per Kategori Paket */}
              {categoryCounts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {categoryCounts.map((cat) => (
                    <span
                      key={cat.type}
                      className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg border ${cat.headerBg} ${cat.border} ${cat.color}`}
                    >
                      <cat.Icon className="w-3.5 h-3.5" />
                      <span>{cat.label}:</span>
                      <span className="bg-white/80 px-1.5 py-0.2 rounded-md">{cat.count}</span>
                    </span>
                  ))}
                </div>
              )}

              {/* Daftar Paket Aktif */}
              {filteredActive.length === 0 ? (
                <div className="text-center py-6 bg-gray-50 rounded-xl border border-dashed border-gray-200">
                  <p className="text-xs font-semibold text-gray-500">
                    Tidak ada paket yang sedang aktif untuk filter ini.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden max-h-[300px] overflow-y-auto scrollbar-thin">
                  {filteredActive.map((pkg) => {
                    const normType = normalizePkgType(pkg.package_type);
                    const pkgTargets = getPkgTargetGroups(pkg);
                    const isLocked = Boolean(pkg.is_locked);
                    const isReviewAllowed = pkg.allow_review !== false;
                    const isRetakeAllowed = pkg.allow_retake !== false;

                    return (
                      <div
                        key={pkg.id}
                        className="px-3.5 py-3 bg-white hover:bg-gray-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${TYPE_COLORS[normType] ?? 'bg-gray-100 text-gray-700'}`}>
                              {TYPE_LABELS[normType] ?? pkg.package_type}
                            </span>
                            <p className="text-sm font-bold text-gray-800 truncate">{pkg.name}</p>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-semibold text-gray-400">Peserta:</span>
                            {pkgTargets.map((t) => {
                              const opt = PACKAGE_TARGET_OPTIONS.find((o) => o.id === t);
                              return (
                                <span
                                  key={t}
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${opt?.badgeClass ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}
                                >
                                  {opt?.shortLabel ?? t}
                                </span>
                              );
                            })}
                            {isLocked && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                                <Lock className="w-2.5 h-2.5" /> Terkunci (Menunggu Jadwal)
                              </span>
                            )}
                            {!isReviewAllowed && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                <EyeOff className="w-2.5 h-2.5" /> Pembahasan Terkunci
                              </span>
                            )}
                            {!isRetakeAllowed && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                <ShieldCheck className="w-2.5 h-2.5" /> 1x
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => toggleLocked(pkg)}
                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                              isLocked
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                            title={
                              isLocked
                                ? 'Paket sedang dikunci sementara — Klik untuk membuka agar bisa dimulai peserta'
                                : 'Paket terbuka — Klik untuk mengunci sementara (tampil tergembok di dashboard)'
                            }
                          >
                            {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                            <span>{isLocked ? 'Buka Kunci' : 'Kunci'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleAllowReview(pkg)}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                              isReviewAllowed
                                ? 'bg-sky-50 hover:bg-sky-100 text-sky-600'
                                : 'bg-rose-50 hover:bg-rose-100 text-rose-600'
                            }`}
                            title={isReviewAllowed ? 'Pembahasan Terbuka' : 'Pembahasan Terkunci'}
                          >
                            {isReviewAllowed ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => startClone(pkg)}
                            className="w-7 h-7 bg-violet-50 hover:bg-violet-100 text-violet-600 rounded-lg flex items-center justify-center transition-colors"
                            title="Duplikat paket + seluruh soal ke grup/batch lain"
                          >
                            <Files className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => startEdit(pkg)}
                            className="w-7 h-7 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center transition-colors"
                            title="Edit paket"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleActive(pkg)}
                            className="w-7 h-7 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 rounded-lg flex items-center justify-center transition-colors"
                            title="Nonaktifkan paket"
                          >
                            <ToggleRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface PackageCategoryListProps {
  packages: ExamPackage[];
  perPkgCounts: PerPackageCounts;
  copiedId: string;
  copyToken: (pkg: ExamPackage) => void;
  updateToken: (pkg: ExamPackage, token: string) => void;
  toggleActive: (pkg: ExamPackage) => void;
  toggleLocked: (pkg: ExamPackage) => void;
  toggleAllowReview: (pkg: ExamPackage) => void;
  startEdit: (pkg: ExamPackage) => void;
  startClone: (pkg: ExamPackage) => void;
  setDeleteId: (id: string) => void;
}

function PackageCategoryList({
  packages,
  perPkgCounts,
  copiedId,
  copyToken,
  updateToken,
  toggleActive,
  toggleLocked,
  toggleAllowReview,
  startEdit,
  startClone,
  setDeleteId
}: PackageCategoryListProps) {
  const [openCategories, setOpenCategories] = useState<Set<PackageType>>(new Set());
  const navigate = useNavigate();

  const toggleCategory = (type: PackageType) => {
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  };

  return (
    <div className="space-y-2">
      {CATEGORY_GROUPS.map(({ type, label, Icon, iconBg, iconColor, color, border, headerBg }) => {
        const group = packages.filter((p) => normalizePkgType(p.package_type) === type);
        if (group.length === 0) return null;
        const activeInGroup = group.filter((p) => p.is_active).length;
        const isOpen = openCategories.has(type);

        return (
          <div key={type} className={`rounded-2xl border ${border} overflow-hidden bg-white shadow-sm`}>
            <button
              type="button"
              onClick={() => toggleCategory(type)}
              className={`w-full flex items-center justify-between px-4 py-3.5 ${headerBg} hover:brightness-95 transition-all`}
            >
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className={`w-7 h-7 rounded-lg ${iconBg} flex items-center justify-center flex-shrink-0`}>
                  <Icon className={`w-4 h-4 ${iconColor}`} />
                </div>
                <span className={`text-sm font-bold ${color}`}>{label}</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/70 ${color}`}>
                  {group.length} paket
                </span>
                {activeInGroup > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200/80">
                    {activeInGroup} aktif
                  </span>
                )}
              </div>
              <ChevronDown className={`w-4 h-4 ${color} opacity-70 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  key={`body-${type}`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.26, ease: [0.4, 0, 0.2, 1] }}
                  className="overflow-hidden"
                >
                  <div
                    className="overflow-y-auto scrollbar-thin divide-y divide-gray-50"
                    style={{ maxHeight: '420px' }}
                  >
                    {group.map((pkg) => {
                      const normType = normalizePkgType(pkg.package_type);
                      const counts = perPkgCounts[pkg.id] ?? { TIU: 0, TWK: 0, TKP: 0 };
                      const totalActualQuestions = counts.TIU + counts.TWK + counts.TKP;
                      const pkgTargets = getPkgTargetGroups(pkg);
                      const isLocked = Boolean(pkg.is_locked);
                      const isReviewAllowed = pkg.allow_review !== false;
                      const isRetakeAllowed = pkg.allow_retake !== false;

                      const examType = normType === 'MINI_TIU'
                        ? 'TIU'
                        : normType === 'MINI_TWK'
                          ? 'TWK'
                          : normType === 'MINI_TKP'
                            ? 'TKP'
                            : 'FULL';
                      const config = EXAM_CONFIGS[examType as keyof typeof EXAM_CONFIGS] ?? EXAM_CONFIGS.FULL;

                      const displayQuestionCount = normType === 'TO_SUBKATEGORI'
                        ? (totalActualQuestions > 0 ? totalActualQuestions : 'Fleksibel')
                        : config.questionCount;

                      const displayDuration = pkg.duration_minutes ? pkg.duration_minutes : getDefaultDurationForType(normType);

                      return (
                        <div key={pkg.id} className="px-4 py-4 hover:bg-gray-50/60 transition-colors">
                          <div className="flex items-start gap-4">
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${pkg.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                                  {pkg.is_active ? 'Aktif' : 'Nonaktif'}
                                </span>
                                {pkgTargets.map((t) => {
                                  const opt = PACKAGE_TARGET_OPTIONS.find((o) => o.id === t);
                                  return (
                                    <span
                                      key={t}
                                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${opt?.badgeClass ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}
                                    >
                                      {opt?.shortLabel ?? t}
                                    </span>
                                  );
                                })}
                                {isLocked && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                                    <Lock className="w-2.5 h-2.5" /> Terkunci (Menunggu Jadwal)
                                  </span>
                                )}
                                {!isReviewAllowed && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                    <EyeOff className="w-2.5 h-2.5" /> Pembahasan Terkunci
                                  </span>
                                )}
                                {!isRetakeAllowed && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                    <ShieldCheck className="w-2.5 h-2.5" /> 1x Pengerjaan
                                  </span>
                                )}
                                {pkg.is_teaser && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                    <Lock className="w-2.5 h-2.5" /> Teaser Umum
                                  </span>
                                )}
                              </div>
                              <h3 className="font-semibold text-gray-800 mb-1 text-sm">{pkg.name}</h3>
                              {pkg.description && <p className="text-xs text-gray-400 mb-2">{pkg.description}</p>}
                              <div className="flex flex-wrap items-center gap-2.5">
                                <div className="flex items-center gap-1.5 bg-gray-50 rounded-xl px-2.5 py-1.5">
                                  <span className="text-xs text-gray-400">Token:</span>
                                  <span className="font-mono font-bold text-gray-800 tracking-widest text-xs">{pkg.token}</span>
                                  <button type="button" onClick={() => copyToken(pkg)} className="text-gray-400 hover:text-[#1e3a8a] transition-colors" title="Salin token">
                                    {copiedId === pkg.id ? <Check className="w-3.5 h-3.5 text-[#10b981]" /> : <Copy className="w-3.5 h-3.5" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateToken(pkg, generateToken())}
                                    className="text-gray-400 hover:text-[#1e3a8a] transition-colors"
                                    title="Acak token baru secara manual"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <span className="text-xs font-medium text-gray-500 bg-gray-50 px-2 py-1 rounded-lg border border-gray-100">
                                  {displayQuestionCount} soal
                                </span>
                                <span className="flex items-center gap-1 text-xs font-medium text-[#1e3a8a] bg-blue-50 px-2 py-1 rounded-lg border border-blue-100">
                                  <Clock className="w-3 h-3" />
                                  {displayDuration} menit
                                </span>
                                <QuestionCountBadge pkg={pkg} counts={counts} />
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap justify-end">
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/pembahasan-kelas/${pkg.id}`)}
                                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg transition-colors border border-indigo-100 shadow-sm"
                                title="Buka Mode Proyektor untuk Pembahasan Kelas"
                              >
                                <MonitorPlay className="w-3.5 h-3.5" />
                                <span className="text-xs font-bold hidden sm:block">Bahas Kelas</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleLocked(pkg)}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                                  isLocked
                                    ? 'bg-amber-100 hover:bg-amber-200 text-amber-800'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-500'
                                }`}
                                title={
                                  isLocked
                                    ? 'Paket Terkunci Sementara — Klik untuk membuka kunci jadwal'
                                    : 'Paket Terbuka — Klik untuk mengunci sementara (tampil tergembok di dashboard)'
                                }
                              >
                                {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleAllowReview(pkg)}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                                  isReviewAllowed
                                    ? 'bg-sky-50 hover:bg-sky-100 text-sky-600'
                                    : 'bg-rose-50 hover:bg-rose-100 text-rose-600'
                                }`}
                                title={
                                  isReviewAllowed
                                    ? 'Pembahasan Terbuka — Klik untuk mengunci pembahasan peserta'
                                    : 'Pembahasan Terkunci — Klik untuk membuka pembahasan bagi seluruh peserta'
                                }
                              >
                                {isReviewAllowed ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleActive(pkg)}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${pkg.is_active ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-600' : 'bg-gray-100 hover:bg-gray-200 text-gray-500'}`}
                                title={pkg.is_active ? 'Nonaktifkan paket' : 'Aktifkan paket'}
                              >
                                {pkg.is_active ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => startClone(pkg)}
                                className="w-7 h-7 bg-violet-50 hover:bg-violet-100 text-violet-600 rounded-lg flex items-center justify-center transition-colors"
                                title="Duplikat paket + seluruh soal ke grup/batch lain"
                              >
                                <Files className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(pkg)}
                                className="w-7 h-7 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center transition-colors"
                                title="Edit paket"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteId(pkg.id)}
                                className="w-7 h-7 bg-red-50 hover:bg-red-100 text-red-500 rounded-lg flex items-center justify-center transition-colors"
                                title="Hapus paket"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

export default function PackageManager() {
  const { state } = useApp();
  const [packages, setPackages] = useState<ExamPackage[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string>('');
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');
  const [perPkgCounts, setPerPkgCounts] = useState<PerPackageCounts>({});

  // State Modal Duplikat Paket (RPC clone_exam_package)
  const [cloneSourcePkg, setCloneSourcePkg] = useState<ExamPackage | null>(null);
  const [cloneName, setCloneName] = useState('');
  const [cloneTargets, setCloneTargets] = useState<PackageTargetGroup[]>(['SEMUA']);
  const [cloneIsActive, setCloneIsActive] = useState(false);
  const [cloneAllowReview, setCloneAllowReview] = useState(false);
  const [cloneToken, setCloneToken] = useState('');
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState('');
  const [cloneSuccess, setCloneSuccess] = useState<CloneSuccessInfo | null>(null);

  async function load() {
    try {
      const [pkgRes, statsRes] = await Promise.all([
        supabase.rpc('get_admin_exam_packages'),
        supabase.rpc('get_admin_package_stats'),
      ]);

      if (pkgRes.error) {
        console.error('Gagal memuat paket via RPC Admin:', pkgRes.error);
        return;
      }

      const pkgList = (pkgRes.data ?? []) as ExamPackage[];
      setPackages(pkgList);

      const counts: PerPackageCounts = {};
      pkgList.forEach((p) => {
        counts[p.id] = { TIU: 0, TWK: 0, TKP: 0 };
      });

      if (!statsRes.error && Array.isArray(statsRes.data)) {
        (statsRes.data as PackageStatRow[]).forEach((row) => {
          if (counts[row.package_id]) {
            counts[row.package_id] = {
              TIU: Number(row.tiu_count) || 0,
              TWK: Number(row.twk_count) || 0,
              TKP: Number(row.tkp_count) || 0,
            };
          }
        });
      } else if (statsRes.error) {
        console.error('Gagal memuat statistik soal via RPC Admin:', statsRes.error);
      }

      setPerPkgCounts(counts);
    } catch (err) {
      console.error(err);
    } finally {
      setInitialLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function toggleTargetGroup(target: PackageTargetGroup) {
    setForm((prev) => {
      const curr = prev.target_groups;
      let next: PackageTargetGroup[];

      if (target === 'SEMUA') {
        next = ['SEMUA'];
      } else {
        const withoutAll = curr.filter((g) => g !== 'SEMUA');
        if (withoutAll.includes(target)) {
          next = withoutAll.filter((g) => g !== target);
          if (next.length === 0) next = ['SEMUA'];
        } else {
          next = [...withoutAll, target];
        }
      }

      const openToUmum = next.includes('SEMUA') || next.includes('UMUM');
      return {
        ...prev,
        target_groups: next,
        is_teaser: openToUmum ? false : prev.is_teaser,
      };
    });
  }

  function toggleCloneTargetGroup(target: PackageTargetGroup) {
    setCloneTargets((prev) => {
      if (target === 'SEMUA') return ['SEMUA'];
      const withoutAll = prev.filter((g) => g !== 'SEMUA');
      if (withoutAll.includes(target)) {
        const filtered = withoutAll.filter((g) => g !== target);
        return filtered.length > 0 ? filtered : ['SEMUA'];
      }
      return [...withoutAll, target];
    });
  }

  function openCloneModal(pkg: ExamPackage) {
    const suggestedTargets = getSuggestedCloneTargets(pkg);
    const isMovingToB2 =
      suggestedTargets.length === 1 &&
      String(suggestedTargets[0]).toUpperCase() === 'ONLINE_B2' &&
      !getPkgTargetGroups(pkg).includes('ONLINE_B2' as PackageTargetGroup);
    const normType = normalizePkgType(pkg.package_type);

    setCloneSourcePkg(pkg);
    setCloneName(isMovingToB2 ? `${pkg.name} — Batch 2` : `${pkg.name} (Salinan)`);
    setCloneTargets(suggestedTargets);
    setCloneIsActive(false);
    setCloneAllowReview(normType === 'FULL' ? false : pkg.allow_review !== false);
    setCloneToken(generateToken());
    setCloneError('');
  }

  function closeCloneModal() {
    if (cloning) return;
    setCloneSourcePkg(null);
    setCloneError('');
  }

  async function handleConfirmClone(e: React.FormEvent) {
    e.preventDefault();
    if (!cloneSourcePkg || cloning) return;

    const cleanName = cloneName.trim();
    if (!cleanName) {
      setCloneError('Nama paket hasil duplikat tidak boleh kosong.');
      return;
    }

    const cleanToken = cloneToken.replace(/\D/g, '').slice(0, 6);
    setCloning(true);
    setCloneError('');

    try {
      const { data, error } = await supabase.rpc('clone_exam_package', {
        p_source_package_id: cloneSourcePkg.id,
        p_new_name: cleanName,
        p_target_groups: cloneTargets.length > 0 ? cloneTargets : ['SEMUA'],
        p_is_active: cloneIsActive,
        p_allow_review: cloneAllowReview,
        p_new_token: cleanToken.length === 6 ? cleanToken : null,
      });

      if (error) {
        console.error('Gagal menduplikasi paket via RPC:', error);
        setCloneError(
          error.message || 'Gagal menduplikasi paket. Pastikan fungsi SQL clone_exam_package sudah terpasang di Supabase.'
        );
        return;
      }

      const row = (Array.isArray(data) ? data[0] : data) as CloneRpcRow | undefined;

      setCloneSourcePkg(null);
      setCloneSuccess({
        id: row?.id ?? '',
        name: row?.name ?? cleanName,
        token: row?.token ?? cleanToken,
        targetGroups: Array.isArray(row?.target_groups) ? row.target_groups : cloneTargets,
        isActive: row?.is_active ?? cloneIsActive,
        copiedQuestions: Number(row?.copied_questions ?? 0),
      });

      await load();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      console.error('Error tak terduga saat kloning paket:', err);
      setCloneError(err?.message || 'Terjadi kendala saat menduplikasi paket.');
    } finally {
      setCloning(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const openToUmum = form.target_groups.includes('SEMUA') || form.target_groups.includes('UMUM');
    const payload = {
      ...form,
      auto_refresh_token: false,
      target_groups: form.target_groups.length > 0 ? form.target_groups : ['SEMUA'],
      is_teaser: openToUmum ? false : form.is_teaser,
      allow_review: form.allow_review,
      allow_retake: form.allow_retake,
      is_locked: form.is_locked,
      created_by: state.profile?.id,
      token_updated_at: new Date().toISOString(),
    };

    const { error } = editId
      ? await supabase.from('exam_packages').update(payload).eq('id', editId)
      : await supabase.from('exam_packages').insert(payload);

    if (error) {
      console.error('Gagal menyimpan paket ujian:', error);
    }

    setSaving(false);
    setShowForm(false);
    setEditId('');
    setForm({ ...emptyForm, token: generateToken() });
    load();
  }

  function startEdit(pkg: ExamPackage) {
    const normType = normalizePkgType(pkg.package_type);
    const defaultDuration = getDefaultDurationForType(normType);

    setForm({
      name: pkg.name ?? '',
      description: pkg.description ?? '',
      package_type: normType,
      token: pkg.token ?? '',
      auto_refresh_token: false,
      is_active: pkg.is_active,
      duration_minutes: pkg.duration_minutes ? pkg.duration_minutes : defaultDuration,
      target_groups: getPkgTargetGroups(pkg),
      is_teaser: Boolean(pkg.is_teaser),
      allow_review: pkg.allow_review !== false,
      allow_retake: pkg.allow_retake !== false,
      is_locked: Boolean(pkg.is_locked),
    });
    setEditId(pkg.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function updateToken(pkg: ExamPackage, newToken: string) {
    setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, token: newToken } : p)));
    const { error } = await supabase
      .from('exam_packages')
      .update({ token: newToken, token_updated_at: new Date().toISOString() })
      .eq('id', pkg.id);
    if (error) {
      console.error('Gagal memperbarui token:', error);
      load();
    }
  }

  async function toggleActive(pkg: ExamPackage) {
    const targetStatus = !pkg.is_active;
    setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, is_active: targetStatus } : p)));

    const { error } = await supabase
      .from('exam_packages')
      .update({ is_active: targetStatus })
      .eq('id', pkg.id);
    if (error) {
      console.error('Gagal mengubah status paket:', error);
      load();
    }
  }

  async function toggleLocked(pkg: ExamPackage) {
    const currentLocked = Boolean(pkg.is_locked);
    const nextLocked = !currentLocked;

    const actionMsg = nextLocked
      ? `Kunci sementara paket "${pkg.name}"? Paket akan tetap terlihat di dashboard peserta dengan status "Terkunci • Menunggu Jadwal" dan belum bisa dimulai.`
      : `Buka kunci paket "${pkg.name}" sekarang? Peserta langsung dapat menekan Mulai dan memasukkan token 6-digit.`;

    if (!window.confirm(actionMsg)) return;

    setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, is_locked: nextLocked } : p)));

    const { error } = await supabase
      .from('exam_packages')
      .update({ is_locked: nextLocked })
      .eq('id', pkg.id);

    if (error) {
      console.error('Gagal mengubah status kunci paket:', error);
      load();
    }
  }

  async function toggleAllowReview(pkg: ExamPackage) {
    const currentAllowed = pkg.allow_review !== false;
    const nextAllowed = !currentAllowed;

    const actionMsg = nextAllowed
      ? `Buka kunci pembahasan & papan peringkat untuk paket "${pkg.name}"? Seluruh peserta yang sudah selesai akan langsung bisa melihat pembahasan & peringkat resmi.`
      : `Kunci sementara pembahasan & papan peringkat untuk paket "${pkg.name}"? Peserta tidak akan bisa melihat kunci jawaban maupun papan peringkat sampai Anda membukanya kembali.`;

    if (!window.confirm(actionMsg)) return;

    setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, allow_review: nextAllowed } : p)));

    const { error } = await supabase
      .from('exam_packages')
      .update({ allow_review: nextAllowed })
      .eq('id', pkg.id);

    if (error) {
      console.error('Gagal mengubah status kunci pembahasan:', error);
      load();
    }
  }

  async function confirmDelete() {
    if (!deleteId) return;
    const targetId = deleteId;
    setDeleteId('');
    setPackages((prev) => prev.filter((p) => p.id !== targetId));

    const { error } = await supabase.from('exam_packages').delete().eq('id', targetId);
    if (error) {
      console.error('Gagal menghapus paket:', error);
      load();
    }
  }

  function copyRawToken(key: string, tokenValue?: string) {
    if (!tokenValue) return;
    navigator.clipboard.writeText(tokenValue);
    setCopiedId(key);
    window.setTimeout(() => setCopiedId(''), 2000);
  }

  function copyToken(pkg: ExamPackage) {
    copyRawToken(pkg.id, pkg.token);
  }

  const isFormOpenToUmum = form.target_groups.includes('SEMUA') || form.target_groups.includes('UMUM');
  const activeCount = packages.filter((p) => p.is_active).length;

  const cloneSourceCounts = cloneSourcePkg
    ? (perPkgCounts[cloneSourcePkg.id] ?? { TIU: 0, TWK: 0, TKP: 0 })
    : { TIU: 0, TWK: 0, TKP: 0 };
  const cloneSourceTotalQuestions =
    cloneSourceCounts.TWK + cloneSourceCounts.TIU + cloneSourceCounts.TKP;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Manajemen Paket Ujian</h2>
          <p className="text-gray-500 text-sm mt-1">
            {packages.length} paket terdaftar · <span className="font-semibold text-emerald-700">{activeCount} aktif</span>
          </p>
        </div>
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            setForm({ ...emptyForm, token: generateToken() });
            setEditId('');
            setShowForm(true);
          }}
          className="flex items-center gap-2 bg-[#1e3a8a] hover:bg-[#1e40af] text-white font-semibold px-4 py-2.5 rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4" />
          Buat Paket
        </motion.button>
      </div>

      {/* BANNER SUKSES DUPLIKAT PAKET + SALIN TOKEN */}
      <AnimatePresence>
        {cloneSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0 mt-0.5">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-bold text-emerald-900">
                  Paket &ldquo;{cloneSuccess.name}&rdquo; berhasil diduplikasi!
                </p>
                <p className="text-xs text-emerald-800/90 leading-relaxed">
                  <strong>{cloneSuccess.copiedQuestions} butir soal</strong> tersalin utuh ke target{' '}
                  <strong>{cloneSuccess.targetGroups.join(', ')}</strong> · Status:{' '}
                  <strong>{cloneSuccess.isActive ? 'Aktif' : 'Nonaktif (Draft)'}</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
              {cloneSuccess.token && (
                <button
                  type="button"
                  onClick={() => copyRawToken('clone-toast', cloneSuccess.token)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-emerald-100/60 border border-emerald-300 text-emerald-900 text-xs font-bold transition-colors"
                >
                  <span className="font-mono tracking-widest">{cloneSuccess.token}</span>
                  {copiedId === 'clone-toast' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Salin Token</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setCloneSuccess(null)}
                className="p-1.5 rounded-lg text-emerald-700/70 hover:text-emerald-900 hover:bg-emerald-100 transition-colors"
                title="Tutup notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <form onSubmit={handleSubmit} className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6">
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-bold text-gray-800">{editId ? 'Edit Paket' : 'Buat Paket Baru'}</h3>
                <button type="button" onClick={() => setShowForm(false)}>
                  <X className="w-5 h-5 text-gray-400" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Nama Paket</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                    placeholder="Contoh: TRYOUT AKBAR SKD PRA-BATCH 2"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Tipe Paket</label>
                  <select
                    value={form.package_type}
                    onChange={(e) => {
                      const val = e.target.value as PackageType;
                      setForm({
                        ...form,
                        package_type: val,
                        duration_minutes: getDefaultDurationForType(val)
                      });
                    }}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a]"
                  >
                    {PKG_TYPES.map((t) => (
                      <option key={t} value={t}>{TYPE_LABELS[t]}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Deskripsi / Jadwal Pelaksanaan</label>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    rows={2}
                    placeholder="Contoh: Dilaksanakan Minggu, 27 Desember 2026 pukul 07.30–22.00 WITA. Token dibagikan di grup WA."
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a] resize-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Durasi Waktu (Menit)</label>
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      required
                      value={form.duration_minutes ? form.duration_minutes : ''}
                      onChange={(e) => {
                        const parsed = parseInt(e.target.value, 10);
                        setForm({ ...form, duration_minutes: Number.isNaN(parsed) ? 0 : parsed });
                      }}
                      className="w-full border border-gray-200 rounded-xl pl-4 pr-14 py-2.5 text-sm font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a]"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-gray-400 font-medium">
                      menit
                    </span>
                  </div>
                </div>
              </div>

              {/* Target Grup Akses & Opsi Teaser */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 mb-4 space-y-3">
                <div>
                  <label className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 mb-2">
                    <Tag className="w-4 h-4 text-[#1e3a8a]" />
                    Target Grup Akses Paket
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {PACKAGE_TARGET_OPTIONS.map((opt) => {
                      const isSelected = form.target_groups.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleTargetGroup(opt.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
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
                  <p className="text-[11px] text-gray-500 mt-2">
                    Paket hanya akan muncul di dashboard peserta yang memiliki grup sesuai pilihan di atas.
                  </p>
                </div>

                {!isFormOpenToUmum && (
                  <div className="pt-3 border-t border-slate-200/80">
                    <label className="flex items-center gap-3 cursor-pointer">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, is_teaser: !form.is_teaser })}
                      >
                        {form.is_teaser
                          ? <ToggleRight className="w-8 h-8 text-amber-500" />
                          : <ToggleLeft className="w-8 h-8 text-gray-300" />}
                      </button>
                      <div>
                        <p className="text-sm font-semibold text-gray-700 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-amber-600" />
                          Tampilkan sebagai Teaser Terkunci (Khusus Akun Umum)
                        </p>
                        <p className="text-xs text-gray-500">
                          Muncul tergembok di dashboard peserta Umum sebagai pancingan promosi kelas intensif (maks. 2 paket).
                        </p>
                      </div>
                    </label>
                  </div>
                )}
              </div>

              {/* Pengaturan Keamanan Event / Tryout Akbar */}
              <div className="bg-blue-50/50 border border-blue-100 rounded-2xl p-4 mb-4 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#1e3a8a] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Pengaturan Keamanan &amp; Mode Event (Tryout Akbar)
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Saklar 1: Kunci Sementara / Menunggu Jadwal */}
                  <div className="bg-white border border-gray-100 rounded-xl px-4 py-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, is_locked: !form.is_locked })}
                        className="mt-0.5 flex-shrink-0"
                      >
                        {form.is_locked
                          ? <ToggleRight className="w-8 h-8 text-amber-500" />
                          : <ToggleLeft className="w-8 h-8 text-gray-300" />}
                      </button>
                      <div>
                        <p className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                          {form.is_locked
                            ? <Lock className="w-3.5 h-3.5 text-amber-600" />
                            : <Unlock className="w-3.5 h-3.5 text-emerald-600" />}
                          Kunci Jadwal
                        </p>
                        <p className="text-[11px] text-gray-500 leading-relaxed mt-0.5">
                          Nyalakan sebelum hari-H agar kartu tampil tergembok di dashboard peserta (belum bisa dimulai).
                        </p>
                      </div>
                    </label>
                  </div>

                  {/* Saklar 2: Izinkan Pembahasan & Leaderboard */}
                  <div className="bg-white border border-gray-100 rounded-xl px-4 py-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, allow_review: !form.allow_review })}
                        className="mt-0.5 flex-shrink-0"
                      >
                        {form.allow_review
                          ? <ToggleRight className="w-8 h-8 text-[#10b981]" />
                          : <ToggleLeft className="w-8 h-8 text-rose-400" />}
                      </button>
                      <div>
                        <p className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                          {form.allow_review
                            ? <Eye className="w-3.5 h-3.5 text-emerald-600" />
                            : <EyeOff className="w-3.5 h-3.5 text-rose-500" />}
                          Izinkan Pembahasan
                        </p>
                        <p className="text-[11px] text-gray-500 leading-relaxed mt-0.5">
                          Matikan selama Tryout Akbar agar kunci &amp; peringkat tidak bocor. Nyalakan setelah acara ditutup.
                        </p>
                      </div>
                    </label>
                  </div>

                  {/* Saklar 3: Izinkan Pengerjaan Berulang */}
                  <div className="bg-white border border-gray-100 rounded-xl px-4 py-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, allow_retake: !form.allow_retake })}
                        className="mt-0.5 flex-shrink-0"
                      >
                        {form.allow_retake
                          ? <ToggleRight className="w-8 h-8 text-[#10b981]" />
                          : <ToggleLeft className="w-8 h-8 text-purple-400" />}
                      </button>
                      <div>
                        <p className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                          <RotateCcw className="w-3.5 h-3.5 text-indigo-600" />
                          Izinkan Ulangi
                        </p>
                        <p className="text-[11px] text-gray-500 leading-relaxed mt-0.5">
                          Matikan khusus Tryout Akbar agar setiap akun peserta hanya bisa mengerjakan 1 kali.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 items-end">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Token Akses (6 digit)</label>
                  <div className="flex gap-2">
                    <input
                      value={form.token}
                      onChange={(e) => setForm({ ...form, token: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                      required
                      maxLength={6}
                      placeholder="000000"
                      className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-mono font-bold tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a]"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, token: generateToken() })}
                      className="px-3 py-2.5 bg-gray-100 hover:bg-gray-200 rounded-xl text-gray-600 transition-colors"
                      title="Generate token acak"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center bg-gray-50 border border-gray-100 rounded-xl px-4 py-2.5">
                  <label className="flex items-center gap-3 cursor-pointer w-full">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, is_active: !form.is_active })}
                    >
                      {form.is_active
                        ? <ToggleRight className="w-8 h-8 text-[#10b981]" />
                        : <ToggleLeft className="w-8 h-8 text-gray-300" />}
                    </button>
                    <div>
                      <p className="text-sm font-semibold text-gray-700">Status Paket Aktif</p>
                      <p className="text-xs text-gray-500">Tampilkan paket ini ke dashboard peserta</p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex gap-3 justify-end">
                <button type="button" onClick={() => setShowForm(false)} className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-medium hover:bg-gray-50 text-sm">
                  Batal
                </button>
                <button type="submit" disabled={saving} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10b981] hover:bg-[#059669] text-white font-semibold text-sm">
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {editId ? 'Simpan' : 'Buat Paket'}
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* RINGKASAN PAKET AKTIF & TARGET PESERTA */}
      {!initialLoading && packages.length > 0 && (
        <ActivePackagesSummary
          packages={packages}
          toggleActive={toggleActive}
          toggleLocked={toggleLocked}
          toggleAllowReview={toggleAllowReview}
          startEdit={startEdit}
          startClone={openCloneModal}
        />
      )}

      <QuestionCountBadges perPkgCounts={perPkgCounts} packages={packages} />

      {initialLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-gray-100 rounded-2xl h-16 animate-pulse" />
          ))}
        </div>
      ) : packages.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="font-medium">Belum ada paket ujian</p>
        </div>
      ) : (
        <PackageCategoryList
          packages={packages}
          perPkgCounts={perPkgCounts}
          copiedId={copiedId}
          copyToken={copyToken}
          updateToken={updateToken}
          toggleActive={toggleActive}
          toggleLocked={toggleLocked}
          toggleAllowReview={toggleAllowReview}
          startEdit={startEdit}
          startClone={openCloneModal}
          setDeleteId={setDeleteId}
        />
      )}

      {/* MODAL DUPLIKAT PAKET + SOAL */}
      <AnimatePresence>
        {cloneSourcePkg && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCloneModal}
            className="fixed inset-0 bg-black/45 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          >
            <motion.form
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleConfirmClone}
              className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center flex-shrink-0">
                    <Files className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-800 text-base">Duplikat Paket &amp; Seluruh Soal</h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Sumber: <span className="font-semibold text-gray-700">{cloneSourcePkg.name}</span> ({cloneSourceTotalQuestions} soal)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={cloning}
                  onClick={closeCloneModal}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Nama Paket Baru</label>
                <input
                  value={cloneName}
                  onChange={(e) => setCloneName(e.target.value)}
                  required
                  disabled={cloning}
                  placeholder="Contoh: Tryout Full SKD 01 — Batch 2"
                  className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-500"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                  <Tag className="w-3.5 h-3.5 text-[#1e3a8a]" />
                  Target Grup Paket Salinan
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PACKAGE_TARGET_OPTIONS.map((opt) => {
                    const isSelected = cloneTargets.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={cloning}
                        onClick={() => toggleCloneTargetGroup(opt.id)}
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

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Token 6-Digit Baru</label>
                <div className="flex gap-2">
                  <input
                    value={cloneToken}
                    onChange={(e) => setCloneToken(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    maxLength={6}
                    disabled={cloning}
                    placeholder="Otomatis 6 digit"
                    className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono font-bold tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-500"
                  />
                  <button
                    type="button"
                    disabled={cloning}
                    onClick={() => setCloneToken(generateToken())}
                    className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-xl text-gray-600 transition-colors"
                    title="Acak token baru"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="bg-gray-50 border border-gray-100 rounded-xl px-3.5 py-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <button
                      type="button"
                      disabled={cloning}
                      onClick={() => setCloneIsActive((v) => !v)}
                      className="mt-0.5 flex-shrink-0"
                    >
                      {cloneIsActive
                        ? <ToggleRight className="w-7 h-7 text-[#10b981]" />
                        : <ToggleLeft className="w-7 h-7 text-gray-300" />}
                    </button>
                    <div>
                      <p className="text-xs font-bold text-gray-800">Langsung Aktifkan</p>
                      <p className="text-[11px] text-gray-500 leading-snug">
                        {cloneIsActive ? 'Langsung tampil di dashboard grup tujuan.' : 'Simpan sebagai Draft (Nonaktif) dulu.'}
                      </p>
                    </div>
                  </label>
                </div>

                <div className="bg-gray-50 border border-gray-100 rounded-xl px-3.5 py-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <button
                      type="button"
                      disabled={cloning}
                      onClick={() => setCloneAllowReview((v) => !v)}
                      className="mt-0.5 flex-shrink-0"
                    >
                      {cloneAllowReview
                        ? <ToggleRight className="w-7 h-7 text-[#10b981]" />
                        : <ToggleLeft className="w-7 h-7 text-rose-400" />}
                    </button>
                    <div>
                      <p className="text-xs font-bold text-gray-800">Izinkan Pembahasan</p>
                      <p className="text-[11px] text-gray-500 leading-snug">
                        {cloneAllowReview ? 'Pembahasan langsung terbuka selesai ujian.' : 'Terkunci sementara selama ujian berjalan.'}
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2 leading-relaxed">
                Seluruh butir soal, pembahasan, bobot TKP, dan gambar figural disalin ke ID paket terpisah (leaderboard &amp; riwayat tidak tercampur, 0 MB tambahan Storage).
              </p>

              {cloneError && (
                <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{cloneError}</span>
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={cloning}
                  onClick={closeCloneModal}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-semibold hover:bg-gray-50 text-sm disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={cloning}
                  className="flex-1 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  {cloning ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Menyalin Soal...</span>
                    </>
                  ) : (
                    <>
                      <Files className="w-4 h-4" />
                      <span>Duplikat Sekarang</span>
                    </>
                  )}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL KONFIRMASI HAPUS */}
      <AnimatePresence>
        {deleteId && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 text-center">
              <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-7 h-7 text-red-500" />
              </div>
              <h3 className="font-bold text-gray-800 text-lg mb-2">Hapus Paket?</h3>
              <p className="text-gray-500 text-sm mb-6">Tindakan ini tidak dapat dibatalkan.</p>
              <div className="flex gap-3">
                <button type="button" onClick={() => setDeleteId('')} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-medium hover:bg-gray-50">
                  Batal
                </button>
                <button type="button" onClick={confirmDelete} className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-semibold">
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

const REQUIRED_COUNTS: Record<string, Partial<Record<keyof QuestionCounts, number>>> = {
  MINI_TIU: { TIU: 35 },
  MINI_TWK: { TWK: 30 },
  MINI_TKP: { TKP: 45 },
  FULL: { TIU: 35, TWK: 30, TKP: 45 },
};

function QuestionCountBadges({ perPkgCounts, packages }: { perPkgCounts: PerPackageCounts; packages: ExamPackage[] }) {
  const [tab, setTab] = useState<string>('all');
  const [open, setOpen] = useState(false);

  if (packages.length === 0) return null;

  const filtered = packages.filter((pkg) => {
    const norm = normalizePkgType(pkg.package_type);
    if (tab === 'full') return norm === 'FULL';
    if (tab === 'mini') return ['MINI_TIU', 'MINI_TWK', 'MINI_TKP'].includes(norm);
    if (tab === 'sub') return norm === 'TO_SUBKATEGORI';
    return true;
  });

  const tabs: { key: string; label: string; count: number }[] = [
    { key: 'all', label: 'Semua', count: packages.length },
    { key: 'full', label: 'Full Simulasi', count: packages.filter((p) => normalizePkgType(p.package_type) === 'FULL').length },
    { key: 'mini', label: 'Mini Tryout', count: packages.filter((p) => ['MINI_TIU', 'MINI_TWK', 'MINI_TKP'].includes(normalizePkgType(p.package_type))).length },
    { key: 'sub', label: 'Sub-Kategori', count: packages.filter((p) => normalizePkgType(p.package_type) === 'TO_SUBKATEGORI').length },
  ];

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50/70 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#1e3a8a]/10 flex items-center justify-center flex-shrink-0">
            <BarChart2 className="w-4 h-4 text-[#1e3a8a]" />
          </div>
          <div className="text-left">
            <p className="text-sm font-bold text-gray-800">Ringkasan Kelengkapan Soal Per Paket</p>
            {!open && (
              <p className="text-xs text-gray-400 mt-0.5">{packages.length} paket · klik untuk lihat detail</p>
            )}
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform duration-300 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="summary-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 border-t border-gray-100">
              <div className="flex flex-wrap items-center gap-1 bg-gray-100 p-1 rounded-xl mt-4 mb-4 w-fit">
                {tabs.map(({ key, label, count }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all
                      ${tab === key ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
                  >
                    {label}
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${tab === key ? 'bg-gray-100 text-gray-600' : 'bg-gray-200 text-gray-400'}`}>
                      {count}
                    </span>
                  </button>
                ))}
              </div>

              {filtered.length === 0 ? (
                <p className="text-center text-sm text-gray-400 py-4">Tidak ada paket di kategori ini.</p>
              ) : (
                <div className="overflow-y-auto pr-1 scrollbar-thin" style={{ maxHeight: '280px' }}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filtered.map((pkg) => {
                      const normType = normalizePkgType(pkg.package_type);
                      const counts = perPkgCounts[pkg.id] ?? { TIU: 0, TWK: 0, TKP: 0 };
                      const isSubKategori = normType === 'TO_SUBKATEGORI';
                      const totalSubQuestions = counts.TIU + counts.TWK + counts.TKP;

                      const reqs = REQUIRED_COUNTS[normType] ?? {};
                      const cats = isSubKategori
                        ? ((['TWK', 'TIU', 'TKP'] as (keyof QuestionCounts)[]).filter((c) => counts[c] > 0))
                        : (Object.keys(reqs) as (keyof QuestionCounts)[]);

                      const allComplete = isSubKategori
                        ? totalSubQuestions > 0
                        : cats.length > 0 && cats.every((c) => counts[c] >= (reqs[c] ?? 0));

                      const anyProgress = totalSubQuestions > 0;

                      return (
                        <div
                          key={pkg.id}
                          className={`rounded-xl border p-3.5 transition-colors
                            ${allComplete
                              ? 'bg-emerald-50 border-emerald-200'
                              : anyProgress
                                ? 'bg-amber-50/60 border-amber-200'
                                : 'bg-gray-50 border-gray-200'
                            }`}
                        >
                          <div className="flex items-start justify-between gap-1 mb-2.5">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-gray-800 truncate leading-tight">{pkg.name}</p>
                              <span className={`inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${TYPE_COLORS[normType] ?? 'bg-gray-100 text-gray-700'}`}>
                                {TYPE_LABELS[normType] ?? pkg.package_type}
                              </span>
                            </div>
                            {allComplete ? (
                              <CheckCircle2 className="w-4 h-4 text-[#10b981] flex-shrink-0 mt-0.5" />
                            ) : (
                              <span className="w-2 h-2 rounded-full flex-shrink-0 mt-1.5 bg-amber-400" />
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {isSubKategori ? (
                              cats.length > 0 ? (
                                cats.map((cat) => (
                                  <div
                                    key={cat}
                                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-[#10b981]/15 text-[#059669]"
                                  >
                                    <span className="font-bold">{cat}</span>
                                    <span className="opacity-80">{counts[cat]} soal</span>
                                    <CheckCircle2 className="w-3 h-3" />
                                  </div>
                                ))
                              ) : (
                                <div className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-gray-100 text-gray-400">
                                  <span>Belum ada soal (0)</span>
                                </div>
                              )
                            ) : (
                              cats.map((cat) => {
                                const current = counts[cat];
                                const required = reqs[cat] ?? 0;
                                const done = current >= required;
                                return (
                                  <div
                                    key={cat}
                                    className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold
                                      ${done ? 'bg-[#10b981]/15 text-[#059669]' : current > 0 ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-400'}`}
                                  >
                                    <span className="font-bold">{cat}</span>
                                    <span className="opacity-70">{current}/{required}</span>
                                    {done && <CheckCircle2 className="w-3 h-3" />}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function QuestionCountBadge({ pkg, counts }: { pkg: ExamPackage; counts: QuestionCounts }) {
  const normType = normalizePkgType(pkg.package_type);

  if (normType === 'TO_SUBKATEGORI') {
    const activeCats = (['TWK', 'TIU', 'TKP'] as (keyof QuestionCounts)[]).filter((c) => counts[c] > 0);
    const total = counts.TIU + counts.TWK + counts.TKP;
    const isReady = total > 0;
    const labelText = isReady
      ? activeCats.map((c) => `${c}: ${counts[c]}`).join(' · ')
      : 'Belum ada soal (0)';

    return (
      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 ${isReady ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-50 text-amber-600'}`}>
        {isReady && <CheckCircle2 className="w-3 h-3" />}
        {labelText}
      </span>
    );
  }

  const reqs = REQUIRED_COUNTS[normType] ?? REQUIRED_COUNTS.FULL;
  const cats = Object.keys(reqs) as (keyof QuestionCounts)[];
  const allComplete = cats.every((c) => counts[c] >= (reqs[c] ?? 0));
  const parts = cats.map((c) => `${c}: ${counts[c]}/${reqs[c]}`).join(' · ');

  return (
    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 ${allComplete ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-50 text-amber-600'}`}>
      {allComplete && <CheckCircle2 className="w-3 h-3" />}
      {parts}
    </span>
  );
}
