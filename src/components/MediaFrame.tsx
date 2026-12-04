import { useState } from 'react';
import { Camera, Film, Clapperboard } from 'lucide-react';

interface MediaFrameProps {
  src?: string;
  alt: string;
  artworkVariant?: 'reel' | 'short-film';
  aspectClass?: string;
  className?: string;
  priority?: boolean;
}

export function MediaFrame({
  src,
  alt,
  artworkVariant,
  aspectClass = 'aspect-[4/3]',
  className = '',
  priority = false,
}: MediaFrameProps) {
  const [hasError, setHasError] = useState(false);

  if (artworkVariant === 'reel') {
    return (
      <div
        className={`relative overflow-hidden bg-[#0D1321] text-white ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(37,99,235,0.32),transparent_55%),radial-gradient(circle_at_85%_80%,rgba(148,163,184,0.16),transparent_50%)]" />
        <div className="relative h-full w-full p-5 flex items-center justify-center gap-4">
          <div className="w-32 sm:w-36 aspect-[9/16] max-h-full rounded-xl border border-white/20 bg-[#141C2E] p-2.5 flex flex-col justify-between shadow-lg">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-300 tabular-nums">
              <span>9:16</span>
              <span>00:42</span>
            </div>
            <div className="space-y-1.5 my-auto">
              <div className="h-1.5 w-3/4 rounded-full bg-[#2563EB]" />
              <div className="h-1.5 w-full rounded-full bg-white/25" />
              <div className="h-1.5 w-2/3 rounded-full bg-white/15" />
            </div>
            <div className="space-y-1">
              <div className="h-7 rounded-md bg-white/10 border border-white/10 flex items-center px-2 text-[9px] text-slate-200 tracking-wide">
                HOOK · 00:03
              </div>
              <div className="grid grid-cols-4 gap-1">
                <div className="h-1.5 rounded-sm bg-[#2563EB]" />
                <div className="h-1.5 rounded-sm bg-white/40" />
                <div className="h-1.5 rounded-sm bg-[#2563EB]" />
                <div className="h-1.5 rounded-sm bg-white/40" />
              </div>
            </div>
          </div>
          <div className="hidden sm:flex flex-col justify-center gap-2.5 text-left max-w-[140px]">
            <Clapperboard className="w-5 h-5 text-[#60A5FA]" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-200 leading-snug">
              Vertical Storyboard &amp; Beat-Synced Pacing
            </p>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400 tabular-nums">
              <span>30/60fps</span>
              <span aria-hidden="true">·</span>
              <span>Captions</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (artworkVariant === 'short-film') {
    return (
      <div
        className={`relative overflow-hidden bg-[#10141C] text-white ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_25%,rgba(37,99,235,0.28),transparent_55%)]" />
        <div className="relative h-full w-full p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
            <span>SCENE 04 · EXT. DUSK</span>
            <span>2.39:1</span>
          </div>
          <div className="my-auto border-y border-white/15 py-4 px-3 bg-white/[0.03] flex items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-100">
                <Film className="w-4 h-4 text-[#60A5FA]" aria-hidden="true" />
                <span>Narrative Blocking &amp; Shot List</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed max-w-[230px]">
                35mm wide establishing frame into tight 50mm dialogue coverage.
              </p>
            </div>
            <div className="shrink-0 grid grid-cols-3 gap-1.5 opacity-80">
              <div className="w-6 h-8 rounded-sm border border-white/25 bg-white/10" />
              <div className="w-6 h-8 rounded-sm border border-[#60A5FA]/60 bg-[#2563EB]/30" />
              <div className="w-6 h-8 rounded-sm border border-white/25 bg-white/10" />
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
            <span>TAKE 03 · 24FPS</span>
            <span>SYNC SOUND</span>
          </div>
        </div>
      </div>
    );
  }

  if (!src || hasError) {
    return (
      <div
        className={`relative overflow-hidden bg-slate-100 border border-slate-200 flex flex-col items-center justify-center p-6 text-center ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <Camera className="w-7 h-7 text-slate-400 mb-2" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-600 max-w-[22ch]">{alt}</span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-slate-200 ${aspectClass} ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        onError={() => setHasError(true)}
        className="w-full h-full object-cover transition-transform duration-300 ease-out"
      />
    </div>
  );
}
