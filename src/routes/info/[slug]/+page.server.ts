import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { supabaseServer } from '$lib/supabaseServer';
import { getImageKitUrl, getImageKitUrlWithTransform } from '$lib/storage';
import { extractYouTubeId } from '$lib/internal-catalog/youtube';

interface PublicDoc {
	id: string;
	title: string;
	description: string | null;
	url: string;
	type: 'pdf_ficha' | 'pdf_manual' | 'pdf_instalacion' | 'pdf_otro';
}

interface PublicVideo {
	id: string;
	title: string;
	description: string | null;
	youtubeId: string;
	url: string | null;
}

function cleanPlainText(input: string | null | undefined, maxLen = 160): string {
	if (!input) return '';
	const stripped = input
		.replace(/[#*_`>~]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (stripped.length <= maxLen) return stripped;
	return `${stripped.slice(0, maxLen - 1).trimEnd()}…`;
}

export const load: PageServerLoad = async ({ params, url }) => {
	const slug = params.slug?.trim();
	if (!slug) {
		throw error(404, 'Equipo no encontrado');
	}

	const { data: product, error: prodError } = await supabaseServer
		.from('products')
		.select(`
			id,
			name,
			slug,
			sku,
			short_description,
			description,
			meta_title,
			meta_description,
			is_active,
			technical_sheet_url,
			manual_pdf_url,
			categories (name, slug),
			product_media (id, url, thumbnail_url, alt_text, is_primary, display_order, media_type),
			product_specifications (id, specification_key, specification_value)
		`)
		.eq('slug', slug)
		.maybeSingle();

	if (prodError || !product || product.is_active === false) {
		throw error(404, 'Información de equipo no disponible');
	}

	const { data: resources } = await (supabaseServer as any)
		.from('product_resources')
		.select('id, resource_type, title, description, url, youtube_id, display_order')
		.eq('product_id', product.id)
		.eq('is_active', true)
		.eq('is_public', true)
		.order('display_order', { ascending: true })
		.order('created_at', { ascending: true });

	const images = [...(product.product_media || [])]
		.filter((m: any) => !m.media_type || m.media_type === 'image')
		.sort((a: any, b: any) => {
			if (a.is_primary && !b.is_primary) return -1;
			if (!a.is_primary && b.is_primary) return 1;
			return (a.display_order ?? 0) - (b.display_order ?? 0);
		})
		.map((m: any) => ({
			id: m.id,
			url: getImageKitUrlWithTransform(m.url, 'tr=w-1400,q-85,f-auto'),
			fullUrl: getImageKitUrl(m.url),
			thumbUrl: getImageKitUrlWithTransform(m.url, 'tr=w-320,h-320,cm-pad_resize,bg-FFFFFF,q-75,f-auto'),
			alt: m.alt_text || product.name
		}));

	const docs: PublicDoc[] = [];
	const seenDocUrls = new Set<string>();
	const videos: PublicVideo[] = [];

	for (const r of resources || []) {
		if (r.resource_type === 'video_youtube') {
			const ytId = r.youtube_id || extractYouTubeId(r.url);
			if (ytId) {
				videos.push({
					id: r.id,
					title: r.title,
					description: r.description ?? null,
					youtubeId: ytId,
					url: r.url ?? null
				});
			}
		} else if (String(r.resource_type).startsWith('pdf_') && r.url) {
			const cleanUrl = String(r.url).trim();
			if (!seenDocUrls.has(cleanUrl)) {
				seenDocUrls.add(cleanUrl);
				docs.push({
					id: r.id,
					title: r.title,
					description: r.description ?? null,
					url: cleanUrl,
					type: r.resource_type
				});
			}
		}
	}

	// Compatibilidad con URLs existentes en products
	if (product.technical_sheet_url?.trim() && !seenDocUrls.has(product.technical_sheet_url.trim())) {
		seenDocUrls.add(product.technical_sheet_url.trim());
		docs.unshift({
			id: 'legacy-ficha',
			title: 'Ficha Técnica (PDF)',
			description: 'Especificaciones completas del equipo',
			url: product.technical_sheet_url.trim(),
			type: 'pdf_ficha'
		});
	}

	if (product.manual_pdf_url?.trim() && !seenDocUrls.has(product.manual_pdf_url.trim())) {
		seenDocUrls.add(product.manual_pdf_url.trim());
		docs.push({
			id: 'legacy-manual',
			title: 'Manual de Usuario (PDF)',
			description: 'Guía de operación y mantenimiento',
			url: product.manual_pdf_url.trim(),
			type: 'pdf_manual'
		});
	}

	const specifications = [...(product.product_specifications || [])]
		.filter((s: any) => s.specification_key?.toLowerCase() !== 'tipo_producto')
		.sort((a: any, b: any) =>
			String(a.specification_key || '').localeCompare(String(b.specification_key || ''), 'es')
		);

	const primaryRaw = images[0]?.fullUrl || '';
	const ogImage = primaryRaw
		? getImageKitUrlWithTransform(
				primaryRaw,
				'tr=w-1200,h-630,cm-pad_resize,bg-FFFFFF,q-85,f-jpg'
			)
		: `${url.origin}/logorectangular.png`;

	const ogTitle = product.meta_title || `${product.name} | Guerra Láser`;
	const ogDescription =
		cleanPlainText(product.meta_description) ||
		cleanPlainText(product.short_description) ||
		cleanPlainText(product.description) ||
		`Ficha técnica, fotos y videos demostrativos de ${product.name} - Guerra Láser.`;

	const canonicalUrl = `${url.origin}/info/${product.slug}`;
	const category = Array.isArray(product.categories)
		? product.categories[0]
		: product.categories;

	return {
		equipment: {
			id: product.id,
			name: product.name,
			slug: product.slug,
			sku: product.sku,
			categoryName: category?.name ?? null,
			shortDescription: product.short_description,
			description: product.description,
			images,
			docs,
			videos,
			specifications
		},
		seo: {
			title: ogTitle,
			description: ogDescription,
			image: ogImage,
			url: canonicalUrl
		}
	};
};
