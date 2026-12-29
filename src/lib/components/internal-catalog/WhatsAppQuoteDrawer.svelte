<script lang="ts">
	import { onMount } from 'svelte';
	import {
		buildWhatsAppQuoteMessage,
		QUOTE_TITLE_PRESETS,
		quoteCart,
		quoteDrawerOpen,
		SHIPPING_OPTIONS,
		type QuoteCartItem,
		type QuoteShippingOption,
		type QuoteUnitType
	} from '$lib/internal-catalog/quoteCartStore';
	import {
		buildWhatsAppShareUrl,
		copyTextToClipboard
	} from '$lib/internal-catalog/shareActions';
	import { formatPrice } from '$lib/utils';

	let items = $state<QuoteCartItem[]>([]);
	let isOpen = $state(false);
	let step = $state<'items' | 'finalize'>('items');

	// Opciones de finalización
	let quoteTitle = $state<string>(QUOTE_TITLE_PRESETS[0]);
	let statusText = $state<string>('Refacciones y servicios disponibles.');
	let shippingOption = $state<QuoteShippingOption>('fedex');
	let shippingCostInput = $state<string | number | null>('');
	let withInvoice = $state<boolean>(true);

	// Concepto manual (p. ej. servicio técnico o pieza especial)
	let showCustomForm = $state(false);
	let customName = $state('');
	let customQty = $state<string | number>(1);
	let customPrice = $state<string | number>('');
	let customUnit = $state<QuoteUnitType>('unidad');

	let copied = $state(false);
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | null = null;

	onMount(() => {
		quoteCart.init();
		const unsubItems = quoteCart.subscribe((val) => {
			items = val;
			if (val.length === 0 && step === 'finalize') {
				step = 'items';
			}
		});
		const unsubOpen = quoteDrawerOpen.subscribe((val) => {
			isOpen = val;
			if (val && items.length === 0) {
				step = 'items';
			}
		});
		return () => {
			unsubItems();
			unsubOpen();
		};
	});

	function showToast(msg: string) {
		toast = msg;
		if (toastTimer) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toast = '';
		}, 2400);
	}

	const itemsSubtotal = $derived(
		items.reduce(
			(sum, item) =>
				sum + Math.max(0, Number(item.quantity) || 0) * Math.max(0, Number(item.unitPrice) || 0),
			0
		)
	);

	const effectiveShippingCost = $derived(
		shippingOption === 'pickup' ? 0 : Math.max(0, Number(shippingCostInput) || 0)
	);

	const grandTotal = $derived(itemsSubtotal + effectiveShippingCost);

	const whatsappMessage = $derived(
		buildWhatsAppQuoteMessage({
			items,
			title: quoteTitle,
			statusText,
			shippingOption,
			shippingCost: effectiveShippingCost,
			withInvoice
		})
	);

	function openDrawer(initialStep: 'items' | 'finalize' = 'items') {
		step = initialStep;
		quoteDrawerOpen.set(true);
	}

	function closeDrawer() {
		quoteDrawerOpen.set(false);
	}

	function adjustQty(item: QuoteCartItem, delta: number) {
		const next = Math.max(0.5, Number(((Number(item.quantity) || 0) + delta).toFixed(2)));
		quoteCart.updateItem(item.uid, { quantity: next });
	}

	function handleQtyInput(uid: string, raw: string) {
		const parsed = Number(raw);
		if (Number.isFinite(parsed) && parsed >= 0) {
			quoteCart.updateItem(uid, { quantity: parsed });
		}
	}

	function handlePriceInput(uid: string, raw: string) {
		const parsed = Number(raw);
		if (Number.isFinite(parsed) && parsed >= 0) {
			quoteCart.updateItem(uid, { unitPrice: parsed });
		}
	}

	function addManualConcept(e: Event) {
		e.preventDefault();
		const name = customName.trim();
		const qty = Number(customQty) || 1;
		const price = Number(customPrice) || 0;
		if (!name) return;

		quoteCart.addCustomItem({
			name,
			quantity: qty,
			unitPrice: price,
			unitType: customUnit
		});

		customName = '';
		customQty = 1;
		customPrice = '';
		customUnit = 'unidad';
		showCustomForm = false;
		showToast('Concepto agregado a la cotización');
	}

	async function handleCopyMessage() {
		const ok = await copyTextToClipboard(whatsappMessage);
		if (ok) {
			copied = true;
			showToast('Cotización copiada al portapapeles');
			setTimeout(() => (copied = false), 2200);
		} else {
			showToast('No se pudo copiar el mensaje');
		}
	}

	function handleClearCart() {
		if (!confirm('¿Vaciar todos los productos de esta cotización?')) return;
		quoteCart.clear();
		shippingCostInput = '';
		step = 'items';
		closeDrawer();
		showToast('Cotización vaciada');
	}
