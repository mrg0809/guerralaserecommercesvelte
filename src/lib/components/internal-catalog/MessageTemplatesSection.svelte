<script lang="ts">
	import type {
		EquipmentVariant,
		InternalEquipmentDetail,
		MessageTemplate
	} from '$lib/internal-catalog/types';
	import { interpolateTemplate } from '$lib/internal-catalog/templateVariables';
	import {
		buildWhatsAppShareUrl,
		copyTextToClipboard
	} from '$lib/internal-catalog/shareActions';
	import { formatPrice } from '$lib/utils';

	let {
		equipment,
		pdfUrl = null,
		manualUrl = null,
		onNotify
	}: {
		equipment: InternalEquipmentDetail;
		pdfUrl?: string | null;
		manualUrl?: string | null;
		onNotify?: (msg: string) => void;
	} = $props();

	let selectedVariantId = $state<string>('');
	let copiedId = $state<string | null>(null);

	const selectedVariant = $derived<EquipmentVariant | null>(
		equipment.variants.find((v) => v.id === selectedVariantId) ?? null
	);

	const origin = $derived(
		typeof window !== 'undefined' ? window.location.origin : 'https://guerralaser.com'
	);

	function resolveMessage(tpl: MessageTemplate): string {
		return interpolateTemplate(tpl.contenido, {
			name: equipment.name,
			slug: equipment.slug,
			sku: equipment.sku,
			basePrice: equipment.base_price,
			minPrice: equipment.min_price,
			variants: equipment.variants,
			selectedVariant,
			origin,
			pdfUrl,
			manualUrl
		});
	}

	async function handleCopy(tpl: MessageTemplate) {
		const text = resolveMessage(tpl);
		const ok = await copyTextToClipboard(text);
		if (ok) {
			copiedId = tpl.id;
			onNotify?.(`Mensaje "${tpl.titulo}" copiado`);
			setTimeout(() => {
				if (copiedId === tpl.id) copiedId = null;
			}, 2000);
		} else {
			onNotify?.('No se pudo copiar al portapapeles');
		}
	}

	function categoryLabel(cat: string): string {
		const map: Record<string, string> = {
			ventas: 'Ventas',
			cotizacion: 'Cotización',
			instalacion: 'Instalación',
			soporte: 'Soporte',
			seguimiento: 'Seguimiento',
			general: 'General'
		};
		return map[cat] || cat;
	}
</script>

<div class="space-y-3">
	{#if equipment.variants.length > 0}
		<div class="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
			<p class="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
				Precio usado en {'{precio}'} (opcional):
			</p>
			<div class="flex flex-wrap gap-1.5">
				<button
					type="button"
					onclick={() => (selectedVariantId = '')}
					class="rounded-lg border px-2.5 py-1 text-xs font-medium transition {selectedVariantId === ''
						? 'border-red-500 bg-red-500/15 text-red-200'
						: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'}"
				>
					Desde {formatPrice(equipment.min_price)}
				</button>
				{#each equipment.variants as variant (variant.id)}
					<button
						type="button"
						onclick={() => (selectedVariantId = variant.id)}
						class="rounded-lg border px-2.5 py-1 text-xs font-medium transition {selectedVariantId === variant.id
							? 'border-red-500 bg-red-500/15 text-red-200'
							: 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'}"
					>
						{variant.name} · {formatPrice(variant.price)}
					</button>
				{/each}
			</div>
		</div>
	{/if}

	{#if equipment.templates.length === 0}
		<p class="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
			Aún no hay plantillas de mensajes configuradas para este equipo.
		</p>
	{:else}
		<div class="space-y-3">
			{#each equipment.templates as tpl (tpl.id)}
				{@const resolved = resolveMessage(tpl)}
				<article class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-3">
					<div class="flex items-start justify-between gap-2">
						<div>
							<h4 class="text-sm font-semibold text-white">{tpl.titulo}</h4>
							<div class="mt-1 flex flex-wrap items-center gap-1.5">
								<span class="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-300">
									{categoryLabel(tpl.categoria)}
								</span>
								{#if tpl.equipo_id}
									<span class="rounded bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-300">
										Específica
									</span>
								{:else}
									<span class="rounded bg-zinc-800/70 px-2 py-0.5 text-[10px] text-zinc-400">
										Global
									</span>
								{/if}
							</div>
						</div>
					</div>

					<pre class="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-zinc-800/80 bg-zinc-900/90 p-3 font-sans text-xs leading-relaxed text-zinc-200">{resolved}</pre>

					<div class="grid grid-cols-2 gap-2">
						<button
							type="button"
							onclick={() => handleCopy(tpl)}
							class="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition active:scale-[0.99] {copiedId === tpl.id
								? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
								: 'border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700'}"
						>
							{#if copiedId === tpl.id}
								<span>✓ Copiado</span>
							{:else}
								<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
									<rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
									<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
								</svg>
								<span>Copiar mensaje</span>
							{/if}
						</button>

						<a
							href={buildWhatsAppShareUrl(resolved)}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-xs font-bold text-zinc-950 transition hover:brightness-105 active:scale-[0.99]"
						>
							<svg class="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
								<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884" />
							</svg>
							<span>Abrir en WhatsApp</span>
						</a>
					</div>
				</article>
			{/each}
		</div>
	{/if}
</div>
