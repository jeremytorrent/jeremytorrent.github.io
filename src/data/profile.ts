const affiliation = 'HE-Arc, HES-SO University of Applied Sciences and Arts Western Switzerland';
const affiliationFr = 'HE-Arc, HES-SO Haute école spécialisée de Suisse occidentale';

export const profile = {
  name: 'Jeremy Torrent',
  alternateName: 'Jérémy Torrent',
  orcid: '0000-0003-3545-5788',
  field: 'Sport management and governance',
  affiliation,
  affiliationFr,
  role: 'Associate Researcher',
  bio: `I am a Swiss researcher in sport management and governance and an associate researcher at ${affiliation} (Neuchâtel). I study how sport organisations make decisions and allocate opportunities under uncertainty.`,
  email: 'jeremy.torrent@ik.me',
  portrait: {
    path: '/jeremy-torrent-portrait.webp',
    alt: 'Portrait of Jeremy Torrent',
    altFr: 'Portrait de Jeremy Torrent',
    width: 384,
    height: 384,
  },
  cvPdf: null as string | null,
  profiles: [
    { label: 'ORCID', url: 'https://orcid.org/0000-0003-3545-5788' },
    { label: 'Google Scholar', url: 'https://scholar.google.com/citations?user=k_xA1DcAAAAJ&hl=en' },
    { label: 'ResearchGate', url: 'https://www.researchgate.net/profile/Jeremy-Torrent' },
    { label: 'Web of Science', url: 'https://www.webofscience.com/wos/author/record/QSO-7333-2026' },
    { label: 'LinkedIn', url: 'https://ch.linkedin.com/in/jeremy-torrent' },
    { label: 'STOM', url: 'https://swisstalentmonitor.ch/people/jeremy-torrent/' },
  ],
};

export const evidence = {
  sage: 'https://journals.sagepub.com/editorial-board/SAN',
  thesis: 'https://libra.unine.ch/handle/20.500.14713/28876',
};

export const stom = {
  name: 'Swiss Talent Opportunity Monitor',
  url: 'https://swisstalentmonitor.ch/',
  report: 'https://swisstalentmonitor.ch/volumes/founding-baseline-2025-26/',
  description: 'The monitor uses public records to examine who gets selected for Swiss youth representative squads and who plays at senior level.',
};

export const profilePaths = { en: '/about/', fr: '/fr/' } as const;

export const navigation = [
  { label: 'Home', labelFr: 'Accueil', path: '/' },
  { label: 'Research', labelFr: 'Recherche', path: '/research/' },
  { label: 'Publications', labelFr: 'Publications', path: '/publications/' },
  { label: 'About', labelFr: 'À propos', path: profilePaths.en },
  { label: 'Contact', labelFr: 'Contact', path: '/contact/' },
];
