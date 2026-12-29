<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { supabase } from '$lib/supabaseClient';
	import { formatPrice } from '$lib/utils';
	import { getImageKitUrlWithTransform } from '$lib/storage';
	import MessageTemplatesSection from '$lib/components/internal-catalog/MessageTemplatesSection.svelte';
	import GalleryShareSection from '$lib/components/internal-catalog/GalleryShareSection.svelte';
	import VideosSection from '$lib/components/internal-catalog/VideosSection.svelte';
	import DocumentsSection, {
		type UnifiedDoc
	} from '$lib/components/internal-catalog/DocumentsSection.svelte';
	import SupportSection from '$lib/components/internal-catalog/SupportSection.svelte';
	import QuickFormalQuoteModal from '$lib/components/internal-catalog/QuickFormalQuoteModal.svelte';
	import {
		loadCachedEquipmentDetail,
		recordRecentEquipmentSlug,
		saveCachedEquipmentDetail
	} from '$lib/internal-catalog/offlineStore';
	import { copyTextToClipboard } from '$lib/internal-catalog/shareActions';
	import { quoteCart } from '$lib/internal-catalog/quoteCartStore';
	import type {
		EquipmentVariant,
		InternalEquipmentDetail
	} from '$lib/internal-catalog/types';

	const slug = $derived($page.params.slug || '');

	let equipment = $state<InternalEquipmentDetail | null>(null);
	let canManage = $state(false);
	let loading = $state(true);
	let errorMsg = $state('');
	let showQuickQuoteModal = $state(false);
	let toastMsg = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | null = null;

	type AccordionKey =
		| 'mensajes'
		| 'documentos'
		| 'precios'
		| 'galeria'
		| 'videos'
		| 'soporte';

	// Abrimos Mensajes listos para WhatsApp por defecto para respuesta en 1 toque
	let openSections = $state<Record<AccordionKey, boolean>>({
		mensajes: true,
		documentos: false,
		precios: false,
		galeria: false,
		videos: false,
		soporte: false
	});

	function showToast(msg: string) {
		toastMsg = msg;
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toastMsg = '';
		}, 2600);
	}

	function toggleSection(key: AccordionKey) {
		openSections = {
			...openSections,
			[key]: !openSections[key]
		};
	}

	async function loadEquipment(targetSlug: string) {
		if (!targetSlug) return;
		errorMsg = '';

		const cached = loadCachedEquipmentDetail(targetSlug);
		if (cached?.item) {
			equipment = cached.item;
			loading = false;
		} else {
			loading = true;
		}

		try {
			const {
				data: { session }
			} = await supabase.auth.getSession();

			if (!session?.access_token) {
				loading = false;
				return;
			}

			const res = await fetch(`/api/catalogo-interno/equipos/${encodeURIComponent(targetSlug)}`, {
				headers: {
					Authorization: `Bearer ${session.access_token}`
				}
			});

			const payload = await res.json();
			if (!res.ok || !payload.success) {
				if (!equipment) {
					errorMsg = payload.error || 'No se pudo cargar el equipo.';
				}
				return;
			}

			equipment = payload.item;
			canManage = Boolean(payload.canManage);
			saveCachedEquipmentDetail(targetSlug, payload.item);
			recordRecentEquipmentSlug(targetSlug);
		} catch {
			if (!equipment) {
				errorMsg = 'Sin conexión y este equipo aún no está en caché.';
			}
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void loadEquipment(slug);
	});

	$effect(() => {
		if (typeof window !== 'undefined' && slug && equipment?.slug !== slug) {
			void loadEquipment(slug);
		}
	});

	const unifiedDocs = $derived.by<UnifiedDoc[]>(() => {
		if (!equipment) return [];
		const list: UnifiedDoc[] = [];
		const seen = new Set<string>();

		for (const r of equipment.resources) {
			if (r.resource_type.startsWith('pdf_') && r.url) {
				const cleanUrl = r.url.trim();
				if (!seen.has(cleanUrl)) {
					seen.add(cleanUrl);
					list.push({
						id: r.id,
						title: r.title,
						description: r.description,
						url: cleanUrl,
						type: r.resource_type,
						isPublic: r.is_public
					});
				}
			}
		}

		if (equipment.technical_sheet_url?.trim() && !seen.has(equipment.technical_sheet_url.trim())) {
			seen.add(equipment.technical_sheet_url.trim());
			list.unshift({
				id: 'legacy-ficha',
				title: 'Ficha Técnica (PDF)',
				description: 'Enlace cargado en producto',
				url: equipment.technical_sheet_url.trim(),
				type: 'pdf_ficha',
				isPublic: true
			});
		}

		if (equipment.manual_pdf_url?.trim() && !seen.has(equipment.manual_pdf_url.trim())) {
			seen.add(equipment.manual_pdf_url.trim());
			list.push({
				id: 'legacy-manual',
				title: 'Manual de Usuario (PDF)',
				description: 'Enlace cargado en producto',
				url: equipment.manual_pdf_url.trim(),
				type: 'pdf_manual',
				isPublic: true
			});
		}

		return list;
	});

	const videos = $derived(
		equipment ? equipment.resources.filter((r) => r.resource_type === 'video_youtube') : []
	);

	const supportResources = $derived(
		equipment
			? equipment.resources.filter(
					(r) => r.resource_type === 'soporte_nota' || r.resource_type === 'soporte_link'
				)
			: []
	);

	const primaryPdfUrl = $derived(
		unifiedDocs.find((d) => d.type === 'pdf_ficha')?.url || unifiedDocs[0]?.url || null
	);
	const primaryManualUrl = $derived(
		unifiedDocs.find((d) => d.type === 'pdf_manual')?.url || null
	);

	function addEquipmentToQuote(variant?: EquipmentVariant) {
		if (!equipment) return;
		quoteCart.addProduct({
			productId: equipment.id,
			variantId: variant?.id,
			slug: equipment.slug,
			name: variant ? `${equipment.name} - ${variant.name}` : equipment.name,
			unitPrice: variant ? variant.price : equipment.min_price,
			imageUrl: equipment.primary_image_url
		});
		showToast(
			variant
				? `Agregado a cotización: ${variant.name}`
				: `Agregado a cotización: ${equipment.name}`
		);
	}

	async function copyPublicInfoUrl() {
		if (!equipment) return;
		const url = `${window.location.origin}/info/${equipment.slug}`;
		const ok = await copyTextToClipboard(url);
		showToast(ok ? 'Enlace /info copiado al portapapeles' : 'No se pudo copiar');
	}

	async function copyPricesText() {
		if (!equipment) return;
		const lines = [`💰 *Precios — ${equipment.name}*`, ''];
		if (equipment.variants.length > 0) {
			for (const v of equipment.variants) {
				const stockTxt = (v.stock_quantity ?? 0) > 0 ? ' (Disponible)' : ' (Bajo pedido)';
				lines.push(`• ${v.name}: *${formatPrice(v.price)} MXN*${stockTxt}`);
			}
		} else {
			lines.push(`• Precio: *${formatPrice(equipment.base_price)} MXN*`);
		}
		if (equipment.bundles.length > 0) {
			lines.push('', '📦 *Paquetes:*');
			for (const b of equipment.bundles) {
				lines.push(`• ${b.name}: *${formatPrice(b.bundle_price)} MXN*`);
			}
		}
		const ok = await copyTextToClipboard(lines.join('\n'));
		showToast(ok ? 'Lista de precios copiada' : 'No se pudo copiar');
	}