</script>

<!-- Barra flotante inferior cuando hay artículos en cotización -->
{#if items.length > 0 && !isOpen}
	<div class="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800 bg-zinc-950/95 px-3.5 py-2.5 backdrop-blur-md">
		<div class="mx-auto flex max-w-4xl items-center justify-between gap-3">
			<button
				type="button"
				onclick={() => openDrawer('items')}
				class="flex min-w-0 items-center gap-2.5 text-left"
			>
				<span class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-red-600 text-sm font-extrabold text-white">
					{items.length}
				</span>
				<div class="min-w-0">
					<p class="truncate text-xs font-bold text-white">
						Cotización WhatsApp ({items.length} {items.length === 1 ? 'concepto' : 'conceptos'})
					</p>
					<p class="text-xs font-semibold text-emerald-400">
						Subtotal: {formatPrice(itemsSubtotal)}
					</p>
				</div>
			</button>

			<button
				type="button"
				onclick={() => openDrawer('finalize')}
				class="flex-shrink-0 rounded-xl bg-[#25D366] px-4 py-2.5 text-xs font-extrabold text-zinc-950 shadow-lg transition hover:brightness-105 active:scale-[0.99]"
			>
				Finalizar y enviar →
			</button>
		</div>
	</div>
{/if}

<!-- Drawer / Modal de Cotización WhatsApp -->
{#if isOpen}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Cotización rápida por WhatsApp"
	>
		<button
			type="button"
			class="fixed inset-0 cursor-default"
			onclick={closeDrawer}
			aria-label="Cerrar cotización"
			tabindex="-1"
		></button>

		<div class="relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl sm:rounded-2xl">
			<!-- Header -->
			<div class="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
				<div>
					<p class="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
						Cotización WhatsApp · Guerra Láser
					</p>
					<h2 class="text-sm font-bold text-white sm:text-base">
						{step === 'items'
							? `1. Productos y servicios (${items.length})`
							: '2. Envío y mensaje listo para WhatsApp'}
					</h2>
				</div>
				<button
					type="button"
					onclick={closeDrawer}
					class="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
					aria-label="Cerrar"
				>
					✕
				</button>
			</div>

			<!-- Tabs rápidas de paso -->
			<div class="grid grid-cols-2 border-b border-zinc-800 bg-zinc-950/60 text-xs font-semibold">
				<button
					type="button"
					onclick={() => (step = 'items')}
					class="py-2.5 transition {step === 'items'
						? 'border-b-2 border-red-500 text-white'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					1. Productos ({items.length})
				</button>
				<button
					type="button"
					disabled={items.length === 0}
					onclick={() => (step = 'finalize')}
					class="py-2.5 transition disabled:opacity-40 {step === 'finalize'
						? 'border-b-2 border-[#25D366] text-emerald-300'
						: 'text-zinc-400 hover:text-zinc-200'}"
				>
					2. Envío y generar WA
				</button>
			</div>

			<!-- Contenido scrolleable -->
			<div class="flex-1 space-y-3 overflow-y-auto p-4">
				{#if step === 'items'}
					{#if items.length === 0}
						<div class="rounded-xl border border-dashed border-zinc-800 p-6 text-center space-y-2">
							<p class="text-sm font-semibold text-zinc-200">Tu cotización está vacía</p>
							<p class="text-xs text-zinc-400">
								Usa el botón <strong class="text-white">+ Cotizar</strong> en las tarjetas de productos o agrega un servicio manual abajo.
							</p>
						</div>
					{:else}
						<div class="space-y-2.5">
							{#each items as item (item.uid)}
								{@const lineSubtotal =
									Math.max(0, Number(item.quantity) || 0) *
									Math.max(0, Number(item.unitPrice) || 0)}
								<div class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 space-y-2.5">
									<div class="flex items-start justify-between gap-2">
										<input
											type="text"
											value={item.name}
											oninput={(e) =>
												quoteCart.updateItem(item.uid, {
													name: (e.currentTarget as HTMLInputElement).value
												})}
											class="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-xs font-bold text-white hover:border-zinc-800 focus:border-zinc-700 focus:bg-zinc-900 focus:outline-none"
										/>
										<button
											type="button"
											onclick={() => quoteCart.removeItem(item.uid)}
											class="flex-shrink-0 rounded-md px-1.5 py-0.5 text-xs text-zinc-500 hover:bg-red-500/15 hover:text-red-400"
											title="Quitar"
										>
											✕
										</button>
									</div>

									<div class="grid grid-cols-12 items-end gap-2">
										<!-- Cantidad (soporta decimales como 3.5) -->
										<div class="col-span-5 space-y-1">
											<span class="block text-[10px] font-semibold text-zinc-400">
												Cantidad (decimales ok)
											</span>
											<div class="flex items-center rounded-lg border border-zinc-800 bg-zinc-900">
												<button
													type="button"
													onclick={() => adjustQty(item, -1)}
													class="px-2 py-1.5 text-xs font-bold text-zinc-300 hover:text-white"
													aria-label="Disminuir"
												>
													−
												</button>
												<input
													type="number"
													step="any"
													min="0.1"
													inputmode="decimal"
													value={item.quantity}
													oninput={(e) =>
														handleQtyInput(
															item.uid,
															(e.currentTarget as HTMLInputElement).value
														)}
													class="w-full bg-transparent text-center text-xs font-bold text-white focus:outline-none"
												/>
												<button
													type="button"
													onclick={() => adjustQty(item, 1)}
													class="px-2 py-1.5 text-xs font-bold text-zinc-300 hover:text-white"
													aria-label="Aumentar"
												>
													+
												</button>
											</div>
										</div>

										<!-- Precio unitario / metro -->
										<div class="col-span-4 space-y-1">
											<span class="block text-[10px] font-semibold text-zinc-400">
												{item.unitType === 'metro' ? 'Precio/metro' : 'Precio unit.'}
											</span>
											<div class="relative">
												<span class="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500">
													$
												</span>
												<input
													type="number"
													step="any"
													min="0"
													inputmode="decimal"
													value={item.unitPrice}
													oninput={(e) =>
														handlePriceInput(
															item.uid,
															(e.currentTarget as HTMLInputElement).value
														)}
													class="w-full rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 pl-5 pr-2 text-xs font-semibold text-white focus:border-red-500 focus:outline-none"
												/>
											</div>
										</div>

										<!-- Unidad vs Metro -->
										<div class="col-span-3 space-y-1">
											<span class="block text-[10px] font-semibold text-zinc-400">Tipo</span>
											<button
												type="button"
												onclick={() =>
													quoteCart.updateItem(item.uid, {
														unitType: item.unitType === 'metro' ? 'unidad' : 'metro'
													})}
												class="w-full rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition {item.unitType === 'metro'
													? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
													: 'border-zinc-700 bg-zinc-800 text-zinc-200'}"
												title="Cambiar entre unidad y metro"
											>
												{item.unitType === 'metro' ? 'Metro' : 'Unidad'}
											</button>
										</div>
									</div>

									<div class="flex items-center justify-between border-t border-zinc-800/70 pt-2 text-xs">
										<span class="text-zinc-500">Subtotal línea</span>
										<span class="font-bold text-zinc-100">{formatPrice(lineSubtotal)}</span>
									</div>
								</div>
							{/each}
						</div>
					{/if}

					<!-- Agregar servicio / concepto manual -->
					<div class="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
						{#if !showCustomForm}
							<button
								type="button"
								onclick={() => (showCustomForm = true)}
								class="w-full text-center text-xs font-semibold text-zinc-300 hover:text-white"
							>
								+ Agregar servicio o concepto manual (ej. instalación, metro de banda)
							</button>
						{:else}
							<form onsubmit={addManualConcept} class="space-y-2.5">
								<div class="flex items-center justify-between">
									<span class="text-xs font-bold text-white">Nuevo concepto / servicio</span>
									<button
										type="button"
										onclick={() => (showCustomForm = false)}
										class="text-[11px] text-zinc-400 hover:text-white"
									>
										Cancelar
									</button>
								</div>
								<input
									type="text"
									required
									bind:value={customName}
									placeholder="Ej. Banda dentada de 20 mm / Servicio técnico"
									class="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
								/>
								<div class="grid grid-cols-3 gap-2">
									<input
										type="number"
										step="any"
										min="0.1"
										required
										bind:value={customQty}
										placeholder="Cant."
										class="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
									/>
									<input
										type="number"
										step="any"
										min="0"
										required
										bind:value={customPrice}
										placeholder="Precio $"
										class="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-xs text-white"
									/>
									<select
										bind:value={customUnit}
										class="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-xs text-white"
									>
										<option value="unidad">Unidad</option>
										<option value="metro">Metro</option>
									</select>
								</div>
								<button
									type="submit"
									class="w-full rounded-lg bg-zinc-100 py-2 text-xs font-bold text-zinc-950 hover:bg-white"
								>
									Agregar concepto
								</button>
							</form>
						{/if}
					</div>
				{:else}
					<!-- PASO 2: Envío o Recogida en bodega + Vista previa WhatsApp -->
					<div class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-3">
						<p class="text-xs font-bold text-white">Modalidad de entrega / paquetería</p>

						<div class="grid grid-cols-2 gap-2">
							{#each SHIPPING_OPTIONS as opt (opt.key)}
								<button
									type="button"
									onclick={() => (shippingOption = opt.key)}
									class="rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition {shippingOption === opt.key
										? opt.key === 'pickup'
											? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
											: 'border-red-500 bg-red-500/15 text-red-200'
										: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'}"
								>
									{opt.label}
								</button>
							{/each}
						</div>

						{#if shippingOption !== 'pickup'}
							<div class="space-y-1">
								<label for="wa-ship-cost" class="block text-xs font-semibold text-zinc-300">
									Costo de envío ({SHIPPING_OPTIONS.find((o) => o.key === shippingOption)?.label})
								</label>
								<div class="relative">
									<span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-zinc-400">
										$
									</span>
									<input
										id="wa-ship-cost"
										type="number"
										inputmode="decimal"
										min="0"
										step="10"
										bind:value={shippingCostInput}
										placeholder="Ej. 300"
										class="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 pl-7 pr-14 text-sm font-bold text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
									/>
									<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-zinc-500">
										MXN
									</span>
								</div>
							</div>
						{/if}
					</div>

					<!-- Facturación (define cuenta bancaria BBVA vs Banamex) -->
					<div class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2.5">
						<p class="text-xs font-bold text-white">Facturación / cuenta de pago</p>
						<div class="grid grid-cols-2 gap-2">
							<button
								type="button"
								onclick={() => (withInvoice = true)}
								class="rounded-xl border px-3 py-2.5 text-left transition {withInvoice
									? 'border-sky-500 bg-sky-500/15 text-sky-200'
									: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'}"
							>
								<p class="text-xs font-bold">Con factura</p>
								<p class="text-[10px] opacity-80">BBVA · Luis Enrique Guerra</p>
							</button>
							<button
								type="button"
								onclick={() => (withInvoice = false)}
								class="rounded-xl border px-3 py-2.5 text-left transition {!withInvoice
									? 'border-amber-500 bg-amber-500/15 text-amber-200'
									: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'}"
							>
								<p class="text-xs font-bold">Sin factura</p>
								<p class="text-[10px] opacity-80">Banamex · Karen Andrea Guerra</p>
							</button>
						</div>
					</div>

					<!-- Título y estatus editables -->
					<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
						<div class="space-y-1">
							<label for="wa-quote-title" class="block text-[11px] font-semibold text-zinc-400">
								Encabezado
							</label>
							<select
								id="wa-quote-title"
								bind:value={quoteTitle}
								class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-red-500 focus:outline-none"
							>
								{#each QUOTE_TITLE_PRESETS as preset (preset)}
									<option value={preset}>{preset}</option>
								{/each}
							</select>
						</div>

						<div class="space-y-1">
							<label for="wa-quote-status" class="block text-[11px] font-semibold text-zinc-400">
								Estatus
							</label>
							<input
								id="wa-quote-status"
								type="text"
								bind:value={statusText}
								class="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-red-500 focus:outline-none"
							/>
						</div>
					</div>

					<!-- Vista previa exacta del mensaje de WhatsApp -->
					<div class="space-y-1.5">
						<div class="flex items-center justify-between">
							<span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
								Vista previa del mensaje
							</span>
							<span class="text-xs font-extrabold text-emerald-400">
								Total: {formatPrice(grandTotal)} MXN
							</span>
						</div>
						<pre class="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-sans text-xs leading-relaxed text-zinc-200">{whatsappMessage}</pre>
					</div>
				{/if}
			</div>

			<!-- Footer de acciones -->
			<div class="border-t border-zinc-800 bg-zinc-950/90 p-3.5">
				{#if step === 'items'}
					<div class="flex items-center justify-between gap-2">
						<div>
							{#if items.length > 0}
								<button
									type="button"
									onclick={handleClearCart}
									class="text-xs font-semibold text-zinc-500 hover:text-red-400"
								>
									Vaciar
								</button>
							{/if}
						</div>

						<div class="flex items-center gap-3">
							<div class="text-right">
								<p class="text-[10px] text-zinc-400">Subtotal</p>
								<p class="text-sm font-extrabold text-white">{formatPrice(itemsSubtotal)}</p>
							</div>
							<button
								type="button"
								disabled={items.length === 0}
								onclick={() => (step = 'finalize')}
								class="rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-500 disabled:opacity-40"
							>
								Finalizar y envío →
							</button>
						</div>
					</div>
				{:else}
					<div class="space-y-2">
						<div class="grid grid-cols-2 gap-2">
							<button
								type="button"
								onclick={handleCopyMessage}
								class="inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-bold transition {copied
									? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
									: 'border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700'}"
							>
								<span>{copied ? '✓ Copiado' : '📋 Copiar mensaje'}</span>
							</button>

							<a
								href={buildWhatsAppShareUrl(whatsappMessage)}
								target="_blank"
								rel="noopener noreferrer"
								class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-3 text-xs font-extrabold text-zinc-950 transition hover:brightness-105"
							>
								<span>💬 Abrir en WhatsApp</span>
							</a>
						</div>

						<div class="flex items-center justify-between pt-0.5 text-[11px]">
							<button
								type="button"
								onclick={() => (step = 'items')}
								class="font-semibold text-zinc-400 hover:text-white"
							>
								← Editar productos
							</button>
							<button
								type="button"
								onclick={handleClearCart}
								class="font-semibold text-zinc-500 hover:text-red-400"
							>
								Limpiar cotización
							</button>
						</div>
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}

{#if toast}
	<div class="fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-white shadow-2xl">
		{toast}
	</div>
{/if}
