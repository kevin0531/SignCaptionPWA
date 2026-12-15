interface DocumentPictureInPictureApi {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  window: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export function isDocumentPipSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.documentPictureInPicture?.requestWindow)
  );
}

export interface DocumentPipSession {
  pipWindow: Window;
  canvas: HTMLCanvasElement;
  updateCaption: (translated: string, original?: string) => void;
  close: () => void;
}

/**
 * Opens an Always-on-Top floating window (Desktop Chrome/Edge) containing
 * the magnified sign-language canvas and high-contrast bilingual caption bar.
 */
export async function openDocumentPipWindow(
  onClose: () => void
): Promise<DocumentPipSession> {
  if (!window.documentPictureInPicture?.requestWindow) {
    throw new Error('目前瀏覽器不支援系統級置頂浮動視窗（Document Picture-in-Picture）。');
  }

  const pipWindow = await window.documentPictureInPicture.requestWindow({
    width: 420,
    height: 460,
  });

  const doc = pipWindow.document;
  doc.title = '手語放大字幕通 — 置頂視窗';

  const style = doc.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: #0E131B;
      color: #F8FAFC;
      font-family: 'Noto Sans TC', system-ui, -apple-system, sans-serif;
      text-autospace: normal;
      overflow: hidden;
    }
    .pip-root {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
    }
    .pip-canvas-wrap {
      flex: 1 1 auto;
      position: relative;
      background: #090D14;
      min-height: 180px;
    }
    canvas {
      width: 100%;
      height: 100%;
      display: block;
    }
    .pip-caption {
      flex: 0 0 auto;
      padding: 12px 14px;
      background: #070B11;
      border-top: 2px solid #F5B82E;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .pip-caption-main {
      font-size: 20px;
      font-weight: 700;
      line-height: 1.4;
      color: #FDE047;
    }
    .pip-caption-sub {
      font-size: 16px;
      line-height: 1.35;
      color: #CBD5E1;
    }
  `;
  doc.head.appendChild(style);

  const root = doc.createElement('div');
  root.className = 'pip-root';

  const canvasWrap = doc.createElement('div');
  canvasWrap.className = 'pip-canvas-wrap';
  const canvas = doc.createElement('canvas');
  canvasWrap.appendChild(canvas);

  const captionBox = doc.createElement('div');
  captionBox.className = 'pip-caption';
  const mainLine = doc.createElement('div');
  mainLine.className = 'pip-caption-main';
  mainLine.textContent = '即時輔助字幕待命中…';
  const subLine = doc.createElement('div');
  subLine.className = 'pip-caption-sub';
  captionBox.appendChild(mainLine);
  captionBox.appendChild(subLine);

  root.appendChild(canvasWrap);
  root.appendChild(captionBox);
  doc.body.appendChild(root);

  pipWindow.addEventListener('pagehide', () => {
    onClose();
  });

  return {
    pipWindow,
    canvas,
    updateCaption(translated: string, original?: string) {
      mainLine.textContent = translated || '等待語音或字幕…';
      subLine.textContent = original || '';
      subLine.style.display = original ? 'block' : 'none';
    },
    close() {
      if (!pipWindow.closed) pipWindow.close();
    },
  };
}
