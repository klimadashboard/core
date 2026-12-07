/**
 * Translation helper - returns the key if translation is missing
 * This makes missing translations immediately visible for debugging
 *
 * @param translations - The translations object from $page.data.translations
 * @param key - The translation key to look up
 * @returns The translated string, or the key itself if not found
 */
export function t(translations: Record<string, string> | undefined, key: string): string {
	return translations?.[key] ?? key;
}

/**
 * Translation with placeholders: `{name}` in the text is replaced by `vars.name`.
 * Falls back to `fallback` (or the key) when the translation is missing.
 */
export function tf(
	translations: Record<string, string> | undefined,
	key: string,
	vars: Record<string, string | number> = {},
	fallback?: string
): string {
	const text = translations?.[key] ?? fallback ?? key;
	return text.replace(/\{(\w+)\}/g, (match, name) =>
		name in vars ? String(vars[name]) : match
	);
}
