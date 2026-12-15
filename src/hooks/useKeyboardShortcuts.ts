import { useEffect } from 'react';

export interface ShortcutHandlers {
  onToggleMagnifierOverlay: () => void;
  onToggleCaptions: () => void;
  onToggleCropMode: () => void;
  onToggleTranscript: () => void;
  onToggleFullscreen: () => void;
  onTogglePlayPause?: () => void;
  enabled: boolean;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers): void {
  useEffect(() => {
    if (!handlers.enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      // Preserve reference extension shortcut: Alt + Shift + M (Option + Shift + M on Mac)
      if (event.altKey && event.shiftKey && event.code === 'KeyM') {
        event.preventDefault();
        handlers.onToggleMagnifierOverlay();
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.code === 'KeyC') {
        event.preventDefault();
        handlers.onToggleCaptions();
      } else if (event.code === 'KeyS') {
        event.preventDefault();
        handlers.onToggleCropMode();
      } else if (event.code === 'KeyT') {
        event.preventDefault();
        handlers.onToggleTranscript();
      } else if (event.code === 'KeyF') {
        event.preventDefault();
        handlers.onToggleFullscreen();
      } else if (event.code === 'Space' && handlers.onTogglePlayPause) {
        event.preventDefault();
        handlers.onTogglePlayPause();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
