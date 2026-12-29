import { writable } from 'svelte/store';

export type QuoteUnitType = 'unidad' | 'metro';

export type QuoteShippingOption =
	| 'pickup'
	| 'fedex'
	| 'tresguerras_castores'
	| 'primeraplus_etn';

export const SHIPPING_OPTIONS: Array<{
	key: QuoteShippingOption;
	label: string;
	shortLabel: string;
	requiresCost: boolean;
}> = [
	{ key: 'pickup', label: 'Recogida en bodega', shortLabel: 'Bodega', requiresCost: false },
	{ key: 'fedex', label: 'FedEx', shortLabel: 'FedEx', requiresCost: true },
	{
		key: 'tresguerras_castores',
		label: 'Tresguerras / Castores',
		shortLabel: 'Tresguerras / Castores',
		requiresCost: true
	},
	{
		key: 'primeraplus_etn',
		label: 'Primera Plus / ETN',
		shortLabel: 'Primera Plus / ETN',
		requiresCost: true
	}
];

export const QUOTE_TITLE_PRESETS = [
	'COTIZACIÓN DE REFACCIONES Y SERVICIOS',
	'COTIZACIÓN DE EQUIPOS Y MAQUINARIA',
	'COTIZACIÓN'
] as const;

export interface QuoteCartItem {
	uid: string;
	productId?: string;
	variantId?: string;
	slug?: string;
	name: string;
	quantity: number;
	unitType: QuoteUnitType;
	unitPrice: number;
	imageUrl?: string;
}

const STORAGE_KEY = 'gl_internal_quote_cart_v1';

function detectDefaultUnitType(name: string): QuoteUnitType {
	const lower = name.toLowerCase();
	if (/\b(por metro|metro lineal|metros|banda dentada|manguera)\b/.test(lower)) {
		return 'metro';
	}
	return 'unidad';
}

function loadInitialItems(): QuoteCartItem[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

function persistItems(items: QuoteCartItem[]) {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
	} catch {
		// Ignorar QuotaExceededError
	}
}

function createQuoteCartStore() {
	const { subscribe, set, update } = writable<QuoteCartItem[]>([]);
	let hydrated = false;

	function ensureHydrated() {
		if (hydrated || typeof window === 'undefined') return;
		hydrated = true;
		set(loadInitialItems());
	}

	return {
		subscribe,
		init() {
			ensureHydrated();
		},
		addProduct(input: {
			productId: string;
			variantId?: string;
			slug?: string;
			name: string;
			unitPrice: number;
			imageUrl?: string;
			quantity?: number;
			unitType?: QuoteUnitType;
		}) {
			ensureHydrated();
			update((items) => {
				const existingIdx = items.findIndex(
					(i) =>
						i.productId === input.productId &&
						(i.variantId || '') === (input.variantId || '')
				);

				let next: QuoteCartItem[];
				if (existingIdx !== -1) {
					next = items.map((item, idx) =>
						idx === existingIdx
							? {
									...item,
									quantity: Number((item.quantity + (input.quantity ?? 1)).toFixed(2))
								}
							: item
					);
				} else {
					const uid = `${input.productId}-${input.variantId || 'base'}-${Date.now()}`;
					next = [
						...items,
						{
							uid,
							productId: input.productId,
							variantId: input.variantId,
							slug: input.slug,
							name: input.name,
							quantity: input.quantity ?? 1,
							unitType: input.unitType ?? detectDefaultUnitType(input.name),
							unitPrice: Math.max(0, Number(input.unitPrice) || 0),
							imageUrl: input.imageUrl
						}
					];
				}
				persistItems(next);
				return next;
			});
		},
		addCustomItem(input: {
			name: string;
			quantity: number;
			unitPrice: number;
			unitType: QuoteUnitType;
		}) {
			ensureHydrated();
			update((items) => {
				const next: QuoteCartItem[] = [
					...items,
					{
						uid: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
						name: input.name.trim(),
						quantity: Math.max(0.01, Number(input.quantity) || 1),
						unitType: input.unitType,
						unitPrice: Math.max(0, Number(input.unitPrice) || 0)
					}
				];
				persistItems(next);
				return next;
			});
		},
		updateItem(uid: string, patch: Partial<Omit<QuoteCartItem, 'uid'>>) {
			ensureHydrated();
			update((items) => {
				const next = items.map((item) => (item.uid === uid ? { ...item, ...patch } : item));
				persistItems(next);
				return next;
			});
		},
		removeItem(uid: string) {
			ensureHydrated();
			update((items) => {
				const next = items.filter((item) => item.uid !== uid);
				persistItems(next);
				return next;
			});
		},
		clear() {
			hydrated = true;
			set([]);
			persistItems([]);
		}
	};
}

