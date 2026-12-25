import { useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, LogOut, MessageCircle, RefreshCw, CheckCircle2, Info } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';

const WA_NUMBER = '628175201122';

export default function WaitingRoom() {
  const { state, signOut } = useApp();
  const profile = state.profile;

  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [statusNote, setStatusNote] = useState<{ type: 'pending' | 'approved' | 'error'; text: string } | null>(null);

  const isAdmin = profile?.role === 'admin';
  const waMessage = encodeURIComponent(
    isAdmin
      ? `Halo Admin LESKD.ID, saya ${profile?.full_name} (${profile?.email}) ingin konfirmasi persetujuan akun Admin.`
      : `Halo Admin LESKD.ID, saya ${profile?.full_name} (${profile?.email}) sudah membuat akun peserta dan ingin konfirmasi aktivasi akun.`
  );

  async function handleCheckStatus() {
    if (!profile?.id || checking || cooldown) return;

    setChecking(true);
    setStatusNote(null);

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('is_approved')
        .eq('id', profile.id)
        .maybeSingle();

      if (error) {
        console.error('Gagal memeriksa status persetujuan:', error);
        setStatusNote({
          type: 'error',
          text: 'Gagal terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.',
        });
      } else if (data?.is_approved) {
        setStatusNote({
          type: 'approved',
          text: 'Akun Anda sudah aktif! Mengalihkan ke Dashboard...',
        });
        window.location.reload();
        return;
      } else {
        setStatusNote({
          type: 'pending',
          text: 'Akun Anda masih dalam antrean persetujuan Admin. Silakan cek kembali beberapa saat lagi.',
        });
      }
    } catch (err) {
      console.error('Error cek status WaitingRoom:', err);
      setStatusNote({
        type: 'error',
        text: 'Terjadi kendala saat memeriksa status akun.',
      });
    } finally {
      setChecking(false);
      setCooldown(true);
      setTimeout(() => setCooldown(false), 5000);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-gray-100">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 max-w-7xl mx-auto w-full">
          <span className="text-[#1e3a8a] font-black text-2xl tracking-tight">LESKD.ID</span>
          <button
            type="button"
            onClick={signOut}
            className="flex items-center gap-1.5 text-gray-500 hover:text-gray-700 text-sm font-semibold transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white border border-gray-200/80 rounded-3xl shadow-lg shadow-blue-900/5 p-6 sm:p-8 max-w-md w-full text-center"
        >
          <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-5">
            <Clock className="w-8 h-8 text-amber-600" />
          </div>

          <h1 className="text-2xl font-extrabold text-gray-900 mb-2">Menunggu Aktivasi Akun</h1>
          <p className="text-gray-600 text-sm leading-relaxed mb-5">
            Halo, <span className="font-bold text-gray-800">{profile?.full_name}</span>!
            <br />
            Akun {isAdmin ? 'Admin' : 'Peserta'} Anda sudah tercatat dan sedang menunggu persetujuan berkala dari{' '}
            {isAdmin ? 'Super Admin' : 'Admin LESKD.ID'}.
          </p>

          <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 mb-5 text-left space-y-1">
            <p className="text-[11px] text-gray-400 font-bold uppercase tracking-wider">Detail Akun Terdaftar</p>
            <p className="text-sm font-semibold text-gray-800">{profile?.full_name}</p>
            <p className="text-xs text-gray-500 break-all">{profile?.email}</p>
            <span
              className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full mt-1.5 ${
                isAdmin ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {isAdmin ? 'Admin' : 'Peserta'}
            </span>
          </div>

          {/* Umpan Balik Hasil Cek Status */}
          {statusNote && (
            <div
              className={`mb-4 rounded-xl px-3.5 py-2.5 text-xs font-medium text-left flex items-start gap-2 ${
                statusNote.type === 'approved'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : statusNote.type === 'error'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-blue-50 text-[#1e3a8a] border border-blue-200'
              }`}
            >
              {statusNote.type === 'approved' ? (
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{statusNote.text}</span>
            </div>
          )}

          {/* Tombol Utama: Cek Status Aktivasi */}
          <button
            type="button"
            disabled={checking || cooldown}
            onClick={handleCheckStatus}
            className="flex items-center justify-center gap-2 w-full py-3.5 bg-[#1e3a8a] hover:bg-[#1e40af] text-white font-bold text-sm rounded-2xl transition-colors mb-3 shadow-sm disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>
              {checking
                ? 'Memeriksa Status...'
                : cooldown
                  ? 'Tunggu Sebentar...'
                  : 'Cek Status Aktivasi Akun'}
            </span>
          </button>

          {/* Tombol Sekunder: Bantuan WA (tidak terlalu agresif agar tidak membanjiri WA Admin) */}
          <a
            href={`https://wa.me/${WA_NUMBER}?text=${waMessage}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 w-full py-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold text-sm rounded-2xl transition-colors mb-3"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Butuh Bantuan? Hubungi Admin WA</span>
          </a>

          <button
            type="button"
            onClick={signOut}
            className="w-full py-2.5 text-gray-500 hover:text-gray-700 text-xs font-semibold border border-gray-200 rounded-2xl hover:bg-gray-50 transition-colors"
          >
            Keluar dari Akun
          </button>
        </motion.div>
      </main>
    </div>
  );
}
