'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useReadingPreferences, LineHeight, FontFamily } from '../contexts/ReadingPreferencesContext';
import { useTheme } from '../contexts/ThemeContext';
import { useReaderSepia } from '../hooks/useReaderSepia';
import { READER_FONT_STACK, ReaderFace, readerFaceFor } from '../lib/readerFonts';

interface ReadingSheetProps {
	isOpen: boolean;
	onClose: () => void;
}

/**
 * Interlinea: gli stessi tre passi di iOS (Typography.LineHeight:
 * Tight 1.3 · Comfortable 1.72 · Loose 2.0) mappati sull'enum salvato.
 */
export const LINE_HEIGHTS: { value: LineHeight; label: string; css: number }[] = [
	{ value: 'compact', label: 'Tight', css: 1.3 },
	{ value: 'relaxed', label: 'Comfortable', css: 1.72 },
	{ value: 'loose', label: 'Loose', css: 2.0 },
];

export function lineHeightFor(value: LineHeight): number {
	if (value === 'normal') return 1.5;
	return (LINE_HEIGHTS.find((l) => l.value === value) ?? LINE_HEIGHTS[1]).css;
}

const FACES: { face: ReaderFace; value: FontFamily; label: string }[] = [
	{ face: 'serif', value: 'serif', label: 'Lora' },
	{ face: 'sans', value: 'sans', label: 'Figtree' },
	{ face: 'mono', value: 'mono', label: 'Mono' },
];

type Surface = 'light' | 'sepia' | 'dark';

const SURFACES: { value: Surface; label: string; page: string; ink: string }[] = [
	{ value: 'light', label: 'Light', page: '#FFFFFF', ink: '#16191A' },
	{ value: 'sepia', label: 'Sepia', page: '#F4ECDD', ink: '#3B3226' },
	{ value: 'dark', label: 'Dark', page: '#0F1213', ink: '#EEF1F1' },
];

const MIN_SIZE = 12;
const MAX_SIZE = 32;

/**
 * Pannello "Aa" del reader, allineato a iOS (fase 4 Editorial Teal):
 * carte "Ag" per i caratteri, slider con A piccola / A grande, interlinea a
 * segmenti, temi Light / Sepia / Dark e pulsante Done.
 */
