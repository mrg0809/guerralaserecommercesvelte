<script lang="ts">
	import type { ProductResource } from '$lib/internal-catalog/types';
	import {
		extractYouTubeId,
		getYouTubeEmbedUrl,
		getYouTubeThumbnailUrl,
		getYouTubeWatchUrl
	} from '$lib/internal-catalog/youtube';
	import {
		buildWhatsAppShareUrl,
		copyTextToClipboard
	} from '$lib/internal-catalog/shareActions';

	let {
		videos,
		equipmentName,
		onNotify
	}: {
		videos: ProductResource[];
		equipmentName: string;
		onNotify?: (msg: string) => void;
	} = $props();

	let playing = $state<Record<string, boolean>>({});

	async function copyVideoLink(video: ProductResource, ytId: string) {
		const url = video.url || getYouTubeWatchUrl(ytId);
		const ok = await copyTextToClipboard(url);
		onNotify?.(ok ? 'Enlace de YouTube copiado' : 'No se pudo copiar');
	}
</script>

{#if videos.length === 0}
	<p class="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
		No hay videos demostrativos de YouTube vinculados aún.
	</p>
{:else}
	<div class="space-y-3">
		{#each videos as video (video.id)}
			{@const ytId = video.youtube_id || extractYouTubeId(video.url)}
			{#if ytId}
				{@const watchUrl = video.url || getYouTubeWatchUrl(ytId)}
				<article class="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
					<div class="relative aspect-video w-full bg-black">
						{#if playing[video.id]}
							<iframe
								src="{getYouTubeEmbedUrl(ytId)}&autoplay=1"
								title={video.title}
								class="h-full w-full"
								allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
								allowfullscreen
							></iframe>
						{:else}
							<button
								type="button"
								onclick={() => (playing = { ...playing, [video.id]: true })}
								class="group relative block h-full w-full focus:outline-none"
								aria-label="Reproducir {video.title}"
							>
								<img
									src={getYouTubeThumbnailUrl(ytId)}
									alt={video.title}
									loading="lazy"
									class="h-full w-full object-cover opacity-85 transition group-hover:opacity-100"
								/>
								<span class="absolute inset-0 flex items-center justify-center bg-black/30">
									<span class="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition group-hover:scale-105">
										<svg class="ml-0.5 h-6 w-6 fill-current" viewBox="0 0 24 24">
											<path d="M8 5v14l11-7z" />
										</svg>
									</span>
								</span>
							</button>
						{/if}
					</div>

					<div class="space-y-2.5 p-3">
						<div class="flex items-start justify-between gap-2">
							<div>
								<h4 class="text-sm font-semibold text-white">{video.title}</h4>
								{#if video.description}
									<p class="mt-0.5 text-xs text-zinc-400">{video.description}</p>
								{/if}
							</div>
							{#if !video.is_public}
								<span class="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
									Solo interno
								</span>
							{/if}
						</div>

						<div class="grid grid-cols-2 gap-2">
							<button
								type="button"
								onclick={() => copyVideoLink(video, ytId)}
								class="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
							>
								Copiar enlace
							</button>
							<a
								href={buildWhatsAppShareUrl(`🎥 Video demostrativo de *${equipmentName}* (${video.title}):\n${watchUrl}`)}
								target="_blank"
								rel="noopener noreferrer"
								class="rounded-lg bg-[#25D366] px-3 py-1.5 text-center text-xs font-bold text-zinc-950 hover:brightness-105"
							>
								Enviar por WA
							</a>
						</div>
					</div>
				</article>
			{/if}
		{/each}
	</div>
{/if}
