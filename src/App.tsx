import { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { InterestItem } from './data/portfolioData';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { AboutSection } from './components/AboutSection';
import { HobbiesSection } from './components/HobbiesSection';
import { InterestsSection } from './components/InterestsSection';
import { SkillsSection } from './components/SkillsSection';
import { ContactSection } from './components/ContactSection';
import { AdminSection } from './components/AdminSection';
import { Footer } from './components/Footer';
import { InterestModal } from './components/InterestModal';

const SECTION_IDS = ['home', 'about', 'hobbies', 'interests', 'skills', 'contact', 'admin'];

export default function App() {
  const [activeSection, setActiveSection] = useState<string>('home');
  const [selectedInterest, setSelectedInterest] = useState<InterestItem | null>(null);

  useEffect(() => {
    const elements = SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => el !== null
    );

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

        if (visibleEntries.length > 0) {
          setActiveSection(visibleEntries[0].target.id);
        }
      },
      {
        rootMargin: '-20% 0px -55% 0px',
        threshold: [0.1, 0.25, 0.5],
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0B0F17]">
        <Navbar activeSection={activeSection} />
        <main className="flex-1">
          <HeroSection />
          <AboutSection />
          <HobbiesSection />
          <InterestsSection onSelectInterest={setSelectedInterest} />
          <SkillsSection />
          <ContactSection />
          <AdminSection />
        </main>
        <Footer />
        <InterestModal
          interest={selectedInterest}
          onClose={() => setSelectedInterest(null)}
        />
      </div>
    </MotionConfig>
  );
}
