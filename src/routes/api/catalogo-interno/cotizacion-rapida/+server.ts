import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { authenticateInternalCatalogRequest } from '$lib/server/internalCatalogAuth';
import { buildQuotationPdf } from '$lib/server/quotationPdfBuilder';
import { buildCatalogDetail, getPrimaryProductImageUrl } from '$lib/utils/productMedia';
import { getImageKitUrl } from '$lib/storage';
import {
	normalizeExtraCostMode,
	type QuotationExtraCostMode
} from '$lib/types/quotationExtraCost';

function sanitizeFilename(input: string): string {
	return input
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z0-9-]+/g, '-')
		.replace(/(^-|-$)/g, '')
		.slice(0, 60);
}

export const POST: RequestHandler = async ({ request }) => {
	const auth = await authenticateInternalCatalogRequest(request);
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const body = await request.json().catch(() => null);
	if (!body) {
		return json({ success: false, error: 'Solicitud inválida' }, { status: 400 });
	}

	const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
	const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
	const variantId = typeof body.variantId === 'string' ? body.variantId.trim() : '';

	if (!slug && !productId) {
		return json({ success: false, error: 'Se requiere el equipo a cotizar' }, { status: 400 });
	}

	let productQuery = auth.supabaseAdmin
		.from('products')
		.select(`
			id,
			name,
			slug,
			sku,
			base_price,
			short_description,
			description,
			product_media (url, is_primary, display_order),
			product_variants (id, name, sku, price, is_active, attributes)
		`);

	productQuery = productId ? productQuery.eq('id', productId) : productQuery.eq('slug', slug);

	const { data: product, error: prodError } = await productQuery.maybeSingle();

	if (prodError || !product) {
		return json({ success: false, error: 'Equipo no encontrado' }, { status: 404 });
	}

	const activeVariants = (product.product_variants || []).filter((v: any) => v.is_active !== false);
	const chosenVariant = variantId
		? activeVariants.find((v: any) => v.id === variantId) ?? null
		: null;

	const quantityRaw = Number(body.quantity ?? 1);
	const quantity = Number.isFinite(quantityRaw) && quantityRaw > 0 ? Math.floor(quantityRaw) : 1;

	const shippingCostRaw = Number(body.shippingCost ?? 0);
	const shippingCost = Number.isFinite(shippingCostRaw) && shippingCostRaw > 0 ? shippingCostRaw : 0;
	const shippingMode: QuotationExtraCostMode = normalizeExtraCostMode(
		body.shippingMode,
		shippingCost
	);

	const installationCostRaw = Number(body.installationCost ?? 0);
	const installationCost =
		Number.isFinite(installationCostRaw) && installationCostRaw > 0 ? installationCostRaw : 0;
	const installationMode: QuotationExtraCostMode = normalizeExtraCostMode(
		body.installationMode,
		installationCost
	);

	const customerName =
		typeof body.customerName === 'string' && body.customerName.trim()
			? body.customerName.trim()
			: 'A quien corresponda';

	const validityDaysRaw = Number(body.validityDays ?? 15);
	const validityDays =
		Number.isFinite(validityDaysRaw) && validityDaysRaw > 0 ? Math.min(90, Math.floor(validityDaysRaw)) : 15;

	const pricesExcludeIva = Boolean(body.pricesExcludeIva);
	const includeDetail = body.includeDetail === true;

	const customNotes = typeof body.notes === 'string' ? body.notes.trim() : '';
	const defaultShippingNote =
		shippingMode === 'cost' && shippingCost > 0
			? 'El costo de envío es un estimado sujeto a confirmación con código postal y condiciones de entrega.'
			: '';
	const finalNotes = [customNotes, defaultShippingNote].filter(Boolean).join('\n');

	const itemName = chosenVariant ? `${product.name} - ${chosenVariant.name}` : product.name;
	const itemSku = chosenVariant?.sku || product.sku || undefined;
	const itemPrice = Number(chosenVariant?.price ?? product.base_price ?? 0);
	const variantImageUrl =
		chosenVariant?.attributes && typeof chosenVariant.attributes === 'object'
			? (chosenVariant.attributes as Record<string, any>).image_url
			: null;
	const imageUrl =
		(variantImageUrl ? getImageKitUrl(variantImageUrl) : '') ||
		getPrimaryProductImageUrl(product.product_media) ||
		undefined;
	const detailDescription = includeDetail ? buildCatalogDetail(product) : undefined;

	try {
		const pdfDoc = await buildQuotationPdf({
			customerName,
			validityDays,
			notes: finalNotes,
			shippingCost,
			shippingMode,
			installationCost,
			installationMode,
			pricesExcludeIva,
			fullCustomerBlock: false,
			items: [
				{
					sku: itemSku,
					description: itemName,
					quantity,
					price: itemPrice,
					discount: 0,
					imageUrl,
					includeDetail: Boolean(includeDetail && detailDescription),
					detailDescription
				}
			]
		});

		const pdfBuffer = Buffer.from(pdfDoc.output('arraybuffer'));
		const fileSlug = sanitizeFilename(
			chosenVariant ? `${product.slug}-${chosenVariant.name}` : product.slug
		);
		const filename = `Cotizacion-${fileSlug || 'equipo'}.pdf`;

		return new Response(pdfBuffer, {
			status: 200,
			headers: {
				'Content-Type': 'application/pdf',
				'Content-Disposition': `attachment; filename="${filename}"`,
				'X-Quotation-Filename': filename,
				'Cache-Control': 'no-store'
			}
		});
	} catch (err) {
		console.error('Error generando PDF de cotización rápida:', err);
		return json(
			{ success: false, error: 'No se pudo generar el PDF de cotización' },
			{ status: 500 }
		);
	}
};
