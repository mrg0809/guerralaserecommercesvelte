import type { PriorityGroup } from './types';

export interface CategoryNode {
	id: string;
	name: string;
	slug: string;
	parent_id: string | null;
}

export interface CategoryClassification {
	rootCategory: CategoryNode | null;
	subcategoryLabel: string | null;
	priorityGroup: PriorityGroup;
	priorityRank: number;
}

export const PRIORITY_GROUP_META: Record<
	PriorityGroup,
	{ label: string; shortLabel: string; rank: number; isPrincipal: boolean }
> = {
	maquinas: { label: 'Máquinas', shortLabel: 'Máquinas', rank: 1, isPrincipal: true },
	chillers: { label: 'Chillers', shortLabel: 'Chillers', rank: 2, isPrincipal: true },
	compresores: { label: 'Compresores', shortLabel: 'Compresores', rank: 3, isPrincipal: true },
	extractores: { label: 'Extractores', shortLabel: 'Extractores', rank: 4, isPrincipal: true },
	tubos: { label: 'Tubos Láser', shortLabel: 'Tubos', rank: 5, isPrincipal: true },
	otros: { label: 'Refacciones y otros', shortLabel: 'Otros', rank: 6, isPrincipal: false }
};

export function isPrincipalGroup(group: PriorityGroup): boolean {
	return PRIORITY_GROUP_META[group].isPrincipal;
}

/**
 * Clasifica una categoría dentro de la jerarquía real de Guerra Láser:
 * 1) Máquinas (maquinaria)
 * 2) Chillers
 * 3) Compresores
 * 4) Extractores (y bombas de agua bajo sistemas auxiliares)
 * 5) Tubos Láser
 * 6) Otros (refacciones, materiales, joyería)
 */
export function classifyCategory(
	categoryId: string | null,
	categoryMap: Map<string, CategoryNode>,
	productName?: string | null
): CategoryClassification {
	if (!categoryId) {
		return {
			rootCategory: null,
			subcategoryLabel: null,
			priorityGroup: 'otros',
			priorityRank: PRIORITY_GROUP_META.otros.rank
		};
	}

	const chain: CategoryNode[] = [];
	const visited = new Set<string>();
	let current = categoryMap.get(categoryId) ?? null;

	while (current && !visited.has(current.id)) {
		chain.push(current);
		visited.add(current.id);
		current = current.parent_id ? (categoryMap.get(current.parent_id) ?? null) : null;
	}

	if (chain.length === 0) {
		return {
			rootCategory: null,
			subcategoryLabel: null,
			priorityGroup: 'otros',
			priorityRank: PRIORITY_GROUP_META.otros.rank
		};
	}

	const rootCategory = chain[chain.length - 1];
	// Subcategoría de nivel 2 (útil para filtrar CO2 / Fibra / CNC / Plasma dentro de Máquinas)
	const level2 = chain.length >= 2 ? chain[chain.length - 2] : chain[0];
	const rootSlug = rootCategory.slug.toLowerCase();
	// Nodos específicos excluyendo la categoría raíz compartida (p. ej. chillers-compresores-extractores)
	const specificNodes = chain.length > 1 ? chain.slice(0, -1) : [];
	const specificSlugs = specificNodes.map((c) => c.slug.toLowerCase()).join(' ');
	const specificNames = specificNodes.map((c) => c.name.toLowerCase()).join(' ');
	const prodLower = (productName || '').toLowerCase();

	let priorityGroup: PriorityGroup = 'otros';

	if (rootSlug === 'maquinaria' || specificSlugs.includes('maquin')) {
		priorityGroup = 'maquinas';
	} else if (rootSlug === 'tubos-laser' || specificSlugs.includes('tubos')) {
		priorityGroup = 'tubos';
	} else if (rootSlug === 'chillers-compresores-extractores') {
		if (specificSlugs.includes('compresor') || specificNames.includes('compresor')) {
			priorityGroup = 'compresores';
		} else if (specificSlugs.includes('extractor') || specificNames.includes('extractor')) {
			priorityGroup = 'extractores';
		} else if (specificSlugs.includes('chiller') || specificNames.includes('chiller')) {
			priorityGroup = 'chillers';
		} else if (specificSlugs.includes('bomba-de-agua') || specificNames.includes('bomba de agua')) {
			priorityGroup = 'otros';
		} else if (prodLower.includes('compresor') || prodLower.includes('comprensor')) {
			priorityGroup = 'compresores';
		} else if (prodLower.includes('extractor')) {
			priorityGroup = 'extractores';
		} else {
			priorityGroup = 'chillers';
		}
	}

	return {
		rootCategory,
		subcategoryLabel: level2?.name ?? null,
		priorityGroup,
		priorityRank: PRIORITY_GROUP_META[priorityGroup].rank
	};
}
