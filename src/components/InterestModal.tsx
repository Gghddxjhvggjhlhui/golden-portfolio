import { useEffect } from 'react';
import { X, Check } from 'lucide-react';
import { InterestItem } from '../data/portfolioData';
import { MediaFrame } from './MediaFrame';

interface InterestModalProps {
  interest: InterestItem | null;
  onClose: () => void;
}

export function InterestModal({ interest, onClose }: InterestModalProps) {
  useEffect(() => {
    if (!interest) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [interest, onClose]);

  if (!interest) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interest-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-white/95 backdrop-blur-sm border-b border-slate-200">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 tabular-nums">
            <span>{interest.index}</span>
            <span aria-hidden="true">·</span>
            <span>{interest.discipline}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discipline details"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-[#0B0F17] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Media */}
        <div className="border-b border-slate-200">
          <MediaFrame
            src={interest.image}
            alt={interest.imageAlt}
            artworkVariant={interest.artworkVariant}
            aspectClass="aspect-[16/9]"
          />
        </div>

        {/* Content */}
        <div className="p-6 sm:p-8 space-y-6">
          <div>
            <h3
              id="interest-modal-title"
              className="font-display text-2xl sm:text-3xl font-bold text-[#0B0F17] mb-3"
            >
              {interest.title}
            </h3>
            <p className="text-base text-slate-700 leading-relaxed">
              {interest.approach}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-3">
                Core Focus Areas
              </h4>
              <ul className="space-y-2.5">
                {interest.focusAreas.map((area) => (
                  <li
                    key={area}
                    className="flex items-start gap-2.5 text-sm text-slate-700"
                  >
                    <Check
                      className="w-4 h-4 text-[#2563EB] mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{area}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col justify-between gap-4">
              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">
                  Primary Formats
                </h4>
                <p className="text-sm font-medium text-[#0B0F17] leading-relaxed">
                  {interest.deliverables}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Format specification: {interest.aspectHint}
                </p>
              </div>

              <div className="pt-2">
                <a
                  href="#contact"
                  onClick={onClose}
                  className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0B0F17] text-white text-sm font-semibold hover:bg-[#2563EB] transition-colors whitespace-nowrap"
                >
                  Collaborate on {interest.title}
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
