// Shared by the client (language picker) and the server (validation).
export const LANGUAGES = [
  { code: "en-US", label: "English (US)" },
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "pa-IN", label: "Punjabi" },
  { code: "es-ES", label: "Spanish" },
  { code: "fr-FR", label: "French" },
  { code: "de-DE", label: "German" },
] as const;

export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code) as [string, ...string[]];

/** "hi-IN" -> "hi": the ISO 639-1 code Whisper expects. */
export const toWhisperLang = (bcp47: string) => bcp47.split("-")[0].toLowerCase();

/** Languages captions can be translated into (LibreTranslate codes, or the browser's built-in translator). */
export const TRANSLATE_TARGETS = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi" },
  { code: "pa", label: "Punjabi" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
] as const;
