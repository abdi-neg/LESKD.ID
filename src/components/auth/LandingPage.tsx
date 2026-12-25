import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Shield,
  UserPlus,
  LogIn,
  MessageCircle,
  Instagram,
  Facebook,
  Mail,
  ArrowRight,
  BookOpen,
  BarChart3,
  CheckCircle2,
  ShieldCheck,
  GraduationCap,
  ExternalLink,
  Sparkles
} from 'lucide-react';
import LoginModal from './LoginModal';
import { useNavigate, useSearchParams } from 'react-router-dom';

type ModalType = 'admin-login' | 'admin-register' | 'participant-login' | 'participant-register' | null;

export default function LandingPage() {
  const [modal, setModal] = useState<ModalType>(null);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Dukungan tautan langsung untuk grup WA:
  // www.leskd.id/?auth=register (langsung buka form Buat Akun)
  // www.leskd.id/?auth=login    (langsung buka form Masuk)
  useEffect(() => {
    const authParam = searchParams.get('auth')?.toLowerCase();
    if (authParam === 'register') {
      setModal('participant-register');
    } else if (authParam === 'login') {
      setModal('participant-login');
    }
  }, [searchParams]);

  const handleCloseModal = () => {
    setModal(null);
    if (searchParams.has('auth')) {
      setSearchParams({}, { replace: true });
    }
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // KANAL KONEKSI DATA RESMI LESKD.ID
  const LINKS = {
    googleFormSignUp: "https://docs.google.com/forms/d/e/1FAIpQLSdhllShAMHi9sKDsLVkidWqVPVFfhbt9BxRmSyRfZjjv3t2Yw/viewform",
    whatsapp: "https://wa.me/628175201122",
    instagram: "https://www.instagram.com/leskd.id?igsh=Z2xlOWthMGkxcGNy&utm_source=qr",
    facebook: "https://www.facebook.com/share/1GgSM37wz4/?mibextid=wwXIfr",
    email: "mailto:dileskd.id@gmail.com"
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans antialiased selection:bg-blue-200 flex flex-col justify-between">
      <div>
        {/* ─── HEADER NAVBAR (Opsi 1: Ringan di Desktop, Tetap Jelas di HP) ─── */}
        <nav className="bg-white/90 backdrop-blur-md border-b border-slate-200 py-3.5 px-4 sm:px-6 md:px-12 flex items-center justify-between gap-3 sticky top-0 z-50 shadow-sm">
          <div
            className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight cursor-pointer flex-shrink-0 text-[#1e3a8a]"
            onClick={() => navigate('/')}
          >
            LESKD.ID
          </div>

          <div className="flex items-center gap-2 sm:gap-4 md:gap-5">
            {/* Pintasan Navigasi Khusus Desktop */}
            <div className="hidden md:flex items-center gap-6">
              <button
                type="button"
                onClick={() => scrollToSection('program-kelas')}
                className="text-sm font-semibold text-slate-600 hover:text-[#1e3a8a] transition-colors cursor-pointer"
              >
                Program Kelas
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('fitur-utama')}
                className="text-sm font-semibold text-slate-600 hover:text-[#1e3a8a] transition-colors cursor-pointer"
              >
                Fitur
              </button>
            </div>

            <span className="hidden md:block h-5 w-px bg-slate-200" />

            {/* Aksi Akun Ringan (Tidak Berebut Fokus dengan CTA Utama di Hero) */}
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setModal('participant-login')}
                className="flex items-center gap-1.5 text-slate-600 hover:text-[#1e3a8a] hover:bg-slate-100 px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>Masuk</span>
              </button>
              <button
                type="button"
                onClick={() => setModal('participant-register')}
                className="flex items-center gap-1.5 bg-white hover:bg-emerald-50 text-[#059669] border-2 border-[#10b981] px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>Buat Akun</span>
              </button>
            </div>
          </div>
        </nav>

        {/* ─── HERO SECTION ─── */}
        <main className="max-w-7xl mx-auto px-5 sm:px-6 md:px-12 pt-10 md:pt-16 pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">

            {/* BAGIAN KIRI: Teks Utama */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="lg:col-span-7 space-y-5"
            >
              <span className="inline-block bg-blue-100 text-[#1e3a8a] px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-widest border border-blue-200/50">
                Platform Simulasi CAT & Bimbel SKD
              </span>

              <h1 className="text-3xl sm:text-5xl lg:text-[3.4rem] font-black text-slate-900 leading-[1.12] tracking-tight">
                Raih Impian ASN Bersama Persiapan Terbaik di{' '}
                <span className="text-[#1e3a8a]">LESKD.ID</span>
              </h1>

              <p className="text-slate-500 text-base sm:text-lg leading-relaxed max-w-2xl font-medium">
                Selamat datang di <strong className="text-slate-700">LESKD.ID</strong>, platform persiapan seleksi CPNS dan Sekolah Kedinasan. Dilengkapi simulasi CAT standar BKN, pemetaan diagnostik kelemahan per sub-materi, serta evaluasi kecepatan pengerjaan secara otomatis.
              </p>

              {/* Sorotan Ringkas */}
              <div className="flex flex-wrap gap-2.5 pt-1">
                {[
                  'Simulasi CAT Standar BKN',
                  'Diagnostik Sub-Materi',
                  'Auto-Save Tahan Sinyal Putus'
                ].map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 bg-white border border-slate-200/90 px-3 py-1.5 rounded-full text-xs font-bold text-slate-600 shadow-sm"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                    {item}
                  </span>
                ))}
              </div>
            </motion.div>

            {/* BAGIAN KANAN: Kartu Utama Akses Akun Website (1 Primary CTA Solid) */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 }}
              className="lg:col-span-5"
            >
              <div className="bg-white rounded-3xl p-6 sm:p-9 shadow-2xl shadow-blue-900/5 border border-slate-200/80 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-50 rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none" />

                <div className="relative z-10">
                  <span className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider mb-3">
                    <Sparkles className="w-3.5 h-3.5" />
                    Akses Portal CAT Peserta
                  </span>

                  <h2 className="text-2xl font-black text-slate-900 mb-2">
                    Siap Ikut Tryout atau Latihan?
                  </h2>
                  <p className="text-slate-500 text-sm leading-relaxed mb-6 font-medium">
                    Buat akun peserta terlebih dahulu untuk mengakses simulasi <strong>Tryout Akbar</strong>, latihan soal CAT, grafik diagnostik, dan ruang kelas.
                  </p>

                  {/* TOMBOL UTAMA: BUAT AKUN PESERTA */}
                  <button
                    type="button"
                    onClick={() => setModal('participant-register')}
                    className="w-full bg-gradient-to-r from-[#10b981] to-emerald-600 hover:from-[#059669] hover:to-emerald-700 text-white font-extrabold py-4 px-6 rounded-2xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-600/25 active:scale-[0.98] group mb-3 cursor-pointer"
                  >
                    <UserPlus className="w-5 h-5" />
                    <span>BUAT AKUN PESERTA</span>
                    <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                  </button>

                  {/* TOMBOL KEDUA: MASUK BAGI YANG SUDAH PUNYA AKUN */}
                  <button
                    type="button"
                    onClick={() => setModal('participant-login')}
                    className="w-full bg-slate-50 hover:bg-blue-50/70 text-[#1e3a8a] font-bold py-3.5 px-6 rounded-2xl flex items-center justify-center gap-2 transition-all border border-slate-200 hover:border-blue-200 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Sudah Punya Akun? Masuk</span>
                  </button>

                  {/* Pemisah & Tautan Jelas Khusus Pendaftaran Kelas Bimbel */}
                  <div className="mt-6 pt-5 border-t border-slate-100 text-center space-y-2">
                    <p className="text-[11px] font-semibold text-slate-400">
                      Ingin mendaftar program bimbingan kelas intensif (Online / Offline)?
                    </p>
                    <button
                      type="button"
                      onClick={() => scrollToSection('program-kelas')}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#1e3a8a] hover:underline cursor-pointer"
                    >
                      Lihat Info & Formulir Pendaftaran Kelas Bimbel
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </main>

        {/* ─── BAGIAN KONTEN UTAMA (PROGRAM KELAS DI ATAS, FITUR UTAMA DI BAWAH) ─── */}
        <section className="bg-white border-t border-slate-100 py-16 md:py-20">
          <div className="max-w-7xl mx-auto px-5 sm:px-6 md:px-12">

            {/* 1. PENDAFTARAN KELAS BIMBEL INTENSIF */}
            <div
              id="program-kelas"
              className="mb-16 md:mb-20 rounded-3xl bg-gradient-to-br from-[#1e3a8a] via-blue-800 to-slate-900 p-7 sm:p-10 text-white shadow-xl shadow-blue-900/15 relative overflow-hidden scroll-mt-24"
            >
              <div className="absolute -right-12 -top-12 w-56 h-56 bg-white/5 rounded-full blur-3xl pointer-events-none" />
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                <div className="lg:col-span-7 space-y-3">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-blue-100 text-[11px] font-extrabold uppercase tracking-wider">
                    <GraduationCap className="w-3.5 h-3.5" />
                    Program Bimbingan Berbayar (Online & Offline)
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-black leading-tight">
                    Ingin Daftar Kelas Bimbel Intensif SKD?
                  </h2>
                  <p className="text-blue-100/85 text-sm leading-relaxed max-w-xl">
                    Khusus calon siswa yang ingin bergabung di kelas bimbingan intensif bersama tentor (sesi tatap muka / live Zoom, modul PDF, rekaman, & drilling penuh), silakan isi formulir pendaftaran kelas resmi di samping.
                  </p>
                </div>

                <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3">
                  <a
                    href={LINKS.googleFormSignUp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full bg-white hover:bg-blue-50 text-[#1e3a8a] font-extrabold py-3.5 px-5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-md text-sm"
                  >
                    <span>Isi Formulir Pendaftaran Kelas</span>
                    <ExternalLink className="w-4 h-4 flex-shrink-0" />
                  </a>
                  <a
                    href={LINKS.whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold py-3.5 px-5 rounded-xl flex items-center justify-center gap-2 transition-all text-sm"
                  >
                    <MessageCircle className="w-4 h-4 flex-shrink-0" />
                    <span>Konsultasi Kelas via WhatsApp</span>
                  </a>
                </div>
              </div>
            </div>

            {/* 2. FITUR UTAMA PLATFORM */}
            <div id="fitur-utama" className="scroll-mt-24">
              <div className="mb-12 max-w-2xl">
                <span className="text-[10px] font-black text-[#1e3a8a] uppercase tracking-widest block mb-2">
                  Sistem Terintegrasi
                </span>
                <h2 className="text-3xl font-black text-slate-900 mb-4">Fitur Utama Platform</h2>
                <p className="text-slate-500 font-medium leading-relaxed">
                  Metode persiapan ujian modern yang dirancang sistematis untuk menghasilkan metrik belajar berbasis data, akurat, dan adaptif di HP maupun laptop.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-14">
                {/* Kartu Fitur 1 */}
                <div className="p-6 rounded-2xl border border-slate-100 hover:border-blue-200 hover:shadow-lg hover:shadow-blue-900/5 transition-all bg-slate-50 hover:bg-white group cursor-default">
                  <div className="w-12 h-12 bg-white border border-slate-200 rounded-xl flex items-center justify-center mb-5 group-hover:bg-blue-50 group-hover:border-blue-100 transition-colors">
                    <ShieldCheck className="w-6 h-6 text-slate-400 group-hover:text-blue-600" />
                  </div>
                  <h4 className="font-bold text-slate-800 mb-2">CAT Engine Standar BKN</h4>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    Urutan resmi TWK–TIU–TKP, pembobotan TKP 1–5, rumus matematika jernih, dan auto-save agar aman meski sinyal tidak stabil.
                  </p>
                </div>

                {/* Kartu Fitur 2 */}
                <div className="p-6 rounded-2xl border border-slate-100 hover:border-blue-200 hover:shadow-lg hover:shadow-blue-900/5 transition-all bg-slate-50 hover:bg-white group cursor-default">
                  <div className="w-12 h-12 bg-white border border-slate-200 rounded-xl flex items-center justify-center mb-5 group-hover:bg-blue-50 group-hover:border-blue-100 transition-colors">
                    <BarChart3 className="w-6 h-6 text-slate-400 group-hover:text-blue-600" />
                  </div>
                  <h4 className="font-bold text-slate-800 mb-2">Peta Diagnostik & Ritme Waktu</h4>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    Temukan bab yang masih lemah lewat grafik akurasi per sub-materi serta evaluasi kecepatan standar 54 detik/soal.
                  </p>
                </div>

                {/* Kartu Fitur 3 */}
                <div className="p-6 rounded-2xl border border-slate-100 hover:border-blue-200 hover:shadow-lg hover:shadow-blue-900/5 transition-all bg-slate-50 hover:bg-white group cursor-default">
                  <div className="w-12 h-12 bg-white border border-slate-200 rounded-xl flex items-center justify-center mb-5 group-hover:bg-blue-50 group-hover:border-blue-100 transition-colors">
                    <BookOpen className="w-6 h-6 text-slate-400 group-hover:text-blue-600" />
                  </div>
                  <h4 className="font-bold text-slate-800 mb-2">Drilling HOTS & Ruang Kelas</h4>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    Latihan terfokus per bab materi lengkap dengan pembahasan resmi, modul PDF, serta rekaman kelas dalam satu akun.
                  </p>
                </div>
              </div>
            </div>

            {/* 3. KANAL KONSULTASI / SOSMED */}
            <div className="bg-slate-50 rounded-2xl border border-slate-200 p-6 md:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-5 text-left">
                <h2 className="text-base md:text-lg font-bold text-slate-900 uppercase tracking-wide">Hubungi Layanan Informasi</h2>
                <p className="mt-1 text-slate-500 text-xs leading-relaxed">
                  Jika Anda memiliki pertanyaan mengenai akun tryout, pendaftaran kelas intensif, atau kendala teknis, silakan hubungi tim kami melalui kanal resmi berikut.
                </p>
              </div>

              <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <a
                  href={LINKS.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center py-3 px-2 rounded-xl bg-white border border-slate-200 hover:border-[#1e3a8a] transition-all group"
                >
                  <MessageCircle className="w-4 h-4 text-[#1e3a8a]" />
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-600 group-hover:text-[#1e3a8a]">WhatsApp</span>
                </a>

                <a
                  href={LINKS.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center py-3 px-2 rounded-xl bg-white border border-slate-200 hover:border-[#1e3a8a] transition-all group"
                >
                  <Instagram className="w-4 h-4 text-[#1e3a8a]" />
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-600 group-hover:text-[#1e3a8a]">Instagram</span>
                </a>

                <a
                  href={LINKS.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col items-center justify-center py-3 px-2 rounded-xl bg-white border border-slate-200 hover:border-[#1e3a8a] transition-all group"
                >
                  <Facebook className="w-4 h-4 text-[#1e3a8a]" />
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-600 group-hover:text-[#1e3a8a]">Facebook</span>
                </a>

                <a
                  href={LINKS.email}
                  className="flex flex-col items-center justify-center py-3 px-2 rounded-xl bg-white border border-slate-200 hover:border-[#1e3a8a] transition-all group"
                >
                  <Mail className="w-4 h-4 text-[#1e3a8a]" />
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-600 group-hover:text-[#1e3a8a]">Email</span>
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* ─── FOOTER ─── */}
      <footer className="bg-white border-t border-slate-100 text-slate-400 text-[11px] py-6 px-6">
        <div className="max-w-7xl mx-auto px-0 md:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} LESKD.ID. Hak Cipta Dilindungi Undang-Undang.</p>

          <button
            type="button"
            onClick={() => setModal('admin-login')}
            className="text-slate-300 hover:text-slate-400 transition-colors flex items-center gap-1 select-none focus:outline-none font-medium"
            title="Sistem Manajemen Internal"
          >
            <Shield className="w-3 h-3" />
            Portal Staf
          </button>
        </div>
      </footer>

      {/* MODAL TRIGGER */}
      {modal && (
        <LoginModal
          mode={modal}
          onClose={handleCloseModal}
          onSwitchMode={setModal}
        />
      )}
    </div>
  );
}
