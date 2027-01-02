/**
 * Splits a list of sources off the end of an HTML text from Directus, so it can be shown folded:
 *
 *   <p>Text [1].</p> <p><strong>Quellen</strong></p> <p>[1] …</p> <p>[2] …</p>
 *
 * Only this exact form is split (bold paragraph "Quelle"/"Quellen", then nothing but numbered
 * paragraphs in order); any other text is returned unchanged. References like [1] in the text
 * become superscript numbers.
 */
export function splitSources(html: string | null | undefined): { text: string; sources: string[] } {
	const unchanged = { text: html ?? '', sources: [] };
	const parts = (html ?? '').split(/<p>\s*<strong>\s*Quellen?:?\s*<\/strong>\s*<\/p>/);
	if (parts.length !== 2) return unchanged;

	const [text, list] = parts;
	const items = [...list.matchAll(/<p>\s*\[(\d+)\]\s*([\s\S]*?)<\/p>/g)];
	const rest = list.replace(/<p>\s*\[\d+\][\s\S]*?<\/p>/g, '').trim();
	if (!items.length || rest || items.some((m, i) => Number(m[1]) !== i + 1)) return unchanged;

	return {
		text: text.replace(/\s*\[(\d+)\]/g, '<sup><span class="sr-only"> Quelle </span>$1</sup>').trim(),
		sources: items.map((m) => m[2].trim())
	};
}
