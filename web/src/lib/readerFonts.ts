/**
 * Caratteri del corpo articolo, allineati a iOS
 * (Typography.FontFamily in ios/.../Core/Theme/Theme.swift).
 *
 * `user_preferences.font_family` è condiviso tra web e iOS: il web salva
 * 'serif' | 'sans' | 'mono', iOS salva il nome della famiglia ('lora',
 * 'figtree', 'literata', …). Qui entrambi i formati vengono ricondotti alle
 * tre famiglie offerte dal web: Lora (serif), Figtree (sans) e Mono.
 */

export type ReaderFace = 'serif' | 'sans' | 'mono';

const SERIF_VALUES = new Set(['serif', 'lora', 'literata', 'merriweather', 'crimsonText']);
const MONO_VALUES = new Set(['mono']);

export function readerFaceFor(fontFamily: string | null | undefined): ReaderFace {
	if (!fontFamily) return 'serif';
	if (MONO_VALUES.has(fontFamily)) return 'mono';
	if (SERIF_VALUES.has(fontFamily)) return 'serif';
	return 'sans';
}

export const READER_FONT_STACK: Record<ReaderFace, string> = {
	serif: 'var(--font-lora), Georgia, "Times New Roman", serif',
	sans: 'var(--font-figtree), var(--font-inter), system-ui, sans-serif',
	mono: 'var(--font-geist-mono), ui-monospace, "SF Mono", Menlo, monospace',
};

export const READER_FACE_LABEL: Record<ReaderFace, string> = {
	serif: 'Lora',
	sans: 'Figtree',
	mono: 'Mono',
};

export function readerFontStack(fontFamily: string | null | undefined): string {
	return READER_FONT_STACK[readerFaceFor(fontFamily)];
}
