<script lang="ts">
	import FormattedText from '$lib/components/FormattedText.svelte';
	import {
		getYouTubeEmbedUrl,
		getYouTubeThumbnailUrl
	} from '$lib/internal-catalog/youtube';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	let activeIndex = $state(0);
	let galleryEl = $state<HTMLDivElement | null>(null);
	let lightboxUrl = $state<string | null>(null);
	let activeVideos = $state<Record<string, boolean>>({});

	const primaryPdf = $derived(
		data.equipment.docs.find((d) => d.type === 'pdf_ficha') ?? data.equipment.docs[0] ?? null
	);
	const secondaryDocs = $derived(
		primaryPdf ? data.equipment.docs.filter((d) => d.id !== primaryPdf.id) : []
	);

	function scrollToImage(index: number) {
		activeIndex = index;
		if (!galleryEl) return;
		const child = galleryEl.children[index] as HTMLElement | undefined;
		child?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
	}

	function handleGalleryScroll() {
		if (!galleryEl || galleryEl.clientWidth === 0) return;
		const idx = Math.round(galleryEl.scrollLeft / galleryEl.clientWidth);
		if (idx >= 0 && idx < data.equipment.images.length) {
			activeIndex = idx;
		}
	}

	function docBadge(type: string): string {
		if (type === 'pdf_ficha') return 'Ficha técnica';
		if (type === 'pdf_manual') return 'Manual';
		if (type === 'pdf_instalacion') return 'Instalación';
		return 'Documento PDF';
	}
</script>

<svelte:head>
	<title>{data.seo.title}</title>
	<meta name="description" content={data.seo.description} />
	<meta name="theme-color" content="#0f172a" />

	<!-- Open Graph para vista previa enriquecida en WhatsApp y correo -->
	<meta property="og:site_name" content="Guerra Láser" />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={data.seo.title} />
	<meta property="og:description" content={data.seo.description} />
	<meta property="og:image" content={data.seo.image} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:url" content={data.seo.url} />

	<!-- Twitter / mensajería -->
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={data.seo.title} />
	<meta name="twitter:description" content={data.seo.description} />
	<meta name="twitter:image" content={data.seo.image} />
</svelte:head>

