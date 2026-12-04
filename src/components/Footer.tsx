import { ArrowUp } from 'lucide-react';
import { NAV_LINKS, PROFILE } from '../data/portfolioData';

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-white border-t border-slate-200 py-10">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="font-display text-base font-bold text-[#0B0F17]">
            {PROFILE.name}
          </p>
          <p className="text-xs text-slate-500">
            © {currentYear} {PROFILE.name} · {PROFILE.role}
          </p>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-5">
          {NAV_LINKS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="text-xs font-medium text-slate-600 hover:text-[#0B0F17] transition-colors whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
          <a
            href="#contact"
            className="text-xs font-medium text-slate-600 hover:text-[#0B0F17] transition-colors whitespace-nowrap"
          >
            Contact
          </a>
        </nav>

        <a
          href="#home"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B0F17] hover:text-[#2563EB] transition-colors whitespace-nowrap shrink-0"
        >
          <span>Back to Top</span>
          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>
    </footer>
  );
}
