/**
 * The app's only locale. The UI text is English, so dates and times are always formatted in English ("21 Nov, 20:30")
 * instead of following the browser's language. `App` passes it to HeroUI's date components through `I18nProvider`;
 * `lib/timeSettings.ts` formats dates and times with it. Pass it to every other `Intl` formatter too.
 */
export const LOCALE = 'en-GB'
