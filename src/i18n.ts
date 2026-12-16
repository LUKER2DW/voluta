export type Language = 'pt-BR' | 'en-US'

let current: Language = 'pt-BR'
export const locale = () => current
export const isEnglish = () => current === 'en-US'
export const t = (pt: string, en: string) => isEnglish() ? en : pt
export function setLanguage(language: Language) {
  current = language
}

export function languageDefaults(language: Language) {
  return { language, letters: language === 'en-US' }
}

// Before language selection existed, all saved profiles used the Portuguese UI.
export function initialLanguage(saved: { language?: Language; letters?: boolean }, browser: string) {
  const language = saved.language === 'en-US' || saved.language === 'pt-BR'
    ? saved.language
    : saved.letters !== undefined || !/^en(-|$)/i.test(browser) ? 'pt-BR' : 'en-US'
  return { language, letters: saved.letters ?? languageDefaults(language).letters }
}
