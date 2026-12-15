import type { CaptionSegment, LanguageCode } from '../types';

export interface DemoScriptLine {
  id: string;
  startSec: number;
  endSec: number;
  en: string;
  translations: Partial<Record<LanguageCode, string>>;
}

export const DEMO_SCRIPT: DemoScriptLine[] = [
  {
    id: 'demo-1',
    startSec: 0,
    endSec: 5.5,
    en: 'Welcome everyone to the 2026 International Accessibility and Sign Language Broadcast.',
    translations: {
      'zh-TW': '歡迎各位收看 2026 國際無障礙與手語即時轉播。',
      ja: '2026 年国際アクセシビリティ・手話ライブ配信へようこそ。',
      ko: '2026 국제 접근성 및 수어 생중계에 오신 여러분을 환영합니다.',
      vi: 'Chào mừng mọi người đến với buổi phát sóng tiếp cận và ngôn ngữ ký hiệu quốc tế 2026.',
      es: 'Bienvenidos a la transmisión internacional de accesibilidad y lengua de señas 2026.',
      fr: 'Bienvenue à la diffusion internationale sur l’accessibilité et la langue des signes 2026.',
    },
  },
  {
    id: 'demo-2',
    startSec: 5.5,
    endSec: 11.5,
    en: 'Notice the sign language interpreter in the bottom-right corner — drag to crop and magnify every handshape clearly.',
    translations: {
      'zh-TW': '請看畫面右下角的手語翻譯員，框選後即可即時放大，看清每一個手形與表情細節。',
      ja: '画面右下の手話通訳者を囲んで拡大すると、手指の形や表情まではっきり見えます。',
      ko: '화면 오른쪽 아래 수어 통역사를 드래그해 확대하면 손모양과 표정을 선명하게 볼 수 있습니다.',
      vi: 'Hãy khoanh vùng phiên dịch viên ngôn ngữ ký hiệu ở góc dưới bên phải để phóng to rõ từng cử chỉ tay.',
      es: 'Enmarca al intérprete de lengua de señas en la esquina inferior derecha para ampliar cada gesto con claridad.',
      fr: 'Encadrez l’interprète en bas à droite pour agrandir clairement chaque geste et expression.',
    },
  },
  {
    id: 'demo-3',
    startSec: 11.5,
    endSec: 17.5,
    en: 'Important reminder: registration closes at 5:00 PM this Friday, and live bilingual transcripts can be exported as SRT files.',
    translations: {
      'zh-TW': '重要提醒：報名將於本週五下午 5 點截止，現場雙語逐字稿皆可一鍵匯出為 SRT 字幕檔。',
      ja: '重要なお知らせ：登録は今週金曜日の午後 5 時に締め切られます。二言語字幕は SRT で書き出せます。',
      ko: '중요 안내: 등록은 이번 주 금요일 오후 5시에 마감되며, 이중 언어 자막은 SRT 파일로 내보낼 수 있습니다.',
      vi: 'Lưu ý quan trọng: Hạn đăng ký kết thúc lúc 17:00 thứ Sáu này và có thể xuất phụ đề song ngữ dạng SRT.',
      es: 'Recordatorio importante: la inscripción cierra este viernes a las 17:00 y puedes exportar subtítulos bilingües en SRT.',
      fr: 'Rappel important : les inscriptions ferment ce vendredi à 17 h et la transcription bilingue s’exporte en SRT.',
    },
  },
  {
    id: 'demo-4',
    startSec: 17.5,
    endSec: 23.5,
    en: 'On mobile portrait mode, the video, magnified interpreter, and captions stack cleanly with zero overlap.',
    translations: {
      'zh-TW': '在手機直式畫面下，原影片、手語放大區與輔助字幕會自動採三段垂直排列，完全不互相遮擋。',
      ja: 'スマホの縦画面では、映像・拡大手話枠・補助字幕が重ならず三段に分かれて見やすく表示されます。',
      ko: '모바일 세로 화면에서는 영상, 확대 수어 창, 보조 자막이 겹치지 않고 3단으로 깔끔하게 배치됩니다.',
      vi: 'Trên điện thoại màn hình dọc, video, khung phóng to thủ ngữ và phụ đề xếp tách biệt không che khuất nhau.',
      es: 'En modo vertical móvil, el video, el intérprete ampliado y los subtítulos se apilan sin superponerse.',
      fr: 'En mode portrait sur mobile, la vidéo, l’interprète agrandi et les sous-titres s’empilent sans chevauchement.',
    },
  },
  {
    id: 'demo-5',
    startSec: 23.5,
    endSec: 30,
    en: 'Switch target languages anytime or connect your Gemini, OpenAI, or DeepL key for domain-accurate context translation.',
    translations: {
      'zh-TW': '隨時可切換 13 種以上多國語言，亦可連結 Gemini、OpenAI 或 DeepL 啟用上下文語境精準翻譯。',
      ja: 'いつでも 13 以上の言語へ切り替えでき、Gemini・OpenAI・DeepL で文脈を踏まえた高精度翻訳が可能です。',
      ko: '언제든 13개 이상의 언어로 전환하고 Gemini, OpenAI 또는 DeepL 키로 문맥 기반 정밀 번역을 사용할 수 있습니다.',
      vi: 'Chuyển đổi hơn 13 ngôn ngữ bất kỳ lúc nào hoặc kết nối Gemini, OpenAI, DeepL để dịch ngữ cảnh chính xác.',
      es: 'Cambia entre más de 13 idiomas en cualquier momento o conecta Gemini, OpenAI o DeepL para traducción contextual.',
      fr: 'Changez parmi plus de 13 langues à tout moment ou connectez Gemini, OpenAI ou DeepL pour une traduction précise.',
    },
  },
];

