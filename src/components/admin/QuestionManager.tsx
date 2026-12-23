import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus, Trash2, Edit3, Check, X, Search, Filter,
  BookOpen, Image, Loader2, RefreshCw, FileUp, Package, ChevronDown,
  AlertCircle, Upload, Eye, Table, Sparkles
} from 'lucide-react';
import { Question, Category, AnswerOption, ExamPackage, PackageType, OptionType } from '../../types';
import { supabase } from '../../lib/supabase';
import DocxImporter from './DocxImporter';
import MathText from '../common/MathText';

const CATEGORIES: Category[] = ['TIU', 'TWK', 'TKP'];
const OPTIONS: AnswerOption[] = ['A', 'B', 'C', 'D', 'E'];
const PAGE_SIZE = 25;

// Pengaturan Auto-Kompresi WebP (hemat hingga 70-90% Egress Storage saat Tryout Akbar)
const MAX_IMAGE_WIDTH = 1100;
const TARGET_IMAGE_BYTES = 80 * 1024; // Target <= 80 KB

const KATEX_XY_TABLE_TEMPLATE =
  '\n$$\\begin{array}{|c|c|} \\hline X & Y \\\\ \\hline 25\\% \\text{ dari } 120 & \\frac{3}{5} \\times 55 \\\\ \\hline \\end{array}$$\nHubungan yang tepat antara kuantitas $X$ dan $Y$ adalah ....';

// Hanya tarik kolom publik exam_packages (TANPA kolom token) agar aman dengan penguncian kolom PostgreSQL
const SAFE_PACKAGE_COLUMNS =
  'id, name, description, package_type, duration_minutes, is_active, target_groups, is_teaser, created_at';

const PACKAGE_REQUIREMENTS: Record<PackageType, Partial<Record<Category, number>>> = {
  MINI_TIU: { TIU: 35 },
  MINI_TWK: { TWK: 30 },
  MINI_TKP: { TKP: 45 },
  TO_SUBKATEGORI: {},
  FULL: { TIU: 35, TWK: 30, TKP: 45 },
};

const TYPE_LABELS: Record<PackageType, string> = {
  MINI_TIU: 'Mini Tryout TIU',
  MINI_TWK: 'Mini Tryout TWK',
  MINI_TKP: 'Mini Tryout TKP',
  TO_SUBKATEGORI: 'Drilling Sub-Kategori',
  FULL: 'Full CAT Simulasi',
};

const emptyForm = {
  category: 'TIU' as Category,
  sub_category: 'Umum',
  question_text: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  option_e: '',
  correct_answer: 'A' as AnswerOption,
  explanation: '',
  image_url: null as any,
  explanation_image_url: null as any,
  option_type: 'text' as OptionType,
  points_a: 0,
  points_b: 0,
  points_c: 0,
  points_d: 0,
  points_e: 0,
};

const catColors: Record<string, string> = {
  TIU: 'bg-blue-100 text-blue-700',
  TWK: 'bg-emerald-100 text-emerald-700',
  TKP: 'bg-amber-100 text-amber-700',
};

interface CompressionMeta {
  originalBytes: number;
  finalBytes: number;
  mimeType: string;
}

