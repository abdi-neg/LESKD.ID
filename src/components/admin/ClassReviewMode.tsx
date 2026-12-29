import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Users,
  Target,
  CheckSquare,
  AlertTriangle,
  Calendar,
  PenTool,
  Monitor,
  Eye,
  EyeOff,
  BarChart2,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  Wifi,
  WifiOff,
  Lock,
  Flame,
  ArrowUpDown,
  Filter,
  Check,
  LayoutGrid,
  RotateCcw
} from 'lucide-react';
import HybridWhiteboard from './HybridWhiteboard';
import MathText from '../common/MathText';

interface StudentAnswer {
  name: string;
  answer: string;
  points?: number;
}

interface OptionCounts {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
}

type HeatmapSeverity = 'red' | 'yellow' | 'green' | 'neutral';
type SortMode = 'original' | 'hardest';
type PriorityFilter = 'all' | 'red';

interface QuestionStat {
  qId: string;
  originalNumber: number;
  isTKP: boolean;
  questionData: any;
  correctStudents: StudentAnswer[];
  wrongStudents: StudentAnswer[];
  unansweredStudents: StudentAnswer[];
  tkpPoint5: StudentAnswer[];
  tkpPoint4: StudentAnswer[];
  tkpPointOthers: StudentAnswer[];
  optionCounts: OptionCounts;
  totalStudents: number;
  accuracy: number;
  avgTkpScore: number;
  sortScore: number;
  severity: HeatmapSeverity;
}

interface ProjectorAnonStats {
  totalStudents: number;
  successRate: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  tkpPoint5Count: number;
  tkpPoint4Count: number;
  tkpPointOthersCount: number;
  optionCounts: OptionCounts;
}

interface ProjectorSyncPayload {
  currentIndex: number;
  totalQuestions: number;
  originalQuestionNumber: number;
  totalOriginalQuestions: number;
  selectedDate: string;
  questionData: any;
  anonStats: ProjectorAnonStats;
  showAnswerKey: boolean;
  showStats: boolean;
  fontScale: number;
}

type ChannelMessage =
  | { type: 'PROJECTOR_READY' }
  | { type: 'PROJECTOR_CLOSED' }
  | { type: 'HOST_PING' }
  | { type: 'NAVIGATE_DELTA'; delta: 1 | -1 }
  | { type: 'SYNC_STATE'; payload: ProjectorSyncPayload };

const SEVERITY_RANK: Record<HeatmapSeverity, number> = {
  red: 0,
  yellow: 1,
  green: 2,
  neutral: 3,
};

const extractLetter = (rawContent: any): string => {
  if (rawContent == null) return '';
  if (typeof rawContent === 'string') return rawContent.trim().toLowerCase();

  if (typeof rawContent === 'object') {
    if (rawContent.selectedAnswer) return String(rawContent.selectedAnswer).trim().toLowerCase();
    if (rawContent.selected_answer) return String(rawContent.selected_answer).trim().toLowerCase();
    if (rawContent.answer) return String(rawContent.answer).trim().toLowerCase();
    if (rawContent.value) return String(rawContent.value).trim().toLowerCase();
    if (rawContent.option) return String(rawContent.option).trim().toLowerCase();
    if (rawContent.selected) return String(rawContent.selected).trim().toLowerCase();
    if (rawContent.userAnswer) return String(rawContent.userAnswer).trim().toLowerCase();
  }
  return '';
};

const parseSnapshot = (rawSnap: any) => {
  let snap = rawSnap;
  if (typeof snap === 'string') {
    try { snap = JSON.parse(snap); } catch {}
  }
  if (typeof snap === 'string') {
    try { snap = JSON.parse(snap); } catch {}
  }
  return snap;
};

// Deteksi otomatis opsi bergambar (baik yang tersimpan di option_a..e maupun option_a_image..e_image)
const resolveOptionContent = (q: any, opt: 'a' | 'b' | 'c' | 'd' | 'e') => {
  const rawText = typeof q?.[`option_${opt}`] === 'string' ? q[`option_${opt}`].trim() : '';
  const explicitImg = typeof q?.[`option_${opt}_image`] === 'string' ? q[`option_${opt}_image`].trim() : '';

  const isRawUrl = /^https?:\/\/\S+$/i.test(rawText);
  const isImageExt = /\.(png|jpe?g|gif|webp|svg|bmp|avif)(\?.*)?$/i.test(rawText);
  const isSupabasePublicFile = rawText.includes('/storage/v1/object/public/');
  const isDataImage = /^data:image\//i.test(rawText);

  const textIsImage =
    isDataImage ||
    (isRawUrl && (q?.option_type === 'image' || isImageExt || isSupabasePublicFile));

  if (textIsImage) {
    return {
      text: '',
      imageUrl: explicitImg || rawText,
    };
  }

  return {
    text: rawText,
    imageUrl: explicitImg || null,
  };
};