export const quoteCart = createQuoteCartStore();
export const quoteDrawerOpen = writable<boolean>(false);

function formatMoney(amount: number): string {
	return `$${new Intl.NumberFormat('en-US', {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2
	}).format(Number.isFinite(amount) ? amount : 0)}`;
}

function formatQty(qty: number): string {
	if (!Number.isFinite(qty)) return '1';
	return Number(qty.toFixed(2)).toString();
}

function formatSpanishDate(date = new Date()): string {
	return new Intl.DateTimeFormat('es-MX', {
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	}).format(date);
}

function formatItemHeading(item: QuoteCartItem): string {
	const qtyStr = formatQty(item.quantity);
	const cleanName = item.name.trim();
	if (item.unitType === 'metro') {
		if (/^metros?\s+de\s+/i.test(cleanName)) {
			return `${qtyStr} ${cleanName}`;
		}
		const unitWord = item.quantity === 1 ? 'Metro' : 'Metros';
		return `${qtyStr} ${unitWord} de ${cleanName}`;
	}
	return `${qtyStr} ${cleanName}`;
}

export interface WhatsAppQuoteBuildParams {
	items: QuoteCartItem[];
	title: string;
	statusText: string;
	shippingOption: QuoteShippingOption;
	shippingCost: number;
	withInvoice?: boolean;
	date?: Date;
}

export function buildWhatsAppQuoteMessage(params: WhatsAppQuoteBuildParams): string {
	const {
		items,
		title,
		statusText,
		shippingOption,
		withInvoice = true,
		date = new Date()
	} = params;
	const shippingMeta = SHIPPING_OPTIONS.find((opt) => opt.key === shippingOption);
	const effectiveShippingCost =
		shippingOption === 'pickup' ? 0 : Math.max(0, Number(params.shippingCost) || 0);

	const blocks: string[] = [
		'GUERRA LÁSER',
		(title || 'COTIZACIÓN DE REFACCIONES Y SERVICIOS').trim().toUpperCase(),
		'',
		`Fecha: ${formatSpanishDate(date)}`,
		'',
		'DETALLE DE PRODUCTOS Y SERVICIOS:'
	];

	let total = 0;

	for (const item of items) {
		const qty = Math.max(0, Number(item.quantity) || 0);
		const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
		const subtotal = qty * unitPrice;
		total += subtotal;

		const priceLabel = item.unitType === 'metro' ? 'Precio por metro' : 'Precio unitario';

		blocks.push(
			'',
			`✅ ${formatItemHeading(item)}`,
			'',
			`${priceLabel}: ${formatMoney(unitPrice)}`,
			'',
			`Subtotal: ${formatMoney(subtotal)}`
		);
	}

	// Envío o Recogida en bodega
	if (shippingOption === 'pickup') {
		blocks.push(
			'',
			'✅ Recogida en bodega',
			'',
			'Costo de envío: $0.00 (Sin costo)'
		);
	} else {
		const carrierName = shippingMeta?.label || 'Envío';
		total += effectiveShippingCost;
		if (effectiveShippingCost > 0) {
			blocks.push(
				'',
				`✅ 1 Envío (${carrierName})`,
				'',
				`Precio unitario: ${formatMoney(effectiveShippingCost)}`,
				'',
				`Subtotal: ${formatMoney(effectiveShippingCost)}`
			);
		} else {
			blocks.push(
				'',
				`✅ Envío (${carrierName})`,
				'',
				'Costo de envío: Por cobrar / sin costo'
			);
		}
	}

	blocks.push(
		'',
		`💰 TOTAL A PAGAR: ${formatMoney(total)} MXN`,
		'',
		'INFORMACIÓN DE PAGO:',
		'',
		`🔹 Estatus: ${statusText.trim() || 'Refacciones y servicios disponibles.'}`,
		''
	);

	if (withInvoice) {
		blocks.push(
			'🔹 Banco: BBVA Bancomer',
			'🔹 Nombre: Luis Enrique Guerra Zavala',
			'🔹 Cuenta: 0101373439',
			'🔹 CLABE: 012320001013734399',
			'🔹 Tarjeta: 4152 3132 0228 1320'
		);
	} else {
		blocks.push(
			'Datos para transferencia o depósito BANAMEX:',
			'🔹 Nombre: Karen Andrea Guerra Guareño',
			'🔹 Tarjeta: 5204 1660 3153 5794',
			'🔹 CLABE interbancaria: 002320701125209941'
		);
	}

	blocks.push('', '¡GUERRA LASER IDEAL PARA TI! Más de 15Mil ventas nos respaldan.');

	return blocks.join('\n');
}