function formatFileKB(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${Math.round(kb)} KB`;
}

// Kompresi otomatis ke WebP di sisi browser (0 library tambahan, latar putih aman untuk PNG transparan)
async function compressImageToWebP(file: File): Promise<{ file: File; meta: CompressionMeta }> {
  const fallbackResult = {
    file,
    meta: {
      originalBytes: file.size,
      finalBytes: file.size,
      mimeType: file.type || 'image/jpeg',
    },
  };

  if (
    typeof window === 'undefined' ||
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif'
  ) {
    return fallbackResult;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar'));
      el.src = objectUrl;
    });

    const scale = img.naturalWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / img.naturalWidth : 1;
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return fallbackResult;

    // Isi latar putih agar gambar garis hitam PNG transparan (figural/tabel) tidak berubah latar hitam
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const encode = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), mime, quality));

    const qualities = [0.84, 0.72, 0.62];
    let bestBlob: Blob | null = null;

    for (const q of qualities) {
      let blob = await encode('image/webp', q);
      if (!blob || blob.type !== 'image/webp') {
        blob = await encode('image/jpeg', q);
      }
      if (blob) {
        bestBlob = blob;
        if (blob.size <= TARGET_IMAGE_BYTES) break;
      }
    }

    if (!bestBlob) return fallbackResult;

    // Jika file asli sudah lebih kecil dan tidak melebihi batas lebar, pakai file asli
    if (bestBlob.size >= file.size && scale === 1) {
      return fallbackResult;
    }

    const ext = bestBlob.type === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const compressedFile = new File([bestBlob], `${baseName}.${ext}`, {
      type: bestBlob.type,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      meta: {
        originalBytes: file.size,
        finalBytes: compressedFile.size,
        mimeType: compressedFile.type,
      },
    };
  } catch (err) {
    console.warn('Auto-kompresi gambar dilewati, memakai file asli:', err);
    return fallbackResult;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function CompressionBadge({ meta }: { meta: CompressionMeta | null }) {
  if (!meta) return null;
  const savedPct =
    meta.originalBytes > 0
      ? Math.max(0, Math.round((1 - meta.finalBytes / meta.originalBytes) * 100))
      : 0;
  const isWebp = meta.mimeType === 'image/webp';
  const isHeavy = meta.finalBytes > 120 * 1024;

  return (
    <div
      className={`mt-1.5 inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
        isHeavy
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
      }`}
    >
      <Sparkles className="w-3 h-3 flex-shrink-0" />
      <span>
        {isWebp ? 'Auto WebP' : 'Teroptimasi'}: {formatFileKB(meta.originalBytes)} →{' '}
        <strong>{formatFileKB(meta.finalBytes)}</strong>
        {savedPct > 0 ? ` (hemat ${savedPct}%)` : ''}
      </span>
    </div>
  );
}

function PackageCompletenessCard({ pkg, counts, requirements }: { pkg: ExamPackage; counts: any; requirements: any }) {
  if (pkg.package_type === 'TO_SUBKATEGORI') {
    return (
      <div className="bg-purple-50 rounded-2xl p-4 border border-purple-100 text-xs text-purple-700 flex gap-4">
        <div><b>TIU:</b> {counts.TIU} soal</div>
        <div><b>TWK:</b> {counts.TWK} soal</div>
        <div><b>TKP:</b> {counts.TKP} soal</div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 text-xs text-gray-500 flex gap-4">
      <div><b>TIU:</b> {counts.TIU} / {requirements?.TIU ?? 0}</div>
      <div><b>TWK:</b> {counts.TWK} / {requirements?.TWK ?? 0}</div>
      <div><b>TKP:</b> {counts.TKP} / {requirements?.TKP ?? 0}</div>
    </div>
  );
}

export default function QuestionManager() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [packages, setPackages] = useState<ExamPackage[]>([]);
  const [selectedPkg, setSelectedPkg] = useState<any>(null);
  const [pkgDropdownOpen, setPkgDropdownOpen] = useState(false);
  const [loadingPkgs, setLoadingPkgs] = useState(true);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showImporter, setShowImporter] = useState(false);
  const [editId, setEditId] = useState<any>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [imageFile, setImageFile] = useState<any>(null);
  const [imagePreview, setImagePreview] = useState<any>(null);
  const [imageCompMeta, setImageCompMeta] = useState<CompressionMeta | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [expImageFile, setExpImageFile] = useState<any>(null);
  const [expImagePreview, setExpImagePreview] = useState<any>(null);
  const [expCompMeta, setExpCompMeta] = useState<CompressionMeta | null>(null);
  const expFileInputRef = useRef<HTMLInputElement>(null);

  const [optImageFiles, setOptImageFiles] = useState<Record<string, any>>({
    A: null, B: null, C: null, D: null, E: null
  });
  const [optImagePreviews, setOptImagePreviews] = useState<Record<string, any>>({
    A: null, B: null, C: null, D: null, E: null
  });
  const [optCompMeta, setOptCompMeta] = useState<Record<string, CompressionMeta | null>>({
    A: null, B: null, C: null, D: null, E: null
  });

  const [uploadingImage, setUploadingImage] = useState(false);
  const restoredEditRef = useRef<string>('');

  // 1. Muat daftar paket (tanpa kolom token) & pulihkan otomatis paket terpilih dari URL (?pkg=...)
  useEffect(() => {
    async function loadPackages() {
      setLoadingPkgs(true);
      const { data, error } = await supabase
        .from('exam_packages')
        .select(SAFE_PACKAGE_COLUMNS)
        .order('created_at');

      if (error) {
        console.error('Gagal memuat daftar paket di QuestionManager:', error);
      }

      if (data) {
        const pkgList = data as unknown as ExamPackage[];
        setPackages(pkgList);

        const pkgIdFromUrl = searchParams.get('pkg');
        if (pkgIdFromUrl) {
          const foundPkg = pkgList.find((p) => String(p.id) === String(pkgIdFromUrl));
          if (foundPkg) {
            setSelectedPkg(foundPkg);
          }
        }
      }
      setLoadingPkgs(false);
    }
    loadPackages();
  }, []);

  async function loadQuestions() {
    if (!selectedPkg) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('questions')
      .select('*')
      .eq('package_id', selectedPkg.id)
      .order('category')
      .order('created_at');

    if (error) {
      console.error('Gagal memuat soal paket:', error);
    }
    if (data) setQuestions(data as unknown as Question[]);
    setLoading(false);
  }

  useEffect(() => {
    if (selectedPkg) {
      setQuestions([]);
      setSearch('');
      setFilterCat('ALL');
      setVisibleCount(PAGE_SIZE);
      loadQuestions();

      if (selectedPkg.package_type === 'MINI_TIU') {
        setForm((prev) => ({ ...prev, category: 'TIU' }));
      } else if (selectedPkg.package_type === 'MINI_TWK') {
        setForm((prev) => ({ ...prev, category: 'TWK' }));
      } else if (selectedPkg.package_type === 'MINI_TKP') {
        setForm((prev) => ({ ...prev, category: 'TKP' }));
      } else if (selectedPkg.package_type === 'TO_SUBKATEGORI') {
        setForm((prev) => ({ ...prev, category: 'TWK' }));
      } else {
        setForm((prev) => ({ ...prev, category: 'TIU' }));
      }
    } else {
      setQuestions([]);
    }
  }, [selectedPkg]);

  // Reset jumlah tampilan per halaman setiap kali filter kategori atau pencarian berubah
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filterCat, search]);

  // 2. Pulihkan otomatis form Edit Soal jika URL memiliki &edit=<id_soal> saat di-refresh
  useEffect(() => {
    const editIdFromUrl = searchParams.get('edit');
    if (!editIdFromUrl) return;
    if (questions.length === 0) return;
    if (restoredEditRef.current === editIdFromUrl) return;

    const targetQuestion = questions.find((q) => String(q.id) === String(editIdFromUrl));
    if (targetQuestion) {
      restoredEditRef.current = editIdFromUrl;
      openEditForm(targetQuestion, false);
    }
  }, [questions, searchParams]);

  const catCounts: Record<string, number> = {
    TIU: questions.filter((q) => q.category === 'TIU').length,
    TWK: questions.filter((q) => q.category === 'TWK').length,
    TKP: questions.filter((q) => q.category === 'TKP').length,
  };

  const pkgTypeKey = selectedPkg?.package_type as PackageType;
  const requirements = selectedPkg ? (PACKAGE_REQUIREMENTS[pkgTypeKey] ?? {}) : {};
  const isCategoryLocked = selectedPkg?.package_type !== 'FULL' && selectedPkg?.package_type !== 'TO_SUBKATEGORI';
  const isBusy = saving ? true : uploadingImage;

  const filtered = questions.filter((q) => {
    const matchCat = filterCat === 'ALL' ? true : q.category === filterCat;
    const lowerSearch = search.toLowerCase();
    const qTextMatch = (q.question_text ?? '').toLowerCase().includes(lowerSearch);
    const subTextMatch = q.sub_category ? q.sub_category.toLowerCase().includes(lowerSearch) : false;
    const matchSearch = qTextMatch ? true : subTextMatch;
    return matchCat && matchSearch;
  });

  const visibleQuestions = filtered.slice(0, visibleCount);
  const remainingCount = Math.max(0, filtered.length - visibleQuestions.length);

  function handleSelectPackage(pkg: ExamPackage) {
    restoredEditRef.current = '';
    setSelectedPkg(pkg);
    setPkgDropdownOpen(false);
    setShowForm(false);
    setEditId(null);
    setFormError('');
    setShowImporter(false);
    setSearchParams({ pkg: String(pkg.id) }, { replace: true });
  }

  async function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    const { file, meta } = await compressImageToWebP(rawFile);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setImageCompMeta(meta);
  }

  function removeImage() {
    setImageFile(null);
    setImagePreview(null);
    setImageCompMeta(null);
    setForm({ ...form, image_url: null });
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleExpImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    const { file, meta } = await compressImageToWebP(rawFile);
    setExpImageFile(file);
    setExpImagePreview(URL.createObjectURL(file));
    setExpCompMeta(meta);
  }

  function removeExpImage() {
    setExpImageFile(null);
    setExpImagePreview(null);
    setExpCompMeta(null);
    setForm({ ...form, explanation_image_url: null });
    if (expFileInputRef.current) expFileInputRef.current.value = '';
  }

  async function handleOptImageChange(e: React.ChangeEvent<HTMLInputElement>, optKey: string) {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    const { file, meta } = await compressImageToWebP(rawFile);
    setOptImageFiles((prev) => ({ ...prev, [optKey]: file }));
    setOptImagePreviews((prev) => ({ ...prev, [optKey]: URL.createObjectURL(file) }));
    setOptCompMeta((prev) => ({ ...prev, [optKey]: meta }));
  }

  function removeOptImage(optKey: string) {
    setOptImageFiles((prev) => ({ ...prev, [optKey]: null }));
    setOptImagePreviews((prev) => ({ ...prev, [optKey]: null }));
    setOptCompMeta((prev) => ({ ...prev, [optKey]: null }));
    const fieldName = `option_${optKey.toLowerCase()}` as keyof typeof form;
    setForm((prev) => ({ ...prev, [fieldName]: '' }));
  }

  function handleInsertKatexTable() {
    setForm((prev) => ({
      ...prev,
      question_text: prev.question_text
        ? `${prev.question_text}${KATEX_XY_TABLE_TEMPLATE}`
        : `Perhatikan hubungan kuantitas $X$ dan $Y$ berikut:${KATEX_XY_TABLE_TEMPLATE}`,
    }));
  }

  function handleFillFiguralOptionLabels() {
    setForm((prev) => ({
      ...prev,
      option_type: 'text',
      option_a: 'Gambar A',
      option_b: 'Gambar B',
      option_c: 'Gambar C',
      option_d: 'Gambar D',
      option_e: 'Gambar E',
    }));
  }

  async function uploadImage(file: File): Promise<any> {
    const extFromMime =
      file.type === 'image/webp'
        ? 'webp'
        : file.type === 'image/jpeg'
          ? 'jpg'
          : file.type === 'image/png'
            ? 'png'
            : file.name.split('.').pop() || 'webp';

    const path = `${crypto.randomUUID()}.${extFromMime}`;
    const { error } = await supabase.storage
      .from('question-images')
      .upload(path, file, {
        upsert: false,
        contentType: file.type || 'image/webp',
        cacheControl: '31536000', // Cache browser & CDN 1 tahun untuk hemat Egress
      });
    if (error) {
      console.error('Gagal mengunggah gambar ke Storage:', error);
      return null;
    }
    const { data } = supabase.storage.from('question-images').getPublicUrl(path);
    return data.publicUrl;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPkg) return;
    setSaving(true);
    setFormError('');

    let imageUrl = form.image_url;
    let explanationImageUrl = form.explanation_image_url;
    const finalOptions = {
      option_a: form.option_a,
      option_b: form.option_b,
      option_c: form.option_c,
      option_d: form.option_d,
      option_e: form.option_e,
    };

    if (imageFile) {
      setUploadingImage(true);
      imageUrl = await uploadImage(imageFile);
      setUploadingImage(false);
    }

    if (expImageFile) {
      setUploadingImage(true);
      explanationImageUrl = await uploadImage(expImageFile);
      setUploadingImage(false);
    }

    if (form.option_type === 'image') {
      setUploadingImage(true);
      for (const opt of OPTIONS) {
        const fileObj = optImageFiles[opt];
        if (fileObj) {
          const uploadedUrl = await uploadImage(fileObj);
          if (uploadedUrl) {
            finalOptions[`option_${opt.toLowerCase()}` as keyof typeof finalOptions] = uploadedUrl;
          }
        }
      }
      setUploadingImage(false);
    }

    const payload = {
      ...form,
      ...finalOptions,
      image_url: imageUrl,
      explanation_image_url: explanationImageUrl,
      package_id: selectedPkg.id
    };

    const { error } = editId
      ? await supabase.from('questions').update(payload).eq('id', editId)
      : await supabase.from('questions').insert(payload);

    setSaving(false);

    if (error) {
      console.error('Gagal menyimpan soal:', error);
      setFormError(`Gagal menyimpan soal: ${error.message}`);
      return;
    }

    cancelForm();
    loadQuestions();
  }

  function openEditForm(q: any, syncUrl = true) {
    setFormError('');
    setForm({
      category: q.category,
      sub_category: q.sub_category ?? 'Umum',
      question_text: q.question_text ?? '',
      option_a: q.option_a ?? '',
      option_b: q.option_b ?? '',
      option_c: q.option_c ?? '',
      option_d: q.option_d ?? '',
      option_e: q.option_e ?? '',
      correct_answer: q.correct_answer ?? 'A',
      explanation: q.explanation ?? '',
      image_url: q.image_url ?? null,
      explanation_image_url: q.explanation_image_url ?? null,
      option_type: q.option_type ?? 'text',
      points_a: q.points_a ?? 0,
      points_b: q.points_b ?? 0,
      points_c: q.points_c ?? 0,
      points_d: q.points_d ?? 0,
      points_e: q.points_e ?? 0,
    });
    setImageFile(null);
    setImagePreview(q.image_url ?? null);
    setImageCompMeta(null);

    setExpImageFile(null);
    setExpImagePreview(q.explanation_image_url ?? null);
    setExpCompMeta(null);

    const initialPreviews: Record<string, any> = { A: null, B: null, C: null, D: null, E: null };
    if (q.option_type === 'image') {
      OPTIONS.forEach((opt) => {
        initialPreviews[opt] = q[`option_${opt.toLowerCase()}`] ?? null;
      });
    }
    setOptImageFiles({ A: null, B: null, C: null, D: null, E: null });
    setOptImagePreviews(initialPreviews);
    setOptCompMeta({ A: null, B: null, C: null, D: null, E: null });

    setEditId(q.id);
    setShowForm(true);
    setShowImporter(false);

    if (syncUrl && selectedPkg) {
      restoredEditRef.current = String(q.id);
      setSearchParams({ pkg: String(selectedPkg.id), edit: String(q.id) }, { replace: true });
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function confirmDelete(id: string) {
    const { error } = await supabase.from('questions').delete().eq('id', id);
    if (error) {
      console.error('Gagal menghapus soal:', error);
      return;
    }
    if (String(editId) === String(id)) {
      cancelForm();
    }
    setQuestions((prev) => prev.filter((item) => String(item.id) !== String(id)));
  }

  function cancelForm() {
    restoredEditRef.current = '';
    setShowForm(false);
    setEditId(null);
    setFormError('');
    setForm(emptyForm);
    setImageFile(null);
    setImagePreview(null);
    setImageCompMeta(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    setExpImageFile(null);
    setExpImagePreview(null);
    setExpCompMeta(null);
    if (expFileInputRef.current) expFileInputRef.current.value = '';

    setOptImageFiles({ A: null, B: null, C: null, D: null, E: null });
    setOptImagePreviews({ A: null, B: null, C: null, D: null, E: null });
    setOptCompMeta({ A: null, B: null, C: null, D: null, E: null });

    if (selectedPkg) {
      setSearchParams({ pkg: String(selectedPkg.id) }, { replace: true });
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Kelola Soal</h2>
          <p className="text-gray-500 text-sm mt-0.5">Pilih paket terlebih dahulu untuk mengelola soal</p>
        </div>
        <button onClick={() => { if (selectedPkg) loadQuestions(); }} className="text-gray-400 hover:text-gray-600 transition-colors" title="Muat ulang daftar soal">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Package Selector */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
        <div className="flex items-center gap-2 mb-2">
          <Package className="w-4 h-4 text-[#1e3a8a]" />
          <span className="text-sm font-semibold text-gray-700">Paket Ujian yang Dikelola</span>
        </div>

        {loadingPkgs ? (
          <div className="h-11 bg-gray-100 rounded-xl animate-pulse" />
        ) : packages.length === 0 ? (
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-700">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            Belum ada paket ujian. Buat paket di tab &ldquo;Paket Ujian&rdquo; terlebih dahulu.
          </div>
        ) : (
          <div className="relative">
            <button
              onClick={() => setPkgDropdownOpen(!pkgDropdownOpen)}
              className="w-full flex items-center justify-between gap-3 border border-gray-200 rounded-xl px-4 py-3 text-sm text-left hover:border-[#1e3a8a] focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/20 transition-colors bg-white"
            >
              {selectedPkg ? (
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-md flex-shrink-0 ${
                    selectedPkg.package_type === 'MINI_TIU' ? 'bg-blue-100 text-blue-700' :
                    selectedPkg.package_type === 'MINI_TWK' ? 'bg-emerald-100 text-emerald-700' :
                    selectedPkg.package_type === 'MINI_TKP' ? 'bg-amber-100 text-amber-700' :
                    selectedPkg.package_type === 'TO_SUBKATEGORI' ? 'bg-purple-100 text-purple-700' :
                    'bg-[#1e3a8a]/10 text-[#1e3a8a]'
                  }`}>
                    {TYPE_LABELS[selectedPkg.package_type as PackageType] ?? selectedPkg.package_type}
                  </span>
                  <span className="font-medium text-gray-800 truncate">{selectedPkg.name}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${selectedPkg.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                    {selectedPkg.is_active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
              ) : (
                <span className="text-gray-400">-- Pilih paket ujian --</span>
              )}
              <ChevronDown className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform ${pkgDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {pkgDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.15 }}
                  className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-2xl shadow-xl z-20 overflow-hidden max-h-64 overflow-y-auto"
                >
                  {packages.map((pkg) => (
                    <button
                      key={pkg.id}
                      onClick={() => handleSelectPackage(pkg)}
                      className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0
                        ${selectedPkg?.id === pkg.id ? 'bg-blue-50' : ''}`}
                    >
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-md flex-shrink-0 ${
                        pkg.package_type === 'MINI_TIU' ? 'bg-blue-100 text-blue-700' :
                        pkg.package_type === 'MINI_TWK' ? 'bg-emerald-100 text-emerald-700' :
                        pkg.package_type === 'MINI_TKP' ? 'bg-amber-100 text-amber-700' :
                        pkg.package_type === 'TO_SUBKATEGORI' ? 'bg-purple-100 text-purple-700' :
                        'bg-[#1e3a8a]/10 text-[#1e3a8a]'
                      }`}>
                        {TYPE_LABELS[pkg.package_type] ?? pkg.package_type}
                      </span>
                      <span className="font-medium text-gray-800 flex-1 truncate text-sm">{pkg.name}</span>
                      {selectedPkg?.id === pkg.id && <Check className="w-4 h-4 text-[#1e3a8a] flex-shrink-0" />}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {!selectedPkg && (
        <div className="text-center py-20 bg-white rounded-2xl border border-gray-100 shadow-sm">
          <Package className="w-12 h-12 mx-auto mb-3 text-gray-200" />
          <p className="font-semibold text-gray-500">Pilih paket ujian di atas</p>
          <p className="text-sm text-gray-400 mt-1">Soal akan ditampilkan berdasarkan paket yang dipilih</p>
        </div>
      )}

      {selectedPkg && (
        <>
          <PackageCompletenessCard pkg={selectedPkg} counts={catCounts} requirements={requirements} />

          <div className="flex items-center gap-2 flex-wrap">
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => { setShowImporter(!showImporter); if (showForm) cancelForm(); }}
              className={`flex items-center gap-2 font-semibold px-4 py-2.5 rounded-xl transition-colors text-sm ${showImporter ? 'bg-amber-600 text-white' : 'bg-amber-500 hover:bg-amber-600 text-white'}`}
            >
              <FileUp className="w-4 h-4" />
              Import Teks / Word
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                restoredEditRef.current = '';
                setFormError('');
                setForm((prev) => ({ ...emptyForm, category: prev.category }));
                setEditId(null);
                setImageFile(null);
                setImagePreview(null);
                setImageCompMeta(null);
                setExpImageFile(null);
                setExpImagePreview(null);
                setExpCompMeta(null);
                setOptImageFiles({ A: null, B: null, C: null, D: null, E: null });
                setOptImagePreviews({ A: null, B: null, C: null, D: null, E: null });
                setOptCompMeta({ A: null, B: null, C: null, D: null, E: null });
                if (fileInputRef.current) fileInputRef.current.value = '';
                if (expFileInputRef.current) expFileInputRef.current.value = '';
                setSearchParams({ pkg: String(selectedPkg.id) }, { replace: true });
                setShowForm(true);
                setShowImporter(false);
              }}
              className="flex items-center gap-2 bg-[#1e3a8a] hover:bg-[#1e40af] text-white font-semibold px-4 py-2.5 rounded-xl transition-colors text-sm"
            >
              <Plus className="w-4 h-4" />
              Tambah Soal
            </motion.button>
          </div>

          <AnimatePresence>
            {showImporter && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <DocxImporter packageId={selectedPkg.id} packageType={selectedPkg.package_type} onImported={() => { setShowImporter(false); loadQuestions(); }} />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showForm && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <form onSubmit={handleSubmit} className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="font-bold text-gray-800 text-lg flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-[#1e3a8a]" />
                      {editId ? 'Edit Soal' : 'Tambah Soal Baru'}
                    </h3>
                    <button type="button" onClick={cancelForm} className="text-gray-400 hover:text-gray-600">
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="mb-4 flex items-center gap-2 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2">
                    <Package className="w-4 h-4 text-[#1e3a8a]" />
                    <span className="text-xs text-gray-500">Paket:</span>
                    <span className="text-sm font-semibold text-[#1e3a8a]">{selectedPkg.name}</span>
                  </div>

                  {formError && (
                    <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-700 font-medium">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Kategori</label>
                      <select
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value as Category })}
                        disabled={isCategoryLocked}
                        className={`w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a] ${
                          isCategoryLocked ? 'bg-gray-100 text-gray-500 cursor-not-allowed font-semibold' : 'bg-white text-gray-800'
                        }`}
                      >
                        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                      {isCategoryLocked && (
                        <p className="text-[11px] text-gray-400 mt-1">Kategori dikunci otomatis sesuai jenis paket.</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1.5">Sub-Materi / Topik Bab</label>
                      <input
                        type="text"
                        value={form.sub_category}
                        onChange={(e) => setForm({ ...form, sub_category: e.target.value })}
                        required
                        placeholder="Contoh: Silogisme, Figural Serial, Perbandingan Kuantitatif"
                        className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a] bg-white text-gray-800"
                      />
                    </div>

                    {form.category !== 'TKP' ? (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Jawaban Benar</label>
                        <select
                          value={form.correct_answer}
                          onChange={(e) => setForm({ ...form, correct_answer: e.target.value as AnswerOption })}
                          className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a]"
                        >
                          {OPTIONS.map((o) => <option key={o} value={o}>Opsi {o}</option>)}
                        </select>
                      </div>
                    ) : (
                      <div className="hidden md:block" />
                    )}
                  </div>

                  <div className="mb-4">
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-1.5">
                      <label className="block text-sm font-medium text-gray-700">
                        Teks Pertanyaan <span className="text-xs font-normal text-gray-400">(gunakan $...$ untuk rumus, $$...$$ untuk tabel/blok)</span>
                      </label>
                      {form.category === 'TIU' && (
                        <button
                          type="button"
                          onClick={handleInsertKatexTable}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1e3a8a] bg-blue-50 hover:bg-blue-100 border border-blue-200/80 px-2.5 py-1 rounded-lg transition-colors"
                          title="Sisipkan template tabel perbandingan X dan Y berbasis KaTeX (0 KB Egress)"
                        >
                          <Table className="w-3.5 h-3.5" />
                          + Sisipkan Tabel X &amp; Y (KaTeX)
                        </button>
                      )}
                    </div>
                    <textarea
                      value={form.question_text}
                      onChange={(e) => setForm({ ...form, question_text: e.target.value })}
                      rows={4}
                      required
                      placeholder="Masukkan pertanyaan di sini..."
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a8a]/30 focus:border-[#1e3a8a] resize-y"
                    />
                    {form.question_text.includes('$') && (
                      <div className="mt-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                        <p className="text-[11px] font-bold text-[#1e3a8a] flex items-center gap-1 mb-1">
                          <Eye className="w-3.5 h-3.5" /> Pratinjau Rumus / Tabel Soal:
                        </p>
                        <div className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap overflow-x-auto">
                          <MathText text={form.question_text} />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Upload Gambar Soal (Auto-Kompresi WebP < 80 KB) */}
                  <div className="mb-4">
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-1.5">
                      <label className="block text-sm font-medium text-gray-700">
                        Gambar Soal / Tabel Kompleks / 1-Gambar Figural (opsional)
                      </label>
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        Auto-Kompres WebP (&le; 80 KB)
                      </span>
                    </div>
                    {imagePreview ? (
                      <div className="space-y-1">
                        <div className="relative inline-block">
                          <img src={imagePreview} alt="Preview soal" className="max-h-56 max-w-full rounded-xl border border-gray-200 bg-white p-1 object-contain" />
                          <button type="button" onClick={removeImage} className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center shadow-md"><X className="w-3.5 h-3.5" /></button>
                        </div>
                        <div>
                          <CompressionBadge meta={imageCompMeta} />
                        </div>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-[#1e3a8a] hover:bg-blue-50/30 transition-colors">
                        <Image className="w-7 h-7 text-gray-300 mb-1.5" />
                        <span className="text-sm text-gray-500 font-medium">Klik untuk upload gambar soal / figural / tabel</span>
                        <span className="text-[11px] text-gray-400 mt-0.5">Otomatis dikonversi ke WebP ringan tanpa merusak ketajaman</span>
                        <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageChange} className="hidden" />
                      </label>
                    )}
                  </div>

                  <div className="mb-4">
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                      <label className="block text-sm font-medium text-gray-700">Tipe Pilihan Jawaban</label>
                      {form.category === 'TIU' && (
                        <button
                          type="button"
                          onClick={handleFillFiguralOptionLabels}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg transition-colors"
                          title="Cocok untuk soal 1 Gambar Figural Gabungan (hemat Egress & cepat diinput)"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Isi Cepat Opsi &ldquo;Gambar A&ndash;E&rdquo;
                        </button>
                      )}
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {(['text', 'image'] as OptionType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setForm({ ...form, option_type: t })}
                          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border-2 transition-all ${form.option_type === t ? 'border-[#1e3a8a] bg-[#1e3a8a]/5 text-[#1e3a8a]' : 'border-gray-200 bg-white text-gray-500'}`}
                        >
                          {t === 'text' ? 'Teks (Disarankan untuk 1-Gambar Figural)' : 'Gambar Terpisah per Opsi'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Options Input Block with TKP Points */}
                  <div className="space-y-3 mb-4">
                    {OPTIONS.map((opt) => {
                      const keyTxt = `option_${opt.toLowerCase()}` as keyof typeof form;
                      const keyPts = `points_${opt.toLowerCase()}` as keyof typeof form;
                      const isCorrect = opt === form.correct_answer && form.category !== 'TKP';
                      const textVal = String(form[keyTxt] ?? '');

                      return (
                        <div key={opt} className={`p-3 rounded-2xl border ${isCorrect ? 'border-[#10b981] bg-emerald-50' : 'border-gray-200'}`}>
                          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                            <div className="flex-1 w-full">
                              <label className="block text-xs font-medium text-gray-600 mb-1">Opsi {opt}</label>

                              {form.option_type === 'image' ? (
                                <div className="space-y-1.5">
                                  {optImagePreviews[opt] ? (
                                    <div>
                                      <div className="relative inline-block mt-1">
                                        <img src={optImagePreviews[opt]!} alt={`Preview Opsi ${opt}`} className="max-h-24 rounded-xl border border-gray-200 bg-white p-1 object-contain" />
                                        <button type="button" onClick={() => removeOptImage(opt)} className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center shadow-md"><X className="w-3 h-3" /></button>
                                      </div>
                                      <div>
                                        <CompressionBadge meta={optCompMeta[opt]} />
                                      </div>
                                    </div>
                                  ) : (
                                    <label className="flex items-center gap-2 px-4 py-2 bg-gray-50 border border-gray-200 border-dashed rounded-xl text-xs font-semibold text-gray-600 hover:bg-blue-50/40 hover:border-[#1e3a8a] cursor-pointer transition-all w-full sm:w-max">
                                      <Upload className="w-3.5 h-3.5 text-gray-400" />
                                      <span>Upload Gambar Opsi {opt} (Auto WebP)</span>
                                      <input type="file" accept="image/*" onChange={(e) => handleOptImageChange(e, opt)} className="hidden" />
                                    </label>
                                  )}
                                  <input type="hidden" value={textVal} required={!optImagePreviews[opt]} />
                                </div>
                              ) : (
                                <>
                                  <input
                                    value={textVal}
                                    onChange={(e) => setForm({ ...form, [keyTxt]: e.target.value })}
                                    required
                                    placeholder={`Isi teks opsi ${opt}`}
                                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                                  />
                                  {textVal.includes('$') && (
                                    <div className="mt-1.5 px-2.5 py-1.5 bg-white/80 border border-gray-200/80 rounded-lg text-xs text-gray-700 overflow-x-auto">
                                      <span className="text-[10px] font-bold text-gray-400 mr-1.5">Pratinjau:</span>
                                      <MathText text={textVal} />
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                            {form.category === 'TKP' && (
                              <div className="w-full sm:w-28">
                                <label className="block text-xs font-medium text-gray-600 mb-1">Poin (1-5)</label>
                                <input
                                  type="number"
                                  min="1"
                                  max="5"
                                  value={form[keyPts] as number}
                                  onChange={(e) => {
                                    const parsed = parseInt(e.target.value, 10);
                                    setForm({ ...form, [keyPts]: Number.isNaN(parsed) ? 0 : parsed });
                                  }}
                                  required
                                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm text-center font-bold bg-amber-50 text-amber-900 focus:ring-amber-500"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Input Teks Pembahasan */}
                  <div className="mb-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Pembahasan / Penjelasan Jawaban</label>
                    <textarea
                      value={form.explanation}
                      onChange={(e) => setForm({ ...form, explanation: e.target.value })}
                      rows={3}
                      placeholder="Jelaskan mengapa jawaban tersebut benar..."
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm resize-y"
                    />
                    {form.explanation.includes('$') && (
                      <div className="mt-2 bg-blue-50/60 border border-blue-100 rounded-xl px-3.5 py-2.5">
                        <p className="text-[11px] font-bold text-[#1e3a8a] flex items-center gap-1 mb-1">
                          <Eye className="w-3.5 h-3.5" /> Pratinjau Pembahasan:
                        </p>
                        <div className="text-xs text-gray-700 leading-relaxed whitespace-pre-wrap overflow-x-auto">
                          <MathText text={form.explanation} />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Komponen Upload Gambar Pembahasan (Auto-Kompresi WebP) */}
                  <div className="mb-6">
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Gambar Pembahasan (opsional — Auto WebP)</label>
                    {expImagePreview ? (
                      <div className="space-y-1">
                        <div className="relative inline-block">
                          <img src={expImagePreview} alt="Preview pembahasan" className="max-h-48 max-w-full rounded-xl border border-gray-200 bg-white p-1 object-contain" />
                          <button type="button" onClick={removeExpImage} className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center shadow-md"><X className="w-3.5 h-3.5" /></button>
                        </div>
                        <div>
                          <CompressionBadge meta={expCompMeta} />
                        </div>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-amber-500 hover:bg-amber-50/20">
                        <Image className="w-6 h-6 text-gray-300 mb-1" />
                        <span className="text-xs text-gray-500">Klik untuk upload bagan, rumus, atau gambar penjelasan</span>
                        <input ref={expFileInputRef} type="file" accept="image/*" onChange={handleExpImageChange} className="hidden" />
                      </label>
                    )}
                  </div>

                  <div className="flex gap-3 justify-end">
                    <button type="button" onClick={cancelForm} className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-medium text-sm">Batal</button>
                    <button type="submit" disabled={isBusy} className="px-5 py-2.5 rounded-xl bg-[#10b981] text-white font-semibold text-sm disabled:opacity-60 flex items-center gap-1.5">
                      {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                      {saving ? 'Menyimpan...' : editId ? 'Simpan Perubahan' : 'Tambah Soal'}
                    </button>
                  </div>
                </form>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Filters */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari teks soal atau sub-materi..." className="w-full pl-9 pr-3 py-2 text-sm border border-gray-200 rounded-xl" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Filter className="w-4 h-4 text-gray-400" />
              {(['ALL', ...CATEGORIES] as const).map((cat) => (
                <button key={cat} onClick={() => setFilterCat(cat)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${filterCat === cat ? 'bg-[#1e3a8a] text-white' : 'bg-gray-100 text-gray-600'}`}>
                  {cat === 'ALL' ? 'Semua' : cat} {cat !== 'ALL' && `(${catCounts[cat]})`}
                </button>
              ))}
            </div>
          </div>

          {/* Questions List (tanpa stagger delay + pagination 25 item agar instan pada paket 110 soal) */}
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="bg-white rounded-2xl border border-gray-100 p-5 space-y-3 animate-pulse">
                  <div className="flex gap-2">
                    <div className="h-5 w-14 bg-gray-100 rounded-full" />
                    <div className="h-5 w-28 bg-gray-100 rounded-full" />
                  </div>
                  <div className="h-4 w-3/4 bg-gray-100 rounded" />
                  <div className="h-4 w-1/2 bg-gray-100 rounded" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200 text-gray-400 text-sm">
              {questions.length === 0
                ? 'Belum ada soal di paket ini. Gunakan tombol "Import Teks / Word" atau "Tambah Soal".'
                : 'Tidak ada soal yang cocok dengan filter atau pencarian saat ini.'}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleQuestions.map((q: any, idx: number) => (
                <div key={q.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 hover:border-gray-200 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className="text-xs font-bold text-gray-400">#{idx + 1}</span>
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${catColors[q.category]}`}>{q.category}</span>

                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 border border-gray-200/60 uppercase tracking-wide">
                          {q.sub_category ? q.sub_category : 'Umum'}
                        </span>

                        {q.image_url && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                            Bergambar
                          </span>
                        )}

                        <span className="text-xs text-gray-400">{String(q.id).slice(0, 8)}</span>
                      </div>

                      <div className="text-sm text-gray-700 font-medium line-clamp-3 leading-relaxed overflow-x-auto">
                        <MathText text={q.question_text} />
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {OPTIONS.map((opt) => {
                          const rawVal = String(q[`option_${opt.toLowerCase()}` as keyof Question] ?? '');
                          const trimmedVal = rawVal.trim();
                          const isImgOpt = q.option_type === 'image' || trimmedVal.startsWith('http://') || trimmedVal.startsWith('https://');
                          const hasMath = !isImgOpt && rawVal.includes('$');
                          const isCorrect = opt === q.correct_answer && q.category !== 'TKP';
                          const pts = q[`points_${opt.toLowerCase()}` as any];

                          return (
                            <span
                              key={opt}
                              className={`text-xs px-2.5 py-1 rounded-md inline-flex items-center gap-1 max-w-full ${
                                isCorrect ? 'bg-[#10b981] text-white font-semibold' : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              <span className="font-bold flex-shrink-0">{opt}:</span>
                              {isImgOpt ? (
                                <span className="italic opacity-80">[Gambar]</span>
                              ) : hasMath ? (
                                <span className="truncate max-w-[220px]">
                                  <MathText text={rawVal} />
                                </span>
                              ) : (
                                <span className="truncate max-w-[180px]">
                                  {rawVal}
                                </span>
                              )}
                              {q.category === 'TKP' && (
                                <b className={`ml-0.5 flex-shrink-0 ${isCorrect ? 'text-white' : 'text-amber-700'}`}>
                                  ({pts ?? 0}p)
                                </b>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button onClick={() => openEditForm(q, true)} className="w-8 h-8 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center transition-colors" title="Edit soal">
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button onClick={() => { if (confirm('Hapus soal ini?')) confirmDelete(q.id); }} className="w-8 h-8 bg-red-50 hover:bg-red-100 text-red-500 rounded-lg flex items-center justify-center transition-colors" title="Hapus soal">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Kontrol Pagination agar halaman 110 soal tetap ringan */}
              {remainingCount > 0 && (
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                    className="px-4 py-2.5 rounded-xl bg-white border border-gray-200 hover:border-[#1e3a8a] text-sm font-semibold text-[#1e3a8a] shadow-sm transition-colors"
                  >
                    Tampilkan {Math.min(PAGE_SIZE, remainingCount)} Soal Berikutnya ({remainingCount} tersisa)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filtered.length)}
                    className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-600 transition-colors"
                  >
                    Tampilkan Semua ({filtered.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
