import { useState } from 'react';
import { SKILLS, SkillCategory } from '../data/portfolioData';

const SKILL_TABS: { id: SkillCategory; label: string }[] = [
  { id: 'all', label: 'All Skills' },
  { id: 'broadcast', label: 'Broadcast & Voice' },
  { id: 'production', label: 'Production & Editing' },
  { id: 'journalism', label: 'Journalism & Strategy' },
];

export function SkillsSection() {
  const [selectedCategory, setSelectedCategory] = useState<SkillCategory>('all');

  const visibleSkills =
    selectedCategory === 'all'
      ? SKILLS
      : SKILLS.filter((skill) => skill.category === selectedCategory);

  return (
    <section id="skills" className="py-16 sm:py-24 bg-white border-y border-slate-200/80">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 sm:mb-12">
          <div>
            <p className="text-sm font-medium text-[#2563EB] mb-2">04 · Skills</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0F17] text-balance">
              Practical production and editorial toolkit.
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Filter skills by category"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start lg:self-auto"
          >
            {SKILL_TABS.map((tab) => {
              const isSelected = selectedCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategory(tab.id)}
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {visibleSkills.map((skill, idx) => (
            <article
              key={skill.id}
              className="rounded-2xl border border-slate-200 bg-[#F7F8FA] p-5 sm:p-6 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white hover:border-slate-300 hover:shadow-sm flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-3 tabular-nums">
                  <span>{String(idx + 1).padStart(2, '0')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{skill.categoryLabel}</span>
                </div>

                <h3 className="font-display text-lg font-semibold text-[#0B0F17] mb-2 leading-snug">
                  {skill.title}
                </h3>

                <p className="text-sm text-slate-600 leading-relaxed">
                  {skill.description}
                </p>
              </div>

              <div className="mt-5 pt-3.5 border-t border-slate-200/80 space-y-1">
                <p className="text-xs font-semibold text-[#2563EB]">{skill.focusLabel}</p>
                <p className="text-xs text-slate-500 leading-relaxed">{skill.tools}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