export default function ReadingSheet({ isOpen, onClose }: ReadingSheetProps) {
	const { preferences, updatePreferences } = useReadingPreferences();
	const { resolvedTheme, setTheme } = useTheme();
	const [sepia, setSepia] = useReaderSepia();

	useEffect(() => {
		if (!isOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') onClose();
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [isOpen, onClose]);

	if (!isOpen) return null;

	const activeFace = readerFaceFor(preferences.fontFamily);
	const activeSurface: Surface = resolvedTheme === 'dark' ? 'dark' : sepia ? 'sepia' : 'light';
	const activeLineHeight = lineHeightFor(preferences.lineHeight);
	const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, preferences.fontSize));
	const fill = ((size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE)) * 100;

	const setSurface = (surface: Surface) => {
		if (surface === 'sepia') {
			setSepia(true);
			updatePreferences({ colorTheme: 'light' });
			setTheme('light');
			return;
		}
		setSepia(false);
		updatePreferences({ colorTheme: surface });
		setTheme(surface);
	};

	return (
		<div className="fixed inset-0 z-50" onClick={onClose} style={{ background: 'var(--app-scrim)' }}>
			<div
				role="dialog"
				aria-label="Reading preferences"
				className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-[22px] border border-app-line bg-app-card px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2.5 [box-shadow:var(--shadow-modal)] sm:inset-x-auto sm:bottom-auto sm:right-10 sm:top-[70px] sm:w-[360px] sm:rounded-[22px] sm:pt-5"
				onClick={(e) => e.stopPropagation()}
			>
				{/* Grabber (mobile) */}
				<div className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-app-line sm:hidden" aria-hidden />

				<div className="flex items-center justify-between">
					<h2 className="text-[17px] font-semibold text-ink">Reading preferences</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close"
						className="flex h-8 w-8 items-center justify-center rounded-full bg-app-surface text-app-muted transition-colors hover:text-ink"
					>
						<X size={16} strokeWidth={2.5} />
					</button>
				</div>

				{/* Typeface */}
				<SectionLabel>Typeface</SectionLabel>
				<div className="grid grid-cols-3 gap-2.5">
					{FACES.map((f) => {
						const active = activeFace === f.face;
						return (
							<button
								key={f.face}
								type="button"
								onClick={() => updatePreferences({ fontFamily: f.value })}
								aria-pressed={active}
								className={`flex flex-col items-center gap-1 rounded-[14px] border px-2 py-3 transition-colors ${
									active
										? 'border-accent bg-accent-200 text-accent-800'
										: 'border-app-line text-ink hover:bg-app-hover'
								}`}
							>
								<span className="text-[22px] leading-none" style={{ fontFamily: READER_FONT_STACK[f.face] }}>
									Ag
								</span>
								<span className="text-[12px] font-medium">{f.label}</span>
							</button>
						);
					})}
				</div>

				{/* Size */}
				<div className="mt-5 flex items-center justify-between">
					<SectionLabel inline>Size</SectionLabel>
					<span className="text-[13px] font-semibold text-accent-700">{size} pt</span>
				</div>
				<div className="mt-2 flex items-center gap-3">
					<span className="text-[13px] font-semibold text-app-muted" aria-hidden>
						A
					</span>
					<input
						type="range"
						min={MIN_SIZE}
						max={MAX_SIZE}
						step={0.5}
						value={size}
						aria-label="Text size"
						onChange={(e) => updatePreferences({ fontSize: parseFloat(e.target.value) })}
						className="reading-range flex-1"
						style={{
							background: `linear-gradient(to right, var(--app-accent) 0%, var(--app-accent) ${fill}%, var(--app-line) ${fill}%, var(--app-line) 100%)`,
						}}
					/>
					<span className="text-[20px] font-semibold text-app-muted" aria-hidden>
						A
					</span>
				</div>

				{/* Line height */}
				<SectionLabel>Spacing</SectionLabel>
				<div className="flex gap-1 rounded-full bg-app-surface p-1">
					{LINE_HEIGHTS.map((opt) => {
						const active = preferences.lineHeight === opt.value;
						return (
							<button
								key={opt.value}
								type="button"
								onClick={() => updatePreferences({ lineHeight: opt.value })}
								aria-pressed={active}
								className={`flex-1 rounded-full py-1.5 text-[13px] font-semibold transition-colors ${
									active ? 'bg-app-card text-ink [box-shadow:var(--shadow-shell)]' : 'text-app-muted hover:text-ink'
								}`}
							>
								{opt.label}
							</button>
						);
					})}
				</div>

				{/* Theme */}
				<SectionLabel>Theme</SectionLabel>
				<div className="grid grid-cols-3 gap-2.5">
					{SURFACES.map((s) => {
						const active = activeSurface === s.value;
						return (
							<button
								key={s.value}
								type="button"
								onClick={() => setSurface(s.value)}
								aria-pressed={active}
								className={`flex h-[58px] flex-col items-start justify-end rounded-[14px] border px-3 pb-2 text-[12.5px] font-semibold transition-shadow ${
									active ? 'border-transparent ring-2 ring-accent ring-inset' : 'border-app-line'
								}`}
								style={{ background: s.page, color: s.ink }}
							>
								{s.label}
							</button>
						);
					})}
				</div>

				{/* Preview */}
				<SectionLabel>Preview</SectionLabel>
				<div
					className="rounded-[14px] bg-app-surface p-4 text-ink"
					style={{
						fontSize: `${size}px`,
						lineHeight: activeLineHeight,
						fontFamily: READER_FONT_STACK[activeFace],
					}}
				>
					The quick brown fox jumps over the lazy dog.
				</div>

				<button
					type="button"
					onClick={onClose}
					className="mt-5 w-full rounded-full bg-accent py-3 text-[15px] font-semibold text-app-page transition-colors hover:bg-accent-600"
				>
					Done
				</button>
			</div>

			<style jsx>{`
				.reading-range {
					-webkit-appearance: none;
					appearance: none;
					height: 4px;
					border-radius: 999px;
					cursor: pointer;
				}
				.reading-range::-webkit-slider-thumb {
					-webkit-appearance: none;
					appearance: none;
					width: 22px;
					height: 22px;
					border-radius: 50%;
					background: var(--app-card);
					border: 1px solid var(--app-line);
					box-shadow: 0 2px 6px rgba(22, 25, 26, 0.18);
					cursor: pointer;
				}
				.reading-range::-moz-range-thumb {
					width: 22px;
					height: 22px;
					border-radius: 50%;
					background: var(--app-card);
					border: 1px solid var(--app-line);
					box-shadow: 0 2px 6px rgba(22, 25, 26, 0.18);
					cursor: pointer;
				}
			`}</style>
		</div>
	);
}

function SectionLabel({ children, inline }: { children: React.ReactNode; inline?: boolean }) {
	return (
		<div className={`text-[12px] font-bold uppercase tracking-[0.08em] text-app-muted ${inline ? '' : 'mb-2 mt-5'}`}>
			{children}
		</div>
	);
}
