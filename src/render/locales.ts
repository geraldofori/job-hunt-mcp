export type Language = 'en' | 'de';

export const HEADINGS_BY_LANG: Record<Language, Record<string, string>> = {
  en: {
    profile: 'PROFILE',
    experience: 'WORK EXPERIENCE',
    skills: 'TECHNICAL SKILLS',
    projects: 'PROJECTS',
    education: 'EDUCATION',
    certifications: 'CERTIFICATIONS',
    languages: 'LANGUAGES',
  },
  de: {
    profile: 'KURZPROFIL',
    experience: 'BERUFSERFAHRUNG',
    skills: 'TECHNISCHE KENNTNISSE',
    projects: 'PROJEKTE',
    education: 'AUSBILDUNG',
    certifications: 'ZERTIFIZIERUNGEN',
    languages: 'SPRACHEN',
  },
};

export const LABELS_BY_LANG: Record<
  Language,
  { coursework: string; stack: string; docTitle: string; present: string }
> = {
  en: {
    coursework: 'Relevant coursework',
    stack: 'Stack',
    docTitle: 'CV',
    present: 'present',
  },
  de: {
    coursework: 'Relevante Module',
    stack: 'Tech-Stack',
    docTitle: 'Lebenslauf',
    present: 'heute',
  },
};

export const SECTION_NAMES: Record<string, string[]> = {
  profile: ['PROFILE', 'SUMMARY', 'PROFESSIONAL SUMMARY', 'KURZPROFIL', 'PROFIL'],
  experience: ['WORK EXPERIENCE', 'EXPERIENCE', 'PROFESSIONAL EXPERIENCE', 'BERUFSERFAHRUNG', 'PRAXISERFAHRUNG'],
  skills: ['TECHNICAL SKILLS', 'SKILLS', 'TECHNISCHE KENNTNISSE', 'KENNTNISSE', 'FÄHIGKEITEN'],
  projects: ['PROJECTS', 'PROJEKTE'],
  education: ['EDUCATION', 'AUSBILDUNG', 'STUDIUM', 'BILDUNGSWEG'],
  certifications: ['CERTIFICATIONS', 'ZERTIFIZIERUNGEN', 'WEITERBILDUNGEN'],
  languages: ['LANGUAGES', 'SPRACHEN', 'SPRACHKENNTNISSE'],
};

export const HEADING_LOOKUP: Record<string, string> = Object.fromEntries(
  Object.entries(SECTION_NAMES).flatMap(([key, names]) => names.map((name) => [name, key])),
);
