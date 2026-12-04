import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { motion } from 'motion/react';
import { HERO_HIGHLIGHTS, PROFILE } from '../data/portfolioData';
import { MediaFrame } from './MediaFrame';

export function HeroSection() {
  const marqueeText =
    'anchoring · podcasting · reel making · short film making · digital journalism · ';

  return (
    <section id="home" className="pt-8 sm:pt-12 lg:pt-16 pb-6">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Split-Screen Hero */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Column: Editorial Typographic Hierarchy */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 flex flex-col justify-between py-2"
          >
            <div className="space-y-6">
              <p className="text-sm font-medium text-[#2563EB] tracking-normal">
                {PROFILE.role}
              </p>

              <h1
                className="font-display font-bold tracking-tight text-[#0B0F17] leading-[1.06] text-balance"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.65rem)' }}
              >
                {PROFILE.headline}
              </h1>

              <p className="text-base sm:text-[17px] text-slate-600 leading-[1.65] max-w-[54ch]">
                {PROFILE.subheadline}
              </p>
            </div>

            <div className="pt-8 flex flex-wrap items-center gap-4">
              <a
                href="#interests"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-3 rounded-lg bg-[#0B0F17] text-white text-sm font-semibold hover:bg-[#2563EB] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <span>Explore Interests</span>
                <ArrowDownRight className="w-4 h-4" aria-hidden="true" />
              </a>

              <a
                href="#about"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-3 rounded-lg border border-slate-300 bg-white text-[#0B0F17] text-sm font-semibold hover:border-slate-400 hover:bg-slate-50 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
              >
                <span>About Me</span>
                <ArrowUpRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
              </a>
            </div>
          </motion.div>

          {/* Right Column: Matching-Height Studio Visual */}
          <motion.div
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 flex"
          >
            <div className="w-full rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm flex flex-col">
              <div className="relative flex-1 min-h-[300px] sm:min-h-[380px] lg:min-h-[430px]">
                <MediaFrame
                  src={PROFILE.heroImage}
                  alt={PROFILE.heroImageAlt}
                  aspectClass="w-full h-full"
                  className="lg:h-full"
                  priority
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-5 flex items-end justify-between gap-4 text-white">
                  <div>
                    <p className="font-editorial italic text-sm sm:text-base text-white/95">
                      Storytelling across broadcast, audio, and cinema.
                    </p>
                  </div>
                  <span className="text-xs font-mono text-white/80 whitespace-nowrap shrink-0 tabular-nums">
                    Studio Practice
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Full-Width 4-Column Discipline Strip Below Hero Split */}
        <div className="mt-8 sm:mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-2xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          {HERO_HIGHLIGHTS.map((item) => (
            <div key={item.label} className="p-5 sm:p-6">
              <p className="text-xs font-medium text-slate-500 mb-1.5">{item.label}</p>
              <p className="text-sm font-semibold text-[#0B0F17] leading-snug">
                {item.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Subtle Editorial Marquee Divider */}
      <div
        aria-hidden="true"
        className="mt-12 border-y border-slate-200 bg-white py-3.5 overflow-hidden select-none"
      >
        <div className="animate-marquee text-sm font-editorial italic text-slate-500">
          <span className="pr-4">{marqueeText.repeat(3)}</span>
          <span className="pr-4">{marqueeText.repeat(3)}</span>
        </div>
      </div>
    </section>
  );
}
