export type DayKey = 'all' | 'fri' | 'sat' | 'sun';
export type SessionFormat = 'all' | 'Keynote' | 'Workshop' | 'Milestone';

export interface Track {
  id: string;
  index: string;
  title: string;
  summary: string;
  prize: string;
  focusAreas: string;
  image?: string;
  imageAlt?: string;
  featured: boolean;
  deliverable: string;
}

export interface ScheduleSession {
  id: string;
  day: 'fri' | 'sat' | 'sun';
  dayLabel: string;
  time: string;
  title: string;
  host: string;
  room: string;
  format: 'Keynote' | 'Workshop' | 'Milestone';
  description: string;
}

export interface PrizeItem {
  id: string;
  tier: string;
  title: string;
  amount: string;
  extras: string;
  description: string;
}

export interface Judge {
  id: string;
  name: string;
  initials: string;
  role: string;
  organization: string;
  specialty: string;
}

export interface RubricCriterion {
  name: string;
  weight: string;
  percent: number;
  description: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface RegistrationRecord {
  confirmationCode: string;
  fullName: string;
  email: string;
  role: string;
  mode: 'In-Person (San Francisco)' | 'Global Online';
  trackId: string;
  teamStatus: 'Solo' | 'Have a team' | 'Looking for team';
  teamName: string;
  portfolioUrl: string;
  submittedAt: string;
}

export interface ProjectSubmission {
  projectTitle: string;
  trackId: string;
  teamName: string;
  repoUrl: string;
  demoUrl: string;
  summary: string;
  updatedAt: string;
}

export const EVENT_META = {
  name: 'Foundry 48',
  tagline: 'Build working software and hardware in one weekend.',
  dates: 'February 19–21, 2027',
  location: 'Pier 27 Annex, San Francisco & Global Online',
  kickoffIso: '2027-02-19T18:00:00-08:00',
  email: 'organizers@foundry48.org',
  heroImage: '/src/assets/images/hero_foundry_builders_1797744235991.jpg',
  heroImageAlt: 'Software engineers and hardware designers collaborating over laptops and electronic prototypes at oak worktables in a sunlit San Francisco loft.',
  venueImage: '/src/assets/images/venue_foundry_hall_1797744236353.jpg',
  venueImageAlt: 'Spacious industrial loft hall with steel trusses, skylight daylight, polished concrete floors, and rows of timber worktables.',
};

export const EVENT_STATS = [
  { value: '$50,000', label: 'Cash prizes & hardware grants' },
  { value: '48 Hours', label: 'Continuous build sprint' },
  { value: '600', label: 'In-person & remote builders' },
  { value: '4 Tracks', label: 'Software, climate & robotics' },
];

export const TRACKS: Track[] = [
  {
    id: 'dev-tooling',
    index: '01',
    title: 'Developer Tooling',
    summary:
      'Build compilers, local-first debuggers, testing harnesses, observability dashboards, or CLI utilities that cut friction from daily engineering work.',
    prize: '$8,000',
    focusAreas: 'Compilers · Testing · Local-first tools · Diagnostics',
    image: '/src/assets/images/track_dev_tooling_1797744233730.jpg',
    imageAlt: 'Overhead studio photo of a laptop, mechanical keyboard, dot-grid notebook with system sketches, and pen on a concrete desk.',
    featured: true,
    deliverable: 'Public Git repository and a live 3-minute terminal or browser walkthrough.',
  },
  {
    id: 'climate-energy',
    index: '02',
    title: 'Applied Climate & Energy',
    summary:
      'Design grid-forecasting models, building load optimizers, low-power environmental monitors, or transparent supply-chain accounting tools.',
    prize: '$8,000',
    focusAreas: 'Grid telemetry · Solar sensors · Energy modeling',
    image: '/src/assets/images/track_climate_energy_1797744238191.jpg',
    imageAlt: 'Brushed-aluminum environmental sensor unit and miniature solar panel array on a bright laboratory workbench.',
    featured: true,
    deliverable: 'Working prototype running against real public or captured sensor data.',
  },
  {
    id: 'hardware-robotics',
    index: '03',
    title: 'Open Hardware & Robotics',
    summary:
      'Ship physical prototypes using our on-site electronics bench—3D printers, oscilloscopes, CNC mills, and microcontroller kits stocked for every team.',
    prize: '$8,000',
    focusAreas: 'PCB design · Kinematics · Embedded firmware',
    image: '/src/assets/images/track_robotics_hardware_1797744238142.jpg',
    imageAlt: 'Precision anodized aluminum robotic arm prototype beside a matte-black circuit board and stainless calipers.',
    featured: false,
    deliverable: 'Hardware demo in person or uncut 2-minute bench video for online teams.',
  },
  {
    id: 'civic-health',
    index: '04',
    title: 'Civic & Health Systems',
    summary:
      'Create accessible public transit interfaces, municipal permitting tools, open medical data pipelines, or assistive hardware for everyday independence.',
    prize: '$8,000',
    focusAreas: 'Accessibility · Transit · Public data · Diagnostics',
    featured: false,
    deliverable: 'Functional web, mobile, or hardware demo tested against a real user workflow.',
  },
];

export const SCHEDULE_SESSIONS: ScheduleSession[] = [
  {
    id: 'fri-checkin',
    day: 'fri',
    dayLabel: 'Friday, Feb 19',
    time: '16:00',
    title: 'Badge Pickup & Bench Setup',
    host: 'Operations Team',
    room: 'Main Hall',
    format: 'Milestone',
    description: 'Check in, pick up hardware kit allocations, claim a team workbench, and test Wi-Fi and power drops.',
  },
  {
    id: 'fri-opening',
    day: 'fri',
    dayLabel: 'Friday, Feb 19',
    time: '18:00',
    title: 'Opening Keynote & Track Briefing',
    host: 'Maya Krishnan',
    room: 'North Stage & Stream',
    format: 'Keynote',
    description: 'Walkthrough of the four challenge tracks, judging criteria, hardware lab safety rules, and submission deadlines.',
  },
  {
    id: 'fri-team-mixer',
    day: 'fri',
    dayLabel: 'Friday, Feb 19',
    time: '19:15',
    title: 'Team Formation Mixer',
    host: 'Community Mentors',
    room: 'Courtyard Annex',
    format: 'Workshop',
    description: 'Structured 45-minute pitch rounds to help solo engineers, designers, and hardware builders form balanced teams of up to four.',
  },
  {
    id: 'fri-kickoff',
    day: 'fri',
    dayLabel: 'Friday, Feb 19',
    time: '20:00',
    title: 'Hacking Officially Begins',
    host: 'Organizing Committee',
    room: 'All Floors & Discord',
    format: 'Milestone',
    description: 'Initial commit clock starts. Overnight snacks, quiet nap pods, and remote mentor office hours open across all time zones.',
  },
  {
    id: 'sat-breakfast',
    day: 'sat',
    dayLabel: 'Saturday, Feb 20',
    time: '09:00',
    title: 'Rapid PCB Layout & Bench Soldering',
    host: 'David Okafor',
    room: 'Hardware Lab B',
    format: 'Workshop',
    description: 'Practical walkthrough of fast schematic review, power-rail debugging, and safe bench testing for weekend prototypes.',
  },
  {
    id: 'sat-devtools',
    day: 'sat',
    dayLabel: 'Saturday, Feb 20',
    time: '11:30',
    title: 'Building Fast Local-First Interfaces',
    host: 'Hannah Lindstrom',
    room: 'Studio 2 & Stream',
    format: 'Workshop',
    description: 'Patterns for optimistic state, zero-latency keyboard workflows, and reliable offline persistence without heavy infrastructure.',
  },
  {
    id: 'sat-grid-data',
    day: 'sat',
    dayLabel: 'Saturday, Feb 20',
    time: '14:00',
    title: 'Working with Real-Time Energy & Sensor Feeds',
    host: 'Rafael Mendoza',
    room: 'Studio 1 & Stream',
    format: 'Workshop',
    description: 'Accessing public grid telemetry datasets, cleaning noisy time-series logs, and validating forecasts cleanly.',
  },
  {
    id: 'sat-checkpoint',
    day: 'sat',
    dayLabel: 'Saturday, Feb 20',
    time: '17:30',
    title: 'Midpoint Prototype Check-In',
    host: 'Track Mentors',
    room: 'Assigned Tables',
    format: 'Milestone',
    description: 'Ten-minute working check-ins with industry engineers to cut scope bloat, unblock hardware bugs, and sharpen demo focus.',
  },
  {
    id: 'sat-pitch-clinic',
    day: 'sat',
    dayLabel: 'Saturday, Feb 20',
    time: '20:30',
    title: 'Three-Minute Demo Rehearsal Clinic',
    host: 'Claire Beaumont',
    room: 'North Stage',
    format: 'Workshop',
    description: 'How to frame the concrete problem, run a resilient live demo without slide overload, and handle sharp technical Q&A.',
  },
  {
    id: 'sun-submission-warn',
    day: 'sun',
    dayLabel: 'Sunday, Feb 21',
    time: '09:00',
    title: 'Draft Repository & Video Upload Opens',
    host: 'Judging Desk',
    room: 'Online Portal',
    format: 'Milestone',
    description: 'Lock your team roster, verify repository access, and upload backup demo clips ahead of final submission freeze.',
  },
  {
    id: 'sun-freeze',
    day: 'sun',
    dayLabel: 'Sunday, Feb 21',
    time: '11:30',
    title: 'Code Freeze & Final Submissions Due',
    host: 'Organizing Committee',
    room: 'Online Portal',
    format: 'Milestone',
    description: 'Hard deadline for all software repositories, README notes, hardware documentation, and remote demo videos.',
  },
  {
    id: 'sun-expo',
    day: 'sun',
    dayLabel: 'Sunday, Feb 21',
    time: '13:00',
    title: 'Science-Fair Expo & Round 1 Judging',
    host: 'Full Judge Panel',
    room: 'Main Hall & Rooms 1–4',
    format: 'Milestone',
    description: 'Walk-around live demos with judges and peers. Top eight teams advance to the main stage finals.',
  },
  {
    id: 'sun-finals',
    day: 'sun',
    dayLabel: 'Sunday, Feb 21',
    time: '15:30',
    title: 'Finalist Demos on Stage',
    host: 'Top 8 Teams',
    room: 'North Stage & Stream',
    format: 'Keynote',
    description: 'Each finalist delivers a live three-minute demonstration followed by two minutes of questions from the full panel.',
  },
  {
    id: 'sun-awards',
    day: 'sun',
    dayLabel: 'Sunday, Feb 21',
    time: '17:00',
    title: 'Awards Ceremony & Closing Remarks',
    host: 'Maya Krishnan',
    room: 'North Stage & Stream',
    format: 'Keynote',
    description: 'Track winners, special awards, and Grand Prize announced, followed by casual courtyard reception.',
  },
];

export const PRIZES: PrizeItem[] = [
  {
    id: 'grand',
    tier: 'Grand Prize',
    title: 'Best Overall Build',
    amount: '$12,000',
    extras: 'Cash award + $3,000 lab or cloud credit',
    description: 'Awarded to the single team delivering the strongest combination of technical depth, durability, and real-world usefulness.',
  },
  {
    id: 'track-winner',
    tier: 'Track Winners (4x)',
    title: 'First Place in Each Track',
    amount: '$8,000',
    extras: 'Per track ($32,000 total pool)',
    description: 'Awarded to the top project across Developer Tooling, Applied Climate & Energy, Open Hardware & Robotics, and Civic & Health Systems.',
  },
  {
    id: 'best-craft',
    tier: 'Special Award',
    title: 'Best Craft & Documentation',
    amount: '$3,000',
    extras: 'Open-source tooling grant',
    description: 'Recognizes clean repository architecture, reproducible setup notes, thoughtful accessibility, and calm interface clarity.',
  },
  {
    id: 'best-solo',
    tier: 'Special Award',
    title: 'Best Solo or First-Time Team',
    amount: '$3,000',
    extras: 'Cash award + mentorship cohort',
    description: 'Celebrates an ambitious, finished prototype built by a solo participant or a team attending their first hackathon.',
  },
];

export const RUBRIC: RubricCriterion[] = [
  {
    name: 'Technical Execution',
    weight: '30%',
    percent: 30,
    description: 'Does the code or hardware actually work live under realistic input? Are architecture trade-offs sound?',
  },
  {
    name: 'Real-World Utility',
    weight: '30%',
    percent: 30,
    description: 'Does it solve a concrete, verifiable problem for real users, teams, or communities?',
  },
  {
    name: 'Originality',
    weight: '20%',
    percent: 20,
    description: 'Does the approach challenge lazy defaults or combine tools in a genuinely fresh way?',
  },
  {
    name: 'Demo Clarity',
    weight: '20%',
    percent: 20,
    description: 'Can a technical peer understand what it does, why it matters, and how to run it in under three minutes?',
  },
];

export const JUDGES: Judge[] = [
  {
    id: 'j1',
    name: 'Maya Krishnan',
    initials: 'MK',
    role: 'Principal Systems Engineer',
    organization: 'Northstar Compute',
    specialty: 'Distributed compilers & dev tools',
  },
  {
    id: 'j2',
    name: 'David Okafor',
    initials: 'DO',
    role: 'Director of Hardware',
    organization: 'Fieldwork Robotics',
    specialty: 'Actuators, PCB layout & firmware',
  },
  {
    id: 'j3',
    name: 'Hannah Lindstrom',
    initials: 'HL',
    role: 'Staff Design Engineer',
    organization: 'Linearity Labs',
    specialty: 'Local-first apps & accessibility',
  },
  {
    id: 'j4',
    name: 'Rafael Mendoza',
    initials: 'RM',
    role: 'Grid Data Lead',
    organization: 'Pacific Renewables',
    specialty: 'Energy telemetry & forecasting',
  },
  {
    id: 'j5',
    name: 'Claire Beaumont',
    initials: 'CB',
    role: 'Partner',
    organization: 'Civic Bridge Fund',
    specialty: 'Public-sector infrastructure',
  },
  {
    id: 'j6',
    name: 'Kenji Takahashi',
    initials: 'KT',
    role: 'Founder & Maintainer',
    organization: 'OpenBench Initiative',
    specialty: 'Open hardware & documentation',
  },
];

export const PARTNERS = [
  'Northstar Compute',
  'Fieldwork Robotics',
  'Pacific Renewables',
  'Bay Area Fab Lab',
  'OpenBench Initiative',
  'Civic Bridge Fund',
];

export const FAQS: FaqItem[] = [
  {
    id: 'f1',
    question: 'Who can participate and what is the cost?',
    answer:
      'Foundry 48 is free for all accepted builders—students, independent developers, designers, researchers, and hardware engineers. Meals, snacks, workbench power, and basic microcontroller kits are provided for in-person attendees.',
  },
  {
    id: 'f2',
    question: 'How large can teams be?',
    answer:
      'Teams may have 1 to 4 people. You can apply solo and match with collaborators during our Friday evening Team Formation Mixer in person or on our community Discord.',
  },
  {
    id: 'f3',
    question: 'Do we keep intellectual property for what we build?',
    answer:
      'Yes. Teams retain 100% ownership of their code, schematics, and designs. To qualify for track judging, projects must be documented clearly enough for judges to verify original work done during the 48-hour window.',
  },
  {
    id: 'f4',
    question: 'Can we start coding before kickoff on Friday?',
    answer:
      'No. You may brainstorm concepts, draw sketches, and source public datasets in advance, but all implementation, CAD modeling, and PCB soldering must start after the kickoff announcement at 20:00 PST on February 19.',
  },
  {
    id: 'f5',
    question: 'What equipment is available in the Hardware Lab?',
    answer:
      'In-person teams have supervised access to soldering stations, bench power supplies, oscilloscopes, FDM 3D printers, a desktop CNC router, laser cutter, and loaner ESP32, RP2040, and sensor kits.',
  },
  {
    id: 'f6',
    question: 'Are travel stipends available?',
    answer:
      'We offer a limited number of need-based travel grants up to $400 for students and first-time builders traveling from outside the Bay Area. Indicate interest in your registration notes and our team will follow up.',
  },
];