<div class="min-h-screen bg-slate-50 text-slate-900">
	<!-- Cabecera limpia y minimalista (sin menú de tienda) -->
	<header class="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
		<div class="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
			<img
				src="/logorectangular.png"
				alt="Guerra Láser"
				class="h-9 w-auto object-contain"
				loading="eager"
			/>
			<span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
				Ficha informativa
			</span>
		</div>
	</header>

	<main class="mx-auto max-w-3xl space-y-6 px-4 py-5 pb-14">
		<!-- Título y categoría -->
		<section class="space-y-1.5">
			{#if data.equipment.categoryName}
				<p class="text-xs font-semibold uppercase tracking-wider text-red-600">
					{data.equipment.categoryName}
				</p>
			{/if}
			<h1 class="text-2xl font-bold leading-tight text-slate-950 sm:text-3xl">
				{data.equipment.name}
			</h1>
			{#if data.equipment.sku}
				<p class="text-xs font-mono text-slate-500">Modelo / SKU: {data.equipment.sku}</p>
			{/if}
		</section>

		<!-- Galería deslizable de fotos en alta calidad -->
		{#if data.equipment.images.length > 0}
			<section class="space-y-3" aria-label="Galería de fotos">
				<div class="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
					<div
						bind:this={galleryEl}
						onscroll={handleGalleryScroll}
						class="flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
						style="scrollbar-width: none;"
					>
						{#each data.equipment.images as img, i (img.id)}
							<div class="relative w-full flex-shrink-0 snap-center">
								<button
									type="button"
									onclick={() => (lightboxUrl = img.fullUrl)}
									class="block w-full bg-white focus:outline-none"
									aria-label="Ampliar foto {i + 1}"
								>
									<img
										src={img.url}
										alt={img.alt}
										loading={i === 0 ? 'eager' : 'lazy'}
										class="mx-auto h-72 w-full object-contain p-3 sm:h-96"
									/>
								</button>
							</div>
						{/each}
					</div>

					{#if data.equipment.images.length > 1}
						<div class="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
							{activeIndex + 1} / {data.equipment.images.length}
						</div>
					{/if}
				</div>

				<!-- Miniaturas tocables -->
				{#if data.equipment.images.length > 1}
					<div class="flex gap-2 overflow-x-auto pb-1">
						{#each data.equipment.images as img, i (img.id)}
							<button
								type="button"
								onclick={() => scrollToImage(i)}
								class="h-16 w-16 flex-shrink-0 overflow-hidden rounded-xl border-2 bg-white p-1 transition {activeIndex === i
									? 'border-red-600 ring-2 ring-red-600/20'
									: 'border-slate-200 opacity-75 hover:opacity-100'}"
								aria-label="Ver imagen {i + 1}"
							>
								<img
									src={img.thumbUrl}
									alt={img.alt}
									loading="lazy"
									class="h-full w-full object-contain"
								/>
							</button>
						{/each}
					</div>
				{/if}
			</section>
		{/if}

		<!-- Botón principal Ficha Técnica PDF (Seafile) -->
		{#if primaryPdf}
			<section class="rounded-2xl border border-red-200 bg-gradient-to-br from-red-600 to-red-700 p-4 text-white shadow-sm">
				<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div class="space-y-0.5">
						<p class="text-xs font-semibold uppercase tracking-wider text-red-100">
							{docBadge(primaryPdf.type)}
						</p>
						<h2 class="text-base font-bold">{primaryPdf.title}</h2>
						{#if primaryPdf.description}
							<p class="text-xs text-red-100">{primaryPdf.description}</p>
						{/if}
					</div>
					<a
						href={primaryPdf.url}
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-red-700 shadow-sm transition hover:bg-red-50 active:scale-[0.99]"
					>
						<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
							<path stroke-linecap="round" stroke-linejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3M5 20h14a2 2 0 002-2V8.828a2 2 0 00-.586-1.414l-4.828-4.828A2 2 0 0014.172 2H5a2 2 0 00-2 2v14a2 2 0 002 2z" />
						</svg>
						<span>Ver / Descargar PDF</span>
					</a>
				</div>
			</section>
		{/if}

		<!-- Resumen y descripción -->
		{#if data.equipment.shortDescription || data.equipment.description}
			<section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
				<h2 class="text-base font-bold text-slate-900">Resumen del equipo</h2>
				{#if data.equipment.shortDescription}
					<FormattedText
						text={data.equipment.shortDescription}
						class="text-sm leading-relaxed text-slate-700"
					/>
				{/if}
				{#if data.equipment.description && data.equipment.description !== data.equipment.shortDescription}
					<div class="border-t border-slate-100 pt-3">
						<FormattedText
							text={data.equipment.description}
							class="text-sm leading-relaxed text-slate-600"
						/>
					</div>
				{/if}
			</section>
		{/if}

		<!-- Especificaciones clave -->
		{#if data.equipment.specifications.length > 0}
			<section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
				<div class="border-b border-slate-100 px-5 py-3.5">
					<h2 class="text-base font-bold text-slate-900">Especificaciones clave</h2>
				</div>
				<dl class="divide-y divide-slate-100">
					{#each data.equipment.specifications as spec (spec.id)}
						<div class="grid grid-cols-1 gap-1 px-5 py-3 sm:grid-cols-3 sm:gap-4">
							<dt class="text-xs font-semibold uppercase tracking-wide text-slate-500 sm:text-sm sm:normal-case sm:tracking-normal">
								{spec.specification_key}
							</dt>
							<dd class="text-sm font-medium text-slate-900 sm:col-span-2">
								{spec.specification_value}
							</dd>
						</div>
					{/each}
				</dl>
			</section>
		{/if}

		<!-- Videos demostrativos (YouTube) -->
		{#if data.equipment.videos.length > 0}
			<section class="space-y-3">
				<h2 class="px-1 text-base font-bold text-slate-900">
					Videos demostrativos ({data.equipment.videos.length})
				</h2>
				<div class="space-y-4">
					{#each data.equipment.videos as video (video.id)}
						<div class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
							<div class="relative aspect-video w-full bg-slate-950">
								{#if activeVideos[video.id]}
									<iframe
										src="{getYouTubeEmbedUrl(video.youtubeId)}&autoplay=1"
										title={video.title}
										class="h-full w-full"
										allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
										allowfullscreen
									></iframe>
								{:else}
									<button
										type="button"
										onclick={() => (activeVideos = { ...activeVideos, [video.id]: true })}
										class="group relative block h-full w-full focus:outline-none"
										aria-label="Reproducir {video.title}"
									>
										<img
											src={getYouTubeThumbnailUrl(video.youtubeId)}
											alt={video.title}
											loading="lazy"
											class="h-full w-full object-cover opacity-90 transition group-hover:opacity-100"
										/>
										<span class="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/15">
											<span class="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition group-hover:scale-105">
												<svg class="ml-1 h-7 w-7 fill-current" viewBox="0 0 24 24">
													<path d="M8 5v14l11-7z" />
												</svg>
											</span>
										</span>
									</button>
								{/if}
							</div>
							<div class="p-4">
								<h3 class="text-sm font-bold text-slate-900">{video.title}</h3>
								{#if video.description}
									<p class="mt-1 text-xs text-slate-600">{video.description}</p>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		<!-- Otros documentos descargables -->
		{#if secondaryDocs.length > 0}
			<section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
				<h2 class="text-base font-bold text-slate-900">Documentación adicional</h2>
				<div class="divide-y divide-slate-100">
					{#each secondaryDocs as doc (doc.id)}
						<a
							href={doc.url}
							target="_blank"
							rel="noopener noreferrer"
							class="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1 transition hover:text-red-600"
						>
							<div>
								<p class="text-sm font-semibold text-slate-900">{doc.title}</p>
								{#if doc.description}
									<p class="text-xs text-slate-500">{doc.description}</p>
								{/if}
							</div>
							<span class="flex-shrink-0 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
								Abrir PDF
							</span>
						</a>
					{/each}
				</div>
			</section>
		{/if}
	</main>

	<footer class="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
		Guerra Láser · Información técnica oficial
	</footer>
</div>

<!-- Lightbox para zoom de foto -->
{#if lightboxUrl}
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
		role="dialog"
		aria-modal="true"
		aria-label="Vista ampliada"
	>
		<button
			type="button"
			onclick={() => (lightboxUrl = null)}
			class="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
			aria-label="Cerrar imagen"
		>
			<svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
			</svg>
		</button>
		<img
			src={lightboxUrl}
			alt={data.equipment.name}
			class="max-h-[88vh] max-w-full rounded-lg object-contain"
		/>
	</div>
{/if}
