export type InterestCategory = 'all' | 'broadcast' | 'cinema' | 'editorial';
export type SkillCategory = 'all' | 'broadcast' | 'production' | 'journalism';

export interface NavItem {
  id: string;
  label: string;
}

export interface InterestItem {
  id: string;
  index: string;
  title: string;
  discipline: string;
  category: Exclude<InterestCategory, 'all'>;
  summary: string;
  image?: string;
  imageAlt: string;
  artworkVariant?: 'reel' | 'short-film';
  aspectHint: string;
  approach: string;
  focusAreas: string[];
  deliverables: string;
}

export interface HobbyItem {
  id: string;
  index: string;
  category: string;
  title: string;
  description: string;
  reflection: string;
  image: string;
  imageAlt: string;
  motif: 'travel' | 'camera' | 'compass' | 'music';
}

export interface SkillItem {
  id: string;
  title: string;
  category: Exclude<SkillCategory, 'all'>;
  categoryLabel: string;
  focusLabel: string;
  description: string;
  tools: string;
}

export interface MilestoneItem {
  period: string;
  title: string;
  detail: string;
}

export const NAV_LINKS: NavItem[] = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'About Me' },
  { id: 'hobbies', label: 'Hobbies' },
  { id: 'interests', label: 'Interests' },
  { id: 'skills', label: 'Skills' },
  { id: 'admin', label: 'Admin' },
];

const withBase = (assetPath: string): string =>
  `${import.meta.env.BASE_URL}${assetPath.replace(/^\/+/, '')}`;

export const PROFILE = {
  name: 'Golden Kumar',
  role: 'Digital Media & Journalism Student',
  email: 'goldengupta841434@gmail.com',
  location: 'India',
  headline: 'Telling human stories across lens, mic, and newsroom.',
  subheadline:
    'I am Golden Kumar, a Digital Media and Journalism student blending broadcast anchoring, narrative short filmmaking, podcasting, and mobile-first reporting into clear, memorable journalism.',
  heroImage: withBase('src/assets/images/hero_journalist_studio_1796403713225.jpg'),
  heroImageAlt:
    'Golden Kumar holding a mirrorless cinema camera inside a daylight-lit media and broadcast studio',
  aboutImage: withBase('src/assets/images/about_field_reporting_1796403714578.jpg'),
  aboutImageAlt:
    'Journalism student reviewing newsroom notes, camera lens, and field audio recorder at a studio desk',
};

export const HERO_HIGHLIGHTS = [
  {
    label: 'Primary Track',
    value: 'Digital Media & Journalism',
  },
  {
    label: 'Broadcast & Audio',
    value: 'Live Anchoring · Podcasting',
  },
  {
    label: 'Screen & Motion',
    value: 'Reel Making · Short Film Making',
  },
  {
    label: 'Collaboration',
    value: 'Campus Productions · Freelance',
  },
];

export const ABOUT_STORY = {
  heading: 'Where curiosity meets camera, cadence, and reporting discipline.',
  paragraphs: [
    'My journey into Digital Media and Journalism grew out of a simple habit: noticing the untold details behind everyday conversations. Whether standing in front of a studio teleprompter or framing a handheld shot on location, I care deeply about clarity, empathy, and narrative rhythm.',
    'As a student of media and communication, I treat every medium as a distinct language. Broadcast anchoring trains vocal composure under pressure; podcasting rewards active listening; vertical reels demand immediate visual hooks; and short films teach patience through light, blocking, and sound design.',
    'My goal is to bridge traditional journalistic integrity with modern multimedia production—creating stories that inform, engage, and linger well after the credits roll.',
  ],
};

export const MILESTONES: MilestoneItem[] = [
  {
    period: 'Academic Track',
    title: 'Digital Media & Journalism Studies',
    detail:
      'Focused on broadcast communication, media ethics, news writing, visual storytelling, and digital production workflows.',
  },
  {
    period: 'Studio Practice',
    title: 'On-Camera Anchoring & Audio Hosting',
    detail:
      'Developing teleprompter fluency, live event moderation, interview structuring, and conversational podcast pacing.',
  },
  {
    period: 'Visual Craft',
    title: 'Independent Reels & Short Film Projects',
    detail:
      'Writing, shooting, and editing short-form narratives and documentary-style digital stories from concept to final cut.',
  },
];

