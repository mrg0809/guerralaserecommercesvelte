import { formatPrice } from '$lib/utils';
import type { EquipmentVariant } from './types';

export interface TemplateVariableContext {
	name: string;
	slug: string;
	sku?: string | null;
	basePrice: number;
	minPrice?: number;
	variants?: EquipmentVariant[];
	selectedVariant?: EquipmentVariant | null;
	origin: string;
	pdfUrl?: string | null;
	manualUrl?: string | null;
}

export const AVAILABLE_TEMPLATE_VARIABLES = [
	{ token: '{nombre}', description: 'Nombre del equipo' },
	{ token: '{precio}', description: 'Precio (variante elegida o base)' },
	{ token: '{precio_desde}', description: 'Precio "Desde $..." si tiene variantes' },
	{ token: '{variante}', description: 'Nombre de la variante elegida' },
	{ token: '{variantes}', description: 'Lista con precios de todas las variantes' },
	{ token: '{sku}', description: 'SKU / Modelo' },
	{ token: '{link_info}', description: 'Enlace limpio /info/[slug] para clientes' },
	{ token: '{link_pdf}', description: 'Enlace directo a ficha técnica PDF (Seafile)' },
	{ token: '{link_manual}', description: 'Enlace directo al manual PDF (Seafile)' },
	{ token: '{link_tienda}', description: 'Enlace a la tienda /productos/[slug]' }
] as const;

export function interpolateTemplate(template: string, ctx: TemplateVariableContext): string {
	const activeVariants = (ctx.variants || []).filter((v) => v.is_active !== false);
	const effectivePrice = ctx.selectedVariant
		? Number(ctx.selectedVariant.price || 0)
		: Number(ctx.minPrice ?? ctx.basePrice ?? 0);

	const formattedPrice = `${formatPrice(effectivePrice)} MXN`;
	const formattedFromPrice =
		activeVariants.length > 1
			? `Desde ${formatPrice(ctx.minPrice ?? ctx.basePrice)} MXN`
			: formattedPrice;

	const variantsList =
		activeVariants.length > 0
			? activeVariants
					.map((v) => `• ${v.name}: ${formatPrice(Number(v.price || 0))} MXN`)
					.join('\n')
			: `• Estándar: ${formattedPrice}`;

	const cleanOrigin = ctx.origin.replace(/\/$/, '');
	const linkInfo = `${cleanOrigin}/info/${ctx.slug}`;
	const linkTienda = `${cleanOrigin}/productos/${ctx.slug}`;
	const linkPdf = ctx.pdfUrl?.trim() || 'Disponible bajo solicitud';
	const linkManual = ctx.manualUrl?.trim() || 'Disponible bajo solicitud';
	const sku = ctx.selectedVariant?.sku || ctx.sku || '';
	const variantName = ctx.selectedVariant?.name || '';

	const replacements: Record<string, string> = {
		'{nombre}': ctx.name,
		'{equipo}': ctx.name,
		'{modelo}': ctx.name,
		'{sku}': sku,
		'{precio}': formattedPrice,
		'{precio_desde}': formattedFromPrice,
		'{variante}': variantName,
		'{variantes}': variantsList,
		'{link_info}': linkInfo,
		'{link_pdf}': linkPdf,
		'{link_manual}': linkManual,
		'{link_tienda}': linkTienda
	};

	let result = template;
	for (const [token, value] of Object.entries(replacements)) {
		result = result.replaceAll(token, value);
	}

	return result.replace(/\n{3,}/g, '\n\n').trim();
}
