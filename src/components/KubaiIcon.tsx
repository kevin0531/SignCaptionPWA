import type { CSSProperties } from 'react';

const rawIcons = import.meta.glob('../assets/kubai-icons/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const ICON_MAP: Record<string, string> = {};
for (const [filePath, svgContent] of Object.entries(rawIcons)) {
  const match = filePath.match(/\/([^/]+)\.svg$/);
  if (match) {
    ICON_MAP[match[1]] = svgContent;
  }
}

export type KubaiIconName =
  | 'accessibility'
  | 'arrow-down-left'
  | 'arrow-down-right'
  | 'arrow-up-left'
  | 'arrow-up-right'
  | 'audio-waveform'
  | 'bookmark'
  | 'camera'
  | 'captions-off'
  | 'check'
  | 'chevron-down'
  | 'chevron-right'
  | 'circle-alert'
  | 'circle-check'
  | 'clipboard-paste'
  | 'copy'
  | 'download'
  | 'expand'
  | 'external-link'
  | 'file-video'
  | 'focus'
  | 'hand'
  | 'info'
  | 'languages'
  | 'link'
  | 'maximize'
  | 'mic'
  | 'mic-off'
  | 'minimize'
  | 'minus'
  | 'monitor'
  | 'move'
  | 'panel-bottom-open'
  | 'panel-right-open'
  | 'pause'
  | 'picture-in-picture'
  | 'play'
  | 'plus'
  | 'rotate-ccw'
  | 'scan-user'
  | 'screen-share'
  | 'search'
  | 'settings'
  | 'shrink'
  | 'sliders'
  | 'smartphone'
  | 'sparkles'
  | 'square-split-horizontal'
  | 'square-split-vertical'
  | 'subtitles'
  | 'tablet'
  | 'trash'
  | 'upload'
  | 'volume-2'
  | 'volume-x'
  | 'x'
  | 'zoom-in'
  | 'zoom-out';

interface KubaiIconProps {
  name: KubaiIconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
  'aria-hidden'?: boolean;
}

/**
 * Renders genuine kubai-line 24-grid rounded stroke SVG icons exported via kubai-icons skill.
 */
export function KubaiIcon({
  name,
  size = 20,
  className = '',
  style,
  'aria-hidden': ariaHidden = true,
}: KubaiIconProps) {
  const raw = ICON_MAP[name];
  if (!raw) return null;

  const sized = raw
    .replace(/width="24"/, `width="${size}"`)
    .replace(/height="24"/, `height="${size}"`);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center leading-none ${className}`}
      style={{ width: size, height: size, ...style }}
      aria-hidden={ariaHidden}
      dangerouslySetInnerHTML={{ __html: sized }}
    />
  );
}
