'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Superficie Sepia del reader (come su iOS: disponibile solo nel reader,
 * mai a livello di app). La colonna `user_preferences.color_theme` ha un
 * CHECK che non include 'sepia', quindi la scelta resta locale al browser.
 */
const STORAGE_KEY = 'reader-sepia';
const EVENT_NAME = 'reader-sepia-change';

function readStored(): boolean {
	try {
		return window.localStorage.getItem(STORAGE_KEY) === 'on';
	} catch {
		return false;
	}
}

function subscribe(onChange: () => void): () => void {
	window.addEventListener(EVENT_NAME, onChange);
	window.addEventListener('storage', onChange);
	return () => {
		window.removeEventListener(EVENT_NAME, onChange);
		window.removeEventListener('storage', onChange);
	};
}

// Lato server (e al primo render di idratazione) il reader è sempre Light.
const getServerSnapshot = (): boolean => false;

export function useReaderSepia(): [boolean, (on: boolean) => void] {
	const sepia = useSyncExternalStore(subscribe, readStored, getServerSnapshot);

	const setSepia = useCallback((on: boolean) => {
		try {
			if (on) window.localStorage.setItem(STORAGE_KEY, 'on');
			else window.localStorage.removeItem(STORAGE_KEY);
		} catch {
			// Storage non disponibile (navigazione privata): nessuna persistenza.
		}
		window.dispatchEvent(new Event(EVENT_NAME));
	}, []);

	return [sepia, setSepia];
}
