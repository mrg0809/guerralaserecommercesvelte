<script lang="ts">
	import type { InternalEquipmentDetail } from '$lib/internal-catalog/types';
	import {
		canShareFilesOnDevice,
		copyImageToClipboard,
		copyTextToClipboard,
		shareImagePack
	} from '$lib/internal-catalog/shareActions';
	import { getImageKitUrlWithTransform } from '$lib/storage';

	let {
		equipment,
		onNotify
	}: {
		equipment: InternalEquipmentDetail;
		onNotify?: (msg: string) => void;
	} = $props();

	const images = $derived(
		equipment.media.filter((m) => !m.media_type || m.media_type === 'image')
	);

	let selectedIds = $state<string[]>([]);
	let initializedForSlug = $state('');
	let sharingPack = $state(false);
	let copyingImageId = $state<string | null>(null);
	let supportsFilesShare = $state(false);

	$effect(() => {
		supportsFilesShare = canShareFilesOnDevice();
	});

	$effect(() => {
		if (equipment.slug !== initializedForSlug) {
			initializedForSlug = equipment.slug;
			selectedIds = images.slice(0, 5).map((img) => img.id);
		}
	});

	const publicInfoUrl = $derived(
		typeof window !== 'undefined'
			? `${window.location.origin}/info/${equipment.slug}`
			: `https://guerralaser.com/info/${equipment.slug}`
	);

	function toggleSelect(id: string) {
		if (selectedIds.includes(id)) {
			selectedIds = selectedIds.filter((item) => item !== id);
			return;
		}
		if (selectedIds.length >= 5) {
			onNotify?.('Máximo 5 fotos por paquete para envío rápido');
			return;
		}
		selectedIds = [...selectedIds, id];
	}

	async function handleSharePack() {
		const urls = images
			.filter((img) => selectedIds.includes(img.id))
			.map((img) => img.url);

		if (urls.length === 0) {
			onNotify?.('Selecciona al menos 1 foto para compartir');
			return;
		}

		sharingPack = true;
		try {
			const result = await shareImagePack({
				imageUrls: urls,
				title: equipment.name,
				text: `${equipment.name}\nFicha y detalles: ${publicInfoUrl}`,
				fallbackUrl: publicInfoUrl,
				slug: equipment.slug
			});
			onNotify?.(result.message);
		} finally {
			sharingPack = false;
		}
	}

	async function handleCopySingleImage(id: string, url: string) {
		copyingImageId = id;
		try {
			const res = await copyImageToClipboard(url);
			onNotify?.(res.message);
		} finally {
			copyingImageId = null;
		}
	}

	async function handleCopyPublicLink() {
		const ok = await copyTextToClipboard(publicInfoUrl);
		onNotify?.(ok ? 'Enlace público /info copiado' : 'No se pudo copiar el enlace');
	}
</script>

{#if images.length === 0}
	<p class="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
		Este equipo no tiene imágenes cargadas en el catálogo.
	</p>
{:else}
	<div class="space-y-3">
		<!-- Barra de acciones rápidas (Paquete móvil + enlace público) -->
		<div class="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 sm:flex-row sm:items-center sm:justify-between">
			<div class="text-xs text-zinc-300">
				<span class="font-semibold text-white">{selectedIds.length}</span> de {Math.min(images.length, 5)} fotos seleccionadas
				<p class="text-[11px] text-zinc-500">
					{#if supportsFilesShare}
						Toca "Compartir paquete" para adjuntarlas directo en WhatsApp sin guardarlas en galería.
					{:else}
						En PC puedes copiar cada foto individual al portapapeles o compartir el enlace público.
					{/if}
				</p>
			</div>

			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					disabled={sharingPack || selectedIds.length === 0}
					onclick={handleSharePack}
					class="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-50 sm:flex-none"
				>
					<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
						<circle cx="18" cy="5" r="3" />
						<circle cx="6" cy="12" r="3" />
						<circle cx="18" cy="19" r="3" />
						<line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
						<line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
					</svg>
					<span>{sharingPack ? 'Preparando fotos...' : `Compartir paquete (${selectedIds.length})`}</span>
				</button>

				<button
					type="button"
					onclick={handleCopyPublicLink}
					class="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
				>
					Copiar link /info
				</button>
			</div>
		</div>

		<!-- Grid de imágenes -->
		<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
			{#each images as img, index (img.id)}
				{@const isSelected = selectedIds.includes(img.id)}
				<div
					class="group relative overflow-hidden rounded-xl border bg-zinc-950 transition {isSelected
						? 'border-red-500/80 ring-1 ring-red-500/40'
						: 'border-zinc-800'}"
				>
					<button
						type="button"
						onclick={() => toggleSelect(img.id)}
						class="relative block aspect-square w-full bg-zinc-900 p-2 text-left focus:outline-none"
						aria-label="Seleccionar foto {index + 1}"
					>
						<img
							src={getImageKitUrlWithTransform(img.url, 'tr=w-420,h-420,cm-pad_resize,bg-18181B,q-80,f-auto')}
							alt={img.alt_text || equipment.name}
							loading="lazy"
							class="h-full w-full object-contain"
						/>
						<span
							class="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold {isSelected
								? 'border-red-400 bg-red-600 text-white'
								: 'border-zinc-600 bg-zinc-950/80 text-zinc-400'}"
						>
							{isSelected ? '✓' : ''}
						</span>
						{#if img.is_primary}
							<span class="absolute left-2 top-2 rounded bg-zinc-950/85 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200">
								Principal
							</span>
						{/if}
					</button>

					<div class="flex items-center justify-between gap-1 border-t border-zinc-800/80 bg-zinc-900/80 px-2 py-1.5">
						<button
							type="button"
							disabled={copyingImageId === img.id}
							onclick={() => handleCopySingleImage(img.id, img.url)}
							class="flex-1 rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
						>
							{copyingImageId === img.id ? 'Copiando...' : 'Copiar imagen'}
						</button>
						<a
							href={img.url}
							target="_blank"
							rel="noopener noreferrer"
							class="rounded-md px-1.5 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-white"
							title="Abrir original"
						>
							↗
						</a>
					</div>
				</div>
			{/each}
		</div>
	</div>
{/if}
