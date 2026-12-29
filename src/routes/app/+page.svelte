<script lang="ts">
	import { onMount } from 'svelte';
	import { supabase } from '$lib/supabaseClient';
	import { formatPrice, textMatchesSearch } from '$lib/utils';
	import { getImageKitUrlWithTransform } from '$lib/storage';
	import {
		isPrincipalGroup,
		PRIORITY_GROUP_META
	} from '$lib/internal-catalog/categoryPriority';
	import {
		getRecentEquipmentSlugs,
		loadCachedCatalogIndex,
		saveCachedCatalogIndex
	} from '$lib/internal-catalog/offlineStore';
	import { copyTextToClipboard } from '$lib/internal-catalog/shareActions';
	import { quoteCart, type QuoteCartItem } from '$lib/internal-catalog/quoteCartStore';
	import type {
		CatalogFilterKey,
		EquipmentVariantSummary,
		InternalEquipmentSummary
	} from '$lib/internal-catalog/types';

	let items = $state<InternalEquipmentSummary[]>([]);
	let loading = $state(true);
	let syncing = $state(false);
	let errorMsg = $state('');
	let lastSyncedAt = $state<number | null>(null);
	let searchQuery = $state('');
	let activeFilter = $state<CatalogFilterKey>('principales');
	let machineSubfilter = $state<string>('todas');
	let recentSlugs = $state<string[]>([]);
	let quoteItems = $state<QuoteCartItem[]>([]);
	let variantPickerItem = $state<InternalEquipmentSummary | null>(null);
	let toastMsg = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | null = null;

	const FILTER_TABS: Array<{ key: CatalogFilterKey; label: string }> = [
		{ key: 'principales', label: 'Principales' },
		{ key: 'maquinas', label: 'Máquinas' },
		{ key: 'chillers', label: 'Chillers' },
		{ key: 'compresores', label: 'Compresores' },
		{ key: 'extractores', label: 'Extractores' },
		{ key: 'tubos', label: 'Tubos Láser' },
		{ key: 'todo', label: 'Todo' }
	];

	function showToast(msg: string) {
		toastMsg = msg;
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toastMsg = '';
		}, 2400);
	}

	async function fetchCatalog(forceRefresh = false) {
		if (forceRefresh) syncing = true;
		errorMsg = '';

		try {
			const {
				data: { session }
			} = await supabase.auth.getSession();

			if (!session?.access_token) {
				loading = false;
				syncing = false;
				return;
			}

			const res = await fetch('/api/catalogo-interno/equipos', {
				headers: {
					Authorization: `Bearer ${session.access_token}`
				},
				cache: forceRefresh ? 'no-cache' : 'default'
			});

			const payload = await res.json();
			if (!res.ok || !payload.success) {
				if (items.length === 0) {
					errorMsg = payload.error || 'No se pudo cargar el catálogo.';
				}
				return;
			}

			items = payload.items || [];
			lastSyncedAt = saveCachedCatalogIndex(items);
			if (forceRefresh) {
				showToast('Catálogo actualizado');
			}
		} catch {
			if (items.length === 0) {
				errorMsg = 'Sin conexión y sin catálogo guardado localmente todavía.';
			} else if (forceRefresh) {
				showToast('Sin conexión: mostrando datos en caché');
			}
		} finally {
			loading = false;
			syncing = false;
		}
	}

	onMount(() => {
		quoteCart.init();
		const unsubQuote = quoteCart.subscribe((val) => {
			quoteItems = val;
		});

		recentSlugs = getRecentEquipmentSlugs();

		// Arranque instantáneo desde caché local
		const cached = loadCachedCatalogIndex();
		if (cached && cached.items.length > 0) {
			items = cached.items;
			lastSyncedAt = cached.updatedAt;
			loading = false;
		}

		void fetchCatalog(false);
		return () => {
			unsubQuote();
		};
	});

	function matchesSearch(item: InternalEquipmentSummary, query: string): boolean {
		const trimmed = query.trim();
		if (!trimmed) return true;

		const terms = trimmed.split(/\s+/).filter(Boolean);
		const haystack = [
			item.name,
			item.sku,
			item.category_name,
			item.subcategory_label,
			item.root_category_name,
			item.short_description,
			...item.variant_names,
			...item.tags,
			...item.specs_preview.map((s) => `${s.key} ${s.value}`)
		]
			.filter(Boolean)
			.join(' ');

		return terms.every((term) => textMatchesSearch(haystack, term));
	}

	// Subcategorías disponibles dentro de Máquinas (Láser CO2, Fibra Óptica, Router CNC, etc.)
	const machineSubcategories = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const item of items) {
			if (item.priority_group === 'maquinas' && item.subcategory_label) {
				counts.set(item.subcategory_label, (counts.get(item.subcategory_label) || 0) + 1);
			}
		}
		return Array.from(counts.entries())
			.sort((a, b) => b[1] - a[1])
			.map(([label, count]) => ({ label, count }));
	});

	const filterCounts = $derived.by(() => {
		const counts: Record<CatalogFilterKey, number> = {
			principales: 0,
			maquinas: 0,
			chillers: 0,
			compresores: 0,
			extractores: 0,
			tubos: 0,
			otros: 0,
			todo: items.length
		};
		for (const item of items) {
			counts[item.priority_group] += 1;
			if (isPrincipalGroup(item.priority_group)) {
				counts.principales += 1;
			}
		}
		return counts;
	});

	const filteredItems = $derived.by(() => {
		const q = searchQuery.trim();
		return items.filter((item) => {
			if (activeFilter === 'principales' && !isPrincipalGroup(item.priority_group)) {
				return false;
			}
			if (
				activeFilter !== 'principales' &&
				activeFilter !== 'todo' &&
				item.priority_group !== activeFilter
			) {
				return false;
			}
			if (
				activeFilter === 'maquinas' &&
				machineSubfilter !== 'todas' &&
				item.subcategory_label !== machineSubfilter
			) {
				return false;
			}
			return matchesSearch(item, q);
		});
	});

	// Si el usuario busca algo que solo está en Refacciones/otros mientras está en "Principales"
	const hiddenSearchMatchesCount = $derived.by(() => {
		const q = searchQuery.trim();
		if (!q || activeFilter === 'todo') return 0;
		return items.filter((item) => {
			const inCurrentFilter =
				activeFilter === 'principales'
					? isPrincipalGroup(item.priority_group)
					: item.priority_group === activeFilter;
			return !inCurrentFilter && matchesSearch(item, q);
		}).length;
	});

	const recentItems = $derived.by(() => {
		if (searchQuery.trim() || recentSlugs.length === 0) return [];
		const bySlug = new Map(items.map((i) => [i.slug, i]));
		return recentSlugs
			.map((slug) => bySlug.get(slug))
			.filter((i): i is InternalEquipmentSummary => Boolean(i))
			.slice(0, 4);
	});

	function selectFilter(key: CatalogFilterKey) {
		activeFilter = key;
		if (key !== 'maquinas') {
			machineSubfilter = 'todas';
		}
	}

	function getQuoteQtyForProduct(productId: string): number {
		return quoteItems
			.filter((i) => i.productId === productId)
			.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
	}

	function handleQuickAddToQuote(e: MouseEvent, item: InternalEquipmentSummary) {
		e.preventDefault();
		e.stopPropagation();

		const options = item.variant_options || [];
		if (options.length > 1) {
			variantPickerItem = item;
			return;
		}

		const singleVariant = options[0];
		quoteCart.addProduct({
			productId: item.id,
			variantId: singleVariant?.id,
			slug: item.slug,
			name: singleVariant ? `${item.name} - ${singleVariant.name}` : item.name,
			unitPrice: singleVariant ? singleVariant.price : item.min_price,
			imageUrl: item.primary_image_url
		});
		showToast(`Agregado a cotización: ${item.name}`);
	}

	function pickVariantForQuote(item: InternalEquipmentSummary, variant: EquipmentVariantSummary) {
		quoteCart.addProduct({
			productId: item.id,
			variantId: variant.id,
			slug: item.slug,
			name: `${item.name} - ${variant.name}`,
			unitPrice: variant.price,
			imageUrl: item.primary_image_url
		});
		variantPickerItem = null;
		showToast(`Agregado: ${item.name} (${variant.name})`);
	}

	async function quickCopyInfoLink(e: MouseEvent, item: InternalEquipmentSummary) {
		e.preventDefault();
		e.stopPropagation();
		const url = `${window.location.origin}/info/${item.slug}`;
		const ok = await copyTextToClipboard(url);
		showToast(ok ? `Link /info de ${item.name} copiado` : 'No se pudo copiar');
	}

	function formatSyncTime(ts: number | null): string {
		if (!ts) return '';
		return new Date(ts).toLocaleTimeString('es-MX', {
			hour: '2-digit',
			minute: '2-digit'
		});
	}