export const HOBBIES: HobbyItem[] = [
  {
    id: 'travelling',
    index: '01',
    category: 'Perspective & Culture',
    title: 'Travelling',
    description:
      'Stepping outside familiar routines to experience diverse regions, local voices, and changing landscapes firsthand.',
    reflection: 'Broadens my cultural empathy and inspires authentic field reporting.',
    image: withBase('src/assets/images/hobby_travelling_1796404222359.jpg'),
    imageAlt: 'Scenic mountain railway window view at golden hour with a vintage camera strap on the sill',
    motif: 'travel',
  },
  {
    id: 'photography',
    index: '02',
    category: 'Visual Observation',
    title: 'Photography',
    description:
      'Capturing natural light, portraits, and everyday moments with a prime lens to train composition and visual timing.',
    reflection: 'Sharpens my eye for framing before I ever press record on a video camera.',
    image: withBase('src/assets/images/hobby_photography_1796404223658.jpg'),
    imageAlt: 'Mirrorless rangefinder camera with 35mm prime lens beside black-and-white contact sheets',
    motif: 'camera',
  },
  {
    id: 'exploring-new-places',
    index: '03',
    category: 'Curiosity & Context',
    title: 'Exploring New Places',
    description:
      'Wandering through historic neighborhoods, local markets, and quiet side streets to uncover hidden community stories.',
    reflection: 'Builds the curiosity and observational patience essential for journalism.',
    image: withBase('src/assets/images/hobby_exploring_places_1796404224552.jpg'),
    imageAlt: 'Historic old-town alleyway bathed in morning sunlight with stone arches and local shops',
    motif: 'compass',
  },
  {
    id: 'music',
    index: '04',
    category: 'Rhythm & Atmosphere',
    title: 'Music',
    description:
      'Listening closely to acoustic melodies, vinyl records, and film scores to understand mood, tempo, and emotional pacing.',
    reflection: 'Directly guides my audio transitions, podcast beds, and edit rhythms.',
    image: withBase('src/assets/images/hobby_music_1796404223298.jpg'),
    imageAlt: 'Over-ear reference headphones beside a wooden vinyl turntable and acoustic guitar in daylight',
    motif: 'music',
  },
];

export const INTERESTS: InterestItem[] = [
  {
    id: 'anchoring',
    index: '01',
    title: 'Anchoring',
    discipline: 'Broadcast & Stage Presentation',
    category: 'broadcast',
    summary:
      'Commanding live and studio cameras with crisp diction, steady pacing, and adaptable audience rapport across news bulletins and live events.',
    image: withBase('src/assets/images/interest_anchoring_desk_1796403714409.jpg'),
    imageAlt: 'Modern television broadcast anchor studio desk with microphone and teleprompter',
    aspectHint: '16:9 Studio Broadcast',
    approach:
      'Great anchoring is invisible preparation made effortless on air. I focus on vocal modulation, eye-line discipline with the lens, and staying calm during unscripted transitions.',
    focusAreas: [
      'Teleprompter delivery & natural cadence',
      'Live event hosting & panel moderation',
      'On-location stand-ups & reporter pieces-to-camera',
    ],
    deliverables: 'News Bulletins · Event Hosting · Studio Interviews',
  },
  {
    id: 'podcasting',
    index: '02',
    title: 'Podcasting',
    discipline: 'Long-Form Audio Storytelling',
    category: 'broadcast',
    summary:
      'Designing thoughtful conversations and narrative audio episodes built around deep guest research, clean mic technique, and crisp editing.',
    image: withBase('src/assets/images/interest_podcast_mic_1796403714324.jpg'),
    imageAlt: 'Podcast studio desk with dynamic microphone on boom arm, headphones, and audio mixer',
    aspectHint: 'Stereo 48kHz Audio',
    approach:
      'Audio creates an intimate bond with listeners. I prioritize open-ended questioning, balanced room acoustics, and tight editorial pacing that respects the audience’s time.',
    focusAreas: [
      'Episode concepting & pre-interview research',
      'Dynamic mic technique & multi-track recording',
      'Dialogue cleanup, pacing & intro/outro scoring',
    ],
    deliverables: 'Interview Shows · Narrative Audio · Video Podcasts',
  },
  {
    id: 'reel-making',
    index: '03',
    title: 'Reel Making',
    discipline: 'Vertical Short-Form Motion',
    category: 'cinema',
    summary:
      'Crafting high-retention 9:16 visual stories that combine punchy 3-second hooks, dynamic motion cuts, and crisp kinetic subtitles.',
    image: withBase('src/assets/images/interest_reel_making_1796404224027.jpg'),
    imageAlt: 'Content creator filming a vertical reel using a smartphone mounted on a handheld gimbal with portable LED light',
    aspectHint: '9:16 Vertical Cut',
    approach:
      'Short-form video demands clarity without sacrificing substance. Every reel I produce pairs an intentional opening frame with rhythmic sound design and readable typography.',
    focusAreas: [
      'Scroll-stopping visual hooks & tight scripting',
      'Beat-synced cuts, speed ramps & transitions',
      'Clean mobile-first framing & readable captions',
    ],
    deliverables: 'Explainer Reels · Behind-the-Scenes · Event Recaps',
  },
  {
    id: 'short-film-making',
    index: '04',
    title: 'Short Film Making',
    discipline: 'Compact Narrative Fiction & Doc',
    category: 'cinema',
    summary:
      'Transforming tight scripts into emotionally resonant short narratives through purposeful shot lists, blocking, and atmospheric sound.',
    image: withBase('src/assets/images/interest_short_film_1796404225354.jpg'),
    imageAlt: 'Film director clapperboard slate, printed shot-list storyboard, and 35mm cinema lens on a production cart',
    aspectHint: '2.39:1 Cinema Frame',
    approach:
      'A great short film respects economy: every scene, prop, and cut must earn its screen time. I love taking a story from a one-page treatment all the way through principal photography and sound mix.',
    focusAreas: [
      'Screenplay structure & visual storyboarding',
      'On-set directing & actor/crew coordination',
      'Narrative pacing, soundscape & color mood',
    ],
    deliverables: 'Fiction Shorts · Micro-Documentaries · Visual Essays',
  },
  {
    id: 'digital-journalism',
    index: '05',
    title: 'Digital Journalism',
    discipline: 'Mobile-First & Multimedia Reporting',
    category: 'editorial',
    summary:
      'Reporting verified, human-centered stories built for modern digital readers using field interviews, multimedia packages, and crisp copy.',
    image: withBase('src/assets/images/interest_digital_journalism_1796403716530.jpg'),
    imageAlt: 'Digital journalist desk with mirrorless camera, field recorder, notebook, and smartphone',
    aspectHint: 'Multimedia Dispatch',
    approach:
      'Digital journalism means meeting audiences where they are without compromising verification or fairness. I combine field notes, audio clips, photography, and scannable narrative structure.',
    focusAreas: [
      'Primary source interviewing & fact verification',
      'Multimedia feature packaging (text, photo, video)',
      'Clear headline craft & ethical reporting standards',
    ],
    deliverables: 'Feature Articles · Field Dispatches · Visual Explainers',
  },
];

