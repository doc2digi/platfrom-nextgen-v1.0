export const CODING_PREFERENCES_VERSION = 3 as const;
export const codingLevels = ['Beginner', 'Intermediate', 'Advanced'] as const;
export const codingAudiences = ['Student', 'Teacher', 'Developer'] as const;
export const codingLanguages = ['en', 'bn'] as const;
export const codingJourneyModes = ['guided', 'explore'] as const;
export interface CodingPreferences {
  version: typeof CODING_PREFERENCES_VERSION;
  audience: typeof codingAudiences[number];
  level: typeof codingLevels[number];
  language: typeof codingLanguages[number];
  mode: typeof codingJourneyModes[number];
}
export function readCodingPreferences(value: unknown): CodingPreferences | undefined {
  if (!value || typeof value !== 'object') return;
  const {version,audience,level,language,mode}=value as CodingPreferences;
  if (version!==CODING_PREFERENCES_VERSION || 'board' in value || 'classLevel' in value || !codingAudiences.includes(audience) || !codingLevels.includes(level) || !codingLanguages.includes(language) || !codingJourneyModes.includes(mode)) return;
  return {version,audience,level,language,mode};
}
export const defaultCodingPreferences:CodingPreferences={version:CODING_PREFERENCES_VERSION,audience:'Student',level:'Beginner',language:'en',mode:'guided'};
