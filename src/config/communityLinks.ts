export const COMMUNITY_LINKS = {
  // Link undangan grup WhatsApp resmi (Info Tryout & Pejuang SKD)
  waGroupUrl: 'https://chat.whatsapp.com/FbVoCEyePkzE8r2mPl23SR?s=cl&p=i&iam=2',
  waGroupName: 'Info Tryout & Pejuang SKD',

  // Opsional: isi dengan link WA Admin / Google Form pendaftaran Batch 2 jika ingin menampilkan tombol sekunder di ExamResults
  batch2CtaUrl: '',
};

export function normalizeAccessGroups(groups?: string[] | null): string[] {
  if (!Array.isArray(groups) || groups.length === 0) return ['UMUM'];
  const cleaned = Array.from(
    new Set(groups.map((g) => String(g).trim().toUpperCase()).filter(Boolean))
  );
  return cleaned.length > 0 ? cleaned : ['UMUM'];
}

/**
 * Hanya true untuk peserta umum (bukan siswa kelas berbayar ONLINE/OFFLINE, bukan murni MITRA, bukan Admin/Tutor).
 */
export function isEligibleForPublicCommunity(
  groups?: string[] | null,
  role?: string | null
): boolean {
  if (role && role !== 'participant') return false;

  const normalized = normalizeAccessGroups(groups);
  const isPaidClassMember = normalized.some(
    (g) =>
      g.startsWith('ONLINE') ||
      g.startsWith('OFFLINE') ||
      g === 'KELAS_ONLINE' ||
      g === 'KELAS_OFFLINE'
  );
  const isMitraOnly = normalized.length > 0 && normalized.every((g) => g === 'MITRA');

  return !isPaidClassMember && !isMitraOnly;
}
