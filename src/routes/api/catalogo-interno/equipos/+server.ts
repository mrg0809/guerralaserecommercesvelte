import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { authenticateInternalCatalogRequest } from '$lib/server/internalCatalogAuth';
import { classifyCategory, type CategoryNode } from '$lib/internal-catalog/categoryPriority';
import { getPrimaryProductImageUrl } from '$lib/utils/productMedia';
import { getDisplayPrice, getDisplayStock } from '$lib/utils';
import type { InternalEquipmentSummary } from '$lib/internal-catalog/types';

export const GET: RequestHandler = async ({ request }) => {
	const auth = await authenticateInternalCatalogRequest(request);
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const { supabaseAdmin } = auth;

	const [
		{ data: categories, error: catError },
		{ data: products, error: prodError },
		{ data: templates },
		{ data: resources }
	] = await Promise.all([
		supabaseAdmin
			.from('categories')
			.select('id, name, slug, parent_id, is_active')
			.eq('is_active', true),
		supabaseAdmin
			.from('products')
			.select(`
				id,
				name,
				slug,
				sku,
				short_description,
				base_price,
				stock_quantity,
				is_active,
				category_id,
				technical_sheet_url,
				manual_pdf_url,
				product_media (url, is_primary, display_order),
				product_variants (id, name, sku, price, stock_quantity, is_active),
				product_specifications (specification_key, specification_value),
				product_tags (tags (name))
			`)
			.eq('is_active', true)
			.order('name'),
		supabaseAdmin
			.from('plantillas_mensajes')
			.select('id, equipo_id')
			.eq('activo', true),
		supabaseAdmin
			.from('product_resources')
			.select('id, product_id, resource_type')
			.eq('is_active', true)
	]);

	if (catError || prodError) {
		console.error('Error cargando catálogo interno:', catError || prodError);
		return json(
			{ success: false, error: 'Error al cargar el catálogo de equipos' },
			{ status: 500 }
		);
	}

	const categoryMap = new Map<string, CategoryNode>();
	for (const cat of categories || []) {
		categoryMap.set(cat.id, {
			id: cat.id,
			name: cat.name,
			slug: cat.slug,
			parent_id: cat.parent_id
		});
	}

	// Contadores rápidos por equipo
	let globalTemplateCount = 0;
	const templateCountByProduct = new Map<string, number>();
	for (const tpl of templates || []) {
		if (!tpl.equipo_id) {
			globalTemplateCount += 1;
		} else {
			templateCountByProduct.set(
				tpl.equipo_id,
				(templateCountByProduct.get(tpl.equipo_id) || 0) + 1
			);
		}
	}

	const videoCountByProduct = new Map<string, number>();
	const docCountByProduct = new Map<string, number>();
	for (const res of resources || []) {
		if (res.resource_type === 'video_youtube') {
			videoCountByProduct.set(
				res.product_id,
				(videoCountByProduct.get(res.product_id) || 0) + 1
			);
		} else if (res.resource_type.startsWith('pdf_')) {
			docCountByProduct.set(res.product_id, (docCountByProduct.get(res.product_id) || 0) + 1);
		}
	}

	const items: InternalEquipmentSummary[] = (products || []).map((p: any) => {
		const cat = p.category_id ? categoryMap.get(p.category_id) : null;
		const classification = classifyCategory(p.category_id, categoryMap, p.name);
		const activeVariants = (p.product_variants || [])
			.filter((v: any) => v.is_active !== false)
			.sort((a: any, b: any) => Number(a.price || 0) - Number(b.price || 0));
		const displayPrice = getDisplayPrice({
			base_price: Number(p.base_price || 0),
			product_variants: activeVariants
		});
		const displayStock = getDisplayStock({
			stock_quantity: p.stock_quantity,
			product_variants: activeVariants
		});

		const legacyDocCount =
			(p.technical_sheet_url ? 1 : 0) + (p.manual_pdf_url ? 1 : 0);

		const specsPreview = (p.product_specifications || [])
			.slice(0, 6)
			.map((s: any) => ({
				key: String(s.specification_key || ''),
				value: String(s.specification_value || '')
			}));

		const tags = (p.product_tags || [])
			.map((pt: any) => pt?.tags?.name)
			.filter((t: unknown): t is string => typeof t === 'string' && t.length > 0);

		return {
			id: p.id,
			name: p.name,
			slug: p.slug,
			sku: p.sku ?? null,
			short_description: p.short_description ?? null,
			base_price: Number(p.base_price || 0),
			min_price: Number(displayPrice.price || 0),
			has_variants: activeVariants.length > 0,
			variant_count: activeVariants.length,
			variant_names: activeVariants.map((v: any) => String(v.name || '')).filter(Boolean),
			variant_options: activeVariants.map((v: any) => ({
				id: String(v.id),
				name: String(v.name || ''),
				price: Number(v.price || 0),
				sku: v.sku ?? null
			})),
			stock_quantity: displayStock,
			is_active: p.is_active !== false,
			category_id: p.category_id ?? null,
			category_name: cat?.name ?? null,
			category_slug: cat?.slug ?? null,
			root_category_name: classification.rootCategory?.name ?? null,
			root_category_slug: classification.rootCategory?.slug ?? null,
			subcategory_label: classification.subcategoryLabel,
			priority_group: classification.priorityGroup,
			priority_rank: classification.priorityRank,
			primary_image_url: getPrimaryProductImageUrl(p.product_media),
			technical_sheet_url: p.technical_sheet_url ?? null,
			manual_pdf_url: p.manual_pdf_url ?? null,
			specs_preview: specsPreview,
			tags,
			template_count: (templateCountByProduct.get(p.id) || 0) + globalTemplateCount,
			video_count: videoCountByProduct.get(p.id) || 0,
			doc_count: (docCountByProduct.get(p.id) || 0) + legacyDocCount
		};
	});

	// Ordenar: Máquinas primero, luego Chillers, Compresores, Extractores, Tubos, Otros; y alfabético dentro de cada grupo
	items.sort((a, b) => {
		if (a.priority_rank !== b.priority_rank) return a.priority_rank - b.priority_rank;
		return a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' });
	});

	return json(
		{
			success: true,
			canManage: auth.canManage,
			syncedAt: new Date().toISOString(),
			items
		},
		{
			headers: {
				'Cache-Control': 'private, max-age=60'
			}
		}
	);
};