</script>

<div class="space-y-4">
	<!-- Navegación superior -->
	<div class="flex items-center justify-between gap-2">
		<a
			href="/app"
			class="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-zinc-700 hover:text-white"
		>
			← Equipos
		</a>

		{#if equipment && canManage}
			<a
				href="/admin/catalogo-interno?product={equipment.id}"
				class="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-red-300 hover:border-red-500/50"
			>
				Editar plantillas / recursos
			</a>
		{/if}
	</div>

	{#if loading && !equipment}
		<div class="space-y-3">
			<div class="h-28 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/70"></div>
			<div class="h-14 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/50"></div>
			<div class="h-14 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/50"></div>
		</div>
	{:else if errorMsg && !equipment}
		<div class="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center space-y-3">
			<p class="text-sm text-red-200">{errorMsg}</p>
			<a
				href="/app"
				class="inline-block rounded-xl bg-zinc-800 px-4 py-2 text-xs font-bold text-white"
			>
				Volver al listado
			</a>
		</div>
	{:else if equipment}
		<!-- Tarjeta cabecera del equipo -->
		<section class="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 space-y-3">
			<div class="flex items-start gap-3">
				{#if equipment.primary_image_url}
					<img
						src={getImageKitUrlWithTransform(equipment.primary_image_url, 'tr=w-180,h-180,cm-pad_resize,bg-09090B,q-80,f-auto')}
						alt={equipment.name}
						class="h-20 w-20 flex-shrink-0 rounded-xl border border-zinc-800 bg-zinc-950 object-contain p-1"
					/>
				{/if}

				<div class="min-w-0 flex-1">
					{#if equipment.category_name}
						<p class="text-[11px] font-semibold uppercase tracking-wider text-red-400">
							{equipment.category_name}
						</p>
					{/if}
					<h1 class="text-base font-bold leading-snug text-white sm:text-lg">
						{equipment.name}
					</h1>
					<div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
						<span class="text-sm font-extrabold text-white">
							{#if equipment.has_variants}
								<span class="text-xs font-normal text-zinc-400">Desde </span>
							{/if}
							{formatPrice(equipment.min_price)} MXN
						</span>
						<span
							class="rounded-full px-2 py-0.5 text-[10px] font-semibold {equipment.stock_quantity > 0
								? 'bg-emerald-500/15 text-emerald-300'
								: 'bg-zinc-800 text-zinc-400'}"
						>
							{equipment.stock_quantity > 0
								? `${equipment.stock_quantity} en stock`
								: 'Bajo pedido'}
						</span>
						{#if equipment.sku}
							<span class="font-mono text-[11px] text-zinc-500">SKU: {equipment.sku}</span>
						{/if}
					</div>
				</div>
			</div>

			<!-- Acciones rápidas de la ficha pública y cotización formal -->
			<div class="space-y-2 border-t border-zinc-800/80 pt-3">
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
					<button
						type="button"
						onclick={() => (showQuickQuoteModal = true)}
						class="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-100 px-3 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-white active:scale-[0.99]"
					>
						<span>📄 Cotización rápida formal (PDF)</span>
					</button>
					<button
						type="button"
						onclick={() => addEquipmentToQuote(equipment.variants[0])}
						class="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25 active:scale-[0.99]"
					>
						<span>+ Agregar a cotización WhatsApp</span>
					</button>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<button
						type="button"
						onclick={copyPublicInfoUrl}
						class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-500 active:scale-[0.99]"
					>
						<span>🔗 Copiar link cliente (/info)</span>
					</button>
					<a
						href="/info/{equipment.slug}"
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
					>
						<span>Vista previa cliente ↗</span>
					</a>
				</div>
			</div>
		</section>

		<!-- Menú Acordeón de 7 secciones -->
		<div class="space-y-2.5">
			<!-- 1. Mensajes listos para WhatsApp -->
			<section class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70">
				<button
					type="button"
					onclick={() => toggleSection('mensajes')}
					class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-zinc-900"
				>
					<div class="flex items-center gap-2.5">
						<span class="text-base">💬</span>
						<div>
							<h2 class="text-sm font-bold text-white">Mensajes listos para WhatsApp</h2>
							<p class="text-[11px] text-zinc-400">
								{equipment.templates.length} plantilla{equipment.templates.length === 1 ? '' : 's'} con variables automáticas
							</p>
						</div>
					</div>
					<span class="text-xs text-zinc-400 transition-transform {openSections.mensajes ? 'rotate-180' : ''}">
						▼
					</span>
				</button>
				{#if openSections.mensajes}
					<div class="border-t border-zinc-800/80 p-3.5">
						<MessageTemplatesSection
							{equipment}
							pdfUrl={primaryPdfUrl}
							manualUrl={primaryManualUrl}
							onNotify={showToast}
						/>
					</div>
				{/if}
			</section>

			<!-- 2. Manuales y documentos -->
			<section class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70">
				<button
					type="button"
					onclick={() => toggleSection('documentos')}
					class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-zinc-900"
				>
					<div class="flex items-center gap-2.5">
						<span class="text-base">📄</span>
						<div>
							<h2 class="text-sm font-bold text-white">Manuales y documentos</h2>
							<p class="text-[11px] text-zinc-400">
								{unifiedDocs.length} PDF{unifiedDocs.length === 1 ? '' : 's'} (fichas técnicas y manuales)
							</p>
						</div>
					</div>
					<span class="text-xs text-zinc-400 transition-transform {openSections.documentos ? 'rotate-180' : ''}">
						▼
					</span>
				</button>
				{#if openSections.documentos}
					<div class="border-t border-zinc-800/80 p-3.5">
						<DocumentsSection docs={unifiedDocs} equipmentName={equipment.name} onNotify={showToast} />
					</div>
				{/if}
			</section>

			<!-- 3. Precios y variantes -->
			<section class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70">
				<button
					type="button"
					onclick={() => toggleSection('precios')}
					class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-zinc-900"
				>
					<div class="flex items-center gap-2.5">
						<span class="text-base">💰</span>
						<div>
							<h2 class="text-sm font-bold text-white">Precios y variantes</h2>
							<p class="text-[11px] text-zinc-400">
								{equipment.variants.length > 0
									? `${equipment.variants.length} variante(s) · Desde ${formatPrice(equipment.min_price)}`
									: `Precio base ${formatPrice(equipment.base_price)}`}
								{#if equipment.bundles.length > 0}
									· {equipment.bundles.length} paquete(s)
								{/if}
							</p>
						</div>
					</div>
					<span class="text-xs text-zinc-400 transition-transform {openSections.precios ? 'rotate-180' : ''}">
						▼
					</span>
				</button>
				{#if openSections.precios}
					<div class="space-y-3 border-t border-zinc-800/80 p-3.5">
						<div class="flex justify-end">
							<button
								type="button"
								onclick={copyPricesText}
								class="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
							>
								Copiar lista de precios
							</button>
						</div>

						{#if equipment.variants.length > 0}
							<div class="divide-y divide-zinc-800/80 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/70">
								{#each equipment.variants as variant (variant.id)}
									<div class="flex items-center justify-between gap-3 px-3.5 py-2.5">
										<div class="min-w-0">
											<p class="text-xs font-semibold text-white">{variant.name}</p>
											<div class="mt-0.5 flex items-center gap-2 text-[10px] text-zinc-500">
												{#if variant.sku}
													<span class="font-mono">{variant.sku}</span>
												{/if}
												<span class={(variant.stock_quantity ?? 0) > 0 ? 'text-emerald-400' : 'text-zinc-500'}>
													{(variant.stock_quantity ?? 0) > 0
														? `${variant.stock_quantity} disp.`
														: 'Bajo pedido'}
												</span>
											</div>
										</div>
										<div class="flex flex-shrink-0 items-center gap-2">
											<span class="text-sm font-extrabold text-white">
												{formatPrice(variant.price)}
											</span>
											<button
												type="button"
												onclick={() => addEquipmentToQuote(variant)}
												class="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25"
											>
												+ Cotiz.
											</button>
										</div>
									</div>
								{/each}
							</div>
						{:else}
							<div class="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-3">
								<span class="text-xs text-zinc-300">Precio de lista</span>
								<span class="text-sm font-extrabold text-white">
									{formatPrice(equipment.base_price)} MXN
								</span>
							</div>
						{/if}

						{#if equipment.bundles.length > 0}
							<div class="space-y-1.5">
								<p class="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
									Paquetes / Bundles activos
								</p>
								{#each equipment.bundles as bundle (bundle.id)}
									<div class="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5">
										<div class="min-w-0">
											<p class="text-xs font-semibold text-white">{bundle.name}</p>
											{#if bundle.description}
												<p class="truncate text-[11px] text-zinc-400">{bundle.description}</p>
											{/if}
										</div>
										<span class="flex-shrink-0 text-sm font-extrabold text-red-400">
											{formatPrice(bundle.bundle_price)}
										</span>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				{/if}
			</section>

			<!-- 4. Galería de imágenes -->
			<section class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70">
				<button
					type="button"
					onclick={() => toggleSection('galeria')}
					class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-zinc-900"
				>
					<div class="flex items-center gap-2.5">
						<span class="text-base">🖼️</span>
						<div>
							<h2 class="text-sm font-bold text-white">Galería de imágenes</h2>
							<p class="text-[11px] text-zinc-400">
								{equipment.media.length} foto{equipment.media.length === 1 ? '' : 's'} · Compartir paquete o copiar
							</p>
						</div>
					</div>
					<span class="text-xs text-zinc-400 transition-transform {openSections.galeria ? 'rotate-180' : ''}">
						▼
					</span>
				</button>
				{#if openSections.galeria}
					<div class="border-t border-zinc-800/80 p-3.5">
						<GalleryShareSection {equipment} onNotify={showToast} />
					</div>
				{/if}
			</section>

			<!-- 5. Videos demostrativos -->
			<section class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70">
				<button
					type="button"
					onclick={() => toggleSection('videos')}
					class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-zinc-900"
				>
					<div class="flex items-center gap-2.5">
						<span class="text-base">🎬</span>
						<div>
							<h2 class="text-sm font-bold text-white">Videos demostrativos</h2>
							<p class="text-[11px] text-zinc-400">
								{videos.length} video{videos.length === 1 ? '' : 's'} en YouTube
							</p>
						</div>
					</div>
					<span class="text-xs text-zinc-400 transition-transform {openSections.videos ? 'rotate-180' : ''}">
						▼
					</span>
				</button>
				{#if openSections.videos}
					<div class="border-t border-zinc-800/80 p-3.5">
						<VideosSection {videos} equipmentName={equipment.name} onNotify={showToast} />
					</div>
				{/if}
			</section>

			<!-- 6. Soporte técnico -->
			<section class="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/70">
				<button
					type="button"
					onclick={() => toggleSection('soporte')}
					class="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-zinc-900"
				>
					<div class="flex items-center gap-2.5">
						<span class="text-base">🛠️</span>
						<div>
							<h2 class="text-sm font-bold text-white">Soporte técnico</h2>
							<p class="text-[11px] text-zinc-400">
								{supportResources.length + equipment.support_articles.length} nota(s) y guías internas
							</p>
						</div>
					</div>
					<span class="text-xs text-zinc-400 transition-transform {openSections.soporte ? 'rotate-180' : ''}">
						▼
					</span>
				</button>
				{#if openSections.soporte}
					<div class="border-t border-zinc-800/80 p-3.5">
						<SupportSection
							{supportResources}
							supportArticles={equipment.support_articles}
							onNotify={showToast}
						/>
					</div>
				{/if}
			</section>
		</div>
	{/if}
</div>

{#if equipment}
	<QuickFormalQuoteModal {equipment} bind:open={showQuickQuoteModal} onNotify={showToast} />
{/if}

{#if toastMsg}
	<div class="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-white shadow-2xl">
		{toastMsg}
	</div>
{/if}
