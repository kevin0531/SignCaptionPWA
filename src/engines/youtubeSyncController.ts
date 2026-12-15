export interface YoutubePlayerLike {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setPlaybackRate(suggestedRate: number): void;
  getPlaybackRate(): number;
  destroy(): void;
}

export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export interface SyncAction {
  kind: 'noop' | 'rate-adjust' | 'seek';
  targetRate?: number;
  targetTime?: number;
  driftSec: number;
}

/**
 * Pure drift-correction decision algorithm so we can verify sync behavior with Vitest
 * and avoid jarring seekTo black-flashes on small timing drift.
 */
export function computeSyncCorrection(
  mainTime: number,
  magTime: number,
  basePlaybackRate = 1
): SyncAction {
  const driftSec = mainTime - magTime;
  const absDrift = Math.abs(driftSec);

  if (absDrift < 0.12) {
    return { kind: 'noop', targetRate: basePlaybackRate, driftSec };
  }
  if (absDrift <= 0.65) {
    const nudge = driftSec > 0 ? 1.06 : 0.94;
    return {
      kind: 'rate-adjust',
      targetRate: Number((basePlaybackRate * nudge).toFixed(2)),
      driftSec,
    };
  }
  return {
    kind: 'seek',
    targetTime: mainTime,
    targetRate: basePlaybackRate,
    driftSec,
  };
}

export function isYoutubeEmbedForbiddenError(errorCode: number): boolean {
  return errorCode === 101 || errorCode === 150;
}

export function describeYoutubeError(errorCode: number): string {
  if (isYoutubeEmbedForbiddenError(errorCode)) {
    return '此 YouTube 頻道已禁止外部網站嵌入播放（Error 101/150）。在桌機上可一鍵改用「分頁擷取模式」直接框選放大；手機／平板建議改用其他允許嵌入的影片或現場模式。';
  }
  if (errorCode === 100) {
    return '找不到此 YouTube 影片，可能已刪除或設為私人影片。';
  }
  if (errorCode === 2) {
    return 'YouTube 影片 ID 格式不正確，請確認連結後重試。';
  }
  return `YouTube 播放器發生錯誤（代碼 ${errorCode}），請重新整理或更換來源。`;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        config: Record<string, unknown>
      ) => YoutubePlayerLike;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<NonNullable<Window['YT']>> | null = null;

/**
 * Loads the official YouTube IFrame Player API script exactly once.
 */
export function loadYoutubeIframeApi(): Promise<NonNullable<Window['YT']>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      if (!window.YT?.Player) {
        ytApiPromise = null;
        reject(new Error('YouTube 播放器載入逾時，請確認網路連線或是否被廣告封鎖器阻擋'));
      }
    }, 12000);

    const finish = () => {
      window.clearTimeout(timeoutId);
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API 載入未完成'));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      finish();
    };

    // Poll briefly in case the script already finished loading before our callback attached
    const pollId = window.setInterval(() => {
      if (window.YT?.Player) {
        window.clearInterval(pollId);
        finish();
      }
    }, 150);
    window.setTimeout(() => window.clearInterval(pollId), 12000);

    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        window.clearInterval(pollId);
        ytApiPromise = null;
        reject(new Error('無法載入 YouTube IFrame API（請確認網路連線）'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

/**
 * Synchronizes a primary YouTube player with a muted cropped secondary player,
 * supporting single-gesture dual start (critical for iOS / iPadOS Safari).
 */
export class DualYoutubeSyncCoordinator {
  private main: YoutubePlayerLike | null = null;
  private mag: YoutubePlayerLike | null = null;
  private timerId: number | null = null;
  private lastAppliedRate = 1;

  attachMain(player: YoutubePlayerLike | null): void {
    this.main = player;
  }

  attachMagnifier(player: YoutubePlayerLike | null): void {
    this.mag = player;
    if (player) {
      try {
        player.mute();
      } catch {
        // ignore if not ready yet
      }
    }
  }

  /**
   * Call directly inside a user click handler on iOS/iPadOS so both iframes
   * inherit the same user activation gesture.
   */
  startSynchronizedPlayback(): void {
    if (!this.main) return;
    const t = this.safeGetTime(this.main);
    this.main.playVideo();
    if (this.mag) {
      this.mag.mute();
      if (t > 0.2) this.mag.seekTo(t, true);
      this.mag.playVideo();
    }
  }

  pauseSynchronizedPlayback(): void {
    this.main?.pauseVideo();
    this.mag?.pauseVideo();
  }

  seekBoth(seconds: number): void {
    this.main?.seekTo(seconds, true);
    this.mag?.seekTo(seconds, true);
  }

  handleMainStateChange(state: number): void {
    if (!this.mag || !this.main) return;
    if (state === YT_STATE.PLAYING) {
      const t = this.safeGetTime(this.main);
      const magT = this.safeGetTime(this.mag);
      if (Math.abs(t - magT) > 0.5) {
        this.mag.seekTo(t, true);
      }
      this.mag.mute();
      this.mag.playVideo();
    } else if (state === YT_STATE.PAUSED || state === YT_STATE.BUFFERING) {
      this.mag.pauseVideo();
    } else if (state === YT_STATE.ENDED) {
      this.mag.pauseVideo();
    }
  }

  startDriftMonitor(onTick?: (currentTime: number, duration: number) => void): void {
    this.stopDriftMonitor();
    this.timerId = window.setInterval(() => {
      if (!this.main) return;
      const mainTime = this.safeGetTime(this.main);
      const duration = this.safeGetDuration(this.main);
      onTick?.(mainTime, duration);

      if (!this.mag) return;
      if (this.main.getPlayerState() !== YT_STATE.PLAYING) return;

      const baseRate = this.main.getPlaybackRate?.() || 1;
      const magTime = this.safeGetTime(this.mag);
      const action = computeSyncCorrection(mainTime, magTime, baseRate);

      if (action.kind === 'seek' && typeof action.targetTime === 'number') {
        this.mag.seekTo(action.targetTime, true);
        if (this.lastAppliedRate !== baseRate) {
          this.mag.setPlaybackRate(baseRate);
          this.lastAppliedRate = baseRate;
        }
      } else if (action.kind === 'rate-adjust' && action.targetRate) {
        if (Math.abs(this.lastAppliedRate - action.targetRate) > 0.01) {
          this.mag.setPlaybackRate(action.targetRate);
          this.lastAppliedRate = action.targetRate;
        }
      } else if (this.lastAppliedRate !== baseRate) {
        this.mag.setPlaybackRate(baseRate);
        this.lastAppliedRate = baseRate;
      }
    }, 350);
  }

  stopDriftMonitor(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private safeGetTime(p: YoutubePlayerLike): number {
    try {
      const t = p.getCurrentTime();
      return Number.isFinite(t) ? t : 0;
    } catch {
      return 0;
    }
  }

  private safeGetDuration(p: YoutubePlayerLike): number {
    try {
      const d = p.getDuration();
      return Number.isFinite(d) ? d : 0;
    } catch {
      return 0;
    }
  }
}
