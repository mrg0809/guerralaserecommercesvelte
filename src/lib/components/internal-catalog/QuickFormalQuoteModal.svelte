<script lang="ts">
	import { supabase } from '$lib/supabaseClient';
	import { formatPrice } from '$lib/utils';
	import { canShareFilesOnDevice } from '$lib/internal-catalog/shareActions';
	import type { QuotationExtraCostMode } from '$lib/types/quotationExtraCost';
	import type { InternalEquipmentDetail } from '$lib/internal-catalog/types';

	let {
		equipment,
		open = $bindable(false),
		onNotify
	}: {
		equipment: InternalEquipmentDetail;
		open: boolean;
		onNotify?: (msg: string) => void;
	} = $props();

	let selectedVariantId = $state<string>('');
	let quantity = $state<number>(1);
	let shippingMode = $state<QuotationExtraCostMode>('cost');
	let shippingCostInput = $state<string | number | null>('');
	let installationMode = $state<QuotationExtraCostMode>('na');
	let installationCostInput = $state<string | number | null>('');
	let customerName = $state<string>('');
	let notes = $state<string>('');
	let includeDetail = $state<boolean>(false);
	let pricesExcludeIva = $state<boolean>(false);
	let showExtraOptions = $state<boolean>(false);
	let generatingMode = $state<'download' | 'share' | null>(null);
	let errorMsg = $state<string>('');

	let initializedSlug = $state<string>('');
	const supportsNativeShare = $derived(canShareFilesOnDevice());

	$effect(() => {
		if (open && equipment.slug !== initializedSlug) {
			initializedSlug = equipment.slug;
			selectedVariantId = equipment.variants[0]?.id ?? '';
			quantity = 1;
			shippingMode = 'cost';
			shippingCostInput = '';
			installationMode = 'na';
			installationCostInput = '';
			customerName = '';
			notes = '';
			includeDetail = false;
			pricesExcludeIva = false;
			showExtraOptions = false;
			errorMsg = '';
		}
	});

	const selectedVariant = $derived(
		equipment.variants.find((v) => v.id === selectedVariantId) ?? null
	);

	const unitPrice = $derived(Number(selectedVariant?.price ?? equipment.base_price ?? 0));
	const shippingAmount = $derived(
		shippingMode === 'cost' ? Math.max(0, Number(shippingCostInput) || 0) : 0
	);
	const installationAmount = $derived(
		installationMode === 'cost' ? Math.max(0, Number(installationCostInput) || 0) : 0
	);
	const estimatedTotal = $derived(
		unitPrice * Math.max(1, Math.floor(quantity || 1)) + shippingAmount + installationAmount
	);

	function close() {
		if (generatingMode) return;
		open = false;
	}

	async function generatePdf(action: 'download' | 'share') {
		errorMsg = '';

		if (shippingMode === 'cost' && String(shippingCostInput ?? '').trim() === '') {
			errorMsg = 'Ingresa el estimado de envío (o elige "Incluido" / "Sin envío").';
			return;
		}

		generatingMode = action;
		try {
			const {
				data: { session }
			} = await supabase.auth.getSession();

			if (!session?.access_token) {
				errorMsg = 'Tu sesión expiró. Vuelve a iniciar sesión.';
				return;
			}

			const res = await fetch('/api/catalogo-interno/cotizacion-rapida', {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${session.access_token}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					productId: equipment.id,
					slug: equipment.slug,
					variantId: selectedVariantId || undefined,
					quantity: Math.max(1, Math.floor(quantity || 1)),
					shippingMode,
					shippingCost: shippingAmount,
					installationMode,
					installationCost: installationAmount,
					customerName: customerName.trim() || undefined,
					notes: notes.trim() || undefined,
					includeDetail,
					pricesExcludeIva,
					validityDays: 15
				})
			});

			if (!res.ok) {
				const errPayload = await res.json().catch(() => null);
				errorMsg = errPayload?.error || 'No se pudo generar la cotización PDF.';
				return;
			}

			const filename =
				res.headers.get('X-Quotation-Filename') || `Cotizacion-${equipment.slug}.pdf`;
			const blob = await res.blob();

			if (action === 'share' && typeof navigator !== 'undefined' && navigator.canShare) {
				const file = new File([blob], filename, { type: 'application/pdf' });
				if (navigator.canShare({ files: [file] })) {
					try {
						await navigator.share({
							title: `Cotización ${equipment.name}`,
							text: `Te comparto la cotización formal de ${equipment.name} - Guerra Láser.`,
							files: [file]
						});
						onNotify?.('Cotización PDF compartida');
						open = false;
						return;
					} catch (shareErr: any) {
						if (shareErr?.name === 'AbortError') {
							return;
						}
						// Fallback a descarga directa
					}
				}
			}

			// Descarga directa del PDF
			const blobUrl = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = blobUrl;
			link.download = filename;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

			onNotify?.('Cotización PDF descargada');
			open = false;
		} catch {
			errorMsg = 'Error de conexión al generar el PDF. Intenta de nuevo.';
		} finally {
			generatingMode = null;
		}
	}
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Cotización rápida formal"
	>
		<!-- Backdrop click -->
		<button
			type="button"
			class="fixed inset-0 cursor-default"
			onclick={close}
			aria-label="Cerrar ventana"
			tabindex="-1"
		></button>

		<div class="relative z-10 max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-zinc-800 bg-zinc-900 p-4 text-zinc-100 shadow-2xl sm:rounded-2xl sm:p-5">
			<!-- Cabecera -->
			<div class="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
				<div class="min-w-0">
					<p class="text-[11px] font-semibold uppercase tracking-wider text-red-400">
						PDF oficial Guerra Láser
					</p>
					<h2 class="truncate text-base font-bold text-white">Cotización rápida formal</h2>
					<p class="truncate text-xs text-zinc-400">{equipment.name}</p>
				</div>
				<button
					type="button"
					onclick={close}
					class="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
					aria-label="Cerrar"
				>
					✕
				</button>
			</div>

			<div class="mt-4 space-y-4">
				{#if errorMsg}
					<div class="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
						{errorMsg}
					</div>
				{/if}

				<!-- Variante (si tiene) + Cantidad -->
				<div class="grid grid-cols-1 gap-3 {equipment.variants.length > 0 ? 'sm:grid-cols-3' : ''}">
					{#if equipment.variants.length > 0}
						<div class="sm:col-span-2 space-y-1">
							<label for="qq-variant" class="block text-xs font-semibold text-zinc-300">
								Variante / configuración
							</label>
							<select
								id="qq-variant"
								bind:value={selectedVariantId}
								class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-red-500 focus:outline-none"
							>
								{#each equipment.variants as v (v.id)}
									<option value={v.id}>
										{v.name} — {formatPrice(v.price)}
									</option>
								{/each}
							</select>
						</div>
					{/if}

					<div class="space-y-1">
						<label for="qq-qty" class="block text-xs font-semibold text-zinc-300">
							Cantidad
						</label>
						<input
							id="qq-qty"
							type="number"
							min="1"
							max="99"
							bind:value={quantity}
							class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-red-500 focus:outline-none"
						/>
					</div>
				</div>

				<!-- Estimado de envío (campo principal solicitado) -->
				<div class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2.5">
					<p class="text-xs font-bold text-white">Estimado de envío</p>
					<div class="grid grid-cols-3 gap-1.5">
						<button
							type="button"
							onclick={() => (shippingMode = 'cost')}
							class="rounded-lg border px-2 py-2 text-[11px] font-semibold transition {shippingMode === 'cost'
								? 'border-red-500 bg-red-600/20 text-red-200'
								: 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'}"
						>
							Costo ($)
						</button>
						<button
							type="button"
							onclick={() => (shippingMode = 'included')}
							class="rounded-lg border px-2 py-2 text-[11px] font-semibold transition {shippingMode === 'included'
								? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
								: 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'}"
						>
							Incluido
						</button>
						<button
							type="button"
							onclick={() => (shippingMode = 'na')}
							class="rounded-lg border px-2 py-2 text-[11px] font-semibold transition {shippingMode === 'na'
								? 'border-zinc-500 bg-zinc-800 text-white'
								: 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'}"
						>
							Sin envío
						</button>
					</div>

					{#if shippingMode === 'cost'}
						<div class="relative">
							<span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-zinc-400">
								$
							</span>
							<input
								type="number"
								inputmode="decimal"
								min="0"
								step="50"
								bind:value={shippingCostInput}
								placeholder="Ej. 2500"
								class="w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 pl-7 pr-14 text-sm font-semibold text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none focus:ring-1 focus:ring-red-500"
							/>
							<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-zinc-500">
								MXN
							</span>
						</div>
					{/if}
				</div>

				<!-- Cliente opcional -->
				<div class="space-y-1">
					<label for="qq-client" class="block text-xs font-semibold text-zinc-300">
						Nombre del cliente <span class="font-normal text-zinc-500">(opcional)</span>
					</label>
					<input
						id="qq-client"
						type="text"
						bind:value={customerName}
						placeholder="Ej. Juan Pérez / Taller Gráfico"
						class="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none"
					/>
				</div>

				<!-- Opciones adicionales colapsables -->
				<div>
					<button
						type="button"
						onclick={() => (showExtraOptions = !showExtraOptions)}
						class="text-xs font-semibold text-zinc-400 hover:text-zinc-200"
					>
						{showExtraOptions ? '▾ Ocultar opciones extra' : '▸ Más opciones (instalación, notas, IVA)'}
					</button>

					{#if showExtraOptions}
						<div class="mt-2.5 space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
							<div class="space-y-1.5">
								<p class="text-[11px] font-semibold text-zinc-300">Instalación</p>
								<div class="grid grid-cols-3 gap-1.5">
									<button
										type="button"
										onclick={() => (installationMode = 'na')}
										class="rounded-lg border px-2 py-1.5 text-[11px] font-medium {installationMode === 'na'
											? 'border-zinc-500 bg-zinc-800 text-white'
											: 'border-zinc-800 bg-zinc-900 text-zinc-400'}"
									>
										N/A
									</button>
									<button
										type="button"
										onclick={() => (installationMode = 'included')}
										class="rounded-lg border px-2 py-1.5 text-[11px] font-medium {installationMode === 'included'
											? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
											: 'border-zinc-800 bg-zinc-900 text-zinc-400'}"
									>
										Incluida
									</button>
									<button
										type="button"
										onclick={() => (installationMode = 'cost')}
										class="rounded-lg border px-2 py-1.5 text-[11px] font-medium {installationMode === 'cost'
											? 'border-red-500 bg-red-600/20 text-red-200'
											: 'border-zinc-800 bg-zinc-900 text-zinc-400'}"
									>
										Costo ($)
									</button>
								</div>
								{#if installationMode === 'cost'}
									<input
										type="number"
										inputmode="decimal"
										min="0"
										step="100"
										bind:value={installationCostInput}
										placeholder="Costo instalación MXN"
										class="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
									/>
								{/if}
							</div>

							<div class="space-y-1">
								<label for="qq-notes" class="block text-[11px] font-semibold text-zinc-300">
									Notas adicionales
								</label>
								<textarea
									id="qq-notes"
									rows="2"
									bind:value={notes}
									placeholder="Tiempo de entrega, promociones o comentarios..."
									class="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
								></textarea>
							</div>

							<div class="space-y-1.5 text-xs text-zinc-300">
								<label class="flex items-center gap-2">
									<input type="checkbox" bind:checked={includeDetail} />
									<span>Incluir descripción del equipo en el PDF</span>
								</label>
								<label class="flex items-center gap-2">
									<input type="checkbox" bind:checked={pricesExcludeIva} />
									<span>Desglosar subtotal sin IVA + IVA (16%)</span>
								</label>
							</div>
						</div>
					{/if}
				</div>

				<!-- Resumen de total -->
				<div class="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5">
					<span class="text-xs text-zinc-400">Total estimado (IVA incl.)</span>
					<span class="text-base font-extrabold text-white">
						{formatPrice(estimatedTotal)} MXN
					</span>
				</div>

				<!-- Botones de acción -->
				<div class="grid gap-2 {supportsNativeShare ? 'grid-cols-2' : 'grid-cols-1'}">
					<button
						type="button"
						disabled={generatingMode !== null}
						onclick={() => generatePdf('download')}
						class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-3 text-xs font-bold text-white transition hover:bg-red-500 active:scale-[0.99] disabled:opacity-50"
					>
						<span>{generatingMode === 'download' ? 'Generando PDF...' : '⬇ Descargar PDF'}</span>
					</button>

					{#if supportsNativeShare}
						<button
							type="button"
							disabled={generatingMode !== null}
							onclick={() => generatePdf('share')}
							class="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-4 py-3 text-xs font-bold text-zinc-950 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-50"
						>
							<span>{generatingMode === 'share' ? 'Preparando...' : '📤 Compartir PDF'}</span>
						</button>
					{/if}
				</div>
			</div>
		</div>
	</div>
{/if}
