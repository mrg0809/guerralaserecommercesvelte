import type { InternalEquipmentDetail, InternalEquipmentSummary } from './types';

const CATALOG_INDEX_KEY = 'gl_internal_catalog_index_v2';
const EQUIPMENT_DETAIL_PREFIX = 'gl_internal_equipment_v2_';
const RECENT_SLUGS_KEY = 'gl_internal_recent_slugs_v1';

interface CachedIndex {
	updatedAt: number;
	items: InternalEquipmentSummary[];
}

interface CachedDetail {
	updatedAt: number;
	item: InternalEquipmentDetail;
}

export function loadCachedCatalogIndex(): CachedIndex | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(CATALOG_INDEX_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as CachedIndex;
		if (!Array.isArray(parsed.items)) return null;
		return parsed;
	} catch {
		return null;
	}
}

export function saveCachedCatalogIndex(items: InternalEquipmentSummary[]): number {
	const updatedAt = Date.now();
	if (typeof localStorage === 'undefined') return updatedAt;
	try {
		localStorage.setItem(CATALOG_INDEX_KEY, JSON.stringify({ updatedAt, items }));
	} catch {
		// Ignorar QuotaExceededError
	}
	return updatedAt;
}

export function loadCachedEquipmentDetail(slug: string): CachedDetail | null {
	if (typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(`${EQUIPMENT_DETAIL_PREFIX}${slug}`);
		if (!raw) return null;
		return JSON.parse(raw) as CachedDetail;
	} catch {
		return null;
	}
}

export function saveCachedEquipmentDetail(slug: string, item: InternalEquipmentDetail): number {
	const updatedAt = Date.now();
	if (typeof localStorage === 'undefined') return updatedAt;
	try {
		localStorage.setItem(`${EQUIPMENT_DETAIL_PREFIX}${slug}`, JSON.stringify({ updatedAt, item }));
	} catch {
		// Limpiar detalles antiguos si se llena localStorage
		try {
			for (let i = localStorage.length - 1; i >= 0; i--) {
				const k = localStorage.key(i);
				if (k && k.startsWith(EQUIPMENT_DETAIL_PREFIX)) {
					localStorage.removeItem(k);
				}
			}
			localStorage.setItem(`${EQUIPMENT_DETAIL_PREFIX}${slug}`, JSON.stringify({ updatedAt, item }));
		} catch {
			// Ignorar
		}
	}
	return updatedAt;
}

export function recordRecentEquipmentSlug(slug: string): void {
	if (typeof localStorage === 'undefined') return;
	try {
		const current = getRecentEquipmentSlugs().filter((s) => s !== slug);
		current.unshift(slug);
		localStorage.setItem(RECENT_SLUGS_KEY, JSON.stringify(current.slice(0, 6)));
	} catch {
		// Ignorar
	}
}

export function getRecentEquipmentSlugs(): string[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(RECENT_SLUGS_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export function clearInternalCatalogOfflineCache(): void {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.removeItem(CATALOG_INDEX_KEY);
		localStorage.removeItem(RECENT_SLUGS_KEY);
		for (let i = localStorage.length - 1; i >= 0; i--) {
			const k = localStorage.key(i);
			if (k && k.startsWith(EQUIPMENT_DETAIL_PREFIX)) {
				localStorage.removeItem(k);
			}
		}
	} catch {
		// Ignorar
	}

	if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
		navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_INTERNAL_CACHE' });
	}
}