export const DEMO_DURATION_SEC = 30;

export function buildDemoSegments(targetLang: LanguageCode): CaptionSegment[] {
  return DEMO_SCRIPT.map((line) => ({
    id: line.id,
    startSec: line.startSec,
    endSec: line.endSec,
    originalText: line.en,
    cleanedText: line.en,
    translatedText:
      targetLang === 'en'
        ? line.en
        : line.translations[targetLang] || line.translations['zh-TW'] || line.en,
    targetLang,
    engineUsed: '內建多語精準示範語料',
  }));
}

export interface DemoStreamController {
  stream: MediaStream;
  getCurrentTime: () => number;
  setPlaying: (playing: boolean) => void;
  seek: (sec: number) => void;
  destroy: () => void;
}

/**
 * Generates an interactive 1280x720 simulated live conference broadcast MediaStream
 * with a clearly positioned animated Sign Language Interpreter inset in the bottom-right corner
 * (matching DEFAULT_CROP_RECT: x=0.72, y=0.56, w=0.25, h=0.40) so users can test cropping,
 * magnifying, layout switching, and bilingual captions immediately on any device.
 */
export function createDemoBroadcastStream(): DemoStreamController {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');

  let playing = true;
  let elapsedSec = 0;
  let lastTs = performance.now();
  let rafId = 0;

  const draw = (now: number) => {
    const dt = Math.min((now - lastTs) / 1000, 0.1);
    lastTs = now;
    if (playing) {
      elapsedSec = (elapsedSec + dt) % DEMO_DURATION_SEC;
    }

    if (ctx) {
      // Broadcast slide background
      ctx.fillStyle = '#101827';
      ctx.fillRect(0, 0, 1280, 720);

      // Subtle architectural grid on presentation area
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= 1280; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 720);
        ctx.stroke();
      }
      for (let y = 0; y <= 720; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(1280, y);
        ctx.stroke();
      }

      // Top broadcast bar
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(48, 44, 830, 62);
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(82, 75, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '600 26px "Noto Sans TC", sans-serif';
      ctx.fillText('LIVE  2026 無障礙與手語即時論壇示範畫面', 108, 84);

      // Main conference slide card
      ctx.fillStyle = '#162235';
      ctx.fillRect(48, 134, 830, 520);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 134, 830, 520);

      // Slide heading & animated agenda bar
      ctx.fillStyle = '#38BDF8';
      ctx.font = '600 22px "Noto Sans TC", sans-serif';
      ctx.fillText('KEYNOTE SESSION 01', 88, 196);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 42px "Noto Sans TC", sans-serif';
      ctx.fillText('讓每一場直播都能清晰看見手語', 88, 258);
      ctx.fillText('並同步獲得精準多國輔助字幕', 88, 314);

      const bullets = [
        '1. 支援手機直式上下分割、平板左右並排與桌機置頂小窗',
        '2. 每個頻道自動記憶手語翻譯員框選座標與擺放偏好',
        '3. 語句重組＋上下文滑動視窗，精準翻譯 13 種以上語言',
      ];
      ctx.font = '500 24px "Noto Sans TC", sans-serif';
      bullets.forEach((b, i) => {
        ctx.fillStyle = i === Math.floor(elapsedSec / 10) % 3 ? '#F5B82E' : '#CBD5E1';
        ctx.fillText(b, 88, 396 + i * 56);
      });

      // Timeline indicator inside slide
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(88, 586, 740, 14);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(88, 586, 740 * (elapsedSec / DEMO_DURATION_SEC), 14);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 20px monospace';
      ctx.fillText(
        `${String(Math.floor(elapsedSec)).padStart(2, '0')}s / ${DEMO_DURATION_SEC}s`,
        720,
        632
      );

      // =====================================================
      // Bottom-right Sign Language Interpreter Inset Box
      // Coordinates align with DEFAULT_CROP_RECT:
      // x=0.72*1280=922, y=0.56*720=403, w=0.25*1280=320, h=0.40*720=288
      // =====================================================
      const bx = 922;
      const by = 403;
      const bw = 320;
      const bh = 288;

      // Clean broadcast chroma-slate studio backdrop behind interpreter
      ctx.fillStyle = '#1E3A5F';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 3;
      ctx.strokeRect(bx, by, bw, bh);

      // Interpreter tag
      ctx.fillStyle = 'rgba(14, 19, 27, 0.82)';
      ctx.fillRect(bx + 12, by + 12, 132, 32);
      ctx.fillStyle = '#F5B82E';
      ctx.font = '700 18px "Noto Sans TC", sans-serif';
      ctx.fillText('手語翻譯員', bx + 26, by + 35);

      const cx = bx + bw / 2;
      const torsoTop = by + 150;

      // Shoulders & dark high-contrast signing attire (standard interpreter dress code)
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.moveTo(cx - 88, by + bh);
      ctx.quadraticCurveTo(cx - 80, torsoTop, cx, torsoTop - 8);
      ctx.quadraticCurveTo(cx + 80, torsoTop, cx + 88, by + bh);
      ctx.closePath();
      ctx.fill();

      // Head with subtle expressive tilt
      const headBob = Math.sin(elapsedSec * 2.2) * 3;
      ctx.fillStyle = '#F3C6A5';
      ctx.beginPath();
      ctx.ellipse(cx, by + 106 + headBob, 34, 42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hair silhouette
      ctx.fillStyle = '#1F2937';
      ctx.beginPath();
      ctx.arc(cx, by + 95 + headBob, 36, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();

      // Expressive eyes & mouth (facial grammar is crucial in sign language!)
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(cx - 12, by + 104 + headBob, 3.2, 0, Math.PI * 2);
      ctx.arc(cx + 12, by + 104 + headBob, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#7C2D12';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, by + 122 + headBob, 9, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();

      // Animated signing hands in clear high-contrast motion
      const t = elapsedSec * 2.8;
      const leftHandX = cx - 52 + Math.sin(t) * 28;
      const leftHandY = by + 206 + Math.cos(t * 1.3) * 26;
      const rightHandX = cx + 52 + Math.cos(t * 1.1) * 28;
      const rightHandY = by + 196 + Math.sin(t * 1.5) * 28;

      const drawHand = (hx: number, hy: number, flip: number) => {
        // Forearm
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + flip * 62, by + bh - 6);
        ctx.lineTo(hx, hy + 12);
        ctx.stroke();

        // Palm + open fingers for legible visual motion test
        ctx.fillStyle = '#F3C6A5';
        ctx.beginPath();
        ctx.arc(hx, hy, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#F3C6A5';
        ctx.lineWidth = 5;
        for (let f = -1.5; f <= 1.5; f += 1) {
          ctx.beginPath();
          ctx.moveTo(hx + f * 5, hy - 8);
          ctx.lineTo(hx + f * 8, hy - 26);
          ctx.stroke();
        }
      };

      drawHand(leftHandX, leftHandY, -1);
      drawHand(rightHandX, rightHandY, 1);

      // Subtle studio framing label outside inset
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 18px "Noto Sans TC", sans-serif';
      ctx.fillText('小圖手語區（點擊上方「框選手語區」可自由調整）', 908, 386);
    }

    rafId = requestAnimationFrame(draw);
  };

  rafId = requestAnimationFrame(draw);

  const stream =
    typeof canvas.captureStream === 'function'
      ? canvas.captureStream(30)
      : new MediaStream();

  return {
    stream,
    getCurrentTime: () => elapsedSec,
    setPlaying(next: boolean) {
      playing = next;
    },
    seek(sec: number) {
      elapsedSec = ((sec % DEMO_DURATION_SEC) + DEMO_DURATION_SEC) % DEMO_DURATION_SEC;
    },
    destroy() {
      cancelAnimationFrame(rafId);
      stream.getTracks().forEach((tr) => tr.stop());
    },
  };
}
