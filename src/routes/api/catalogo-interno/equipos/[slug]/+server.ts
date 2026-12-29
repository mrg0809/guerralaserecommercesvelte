import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { authenticateInternalCatalogRequest } from '$lib/server/internalCatalogAuth';
import { classifyCategory, type CategoryNode } from '$lib/internal-catalog/categoryPriority';
import { getPrimaryProductImageUrl } from '$lib/utils/productMedia';
import { getImageKitUrl } from '$lib/storage';
import { getDisplayPrice, getDisplayStock } from '$lib/utils';
import type { InternalEquipmentDetail } from '$lib/internal-catalog/types';

export const GET: RequestHandler = async ({ request, params }) => {
	const auth = await authenticateInternalCatalogRequest(request);
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const { supabaseAdmin } = auth;
	const slug = params.slug?.trim();
	if (!slug) {
		return json({ success: false, error: 'Slug requerido' }, { status: 400 });
	}

	const [{ data: categories }, { data: product, error: prodError }] = await Promise.all([
		supabaseAdmin
			.from('categories')
			.select('id, name, slug, parent_id, is_active')
			.eq('is_active', true),
		supabaseAdmin
			.from('products')
			.select(`
				*,
				product_media (*),
				product_variants (*),
				product_specifications (*),
				product_bundles (*),
				product_tags (tags (name))
			`)
			.eq('slug', slug)
			.maybeSingle()
	]);

	if (prodError) {
		console.error('Error consultando equipo interno:', prodError);
		return json({ success: false, error: 'Error consultando equipo' }, { status: 500 });
	}

	if (!product) {
		return json({ success: false, error: 'Equipo no encontrado' }, { status: 404 });
	}

	const [{ data: templates }, { data: resources }, { data: supportArticles }] = await Promise.all([
		supabaseAdmin
			.from('plantillas_mensajes')
			.select('*')
			.eq('activo', true)
			.or(`equipo_id.eq.${product.id},equipo_id.is.null`)
			.order('orden', { ascending: true })
			.order('created_at', { ascending: true }),
		supabaseAdmin
			.from('product_resources')
			.select('*')
			.eq('product_id', product.id)
			.eq('is_active', true)
			.order('display_order', { ascending: true })
			.order('created_at', { ascending: true }),
		supabaseAdmin
			.from('knowledge_articles')
			.select('id, title, content, channel, tags, source_url, updated_at')
			.eq('product_id', product.id)
			.order('updated_at', { ascending: false })
			.limit(10)
	]);

	const categoryMap = new Map<string, CategoryNode>();
	for (const cat of categories || []) {
		categoryMap.set(cat.id, {
			id: cat.id,
			name: cat.name,
			slug: cat.slug,
			parent_id: cat.parent_id
		});
	}

	const cat = product.category_id ? categoryMap.get(product.category_id) : null;
	const classification = classifyCategory(product.category_id, categoryMap, product.name);

	const sortedMedia = [...(product.product_media || [])]
		.sort((a: any, b: any) => {
			if (a.is_primary && !b.is_primary) return -1;
			if (!a.is_primary && b.is_primary) return 1;
			return (a.display_order ?? 0) - (b.display_order ?? 0);
		})
		.map((m: any) => ({
			...m,
			url: getImageKitUrl(m.url),
			thumbnail_url: m.thumbnail_url ? getImageKitUrl(m.thumbnail_url) : null
		}));

	const sortedVariants = [...(product.product_variants || [])]
		.filter((v: any) => v.is_active !== false)
		.sort((a: any, b: any) => Number(a.price || 0) - Number(b.price || 0));

	const activeBundles = [...(product.product_bundles || [])]
		.filter((b: any) => b.is_active !== false)
		.sort((a: any, b: any) => (a.display_order ?? 0) - (b.display_order ?? 0));

	const sortedSpecs = [...(product.product_specifications || [])].sort((a: any, b: any) =>
		String(a.specification_key || '').localeCompare(String(b.specification_key || ''), 'es')
	);

	// Plantillas específicas del equipo primero, luego globales
	const sortedTemplates = [...(templates || [])].sort((a: any, b: any) => {
		const aSpecific = a.equipo_id ? 0 : 1;
		const bSpecific = b.equipo_id ? 0 : 1;
		if (aSpecific !== bSpecific) return aSpecific - bSpecific;
		return (a.orden ?? 0) - (b.orden ?? 0);
	});

	const displayPrice = getDisplayPrice({
		base_price: Number(product.base_price || 0),
		product_variants: sortedVariants
	});
	const displayStock = getDisplayStock({
		stock_quantity: product.stock_quantity,
		product_variants: sortedVariants
	});

	const resourceList = resources || [];
	const videoCount = resourceList.filter((r: any) => r.resource_type === 'video_youtube').length;
	const docCount =
		resourceList.filter((r: any) => String(r.resource_type).startsWith('pdf_')).length +
		(product.technical_sheet_url ? 1 : 0) +
		(product.manual_pdf_url ? 1 : 0);

	const tags = (product.product_tags || [])
		.map((pt: any) => pt?.tags?.name)
		.filter((t: unknown): t is string => typeof t === 'string' && t.length > 0);

	const item: InternalEquipmentDetail = {
		id: product.id,
		name: product.name,
		slug: product.slug,
		sku: product.sku ?? null,
		short_description: product.short_description ?? null,
		description: product.description ?? null,
		meta_title: product.meta_title ?? null,
		meta_description: product.meta_description ?? null,
		base_price: Number(product.base_price || 0),
		min_price: Number(displayPrice.price || 0),
		has_variants: sortedVariants.length > 0,
		variant_count: sortedVariants.length,
		variant_names: sortedVariants.map((v: any) => String(v.name || '')).filter(Boolean),
		stock_quantity: displayStock,
		is_active: product.is_active !== false,
		category_id: product.category_id ?? null,
		category_name: cat?.name ?? null,
		category_slug: cat?.slug ?? null,
		root_category_name: classification.rootCategory?.name ?? null,
		root_category_slug: classification.rootCategory?.slug ?? null,
		subcategory_label: classification.subcategoryLabel,
		priority_group: classification.priorityGroup,
		priority_rank: classification.priorityRank,
		primary_image_url: getPrimaryProductImageUrl(product.product_media),
		technical_sheet_url: product.technical_sheet_url ?? null,
		manual_pdf_url: product.manual_pdf_url ?? null,
		specs_preview: sortedSpecs.slice(0, 6).map((s: any) => ({
			key: String(s.specification_key || ''),
			value: String(s.specification_value || '')
		})),
		tags,
		template_count: sortedTemplates.length,
		video_count: videoCount,
		doc_count: docCount,
		media: sortedMedia,
		variants: sortedVariants,
		bundles: activeBundles,
		specifications: sortedSpecs,
		templates: sortedTemplates,
		resources: resourceList,
		support_articles: supportArticles || []
	};

	return json(
		{
			success: true,
			canManage: auth.canManage,
			syncedAt: new Date().toISOString(),
			item
		},
		{
			headers: {
				'Cache-Control': 'private, max-age=60'
			}
		}
	);
};