</script>

<div class="space-y-4">
	<!-- Buscador instantáneo sticky -->
	<div class="sticky top-[53px] z-30 -mx-3.5 bg-zinc-950/95 px-3.5 pb-3 pt-1 backdrop-blur-md">
		<div class="relative">
			<svg
				class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
			>
				<circle cx="11" cy="11" r="8" />
				<path d="m21 21-4.35-4.35" />
			</svg>
			<input
				type="search"
				bind:value={searchQuery}
				placeholder="Buscar máquina, potencia, chiller, tubo, modelo..."
				class="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-3 pl-10 pr-10 text-sm text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
			/>
			{#if searchQuery}
				<button
					type="button"
					onclick={() => (searchQuery = '')}
					class="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white"
					aria-label="Limpiar búsqueda"
				>
					✕
				</button>
			{/if}
		</div>

		<!-- Chips de grupos prioritarios -->
		<div class="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5" style="scrollbar-width: none;">
			{#each FILTER_TABS as tab (tab.key)}
				<button
					type="button"
					onclick={() => selectFilter(tab.key)}
					class="flex flex-shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition {activeFilter === tab.key
						? 'border-red-500 bg-red-600 text-white'
						: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'}"
				>
					<span>{tab.label}</span>
					<span
						class="rounded-full px-1.5 py-0.2 text-[10px] {activeFilter === tab.key
							? 'bg-red-700/80 text-red-100'
							: 'bg-zinc-800 text-zinc-400'}"
					>
						{filterCounts[tab.key]}
					</span>
				</button>
			{/each}
		</div>

		<!-- Sub-filtros de Máquinas -->
		{#if activeFilter === 'maquinas' && machineSubcategories.length > 1}
			<div class="mt-2 flex gap-1.5 overflow-x-auto pb-0.5" style="scrollbar-width: none;">
				<button
					type="button"
					onclick={() => (machineSubfilter = 'todas')}
					class="flex-shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition {machineSubfilter === 'todas'
						? 'border-zinc-500 bg-zinc-800 text-white'
						: 'border-zinc-800/80 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'}"
				>
					Todas las máquinas
				</button>
				{#each machineSubcategories as sub (sub.label)}
					<button
						type="button"
						onclick={() => (machineSubfilter = sub.label)}
						class="flex-shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition {machineSubfilter === sub.label
							? 'border-zinc-500 bg-zinc-800 text-white'
							: 'border-zinc-800/80 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200'}"
					>
						{sub.label} ({sub.count})
					</button>
				{/each}
			</div>
		{/if}
	</div>

	<!-- Barra de estado y sincronización -->
	<div class="flex items-center justify-between gap-2 px-0.5 text-[11px] text-zinc-400">
		<span>
			{filteredItems.length} equipo{filteredItems.length === 1 ? '' : 's'}
			{#if activeFilter === 'principales' && !searchQuery.trim()}
				· Máquinas, Chillers, Compresores, Extractores y Tubos
			{/if}
		</span>
		<button
			type="button"
			disabled={syncing}
			onclick={() => fetchCatalog(true)}
			class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 disabled:opacity-50"
		>
			<span class={syncing ? 'animate-spin' : ''}>↻</span>
			<span>
				{#if syncing}
					Sincronizando...
				{:else if lastSyncedAt}
					Act. {formatSyncTime(lastSyncedAt)}
				{:else}
					Actualizar
				{/if}
			</span>
		</button>
	</div>

	<!-- Consultados recientemente -->
	{#if recentItems.length > 0}
		<section class="space-y-2">
			<p class="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
				Recientes
			</p>
			<div class="flex gap-2 overflow-x-auto pb-1" style="scrollbar-width: none;">
				{#each recentItems as recent (recent.id)}
					<a
						href="/app/equipo/{recent.slug}"
						class="flex w-52 flex-shrink-0 items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-2 transition hover:border-zinc-700"
					>
						{#if recent.primary_image_url}
							<img
								src={getImageKitUrlWithTransform(recent.primary_image_url, 'tr=w-96,h-96,cm-pad_resize,bg-18181B,q-75,f-auto')}
								alt={recent.name}
								class="h-10 w-10 flex-shrink-0 rounded-lg bg-zinc-950 object-contain p-0.5"
							/>
						{:else}
							<div class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-xs text-zinc-500">
								GL
							</div>
						{/if}
						<div class="min-w-0">
							<p class="truncate text-xs font-semibold text-zinc-100">{recent.name}</p>
							<p class="text-[11px] font-bold text-red-400">{formatPrice(recent.min_price)}</p>
						</div>
					</a>
				{/each}
			</div>
		</section>
	{/if}

	<!-- Sugerencia si hay resultados fuera del filtro actual -->
	{#if hiddenSearchMatchesCount > 0}
		<button
			type="button"
			onclick={() => (activeFilter = 'todo')}
			class="flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-left text-xs text-zinc-200 hover:border-red-500/50"
		>
			<span>
				También hay <strong class="text-white">{hiddenSearchMatchesCount}</strong> coincidencia{hiddenSearchMatchesCount === 1 ? '' : 's'} en otras categorías
			</span>
			<span class="font-bold text-red-400">Ver todo →</span>
		</button>
	{/if}

	<!-- Lista principal -->
	{#if loading}
		<div class="space-y-2.5">
			{#each Array(6) as _}
				<div class="h-24 animate-pulse rounded-2xl border border-zinc-800/80 bg-zinc-900/60"></div>
			{/each}
		</div>
	{:else if errorMsg}
		<div class="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-center space-y-3">
			<p class="text-sm text-red-200">{errorMsg}</p>
			<button
				type="button"
				onclick={() => fetchCatalog(true)}
				class="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
			>
				Reintentar
			</button>
		</div>
	{:else if filteredItems.length === 0}
		<div class="rounded-2xl border border-dashed border-zinc-800 p-8 text-center space-y-2">
			<p class="text-sm font-semibold text-zinc-200">Sin resultados</p>
			<p class="text-xs text-zinc-500">
				Prueba con otro término o cambia al filtro "Todo".
			</p>
			{#if activeFilter !== 'todo'}
				<button
					type="button"
					onclick={() => (activeFilter = 'todo')}
					class="mt-2 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700"
				>
					Buscar en todo el catálogo
				</button>
			{/if}
		</div>
	{:else}
		<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
			{#each filteredItems as item (item.id)}
				{@const inQuoteQty = getQuoteQtyForProduct(item.id)}
				<a
					href="/app/equipo/{item.slug}"
					class="group flex items-stretch gap-3 rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-3 transition hover:border-zinc-700 hover:bg-zinc-900 active:scale-[0.995]"
				>
					<!-- Miniatura -->
					<div class="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 p-1">
						{#if item.primary_image_url}
							<img
								src={getImageKitUrlWithTransform(item.primary_image_url, 'tr=w-180,h-180,cm-pad_resize,bg-09090B,q-80,f-auto')}
								alt={item.name}
								loading="lazy"
								class="h-full w-full object-contain"
							/>
						{:else}
							<div class="flex h-full w-full items-center justify-center text-xs font-bold text-zinc-600">
								GL
							</div>
						{/if}
					</div>

					<!-- Información clave -->
					<div class="flex min-w-0 flex-1 flex-col justify-between">
						<div>
							<div class="flex items-center gap-1.5">
								<span
									class="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide {item.priority_group === 'maquinas'
										? 'bg-red-500/15 text-red-300'
										: 'bg-zinc-800 text-zinc-300'}"
								>
									{PRIORITY_GROUP_META[item.priority_group].shortLabel}
								</span>
								{#if item.subcategory_label && item.subcategory_label !== item.root_category_name}
									<span class="truncate text-[10px] text-zinc-500">
										{item.subcategory_label}
									</span>
								{/if}
							</div>

							<h2 class="mt-1 line-clamp-2 text-sm font-bold leading-snug text-white group-hover:text-red-300">
								{item.name}
							</h2>
						</div>

						<div class="mt-2 flex items-end justify-between gap-2">
							<div>
								<p class="text-sm font-extrabold text-white">
									{#if item.has_variants}
										<span class="text-[10px] font-medium text-zinc-400">Desde </span>
									{/if}
									{formatPrice(item.min_price)}
								</p>
								<div class="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
									<span class={item.stock_quantity > 0 ? 'text-emerald-400' : 'text-zinc-500'}>
										{item.stock_quantity > 0 ? `${item.stock_quantity} disp.` : 'Bajo pedido'}
									</span>
									{#if item.doc_count > 0}
										<span>📄 {item.doc_count}</span>
									{/if}
									{#if item.video_count > 0}
										<span>▶ {item.video_count}</span>
									{/if}
									{#if item.variant_count > 1}
										<span>{item.variant_count} var.</span>
									{/if}
								</div>
							</div>

							<div class="flex flex-shrink-0 items-center gap-1.5">
								<button
									type="button"
									onclick={(e) => handleQuickAddToQuote(e, item)}
									class="rounded-lg border px-2 py-1 text-[10px] font-bold transition {inQuoteQty > 0
										? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
										: 'border-red-500/60 bg-red-600/20 text-red-200 hover:bg-red-600 hover:text-white'}"
									title="Agregar a cotización rápida de WhatsApp"
								>
									{inQuoteQty > 0 ? `+ Cotiz. (${inQuoteQty})` : '+ Cotizar'}
								</button>
								<button
									type="button"
									onclick={(e) => quickCopyInfoLink(e, item)}
									class="rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1 text-[10px] font-semibold text-zinc-200 hover:border-red-500/60 hover:bg-zinc-700"
									title="Copiar enlace público /info/{item.slug}"
								>
									/info
								</button>
							</div>
						</div>
					</div>
				</a>
			{/each}
		</div>
	{/if}
</div>

{#if variantPickerItem}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Seleccionar variante para cotizar"
	>
		<button
			type="button"
			class="fixed inset-0 cursor-default"
			onclick={() => (variantPickerItem = null)}
			aria-label="Cerrar selector"
			tabindex="-1"
		></button>
		<div class="relative z-10 w-full max-w-sm rounded-t-2xl border border-zinc-800 bg-zinc-900 p-4 text-zinc-100 shadow-2xl sm:rounded-2xl">
			<div class="flex items-start justify-between gap-2 border-b border-zinc-800 pb-2.5">
				<div class="min-w-0">
					<p class="text-[10px] font-bold uppercase tracking-wider text-red-400">
						Agregar a cotización
					</p>
					<h3 class="truncate text-sm font-bold text-white">{variantPickerItem.name}</h3>
				</div>
				<button
					type="button"
					onclick={() => (variantPickerItem = null)}
					class="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
					aria-label="Cerrar"
				>
					✕
				</button>
			</div>
			<div class="mt-3 max-h-72 space-y-1.5 overflow-y-auto">
				{#each variantPickerItem.variant_options || [] as variant (variant.id)}
					<button
						type="button"
						onclick={() => variantPickerItem && pickVariantForQuote(variantPickerItem, variant)}
						class="flex w-full items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-left transition hover:border-red-500/60 hover:bg-zinc-950/60"
					>
						<div class="min-w-0">
							<p class="truncate text-xs font-semibold text-white">{variant.name}</p>
							{#if variant.sku}
								<p class="font-mono text-[10px] text-zinc-500">{variant.sku}</p>
							{/if}
						</div>
						<span class="flex-shrink-0 text-xs font-extrabold text-emerald-400">
							{formatPrice(variant.price)}
						</span>
					</button>
				{/each}
			</div>
		</div>
	</div>
{/if}

{#if toastMsg}
	<div class="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-white shadow-2xl">
		{toastMsg}
	</div>
{/if}