export default function ClassReviewMode() {
  const { packageId } = useParams<{ packageId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isProjectorMode = searchParams.get('mode') === 'projector';

  // === STATE HOST (LAPTOP TENTOR) ===
  const [loading, setLoading] = useState(!isProjectorMode);
  const [rawData, setRawData] = useState<any[]>([]);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('all');

  // State Quick-Jump Heatmap & Prioritas (Khusus Laptop Tentor)
  const [sortMode, setSortMode] = useState<SortMode>('original');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [isHeatmapOpen, setIsHeatmapOpen] = useState<boolean>(false);
  const [discussedIds, setDiscussedIds] = useState<Set<string>>(() => new Set());

  // Kendali tampilan Layar Proyektor (dikelola dari Laptop Tentor)
  const [projectorConnected, setProjectorConnected] = useState(false);
  const [lcdShowAnswerKey, setLcdShowAnswerKey] = useState(false);
  const [lcdShowStats, setLcdShowStats] = useState(true);
  const [lcdFontScale, setLcdFontScale] = useState<number>(110);
  const [popupWarning, setPopupWarning] = useState(false);

  const projectorWindowRef = useRef<Window | null>(null);
  const hostChannelRef = useRef<BroadcastChannel | null>(null);
  const latestPayloadRef = useRef<ProjectorSyncPayload | null>(null);
  const displayedQuestionsRef = useRef<QuestionStat[]>([]);

  // === STATE PROJECTOR (LAYAR LCD) ===
  const [projectorPayload, setProjectorPayload] = useState<ProjectorSyncPayload | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const projectorChannelRef = useRef<BroadcastChannel | null>(null);
  const hasSyncedRef = useRef<boolean>(false);

  // State kendali buka-tutup dan mode Hybrid Whiteboard
  const [isWhiteboardOpen, setIsWhiteboardOpen] = useState(false);
  const [whiteboardMode, setWhiteboardMode] = useState<string>('closed');

  const handleWhiteboardModeChange = useCallback((nextMode: string) => {
    setWhiteboardMode(nextMode);
  }, []);

  const channelName = `leskd_class_review_${packageId ?? 'default'}`;

  // Fetch data HANYA di jendela Laptop (jendela LCD 0 kueri ke Supabase)
  const fetchClassData = useCallback(async () => {
    if (!packageId || isProjectorMode) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('exam_results')
        .select('participant_id, user_name, review_snapshot, completed_at, started_at')
        .eq('package_id', packageId)
        .not('review_snapshot', 'is', null);

      if (error) throw error;

      if (data && data.length > 0) {
        setRawData(data);

        const datesMap = new Map<string, number>();
        data.forEach((item) => {
          const dateStr = item.completed_at ? item.completed_at : item.started_at;
          if (dateStr) {
            const dateObj = new Date(dateStr);
            const formattedDate = dateObj.toLocaleDateString('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });
            if (!datesMap.has(formattedDate)) {
              datesMap.set(formattedDate, dateObj.getTime());
            }
          }
        });

        const sortedDates = Array.from(datesMap.entries())
          .sort((a, b) => b[1] - a[1])
          .map((entry) => entry[0]);

        setAvailableDates(sortedDates);
      } else {
        setRawData([]);
        setAvailableDates([]);
      }
    } catch (error) {
      console.error('Gagal menarik data pembahasan kelas:', error);
    } finally {
      setLoading(false);
    }
  }, [packageId, isProjectorMode]);

  useEffect(() => {
    if (!isProjectorMode && packageId) {
      fetchClassData();
    }
  }, [packageId, isProjectorMode, fetchClassData]);

  // Reset indikator "Sudah Dibahas", filter prioritas, dan posisi soal saat paket berganti
  useEffect(() => {
    setDiscussedIds(new Set());
    setActiveQuestionId(null);
    setSortMode('original');
    setPriorityFilter('all');
    setSelectedDate('all');
  }, [packageId]);

  // Reset filter merah & posisi ke awal urutan aktif saat ganti tanggal
  useEffect(() => {
    setPriorityFilter('all');
    setActiveQuestionId(null);
  }, [selectedDate]);

  // === KOMPUTASI STATISTIK & HEATMAP (HANYA DI HOST, 100% FRONTEND) ===
  const questionsStats = useMemo<QuestionStat[]>(() => {
    if (isProjectorMode || rawData.length === 0) return [];

    const groupedData = new Map<string, QuestionStat>();
    let seqCounter = 0;

    rawData.forEach((row) => {
      const snap = parseSnapshot(row.review_snapshot);
      if (snap && Array.isArray(snap.questions)) {
        snap.questions.forEach((q: any, qIdx: number) => {
          const rawQId = q.id ?? q.questionId ?? q.question_id ?? q.uuid;
          const qId = String(rawQId ?? `q_${qIdx}`);
          if (!groupedData.has(qId)) {
            seqCounter += 1;
            const isTKP = String(q.category ?? '').trim().toUpperCase() === 'TKP';
            groupedData.set(qId, {
              qId,
              originalNumber: seqCounter,
              isTKP,
              questionData: q,
              correctStudents: [],
              wrongStudents: [],
              unansweredStudents: [],
              tkpPoint5: [],
              tkpPoint4: [],
              tkpPointOthers: [],
              optionCounts: { a: 0, b: 0, c: 0, d: 0, e: 0 },
              totalStudents: 0,
              accuracy: 0,
              avgTkpScore: 0,
              sortScore: 101,
              severity: 'neutral',
            });
          }
        });
      }
    });

    const filteredData = selectedDate === 'all'
      ? rawData
      : rawData.filter((row) => {
          const dateStr = row.completed_at ? row.completed_at : row.started_at;
          if (!dateStr) return false;
          const formattedDate = new Date(dateStr).toLocaleDateString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          });
          return formattedDate === selectedDate;
        });

    filteredData.forEach((row) => {
      const snap = parseSnapshot(row.review_snapshot);
      if (snap && Array.isArray(snap.questions)) {
        snap.questions.forEach((q: any, qIdx: number) => {
          const rawQId = q.id ?? q.questionId ?? q.question_id ?? q.uuid;
          const qId = String(rawQId ?? `q_${qIdx}`);
          const stat = groupedData.get(qId);
          if (!stat) return;

          const studentName = row.user_name ? row.user_name : 'Peserta Tanpa Nama';

          let rawUserAnswer = q.user_answer ?? q.userAnswer ?? q.selected_option ?? q.selectedOption ?? q.answer;

          if (!rawUserAnswer && snap.answers && typeof snap.answers === 'object') {
            rawUserAnswer = snap.answers[rawQId] ?? snap.answers[qId];
          }
          if (!rawUserAnswer && snap.responses && typeof snap.responses === 'object') {
            rawUserAnswer = snap.responses[rawQId] ?? snap.responses[qId];
          }
          if (!rawUserAnswer && snap.participant_answers && typeof snap.participant_answers === 'object') {
            rawUserAnswer = snap.participant_answers[rawQId] ?? snap.participant_answers[qId];
          }

          const parsedUserAnswer = extractLetter(rawUserAnswer);
          const isValidOption = ['a', 'b', 'c', 'd', 'e'].includes(parsedUserAnswer);
          const displayAnswer = isValidOption ? parsedUserAnswer.toUpperCase() : '-';

          if (!isValidOption) {
            stat.unansweredStudents.push({ name: studentName, answer: '-' });
          } else {
            stat.optionCounts[parsedUserAnswer as keyof OptionCounts] += 1;

            if (stat.isTKP) {
              const pointKey = `points_${parsedUserAnswer}`;
              const rawPts = Number(q[pointKey]);
              const points = Number.isNaN(rawPts) ? 0 : rawPts;
              const studentRecord = { name: studentName, answer: displayAnswer, points };

              if (points === 5) {
                stat.tkpPoint5.push(studentRecord);
              } else if (points === 4) {
                stat.tkpPoint4.push(studentRecord);
              } else {
                stat.tkpPointOthers.push(studentRecord);
              }
              if (points === 5) stat.correctStudents.push(studentRecord);
              else stat.wrongStudents.push(studentRecord);
            } else {
              const parsedCorrectAnswer = extractLetter(q.correct_answer ?? q.correctAnswer);
              if (parsedUserAnswer === parsedCorrectAnswer) {
                stat.correctStudents.push({ name: studentName, answer: displayAnswer });
              } else {
                stat.wrongStudents.push({ name: studentName, answer: displayAnswer });
              }
            }
          }
        });
      }
    });

    const finalStats = Array.from(groupedData.values());
    finalStats.forEach((stat) => {
      stat.tkpPointOthers.sort((a, b) => (b.points ?? 0) - (a.points ?? 0));

      const totalStudents =
        stat.correctStudents.length + stat.wrongStudents.length + stat.unansweredStudents.length;
      stat.totalStudents = totalStudents;

      if (totalStudents === 0) {
        stat.accuracy = 0;
        stat.avgTkpScore = 0;
        stat.sortScore = 101;
        stat.severity = 'neutral';
        return;
      }

      if (stat.isTKP) {
        const totalPoints =
          stat.tkpPoint5.reduce((sum, item) => sum + (item.points ?? 5), 0) +
          stat.tkpPoint4.reduce((sum, item) => sum + (item.points ?? 4), 0) +
          stat.tkpPointOthers.reduce((sum, item) => sum + (item.points ?? 0), 0);
        const avgScore = totalPoints / totalStudents;
        const roundedAvg = Math.round(avgScore * 10) / 10;

        stat.avgTkpScore = avgScore;
        stat.accuracy = Math.round((stat.tkpPoint5.length / totalStudents) * 100);
        stat.sortScore = (avgScore / 5) * 100;

        if (roundedAvg < 4.0) {
          stat.severity = 'red';
        } else if (roundedAvg < 4.5) {
          stat.severity = 'yellow';
        } else {
          stat.severity = 'green';
        }
      } else {
        const rawAccuracy = (stat.correctStudents.length / totalStudents) * 100;
        const roundedAccuracy = Math.round(rawAccuracy);

        stat.accuracy = roundedAccuracy;
        stat.avgTkpScore = 0;
        stat.sortScore = rawAccuracy;

        if (roundedAccuracy < 50) {
          stat.severity = 'red';
        } else if (roundedAccuracy <= 75) {
          stat.severity = 'yellow';
        } else {
          stat.severity = 'green';
        }
      }
    });

    return finalStats;
  }, [rawData, selectedDate, isProjectorMode]);

  // Ringkasan jumlah soal per warna heatmap (berdasarkan filter tanggal aktif)
  const heatmapSummary = useMemo(() => {
    let red = 0;
    let yellow = 0;
    let green = 0;
    let neutral = 0;

    questionsStats.forEach((item) => {
      if (item.severity === 'red') red += 1;
      else if (item.severity === 'yellow') yellow += 1;
      else if (item.severity === 'green') green += 1;
      else neutral += 1;
    });

    return { red, yellow, green, neutral };
  }, [questionsStats]);

  // Daftar soal aktif setelah menerapkan urutan (Nomor Asli / Paling Banyak Salah) & filter (Semua / Hanya Merah)
  const displayedQuestions = useMemo<QuestionStat[]>(() => {
    if (questionsStats.length === 0) return [];

    const baseList =
      priorityFilter === 'red' && heatmapSummary.red > 0
        ? questionsStats.filter((item) => item.severity === 'red')
        : questionsStats;

    if (sortMode === 'original') {
      return baseList;
    }

    return [...baseList].sort((a, b) => {
      const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (rankDiff !== 0) return rankDiff;
      const scoreDiff = a.sortScore - b.sortScore;
      if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
      return a.originalNumber - b.originalNumber;
    });
  }, [questionsStats, sortMode, priorityFilter, heatmapSummary.red]);

  useEffect(() => {
    displayedQuestionsRef.current = displayedQuestions;
  }, [displayedQuestions]);

  // Indeks aktif dalam urutan displayedQuestions + soal aktif
  const activePos = useMemo(() => {
    if (displayedQuestions.length === 0) return 0;
    if (!activeQuestionId) return 0;
    const found = displayedQuestions.findIndex((item) => item.qId === activeQuestionId);
    return found === -1 ? 0 : found;
  }, [displayedQuestions, activeQuestionId]);

  const currentStat = displayedQuestions[activePos] ?? null;
  const currentQId = currentStat?.qId ?? null;

  // Pastikan activeQuestionId selalu sinkron bila daftar baru dimuat / filter menyaring soal lama
  useEffect(() => {
    if (isProjectorMode || !currentQId) return;
    if (activeQuestionId !== currentQId) {
      setActiveQuestionId(currentQId);
    }
  }, [isProjectorMode, currentQId, activeQuestionId]);

  // Tandai soal aktif sebagai "Sudah Dibahas" saat dibuka tentor
  useEffect(() => {
    if (isProjectorMode || !currentQId) return;
    setDiscussedIds((prev) => {
      if (prev.has(currentQId)) return prev;
      const next = new Set(prev);
      next.add(currentQId);
      return next;
    });
  }, [isProjectorMode, currentQId]);

  // Navigasi Prev / Next mengikuti urutan aktif (Nomor Asli / Paling Banyak Salah / Hanya Merah)
  const navigateByDelta = useCallback((delta: 1 | -1) => {
    const list = displayedQuestionsRef.current;
    if (list.length === 0) return;

    setActiveQuestionId((prevId) => {
      const curPos = prevId ? list.findIndex((item) => item.qId === prevId) : 0;
      const safePos = curPos === -1 ? 0 : curPos;
      const nextPos = Math.max(0, Math.min(list.length - 1, safePos + delta));
      return list[nextPos]?.qId ?? prevId;
    });
  }, []);

  // Aksi 1-klik "Urutkan dari Paling Banyak Salah" -> aktifkan urutan tersulit & langsung lompat ke prioritas #1
  const handleToggleSortHardest = useCallback(() => {
    if (sortMode === 'hardest') {
      setSortMode('original');
      return;
    }

    const baseList =
      priorityFilter === 'red' && heatmapSummary.red > 0
        ? questionsStats.filter((item) => item.severity === 'red')
        : questionsStats;

    const hardestFirst = [...baseList].sort((a, b) => {
      const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
      if (rankDiff !== 0) return rankDiff;
      const scoreDiff = a.sortScore - b.sortScore;
      if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
      return a.originalNumber - b.originalNumber;
    });

    setSortMode('hardest');
    if (hardestFirst.length > 0) {
      setActiveQuestionId(hardestFirst[0].qId);
    }
  }, [sortMode, priorityFilter, heatmapSummary.red, questionsStats]);

  const handleToggleDiscussed = useCallback((qId: string) => {
    setDiscussedIds((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  }, []);

  // Kirim perintah pindah soal dari jendela LCD ke jendela Laptop
  const sendProjectorNavigate = useCallback((delta: 1 | -1) => {
    if (!projectorChannelRef.current) return;
    projectorChannelRef.current.postMessage({
      type: 'NAVIGATE_DELTA',
      delta,
    } satisfies ChannelMessage);
  }, []);

  // Pintasan keyboard: "W" untuk Whiteboard, Panah Kiri/Kanan untuk pindah soal di Laptop & LCD
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const lowerKey = e.key.toLowerCase();
      if (lowerKey === 'w') {
        setIsWhiteboardOpen((prev) => !prev);
      } else if (e.key === 'ArrowRight') {
        if (isProjectorMode) {
          sendProjectorNavigate(1);
        } else {
          navigateByDelta(1);
        }
      } else if (e.key === 'ArrowLeft') {
        if (isProjectorMode) {
          sendProjectorNavigate(-1);
        } else {
          navigateByDelta(-1);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProjectorMode, sendProjectorNavigate, navigateByDelta]);

  // Pantau status fullscreen di mode Proyektor
  useEffect(() => {
    if (!isProjectorMode) return;
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isProjectorMode]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser membatasi fullscreen otomatis; pengguna bisa tekan F11
    }
  };

  // Susun payload ANONIM (tanpa 1 pun nama siswa & tanpa data heatmap) untuk dikirim ke layar LCD
  const currentProjectorPayload = useMemo<ProjectorSyncPayload | null>(() => {
    if (isProjectorMode || !currentStat || !currentStat.questionData) return null;

    return {
      currentIndex: activePos,
      totalQuestions: displayedQuestions.length,
      originalQuestionNumber: currentStat.originalNumber,
      totalOriginalQuestions: questionsStats.length,
      selectedDate,
      questionData: currentStat.questionData,
      anonStats: {
        totalStudents: currentStat.totalStudents,
        successRate: currentStat.accuracy,
        correctCount: currentStat.correctStudents.length,
        wrongCount: currentStat.wrongStudents.length,
        unansweredCount: currentStat.unansweredStudents.length,
        tkpPoint5Count: currentStat.tkpPoint5.length,
        tkpPoint4Count: currentStat.tkpPoint4.length,
        tkpPointOthersCount: currentStat.tkpPointOthers.length,
        optionCounts: { ...currentStat.optionCounts },
      },
      showAnswerKey: lcdShowAnswerKey,
      showStats: lcdShowStats,
      fontScale: lcdFontScale,
    };
  }, [
    isProjectorMode,
    currentStat,
    activePos,
    displayedQuestions.length,
    questionsStats.length,
    selectedDate,
    lcdShowAnswerKey,
    lcdShowStats,
    lcdFontScale,
  ]);

  useEffect(() => {
    latestPayloadRef.current = currentProjectorPayload;
  }, [currentProjectorPayload]);

  // === CHANNEL KOMUNIKASI HOST (LAPTOP) ===
  useEffect(() => {
    if (isProjectorMode || typeof BroadcastChannel === 'undefined') return;

    const channel = new BroadcastChannel(channelName);
    hostChannelRef.current = channel;

    channel.onmessage = (event: MessageEvent<ChannelMessage>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'PROJECTOR_READY') {
        setProjectorConnected(true);
        if (latestPayloadRef.current) {
          channel.postMessage({
            type: 'SYNC_STATE',
            payload: latestPayloadRef.current,
          } satisfies ChannelMessage);
        }
      } else if (msg.type === 'PROJECTOR_CLOSED') {
        setProjectorConnected(false);
      } else if (msg.type === 'NAVIGATE_DELTA') {
        setProjectorConnected(true);
        navigateByDelta(msg.delta);
      }
    };

    // Jika jendela LCD sudah terbuka lebih dulu lalu Host di-refresh, panggil ulang sinkronisasi
    channel.postMessage({ type: 'HOST_PING' } satisfies ChannelMessage);

    return () => {
      channel.close();
      hostChannelRef.current = null;
    };
  }, [isProjectorMode, channelName, navigateByDelta]);

  // Kirim pembaruan seketika ke LCD setiap kali Tentor pindah soal atau ubah kendali LCD
  useEffect(() => {
    if (isProjectorMode || !currentProjectorPayload || !hostChannelRef.current) return;
    hostChannelRef.current.postMessage({
      type: 'SYNC_STATE',
      payload: currentProjectorPayload,
    } satisfies ChannelMessage);
  }, [isProjectorMode, currentProjectorPayload]);

  // === CHANNEL KOMUNIKASI PROJECTOR (LAYAR LCD) ===
  useEffect(() => {
    if (!isProjectorMode || typeof BroadcastChannel === 'undefined') return;

    hasSyncedRef.current = false;
    const channel = new BroadcastChannel(channelName);
    projectorChannelRef.current = channel;

    const requestSync = () => {
      channel.postMessage({ type: 'PROJECTOR_READY' } satisfies ChannelMessage);
    };

    channel.onmessage = (event: MessageEvent<ChannelMessage>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'SYNC_STATE') {
        hasSyncedRef.current = true;
        setProjectorPayload(msg.payload);
      } else if (msg.type === 'HOST_PING') {
        requestSync();
      }
    };

    requestSync();
    const retryTimer = setInterval(() => {
      if (hasSyncedRef.current) {
        clearInterval(retryTimer);
        return;
      }
      requestSync();
    }, 2000);

    const handleBeforeUnload = () => {
      channel.postMessage({ type: 'PROJECTOR_CLOSED' } satisfies ChannelMessage);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearInterval(retryTimer);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      channel.postMessage({ type: 'PROJECTOR_CLOSED' } satisfies ChannelMessage);
      channel.close();
      projectorChannelRef.current = null;
    };
  }, [isProjectorMode, channelName]);

  const handleOpenProjectorWindow = () => {
    setPopupWarning(false);

    if (projectorWindowRef.current && !projectorWindowRef.current.closed) {
      projectorWindowRef.current.focus();
      if (latestPayloadRef.current && hostChannelRef.current) {
        hostChannelRef.current.postMessage({
          type: 'SYNC_STATE',
          payload: latestPayloadRef.current,
        } satisfies ChannelMessage);
      }
      return;
    }

    const projectorUrl = `${window.location.origin}/admin/pembahasan-kelas/${packageId}?mode=projector`;
    const win = window.open(
      projectorUrl,
      `leskd_projector_${packageId}`,
      'popup=yes,width=1280,height=800,menubar=no,toolbar=no,location=no,status=no'
    );

    if (!win) {
      setPopupWarning(true);
      return;
    }

    projectorWindowRef.current = win;
    setProjectorConnected(true);
  };

  // =========================================================================
  // TAMPILAN 1: LAYAR PROYEKTOR LCD (?mode=projector) — 100% BEBAS NAMA SISWA
  // =========================================================================
  if (isProjectorMode) {
    const isBoardSplit = isWhiteboardOpen && whiteboardMode === 'board';

    if (!projectorPayload) {
      return (
        <div className="min-h-[85vh] flex flex-col items-center justify-center text-center px-6 space-y-5">
          <div className="w-16 h-16 rounded-3xl bg-[#1e3a8a]/10 text-[#1e3a8a] flex items-center justify-center animate-pulse">
            <Monitor className="w-8 h-8" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <h1 className="text-2xl font-extrabold text-[#1e3a8a]">Layar Proyektor LESKD.ID</h1>
            <p className="text-gray-500 text-sm leading-relaxed">
              Menunggu sinkronisasi dari jendela Laptop Tentor... Pastikan halaman <strong>Bahas Kelas</strong> tetap terbuka pada profil browser yang sama.
            </p>
          </div>
        </div>
      );
    }

    const {
      currentIndex: lcdIndex,
      totalQuestions: lcdTotal,
      originalQuestionNumber,
      totalOriginalQuestions,
      selectedDate: lcdDate,
      questionData: q,
      anonStats,
      showAnswerKey,
      showStats,
      fontScale,
    } = projectorPayload;

    const displayQuestionNo = originalQuestionNumber || lcdIndex + 1;
    const displayTotalOriginal = totalOriginalQuestions || lcdTotal;
    const isTKP = String(q.category ?? '').trim().toUpperCase() === 'TKP';
    const scaleFactor = fontScale / 100;
    const isFirstQuestion = lcdIndex <= 0;
    const isLastQuestion = lcdIndex >= lcdTotal - 1;

    return (
      <>
        <div
          className={`space-y-6 transition-all ${
            isBoardSplit ? 'md:pr-[47%] lg:pr-[45%]' : ''
          }`}
        >
          {/* HEADER BERSIH PROYEKTOR (STICKY + NOMOR SOAL ASLI + TOMBOL PREV / NEXT) */}
          <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 bg-white/95 backdrop-blur px-5 py-3 rounded-3xl shadow-sm border border-gray-100">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-[#1e3a8a] font-black text-lg tracking-tight">LESKD.ID</span>
              <span className="h-5 w-px bg-gray-200 hidden sm:inline-block" />
              <span className="bg-[#1e3a8a] text-white px-3 py-1.5 rounded-xl text-xs font-extrabold tracking-wide">
                Soal #{displayQuestionNo}
              </span>
              <span className="bg-[#1e3a8a]/10 text-[#1e3a8a] px-3 py-1.5 rounded-xl text-xs font-extrabold uppercase tracking-wider">
                {q.category ? q.category : 'Umum'}
              </span>
              {(q.sub_kategori ?? q.sub_category) && (
                <span className="bg-gray-100 text-gray-600 px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider">
                  {q.sub_kategori ?? q.sub_category}
                </span>
              )}
              {lcdDate !== 'all' && (
                <span className="bg-blue-50 text-[#1e3a8a] px-3 py-1.5 rounded-xl text-xs font-bold">
                  Sesi: {lcdDate}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Kontrol Pindah Soal Langsung di Layar LCD (Sinkron dengan Urutan Aktif Laptop) */}
              <div className="flex items-center gap-1.5 bg-gray-50 p-1 rounded-2xl border border-gray-200/80">
                <button
                  type="button"
                  onClick={() => sendProjectorNavigate(-1)}
                  disabled={isFirstQuestion}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-gray-100 text-[#1e3a8a] text-xs font-bold border border-gray-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Soal Sebelumnya (Panah Kiri)"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden md:inline">Prev</span>
                </button>

                <span className="px-2.5 text-xs sm:text-sm font-extrabold text-[#1e3a8a] min-w-[96px] text-center">
                  #{displayQuestionNo} / {displayTotalOriginal}
                </span>

                <button
                  type="button"
                  onClick={() => sendProjectorNavigate(1)}
                  disabled={isLastQuestion}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1e3a8a] hover:bg-[#1e40af] text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Soal Selanjutnya (Panah Kanan)"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsWhiteboardOpen((prev) => !prev)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border ${
                  isWhiteboardOpen
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-gray-50 hover:bg-gray-100 text-gray-600 border-gray-200'
                }`}
                title="Coret langsung di LCD (Pintasan: W)"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isWhiteboardOpen ? 'Tutup Coretan' : 'Coret'}</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-gray-50 hover:bg-gray-100 text-gray-600 border border-gray-200 transition-colors"
                title="Layar Penuh (atau tekan F11)"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span className="hidden md:inline">{isFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}</span>
              </button>
            </div>
          </div>

          <div className={`grid grid-cols-1 gap-6 ${!isBoardSplit && showStats ? 'lg:grid-cols-12' : ''}`}>
            {/* AREA SOAL & PEMBAHASAN PROYEKTOR */}
            <div className={`${!isBoardSplit && showStats ? 'lg:col-span-8' : ''} space-y-6`}>
              <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-sm border border-gray-100">
                <div
                  className="text-gray-900 mb-6 leading-relaxed whitespace-pre-wrap font-medium"
                  style={{ fontSize: `${1.125 * scaleFactor}rem` }}
                >
                  <MathText text={q.question_text ?? q.questionText} />
                </div>

                {q.image_url && (
                  <img
                    src={q.image_url}
                    alt="Soal"
                    className="max-h-96 object-contain mb-6 rounded-2xl border border-gray-100 shadow-sm mx-auto"
                  />
                )}

                <div className="space-y-3">
                  {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                    const { text, imageUrl: optImg } = resolveOptionContent(q, opt);
                    if (!text && !optImg) return null;

                    let tkpPoints = 0;
                    let optionStyle = 'bg-white border-gray-200 shadow-sm';
                    let circleStyle = 'bg-gray-50 text-gray-600 border border-gray-200';
                    let textStyle = 'text-gray-800 font-medium';
                    let badgeStyle = '';

                    if (showAnswerKey) {
                      if (isTKP) {
                        const rawTkpPts = Number(q[`points_${opt}`]);
                        tkpPoints = Number.isNaN(rawTkpPts) ? 0 : rawTkpPts;
                        if (tkpPoints === 5) {
                          optionStyle = 'bg-emerald-50/70 border-emerald-300 shadow-sm';
                          circleStyle = 'bg-emerald-600 text-white border-none';
                          textStyle = 'text-emerald-950 font-bold';
                          badgeStyle = 'bg-emerald-600 text-white';
                        } else if (tkpPoints === 4) {
                          badgeStyle = 'bg-emerald-100 text-emerald-700';
                        } else {
                          badgeStyle = 'bg-gray-100 text-gray-600';
                        }
                      } else {
                        const isCorrect = extractLetter(q.correct_answer ?? q.correctAnswer) === opt;
                        if (isCorrect) {
                          optionStyle = 'bg-emerald-50/80 border-emerald-300 shadow-sm';
                          circleStyle = 'bg-emerald-500 text-white border-none shadow-md';
                          textStyle = 'text-emerald-950 font-bold';
                        }
                      }
                    }

                    const optCount = anonStats.optionCounts[opt] ?? 0;
                    const optPct = anonStats.totalStudents > 0
                      ? Math.round((optCount / anonStats.totalStudents) * 100)
                      : 0;

                    return (
                      <div
                        key={opt}
                        className={`p-4 rounded-2xl border transition-all flex justify-between items-center gap-4 ${optionStyle}`}
                      >
                        <div className={`flex gap-4 flex-1 ${text ? 'items-start' : 'items-center'}`}>
                          <div className={`w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-xl font-extrabold text-base ${circleStyle}`}>
                            {opt.toUpperCase()}
                          </div>
                          <div className={`flex-1 space-y-2 ${text ? 'pt-1' : ''}`}>
                            {text && (
                              <div
                                className={textStyle}
                                style={{ fontSize: `${1.05 * scaleFactor}rem` }}
                              >
                                <MathText text={text} />
                              </div>
                            )}
                            {optImg && (
                              <img
                                src={optImg}
                                alt={`Opsi ${opt.toUpperCase()}`}
                                loading="lazy"
                                className="max-h-44 object-contain rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm"
                              />
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {showStats && anonStats.totalStudents > 0 && (
                            <span className="px-2.5 py-1 rounded-lg text-xs font-extrabold bg-slate-100 text-slate-600">
                              {optPct}%
                            </span>
                          )}
                          {showAnswerKey && isTKP && (
                            <div className={`px-3 py-1.5 rounded-lg text-xs font-black ${badgeStyle}`}>
                              Poin {tkpPoints}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* PEMBAHASAN RESMI — HANYA MUNCUL JIKA TENTOR MEMBUKA KUNCI DI LCD */}
              {showAnswerKey ? (
                <div className="bg-gradient-to-br from-[#1e3a8a]/5 to-blue-50/70 p-6 sm:p-8 rounded-3xl shadow-sm border border-blue-200/70">
                  <h3 className="text-xl font-extrabold text-[#1e3a8a] mb-4 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#1e3a8a] to-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-200">
                      💡
                    </div>
                    Pembahasan Resmi
                  </h3>
                  <div
                    className="text-gray-800 leading-relaxed whitespace-pre-wrap font-medium"
                    style={{ fontSize: `${1.02 * scaleFactor}rem` }}
                  >
                    {q.explanation ? (
                      <MathText text={q.explanation} />
                    ) : (
                      'Belum ada pembahasan yang ditambahkan pada database soal ini.'
                    )}
                  </div>
                  {q.explanation_image_url && (
                    <img
                      src={q.explanation_image_url}
                      alt="Pembahasan"
                      className="mt-6 max-h-96 object-contain rounded-2xl border border-blue-200/50 shadow-sm mx-auto"
                    />
                  )}
                </div>
              ) : (
                <div className="bg-slate-50 border border-dashed border-slate-200 rounded-3xl px-6 py-5 flex items-center justify-center gap-3 text-slate-500 text-sm font-semibold">
                  <Lock className="w-4 h-4 text-slate-400" />
                  <span>Mode Diskusi Kelas — Kunci jawaban & pembahasan akan dibuka oleh Tentor</span>
                </div>
              )}
            </div>

            {/* PANEL KANAN PROYEKTOR: STATISTIK KELAS 100% ANONIM (TANPA NAMA SISWA) */}
            {showStats && (
              <div className={`${!isBoardSplit ? 'lg:col-span-4' : ''} space-y-5`}>
                {/* Ringkasan Keberhasilan (tampil saat kunci dibuka agar tidak membocorkan kunci) */}
                {showAnswerKey && (
                  <div className="bg-white p-7 rounded-3xl shadow-sm border border-gray-100 text-center relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-[#1e3a8a] to-blue-400" />
                    <h3 className="text-gray-400 font-bold mb-2 text-xs uppercase tracking-widest">
                      {isTKP ? 'Kelas Mendapat Poin 5' : 'Tingkat Keberhasilan Kelas'}
                    </h3>
                    <div
                      className={`text-6xl font-black my-4 tracking-tighter ${
                        anonStats.totalStudents === 0
                          ? 'text-gray-400'
                          : anonStats.successRate >= 50
                            ? 'text-emerald-500'
                            : 'text-rose-500'
                      }`}
                    >
                      {anonStats.totalStudents === 0 ? '-' : `${anonStats.successRate}%`}
                    </div>
                    <div className="inline-flex items-center gap-2 bg-gray-50 px-4 py-2 rounded-xl border border-gray-100">
                      <Users className="w-4 h-4 text-gray-400" />
                      <span className="text-sm font-semibold text-gray-600">
                        {anonStats.correctCount} dari {anonStats.totalStudents} peserta {isTKP ? 'poin 5' : 'benar'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Sebaran Opsi A-E Anonim */}
                <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-[#1e3a8a] flex items-center gap-2 uppercase tracking-wider">
                      <BarChart2 className="w-4 h-4" /> Sebaran Jawaban Kelas
                    </h3>
                    <span className="text-xs font-bold text-gray-400">
                      {anonStats.totalStudents} Peserta
                    </span>
                  </div>

                  <div className="space-y-3">
                    {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                      const count = anonStats.optionCounts[opt] ?? 0;
                      const pct = anonStats.totalStudents > 0
                        ? Math.round((count / anonStats.totalStudents) * 100)
                        : 0;

                      const isCorrectOpt = !isTKP && extractLetter(q.correct_answer ?? q.correctAnswer) === opt;
                      const isTkpMaxOpt = isTKP && Number(q[`points_${opt}`]) === 5;
                      const highlightGreen = showAnswerKey && (isCorrectOpt || isTkpMaxOpt);

                      return (
                        <div key={opt} className="space-y-1">
                          <div className="flex justify-between text-xs font-bold">
                            <span className={highlightGreen ? 'text-emerald-700' : 'text-gray-700'}>
                              Opsi {opt.toUpperCase()} {highlightGreen ? '✓' : ''}
                            </span>
                            <span className={highlightGreen ? 'text-emerald-700' : 'text-gray-500'}>
                              {count} org ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                highlightGreen ? 'bg-emerald-500' : 'bg-[#1e3a8a]/80'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}

                    {anonStats.unansweredCount > 0 && (
                      <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-xs font-bold text-amber-700">
                        <span className="flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" /> Kosong / Dilewati
                        </span>
                        <span>{anonStats.unansweredCount} org</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Ringkasan Angka (tanpa daftar nama) saat Kunci Dibuka */}
                {showAnswerKey && (
                  <div className="grid grid-cols-2 gap-3">
                    {isTKP ? (
                      <>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center">
                          <p className="text-xs font-bold text-emerald-700">Poin 5</p>
                          <p className="text-2xl font-black text-emerald-800 mt-1">{anonStats.tkpPoint5Count}</p>
                        </div>
                        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-center">
                          <p className="text-xs font-bold text-blue-700">Poin 4</p>
                          <p className="text-2xl font-black text-blue-800 mt-1">{anonStats.tkpPoint4Count}</p>
                        </div>
                        <div className="col-span-2 bg-gray-50 border border-gray-200 rounded-2xl p-3 text-center flex items-center justify-between px-5">
                          <span className="text-xs font-bold text-gray-600">Poin 1–3</span>
                          <span className="text-lg font-black text-gray-700">{anonStats.tkpPointOthersCount} peserta</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center">
                          <p className="text-xs font-bold text-emerald-700">Benar</p>
                          <p className="text-2xl font-black text-emerald-800 mt-1">{anonStats.correctCount}</p>
                        </div>
                        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center">
                          <p className="text-xs font-bold text-rose-700">Salah</p>
                          <p className="text-2xl font-black text-rose-800 mt-1">{anonStats.wrongCount}</p>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <HybridWhiteboard
          isOpen={isWhiteboardOpen}
          onClose={() => setIsWhiteboardOpen(false)}
          questionKey={`lcd-q-${displayQuestionNo}-${lcdDate}`}
          onModeChange={handleWhiteboardModeChange}
        />
      </>
    );
  }

  // =========================================================================
  // TAMPILAN 2: LAYAR LAPTOP TENTOR (HOST) — NAMA LENGKAP + HEATMAP + KENDALI LCD
  // =========================================================================
  if (loading) {
    return (
      <div className="flex justify-center items-center h-64 text-[#1e3a8a] font-bold animate-pulse text-lg">
        Memuat Data Pembahasan Kelas...
      </div>
    );
  }

  if (rawData.length === 0) {
    return (
      <div className="p-10 text-center">
        <h3 className="text-xl font-bold text-gray-700 mb-4">Belum ada peserta yang mengerjakan paket soal ini.</h3>
        <button
          onClick={() => navigate('/admin/packages')}
          className="bg-[#1e3a8a] text-white px-6 py-2.5 rounded-2xl flex items-center justify-center gap-2 mx-auto hover:bg-[#1e40af] transition-colors"
        >
          <ArrowLeft className="w-5 h-5" /> Kembali ke Manajemen Paket
        </button>
      </div>
    );
  }

  if (!currentStat || !currentStat.questionData) return null;

  const q = currentStat.questionData;
  const isTKP = currentStat.isTKP;
  const totalStudents = currentStat.totalStudents;
  const successRate = currentStat.accuracy;
  const isCurrentDiscussed = discussedIds.has(currentStat.qId);
  const isPrioritySequence = sortMode === 'hardest' || (priorityFilter === 'red' && heatmapSummary.red > 0);
  const isBoardSplit = isWhiteboardOpen && whiteboardMode === 'board';

  const discussedRedCount = questionsStats.filter(
    (item) => item.severity === 'red' && discussedIds.has(item.qId)
  ).length;

  return (
    <>
      <div
        className={`space-y-5 animate-in fade-in duration-300 transition-all ${
          isBoardSplit ? 'md:pr-[47%] lg:pr-[45%]' : ''
        }`}
      >
        {/* HEADER NAVIGASI, FILTER TANGGAL & TOMBOL WHITEBOARD */}
        <div className="flex flex-col sm:flex-row justify-between items-center bg-white p-4 sm:p-5 rounded-3xl shadow-sm border border-gray-100 gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => navigate('/admin/packages')}
              className="flex items-center gap-2 text-gray-500 hover:text-[#1e3a8a] font-semibold transition-colors bg-gray-50 hover:bg-blue-50 px-4 py-2.5 rounded-xl border border-gray-100"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="hidden sm:inline">Kembali</span>
            </button>

            {/* DROPDOWN FILTER TANGGAL */}
            {availableDates.length > 0 && (
              <div className="flex items-center gap-2 bg-blue-50 border border-blue-100 px-3 py-2.5 rounded-xl">
                <Calendar className="w-4 h-4 text-[#1e3a8a]" />
                <select
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent border-none text-sm font-bold text-[#1e3a8a] focus:ring-0 cursor-pointer outline-none p-0 pr-6"
                >
                  <option value="all">Semua Hari / Tanggal</option>
                  {availableDates.map((date) => (
                    <option key={date} value={date}>{date}</option>
                  ))}
                </select>
              </div>
            )}

            {/* TOMBOL BUKA-TUTUP WHITEBOARD HYBRID */}
            <button
              type="button"
              onClick={() => setIsWhiteboardOpen((prev) => !prev)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all border shadow-sm ${
                isWhiteboardOpen
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 border-amber-400'
                  : 'bg-[#1e3a8a] hover:bg-[#1e40af] text-white border-[#1e3a8a]'
              }`}
              title="Buka atau tutup papan cakaran & mode coret soal (Pintasan: tombol W)"
            >
              <PenTool className="w-4 h-4" />
              <span>{isWhiteboardOpen ? 'Tutup Whiteboard' : 'Whiteboard'}</span>
            </button>
          </div>

          <div className="flex items-center gap-3 sm:gap-5 bg-gray-50 px-2 py-2 rounded-2xl border border-gray-100">
            <button
              type="button"
              onClick={() => navigateByDelta(-1)}
              disabled={activePos === 0}
              className="p-2 sm:px-4 sm:py-2.5 bg-white text-[#1e3a8a] rounded-xl disabled:opacity-40 hover:bg-[#1e3a8a] hover:text-white transition-all shadow-sm flex items-center gap-2 font-bold"
            >
              <ChevronLeft className="w-5 h-5" />
              <span className="hidden md:inline">Sebelumnya</span>
            </button>

            <div className="text-center min-w-[138px]">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#1e3a8a] leading-tight">
                Soal #{currentStat.originalNumber}
              </h2>
              {isPrioritySequence ? (
                <p className="text-[11px] font-bold text-rose-600">
                  Prioritas {activePos + 1}/{displayedQuestions.length} • Soal #{currentStat.originalNumber}
                </p>
              ) : (
                <p className="text-xs font-semibold text-gray-400">
                  DARI {questionsStats.length} SOAL
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigateByDelta(1)}
              disabled={activePos >= displayedQuestions.length - 1}
              className="p-2 sm:px-4 sm:py-2.5 bg-white text-[#1e3a8a] rounded-xl disabled:opacity-40 hover:bg-[#1e3a8a] hover:text-white transition-all shadow-sm flex items-center gap-2 font-bold"
            >
              <span className="hidden md:inline">Selanjutnya</span>
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* PANEL KENDALI PROYEKTOR LCD (EXTEND DISPLAY / ZOOM) */}
        <div className="bg-slate-900 text-slate-100 p-4 sm:px-5 rounded-3xl shadow-md border border-slate-800 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleOpenProjectorWindow}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold transition-all shadow-sm ${
                projectorConnected
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-indigo-500 hover:bg-indigo-400 text-white'
              }`}
            >
              <Monitor className="w-4 h-4" />
              <span>{projectorConnected ? 'Fokus Layar Proyektor' : 'Buka Layar Proyektor (LCD)'}</span>
            </button>

            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {projectorConnected ? (
                <>
                  <Wifi className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-300">LCD Terhubung (Nama Siswa Tersensor)</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4 text-slate-500" />
                  <span className="text-slate-400">Geser jendela LCD ke layar Extend / Share Zoom</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {/* Toggle Kunci & Pembahasan di LCD */}
            <button
              type="button"
              onClick={() => setLcdShowAnswerKey((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                lcdShowAnswerKey
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
              }`}
              title="Buka atau sembunyikan kunci jawaban & pembahasan pada layar LCD siswa"
            >
              {lcdShowAnswerKey ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{lcdShowAnswerKey ? 'Kunci LCD: Tampil' : 'Kunci LCD: Tersembunyi'}</span>
            </button>

            {/* Toggle Grafik Statistik Anonim di LCD */}
            <button
              type="button"
              onClick={() => setLcdShowStats((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                lcdShowStats
                  ? 'bg-blue-500/15 border-blue-500/40 text-blue-300 hover:bg-blue-500/25'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700'
              }`}
              title="Tampilkan atau sembunyikan grafik persentase jawaban anonim di layar LCD"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>{lcdShowStats ? 'Grafik LCD: Tampil' : 'Grafik LCD: Sembunyi'}</span>
            </button>

            {/* Kontrol Ukuran Teks LCD */}
            <div className="flex items-center bg-slate-800 border border-slate-700 rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => setLcdFontScale((s) => Math.max(90, s - 10))}
                disabled={lcdFontScale <= 90}
                className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 disabled:opacity-40"
                title="Perkecil teks di LCD"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono font-bold text-slate-200 px-1.5 min-w-[44px] text-center">
                {lcdFontScale}%
              </span>
              <button
                type="button"
                onClick={() => setLcdFontScale((s) => Math.min(150, s + 10))}
                disabled={lcdFontScale >= 150}
                className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 disabled:opacity-40"
                title="Perbesar teks di LCD"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RINGKASAN & QUICK-JUMP HEATMAP "SOAL PALING BANYAK SALAH" (KHUSUS LAPTOP TENTOR) */}
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
          {/* Bar Ringkasan Kompak + Tombol Aksi 1-Klik */}
          <div className="px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-extrabold">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                Wajib Bedah: {heatmapSummary.red}
                {heatmapSummary.red > 0 && (
                  <span className="text-[10px] font-bold text-rose-500 ml-0.5">
                    ({discussedRedCount}/{heatmapSummary.red} dibahas)
                  </span>
                )}
              </span>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                Ulas Cepat: {heatmapSummary.yellow}
              </span>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Aman: {heatmapSummary.green}
              </span>

              {heatmapSummary.neutral > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-gray-100 border border-gray-200 text-gray-600 text-xs font-bold">
                  <span className="w-2 h-2 rounded-full bg-gray-400" />
                  Belum Dijawab: {heatmapSummary.neutral}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleSortHardest}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all border shadow-sm ${
                  sortMode === 'hardest'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                    : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                }`}
                title="Urutkan navigasi dari soal dengan tingkat kesalahan tertinggi"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>
                  {sortMode === 'hardest'
                    ? 'Urutan Tersulit: Aktif'
                    : 'Urutkan dari Paling Banyak Salah'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsHeatmapOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                  isHeatmapOpen
                    ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                    : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{isHeatmapOpen ? 'Tutup Peta Soal' : `Peta Soal (${questionsStats.length})`}</span>
                {isHeatmapOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Panel Grid Heatmap Collapsible */}
          {isHeatmapOpen && (
            <div className="px-4 pb-4 pt-3 sm:px-5 border-t border-gray-100 bg-slate-50/60 space-y-3">
              {/* Saklar Urutan, Filter Prioritas & Reset Indikator Dibahas */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Toggle Urutan */}
                  <div className="inline-flex items-center bg-white border border-gray-200 rounded-xl p-1 gap-1">
                    <span className="text-[11px] font-bold text-gray-400 px-1.5 inline-flex items-center gap-1">
                      <ArrowUpDown className="w-3 h-3" /> Urutan:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSortMode('original')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        sortMode === 'original'
                          ? 'bg-[#1e3a8a] text-white'
                          : 'text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      Nomor Asli
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortMode('hardest')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        sortMode === 'hardest'
                          ? 'bg-rose-600 text-white'
                          : 'text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      Paling Banyak Salah
                    </button>
                  </div>

                  {/* Toggle Filter Prioritas */}
                  <div className="inline-flex items-center bg-white border border-gray-200 rounded-xl p-1 gap-1">
                    <span className="text-[11px] font-bold text-gray-400 px-1.5 inline-flex items-center gap-1">
                      <Filter className="w-3 h-3" /> Filter:
                    </span>
                    <button
                      type="button"
                      onClick={() => setPriorityFilter('all')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        priorityFilter === 'all'
                          ? 'bg-[#1e3a8a] text-white'
                          : 'text-gray-600 hover:bg-gray-100'
                      }`}
                    >
                      Semua ({questionsStats.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (heatmapSummary.red === 0) return;
                        setPriorityFilter('red');
                      }}
                      disabled={heatmapSummary.red === 0}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        priorityFilter === 'red' && heatmapSummary.red > 0
                          ? 'bg-rose-600 text-white'
                          : 'text-rose-700 hover:bg-rose-50'
                      }`}
                      title={
                        heatmapSummary.red === 0
                          ? 'Tidak ada soal kategori Merah pada sesi ini'
                          : 'Tampilkan hanya soal Wajib Bedah (Merah)'
                      }
                    >
                      Hanya Merah ({heatmapSummary.red})
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] font-semibold text-gray-500">
                  <span>
                    Dibahas: <strong className="text-[#1e3a8a]">{discussedIds.size}/{questionsStats.length}</strong>
                  </span>
                  {discussedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setDiscussedIds(new Set())}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-gray-100 border border-gray-200 text-gray-600 font-bold transition-colors"
                      title="Reset seluruh tanda centang sudah dibahas"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset Tanda
                    </button>
                  )}
                </div>
              </div>

              {/* Grid Kotak Nomor Soal (Quick-Jump) */}
              <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 gap-1.5 max-h-56 overflow-y-auto pr-1">
                {displayedQuestions.map((item) => {
                  const isActive = item.qId === currentStat.qId;
                  const isDiscussed = discussedIds.has(item.qId);

                  let tileColor = 'bg-gray-100 border-gray-200 text-gray-600 hover:bg-gray-200/70';
                  let metricColor = 'text-gray-500';
                  let severityLabel = 'Belum ada jawaban';

                  if (item.severity === 'red') {
                    tileColor = 'bg-rose-50 border-rose-300 text-rose-900 hover:bg-rose-100';
                    metricColor = 'text-rose-700';
                    severityLabel = 'Wajib Bedah';
                  } else if (item.severity === 'yellow') {
                    tileColor = 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100';
                    metricColor = 'text-amber-700';
                    severityLabel = 'Ulas Cepat';
                  } else if (item.severity === 'green') {
                    tileColor = 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100';
                    metricColor = 'text-emerald-700';
                    severityLabel = 'Aman';
                  }

                  const shortMetric =
                    item.totalStudents === 0
                      ? '-'
                      : item.isTKP
                        ? `avg ${item.avgTkpScore.toFixed(1)}`
                        : `${item.accuracy}%`;

                  const tooltipText =
                    item.totalStudents === 0
                      ? `Soal #${item.originalNumber} (${item.questionData?.category || 'Umum'}) • Belum ada peserta menjawab`
                      : item.isTKP
                        ? `Soal #${item.originalNumber} (TKP) • Rata-rata ${item.avgTkpScore.toFixed(2)}/5 • Poin 5: ${item.accuracy}% (${item.tkpPoint5.length}/${item.totalStudents}) • ${severityLabel}`
                        : `Soal #${item.originalNumber} (${item.questionData?.category || 'Umum'}) • Benar ${item.accuracy}% (${item.correctStudents.length}/${item.totalStudents}) • ${severityLabel}`;

                  return (
                    <button
                      key={item.qId}
                      type="button"
                      onClick={() => setActiveQuestionId(item.qId)}
                      title={tooltipText}
                      className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl border text-center transition-all ${tileColor} ${
                        isActive ? 'ring-2 ring-offset-1 ring-[#1e3a8a] shadow-sm font-black' : ''
                      }`}
                    >
                      {isDiscussed && (
                        <span
                          className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#1e3a8a] text-white flex items-center justify-center shadow-sm"
                          title="Sudah dibahas"
                        >
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                      <span className="text-xs font-extrabold leading-tight">
                        #{item.originalNumber}
                      </span>
                      <span className={`text-[10px] font-bold leading-tight mt-0.5 ${metricColor}`}>
                        {shortMetric}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Keterangan Ambang Warna */}
              <p className="text-[11px] text-gray-500 leading-relaxed">
                <strong>Kode Warna:</strong> TWK/TIU — Merah {'<50%'}, Kuning 50%–75%, Hijau {'>75%'} benar · TKP — Merah avg {'<4.0'}, Kuning 4.0–4.4, Hijau ≥4.5 · Centang biru menandakan soal sudah dibuka/dibahas.
              </p>
            </div>
          )}
        </div>

        {popupWarning && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold px-4 py-3 rounded-2xl flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-600" />
            <span>
              Browser memblokir jendela pop-up. Izinkan pop-up untuk <strong>leskd.id</strong> di bilah alamat browser, lalu klik <strong>Buka Layar Proyektor</strong> lagi.
            </span>
          </div>
        )}

        <div className={`grid grid-cols-1 gap-4 md:gap-6 ${isBoardSplit ? '' : 'md:grid-cols-3'}`}>
          {/* BAGIAN KIRI: SOAL DAN PEMBAHASAN (SELALU LENGKAP UNTUK TENTOR) */}
          <div className={`${isBoardSplit ? '' : 'md:col-span-2'} space-y-6`}>
            <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-sm border border-gray-100">
              <div className="flex items-center justify-between gap-2 mb-5 pb-5 border-b border-gray-50 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="bg-[#1e3a8a] text-white px-3 py-1.5 rounded-xl text-xs font-extrabold tracking-wide">
                    Soal #{currentStat.originalNumber}
                  </span>
                  <span className="bg-[#1e3a8a]/10 text-[#1e3a8a] px-3.5 py-1.5 rounded-xl text-xs font-extrabold uppercase tracking-wider">
                    Kategori: {q.category ? q.category : 'Umum'}
                  </span>
                  <span className="bg-gray-100 text-gray-600 px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider">
                    {q.sub_kategori ?? q.sub_category ?? 'Tidak ada Sub Kategori'}
                  </span>
                </div>

                {/* Tombol Toggle Manual "Sudah Dibahas" */}
                <button
                  type="button"
                  onClick={() => handleToggleDiscussed(currentStat.qId)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    isCurrentDiscussed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                      : 'bg-gray-50 border-gray-200 text-gray-500 hover:bg-gray-100'
                  }`}
                  title="Klik untuk menandai atau membatalkan status sudah dibahas pada peta soal"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isCurrentDiscussed ? 'Sudah Dibahas' : 'Tandai Dibahas'}</span>
                </button>
              </div>

              <div className="text-gray-800 text-lg mb-6 leading-relaxed whitespace-pre-wrap">
                <MathText text={q.question_text ?? q.questionText} />
              </div>
              {q.image_url && (
                <img src={q.image_url} alt="Soal" className="max-h-80 object-contain mb-6 rounded-2xl border border-gray-100 shadow-sm mx-auto" />
              )}

              <div className="space-y-3">
                {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                  const { text, imageUrl: optImg } = resolveOptionContent(q, opt);
                  if (!text && !optImg) return null;

                  let isCorrect = false;
                  let tkpPoints = 0;

                  let optionStyle = 'bg-white border-gray-200 hover:bg-gray-50 shadow-sm';
                  let circleStyle = 'bg-gray-50 text-gray-500 border border-gray-200';
                  let textStyle = 'text-gray-700 font-medium';
                  let badgeStyle = '';

                  if (isTKP) {
                    const rawTkpPts = Number(q[`points_${opt}`]);
                    tkpPoints = Number.isNaN(rawTkpPts) ? 0 : rawTkpPts;

                    if (tkpPoints === 5) {
                      optionStyle = 'bg-emerald-50/30 border-emerald-100 hover:bg-emerald-50 shadow-sm';
                      circleStyle = 'bg-white text-emerald-700 border border-emerald-200';
                      textStyle = 'text-emerald-900 font-bold';
                      badgeStyle = 'bg-emerald-600 text-white shadow-sm';
                    } else if (tkpPoints === 4) {
                      badgeStyle = 'bg-emerald-100 text-emerald-700';
                    } else if (tkpPoints === 3) {
                      badgeStyle = 'bg-gray-100 text-gray-600';
                    } else if (tkpPoints === 2) {
                      badgeStyle = 'bg-gray-50 text-gray-500';
                    } else {
                      badgeStyle = 'bg-transparent text-gray-400 border border-gray-200';
                    }
                  } else {
                    isCorrect = extractLetter(q.correct_answer ?? q.correctAnswer) === opt;
                    if (isCorrect) {
                      optionStyle = 'bg-emerald-50/70 border-emerald-200 shadow-sm';
                      circleStyle = 'bg-emerald-500 text-white border-none shadow-md';
                      textStyle = 'text-emerald-900 font-bold';
                    }
                  }

                  return (
                    <div key={opt} className={`p-4 rounded-2xl border transition-all flex justify-between items-center ${optionStyle}`}>
                      <div className={`flex gap-4 flex-1 ${text ? 'items-start' : 'items-center'}`}>
                        <div className={`w-9 h-9 flex-shrink-0 flex items-center justify-center rounded-xl font-extrabold text-sm ${circleStyle}`}>
                          {opt.toUpperCase()}
                        </div>
                        <div className={`flex-1 space-y-2 ${text ? 'pt-1.5' : ''} ${textStyle}`}>
                          {text && <MathText text={text} />}
                          {optImg && (
                            <img
                              src={optImg}
                              alt={`Opsi ${opt.toUpperCase()}`}
                              loading="lazy"
                              className="max-h-36 object-contain rounded-xl border border-gray-200 bg-white p-1.5 shadow-sm"
                            />
                          )}
                        </div>
                      </div>
                      {isTKP && (
                        <div className="flex-shrink-0 pl-4 border-l border-gray-200 ml-2">
                          <div className={`px-3 py-1.5 rounded-lg text-xs font-black ${badgeStyle}`}>
                            Poin {tkpPoints}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-gradient-to-br from-[#1e3a8a]/5 to-blue-50/50 p-6 sm:p-8 rounded-3xl shadow-sm border border-blue-100/50">
              <h3 className="text-xl font-extrabold text-[#1e3a8a] mb-5 flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#1e3a8a] to-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-200">
                  💡
                </div>
                Pembahasan Resmi
              </h3>
              <div className="text-gray-700 leading-relaxed whitespace-pre-wrap font-medium">
                {q.explanation ? (
                  <MathText text={q.explanation} />
                ) : (
                  'Belum ada pembahasan yang ditambahkan pada database soal ini.'
                )}
              </div>
              {q.explanation_image_url && (
                <img src={q.explanation_image_url} alt="Pembahasan" className="mt-6 max-h-80 object-contain rounded-2xl border border-blue-200/50 shadow-sm mx-auto" />
              )}
            </div>
          </div>

          {/* BAGIAN KANAN: STATISTIK + NAMA ASLI SISWA (KHUSUS LAYAR LAPTOP TENTOR) */}
          <div className="space-y-6">
            <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100 text-center relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-[#1e3a8a] to-blue-400"></div>
              <h3 className="text-gray-400 font-bold mb-2 text-xs uppercase tracking-widest">
                {isTKP ? 'Siswa Mendapat Poin 5' : 'Tingkat Keberhasilan'}
              </h3>
              <div className={`text-6xl font-black my-5 tracking-tighter ${totalStudents === 0 ? 'text-gray-400' : successRate >= 50 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {totalStudents === 0 ? '-' : `${successRate}%`}
              </div>
              <div className="inline-flex items-center gap-2 bg-gray-50 px-4 py-2 rounded-xl border border-gray-100">
                <Users className="w-4 h-4 text-gray-400" />
                <span className="text-sm font-semibold text-gray-600">
                  {currentStat.correctStudents.length} dari {totalStudents} menjawab {isTKP ? 'poin maksimal' : 'benar'}
                </span>
              </div>
              {isTKP && totalStudents > 0 && (
                <p className="mt-3 text-xs font-bold text-gray-500">
                  Rata-rata skor TKP:{' '}
                  <span
                    className={
                      currentStat.severity === 'red'
                        ? 'text-rose-600'
                        : currentStat.severity === 'yellow'
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                    }
                  >
                    {currentStat.avgTkpScore.toFixed(2)} / 5.00
                  </span>
                </p>
              )}
            </div>

            {isTKP ? (
              <>
                <div className="bg-white rounded-3xl shadow-sm border border-emerald-200 overflow-hidden flex flex-col max-h-[250px]">
                  <div className="bg-emerald-600 px-5 py-4 flex justify-between items-center text-white">
                    <div className="flex items-center gap-2 font-bold">
                      <Target className="w-5 h-5 opacity-90" /> Poin 5 (Sangat Tepat)
                    </div>
                    <span className="bg-white/20 text-white px-3 py-1 rounded-xl text-sm font-black">{currentStat.tkpPoint5.length}</span>
                  </div>
                  <div className="p-3 overflow-y-auto scrollbar-thin">
                    <div className="space-y-1.5">
                      {currentStat.tkpPoint5.map((student, idx) => (
                        <div key={idx} className="flex justify-between items-center px-4 py-3 hover:bg-emerald-50/50 rounded-2xl transition-colors border border-transparent hover:border-emerald-100">
                          <span className="text-sm font-bold text-gray-700">{student.name}</span>
                          <span className="text-xs font-black bg-emerald-600 text-white w-8 h-8 flex items-center justify-center rounded-xl shadow-sm">{student.answer}</span>
                        </div>
                      ))}
                      {currentStat.tkpPoint5.length === 0 && <div className="text-center text-gray-400 text-sm font-medium py-6">Tidak ada peserta</div>}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-3xl shadow-sm border border-gray-200 overflow-hidden flex flex-col max-h-[250px]">
                  <div className="bg-gray-50 px-5 py-4 flex justify-between items-center text-gray-700 border-b border-gray-200">
                    <div className="flex items-center gap-2 font-bold">
                      <CheckSquare className="w-5 h-5 opacity-80 text-emerald-600" /> Poin 4 (Tepat)
                    </div>
                    <span className="bg-emerald-100 text-emerald-700 px-3 py-1 rounded-xl text-sm font-black">{currentStat.tkpPoint4.length}</span>
                  </div>
                  <div className="p-3 overflow-y-auto scrollbar-thin">
                    <div className="space-y-1.5">
                      {currentStat.tkpPoint4.map((student, idx) => (
                        <div key={idx} className="flex justify-between items-center px-4 py-3 hover:bg-gray-50 rounded-2xl transition-colors border border-transparent hover:border-gray-100">
                          <span className="text-sm font-bold text-gray-600">{student.name}</span>
                          <span className="text-xs font-black bg-emerald-100 text-emerald-700 w-8 h-8 flex items-center justify-center rounded-xl">{student.answer}</span>
                        </div>
                      ))}
                      {currentStat.tkpPoint4.length === 0 && <div className="text-center text-gray-400 text-sm font-medium py-6">Tidak ada peserta</div>}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-3xl shadow-sm border border-gray-200 overflow-hidden flex flex-col max-h-[250px]">
                  <div className="bg-white px-5 py-4 flex justify-between items-center text-gray-500 border-b border-gray-100">
                    <div className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="w-5 h-5 opacity-50" /> Poin 1-3 (Kurang)
                    </div>
                    <span className="bg-gray-100 text-gray-500 px-3 py-1 rounded-xl text-sm font-black">{currentStat.tkpPointOthers.length}</span>
                  </div>
                  <div className="p-3 overflow-y-auto scrollbar-thin">
                    <div className="space-y-1.5">
                      {currentStat.tkpPointOthers.map((student, idx) => (
                        <div key={idx} className="flex justify-between items-center px-4 py-3 hover:bg-gray-50 rounded-2xl transition-colors border border-transparent hover:border-gray-100">
                          <span className="text-sm font-bold text-gray-500 truncate mr-3">{student.name}</span>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className="text-[10px] font-bold text-gray-400 uppercase">Jawab:</span>
                            <span className="text-xs font-black px-2 h-8 flex items-center justify-center rounded-xl bg-gray-50 text-gray-500 border border-gray-100">
                              {student.answer} (Poin {student.points})
                            </span>
                          </div>
                        </div>
                      ))}
                      {currentStat.tkpPointOthers.length === 0 && <div className="text-center text-gray-300 text-sm font-medium py-6">Tidak ada peserta</div>}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="bg-white rounded-3xl shadow-sm border border-emerald-100 overflow-hidden flex flex-col max-h-[350px]">
                  <div className="bg-emerald-500 px-5 py-4 flex justify-between items-center text-white">
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle2 className="w-5 h-5 opacity-90" /> Menjawab Benar
                    </div>
                    <span className="bg-white/20 text-white px-3 py-1 rounded-xl text-sm font-black">{currentStat.correctStudents.length}</span>
                  </div>
                  <div className="p-3 overflow-y-auto scrollbar-thin">
                    <div className="space-y-1.5">
                      {currentStat.correctStudents.map((student, idx) => (
                        <div key={idx} className="flex justify-between items-center px-4 py-3 hover:bg-emerald-50 rounded-2xl transition-colors border border-transparent hover:border-emerald-100">
                          <span className="text-sm font-bold text-gray-700">{student.name}</span>
                          <span className="text-xs font-black bg-emerald-100 text-emerald-700 w-8 h-8 flex items-center justify-center rounded-xl">{student.answer}</span>
                        </div>
                      ))}
                      {currentStat.correctStudents.length === 0 && <div className="text-center text-gray-400 text-sm font-medium py-8">Belum ada peserta yang benar</div>}
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-3xl shadow-sm border border-rose-100 overflow-hidden flex flex-col max-h-[350px]">
                  <div className="bg-rose-500 px-5 py-4 flex justify-between items-center text-white">
                    <div className="flex items-center gap-2 font-bold">
                      <XCircle className="w-5 h-5 opacity-90" /> Menjawab Salah
                    </div>
                    <span className="bg-white/20 text-white px-3 py-1 rounded-xl text-sm font-black">{currentStat.wrongStudents.length}</span>
                  </div>
                  <div className="p-3 overflow-y-auto scrollbar-thin">
                    <div className="space-y-1.5">
                      {currentStat.wrongStudents.map((student, idx) => (
                        <div key={idx} className="flex justify-between items-center px-4 py-3 hover:bg-rose-50 rounded-2xl transition-colors border border-transparent hover:border-rose-100">
                          <span className="text-sm font-bold text-gray-700 truncate mr-3">{student.name}</span>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className="text-[10px] font-bold text-rose-400 uppercase">Jawab:</span>
                            <span className="text-xs font-black bg-rose-100 text-rose-700 w-8 h-8 flex items-center justify-center rounded-xl">{student.answer}</span>
                          </div>
                        </div>
                      ))}
                      {currentStat.wrongStudents.length === 0 && <div className="text-center text-gray-400 text-sm font-medium py-8">Tidak ada peserta yang salah</div>}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* CARD KOSONG */}
            {currentStat.unansweredStudents.length > 0 && (
              <div className="bg-white rounded-3xl shadow-sm border border-amber-100 overflow-hidden">
                <div className="bg-amber-400 px-5 py-3.5 flex justify-between items-center text-amber-900">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <AlertCircle className="w-4 h-4 opacity-80" /> Kosong / Dilewati
                  </div>
                  <span className="bg-white/30 px-2.5 py-0.5 rounded-lg text-xs font-black">{currentStat.unansweredStudents.length}</span>
                </div>
                <div className="p-3 max-h-40 overflow-y-auto scrollbar-thin">
                  <div className="space-y-1.5">
                    {currentStat.unansweredStudents.map((student, idx) => (
                      <div key={idx} className="px-4 py-2.5 text-sm font-semibold text-gray-700 bg-gray-50 rounded-xl border border-gray-100">
                        {student.name}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* HYBRID WHITEBOARD (TERTUTUP SECARA DEFAULT) */}
      <HybridWhiteboard
        isOpen={isWhiteboardOpen}
        onClose={() => setIsWhiteboardOpen(false)}
        questionKey={`q-${currentStat.originalNumber}-${selectedDate}`}
        onModeChange={handleWhiteboardModeChange}
      />
    </>
  );
}
