import { useEffect, useState } from 'react';
import { isDocumentPipSupported } from '../engines/documentPip';
import { isWebSpeechSupported } from '../captions/audioVadStreamer';
import { isBrowserBuiltInTranslatorAvailable } from '../translation/precisionTranslator';

export type DeviceClass = 'mobile' | 'tablet' | 'desktop';

export interface ViewportCapabilities {
  width: number;
  height: number;
  deviceClass: DeviceClass;
  isPortrait: boolean;
  canScreenCapture: boolean;
  canDocumentPip: boolean;
  canWebSpeech: boolean;
  canBrowserTranslator: boolean;
}

function measureViewport(): ViewportCapabilities {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 800,
      deviceClass: 'desktop',
      isPortrait: false,
      canScreenCapture: false,
      canDocumentPip: false,
      canWebSpeech: false,
      canBrowserTranslator: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const deviceClass: DeviceClass =
    width < 768 ? 'mobile' : width < 1200 ? 'tablet' : 'desktop';

  const ua = navigator.userAgent || '';
  const isMobileOs = /iPhone|iPad|iPod|Android/i.test(ua);
  const canScreenCapture =
    !isMobileOs &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  return {
    width,
    height,
    deviceClass,
    isPortrait: height >= width,
    canScreenCapture,
    canDocumentPip: isDocumentPipSupported(),
    canWebSpeech: isWebSpeechSupported(),
    canBrowserTranslator: isBrowserBuiltInTranslatorAvailable(),
  };
}

export function useViewportMode(): ViewportCapabilities {
  const [state, setState] = useState<ViewportCapabilities>(() => measureViewport());

  useEffect(() => {
    const onResize = () => setState(measureViewport());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return state;
}