export const SKILLS: SkillItem[] = [
  {
    id: 'on-camera-anchoring',
    title: 'On-Camera Anchoring & Hosting',
    category: 'broadcast',
    categoryLabel: 'Broadcast & Voice',
    focusLabel: 'Core Strength',
    description:
      'Confident teleprompter reading, voice projection, clear articulation, and poised live-audience moderation.',
    tools: 'Teleprompter · Studio Mic · Stage Cueing',
  },
  {
    id: 'interviewing-podcast',
    title: 'Interviewing & Podcast Production',
    category: 'broadcast',
    categoryLabel: 'Broadcast & Voice',
    focusLabel: 'Studio Practice',
    description:
      'Structured guest research, conversational pacing, multi-track vocal recording, and noise-reduced dialogue mastering.',
    tools: 'Dynamic XLR Mics · Audio Interfaces · Audacity / DAW',
  },
  {
    id: 'video-editing',
    title: 'Non-Linear Video Editing',
    category: 'production',
    categoryLabel: 'Production & Editing',
    focusLabel: 'Core Strength',
    description:
      'Rhythmic storytelling in the timeline across documentary cuts, short films, and high-retention vertical reels.',
    tools: 'Premiere Pro · DaVinci Resolve · CapCut Desktop',
  },
  {
    id: 'cinematography',
    title: 'Camera Operation & Lighting',
    category: 'production',
    categoryLabel: 'Production & Editing',
    focusLabel: 'Field Ready',
    description:
      'Manual exposure control, framing with prime/zoom lenses, gimbal stabilization, and natural or studio key lighting.',
    tools: 'Mirrorless Cameras · Gimbals · LED Key Lights',
  },
  {
    id: 'color-sound',
    title: 'Color Grading & Sound Design',
    category: 'production',
    categoryLabel: 'Production & Editing',
    focusLabel: 'Finishing Craft',
    description:
      'Balancing skin tones, matching multi-camera shots, layering ambient SFX, and mixing dialogue to broadcast loudness.',
    tools: 'DaVinci Color · Scopes · Foley & SFX Layering',
  },
  {
    id: 'news-writing',
    title: 'News Writing & Scriptwriting',
    category: 'journalism',
    categoryLabel: 'Journalism & Strategy',
    focusLabel: 'Core Strength',
    description:
      'Writing tight broadcast scripts, inverted-pyramid news copy, feature leads, and structured short film screenplays.',
    tools: 'AP Style · Broadcast Rundowns · Screenplay Format',
  },
  {
    id: 'fact-checking',
    title: 'Field Research & Verification',
    category: 'journalism',
    categoryLabel: 'Journalism & Strategy',
    focusLabel: 'Editorial Rigor',
    description:
      'Sourcing primary interviews, cross-checking claims, maintaining clean field notes, and upholding ethical reporting standards.',
    tools: 'Field Notes · Digital Archiving · Source Verification',
  },
  {
    id: 'digital-packaging',
    title: 'Digital Content Packaging',
    category: 'journalism',
    categoryLabel: 'Journalism & Strategy',
    focusLabel: 'Audience Focus',
    description:
      'Adapting long-form stories into cross-platform vertical reels, thumbnails, headlines, and accessible captions.',
    tools: 'Social Strategy · Subtitling · Visual Thumbnails',
  },
];
