'use client';

import { useEffect, useCallback } from 'react';

interface ConfirmationModalProps {
	isOpen: boolean;
	onClose: () => void;
	onConfirm: () => void;
	title: string;
	message: string;
	confirmText?: string;
	cancelText?: string;
	isDestructive?: boolean;
}

export default function ConfirmationModal({
	isOpen,
	onClose,
	onConfirm,
	title,
	message,
	confirmText = 'Confirm',
	cancelText = 'Cancel',
	isDestructive = false
}: ConfirmationModalProps) {
	// Close on ESC key
	const handleEscKey = useCallback((e: KeyboardEvent) => {
		if (e.key === 'Escape') {
			onClose();
		}
	}, [onClose]);

	useEffect(() => {
		if (isOpen) {
			document.addEventListener('keydown', handleEscKey);
			// Prevent body scroll when modal is open
			document.body.style.overflow = 'hidden';
		}

		return () => {
			document.removeEventListener('keydown', handleEscKey);
			document.body.style.overflow = 'unset';
		};
	}, [isOpen, handleEscKey]);

	if (!isOpen) return null;

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--app-scrim)] animate-fadeIn"
			onClick={onClose}
		>
			<div
				className="relative w-full max-w-md bg-app-card rounded-[22px] [box-shadow:var(--shadow-modal)] overflow-hidden transform transition-all animate-scaleIn border border-app-line"
				onClick={(e) => e.stopPropagation()}
			>
				{/* Header */}
				<div className="p-6 pb-0">
					<h3 className="text-xl font-bold text-ink">
						{title}
					</h3>
				</div>

				{/* Content */}
				<div className="p-6">
					<p className="text-app-muted">
						{message}
					</p>
				</div>

				{/* Footer / Actions */}
				<div className="px-6 py-4 bg-app-surface flex justify-end gap-3 border-t border-app-line">
					<button
						onClick={onClose}
						className="px-4 py-2 text-sm font-medium text-ink bg-app-card border border-app-line rounded-full hover:bg-app-hover focus:outline-none focus:ring-2 focus:ring-accent transition-colors"
					>
						{cancelText}
					</button>
					<button
						onClick={() => {
							onConfirm();
							onClose();
						}}
						className={`px-4 py-2 text-sm font-medium text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-offset-2 transition-colors ${
							isDestructive
								? 'bg-red-600 hover:bg-red-700 focus:ring-red-500'
								: 'bg-accent hover:bg-accent-600 focus:ring-accent'
						}`}
					>
						{confirmText}
					</button>
				</div>
			</div>

			<style jsx>{`
				@keyframes fadeIn {
					from { opacity: 0; }
					to { opacity: 1; }
				}
				@keyframes scaleIn {
					from { 
						opacity: 0; 
						transform: scale(0.95); 
					}
					to { 
						opacity: 1; 
						transform: scale(1); 
					}
				}
				.animate-fadeIn {
					animation: fadeIn 0.2s ease-out;
				}
				.animate-scaleIn {
					animation: scaleIn 0.3s ease-out;
				}
			`}</style>
		</div>
	);
}
