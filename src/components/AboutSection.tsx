import { ABOUT_STORY, MILESTONES, PROFILE } from '../data/portfolioData';
import { MediaFrame } from './MediaFrame';

export function AboutSection() {
  return (
    <section id="about" className="py-16 sm:py-24">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-10 sm:mb-12">
          <p className="text-sm font-medium text-[#2563EB] mb-2">01 · About Me</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B0F17] max-w-2xl text-balance">
            {ABOUT_STORY.heading}
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Editorial Photo Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
              <MediaFrame
                src={PROFILE.aboutImage}
                alt={PROFILE.aboutImageAlt}
                aspectClass="aspect-[4/3]"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span>{PROFILE.name}</span>
              <span aria-hidden="true">·</span>
              <span>{PROFILE.role}</span>
              <span aria-hidden="true">·</span>
              <span>{PROFILE.location}</span>
            </div>
          </div>

          {/* Bio & Milestones Column */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4 text-base text-slate-700 leading-[1.7] max-w-[68ch]">
              {ABOUT_STORY.paragraphs.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-6">
              <h3 className="font-display text-lg font-semibold text-[#0B0F17] mb-4">
                Academic &amp; Studio Foundation
              </h3>
              <div className="divide-y divide-slate-200 border-y border-slate-200">
                {MILESTONES.map((milestone) => (
                  <div
                    key={milestone.title}
                    className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4"
                  >
                    <div className="sm:col-span-4 text-xs font-medium text-slate-500 pt-0.5">
                      {milestone.period}
                    </div>
                    <div className="sm:col-span-8 space-y-1">
                      <p className="text-sm font-semibold text-[#0B0F17]">
                        {milestone.title}
                      </p>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {milestone.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
