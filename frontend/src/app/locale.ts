/**
 * The app's only locale. The UI text is English, so dates and times are always formatted in English with a
 * 24-hour clock ("21 Nov, 20:30") instead of following the browser's language. `App` passes it to HeroUI's
 * date components through `I18nProvider`; pass it to every `Intl` formatter too.
 */
export const LOCALE = 'en-GB'
