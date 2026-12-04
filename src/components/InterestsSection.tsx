import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { INTERESTS, InterestCategory, InterestItem } from '../data/portfolioData';
import { MediaFrame } from './MediaFrame';

interface InterestsSectionProps {
  onSelectInterest: (interest: InterestItem) => void;
}

const FILTER_TABS: { id: InterestCategory; label: string }[] = [
  { id: 'all', label: 'All Disciplines' },
  { id: 'broadcast', label: 'Broadcast & Audio' },
  { id: 'cinema', label: 'Cinema & Video' },
  { id: 'editorial', label: 'Editorial' },
];

export function InterestsSection({ onSelectInterest }: InterestsSectionProps) {
  const [activeCategory, setActiveCategory] = useState<InterestCategory>('all');

  const filteredInterests =
    activeCategory === 'all'
      ? INTERESTS
      : INTERESTS.filter((item) => item.category === activeCategory);

  return (
    <section id="interests" className="py-16 sm:py-24">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 sm:mb-12">
          <div>
            <p className="text-sm font-medium text-[#2563EB] mb-2">03 · Interests</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0F17] text-balance">
              Five disciplines that drive my storytelling.
            </h2>
          </div>

          {/* Interactive Filter Controls */}
          <div
            role="tablist"
            aria-label="Filter interests by discipline"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start lg:self-auto"
          >
            {FILTER_TABS.map((tab) => {
              const isSelected = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveCategory(tab.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 min-h-[36px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                    isSelected
                      ? 'bg-white text-[#0B0F17] shadow-sm'
                      : 'text-slate-600 hover:text-[#0B0F17]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={`grid grid-cols-1 md:grid-cols-2 gap-6 ${
            activeCategory === 'all' ? 'lg:grid-cols-6' : 'lg:grid-cols-3'
          }`}
        >
          {filteredInterests.map((item, idx) => {
            const bentoSpan =
              activeCategory === 'all'
                ? idx < 2
                  ? 'lg:col-span-3'
                  : 'lg:col-span-2'
                : '';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectInterest(item)}
                className={`group text-left rounded-2xl border border-slate-200 bg-white overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:border-slate-300 hover:shadow-md flex flex-col focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${bentoSpan}`}
              >
              <div className="overflow-hidden border-b border-slate-200/80">
                <MediaFrame
                  src={item.image}
                  alt={item.imageAlt}
                  artworkVariant={item.artworkVariant}
                  aspectClass={
                    activeCategory === 'all' && idx < 2
                      ? 'aspect-[4/3] lg:aspect-[16/10]'
                      : 'aspect-[4/3]'
                  }
                  className="group-hover:[&_img]:scale-[1.03]"
                />
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 font-medium mb-2.5">
                    <div className="flex items-center gap-2 tabular-nums">
                      <span>{item.index}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.discipline}</span>
                    </div>
                  </div>

                  <h3 className="font-display text-xl font-semibold text-[#0B0F17] group-hover:text-[#2563EB] transition-colors mb-2 flex items-center justify-between gap-2">
                    <span>{item.title}</span>
                    <ArrowUpRight
                      className="w-4 h-4 text-slate-400 group-hover:text-[#2563EB] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0"
                      aria-hidden="true"
                    />
                  </h3>

                  <p className="text-sm text-slate-600 leading-relaxed">
                    {item.summary}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="truncate">{item.aspectHint}</span>
                  <span className="font-semibold text-[#2563EB] whitespace-nowrap shrink-0">
                    Read Craft Notes
                  </span>
                </div>
              </div>
            </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
