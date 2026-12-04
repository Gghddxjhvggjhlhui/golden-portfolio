import { useState } from 'react';
import { Camera, Compass, Music, Plane, ChevronDown } from 'lucide-react';
import { HOBBIES, HobbyItem } from '../data/portfolioData';
import { MediaFrame } from './MediaFrame';

function HobbyMotif({ motif }: { motif: HobbyItem['motif'] }) {
  const iconClass = 'w-4 h-4 text-[#2563EB]';
  switch (motif) {
    case 'travel':
      return <Plane className={iconClass} aria-hidden="true" />;
    case 'camera':
      return <Camera className={iconClass} aria-hidden="true" />;
    case 'compass':
      return <Compass className={iconClass} aria-hidden="true" />;
    case 'music':
      return <Music className={iconClass} aria-hidden="true" />;
  }
}

export function HobbiesSection() {
  const [expandedId, setExpandedId] = useState<string | null>(HOBBIES[0].id);

  const toggleHobby = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="hobbies" className="py-16 sm:py-24 bg-white border-y border-slate-200/80">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 sm:mb-12">
          <div>
            <p className="text-sm font-medium text-[#2563EB] mb-2">02 · Hobbies</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0F17] text-balance">
              Creative habits outside the newsroom.
            </h2>
          </div>
          <p className="text-sm text-slate-600 max-w-md leading-relaxed">
            Travelling, photography, exploring new places, and music keep my storytelling instincts grounded and observant.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {HOBBIES.map((hobby) => {
            const isExpanded = expandedId === hobby.id;
            return (
              <article
                key={hobby.id}
                className="group rounded-2xl border border-slate-200 bg-[#F7F8FA] overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white hover:shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="overflow-hidden border-b border-slate-200/80">
                    <MediaFrame
                      src={hobby.image}
                      alt={hobby.imageAlt}
                      aspectClass="aspect-[16/10]"
                      className="group-hover:[&_img]:scale-[1.03]"
                    />
                  </div>

                  <div className="p-6 sm:p-7 pb-0">
                    <div className="flex items-center justify-between gap-4 mb-3">
                      <div className="flex items-center gap-2 text-xs text-slate-500 font-medium tabular-nums">
                        <span>{hobby.index}</span>
                        <span aria-hidden="true">·</span>
                        <span>{hobby.category}</span>
                      </div>
                      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                        <HobbyMotif motif={hobby.motif} />
                      </div>
                    </div>

                    <h3 className="font-display text-xl font-semibold text-[#0B0F17] mb-2">
                      {hobby.title}
                    </h3>

                    <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                      {hobby.description}
                    </p>
                  </div>
                </div>

                <div className="p-6 sm:px-7 sm:pb-6 pt-5 mt-5 border-t border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => toggleHobby(hobby.id)}
                    aria-expanded={isExpanded}
                    className="w-full flex items-center justify-between gap-3 text-left text-xs font-semibold text-[#0B0F17] hover:text-[#2563EB] transition-colors min-h-[36px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded-sm"
                  >
                    <span>How it shapes my craft</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${
                        isExpanded ? 'rotate-180 text-[#2563EB]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isExpanded && (
                    <p className="mt-2.5 text-sm font-editorial italic text-slate-700 leading-relaxed">
                      “{hobby.reflection}”
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
