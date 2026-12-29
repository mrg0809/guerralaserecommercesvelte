<script lang="ts">
	import type {
		ProductResource,
		SupportKnowledgeArticle
	} from '$lib/internal-catalog/types';
	import { copyTextToClipboard } from '$lib/internal-catalog/shareActions';

	let {
		supportResources,
		supportArticles,
		onNotify
	}: {
		supportResources: ProductResource[];
		supportArticles: SupportKnowledgeArticle[];
		onNotify?: (msg: string) => void;
	} = $props();

	async function copyText(text: string, label: string) {
		const ok = await copyTextToClipboard(text);
		onNotify?.(ok ? `${label} copiado` : 'No se pudo copiar');
	}
</script>

{#if supportResources.length === 0 && supportArticles.length === 0}
	<p class="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
		Sin notas ni guías de soporte técnico registradas para este equipo todavía.
	</p>
{:else}
	<div class="space-y-3">
		{#each supportResources as item (item.id)}
			<article class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2">
				<div class="flex items-start justify-between gap-2">
					<h4 class="text-sm font-semibold text-white">{item.title}</h4>
					<span class="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
						{item.is_public ? 'Soporte' : 'Interno'}
					</span>
				</div>
				{#if item.description}
					<p class="text-xs text-zinc-400">{item.description}</p>
				{/if}
				{#if item.content}
					<pre class="whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 font-sans text-xs leading-relaxed text-zinc-200">{item.content}</pre>
				{/if}
				<div class="flex flex-wrap gap-2 pt-1">
					{#if item.url}
						<a
							href={item.url}
							target="_blank"
							rel="noopener noreferrer"
							class="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-white"
						>
							Abrir recurso
						</a>
					{/if}
					{#if item.content || item.url}
						<button
							type="button"
							onclick={() => copyText(item.content || item.url || '', item.title)}
							class="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
						>
							Copiar
						</button>
					{/if}
				</div>
			</article>
		{/each}

		{#each supportArticles as article (article.id)}
			<article class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-2">
				<div class="flex items-start justify-between gap-2">
					<h4 class="text-sm font-semibold text-white">{article.title}</h4>
					<span class="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
						Base IA · {article.channel}
					</span>
				</div>
				<p class="whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">{article.content}</p>
				<div class="flex gap-2">
					<button
						type="button"
						onclick={() => copyText(`${article.title}\n\n${article.content}`, 'Artículo')}
						class="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
					>
						Copiar texto
					</button>
					{#if article.source_url}
						<a
							href={article.source_url}
							target="_blank"
							rel="noopener noreferrer"
							class="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:bg-zinc-800"
						>
							Fuente ↗
						</a>
					{/if}
				</div>
			</article>
		{/each}
	</div>
{/if}
