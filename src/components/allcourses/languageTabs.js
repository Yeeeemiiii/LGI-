// Languages that have a tab on the /courses page. The tab id is also the ?lang= value in the address.
export const COURSE_LANGUAGES = [
  { id: 'German', label: '🇩🇪 German' },
  { id: 'French', label: '🇫🇷 French' },
  { id: 'Spanish', label: '🇪🇸 Spanish' },
  { id: 'English', label: '🇬🇧 English' },
  { id: 'Chinese', label: '🇨🇳 Chinese' },
  { id: 'Yoruba', label: '🇳🇬 Yoruba' },
  { id: 'Swahili', label: '🇰🇪 Swahili' },
  { id: 'Ewe', label: '🇬🇭 Ewe' },
]

export const hasLanguageTab = (name) => COURSE_LANGUAGES.some((l) => l.id === name)
export const courseLink = (name) => `/courses?lang=${encodeURIComponent(name)}#course-list`
