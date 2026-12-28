<script lang="ts">
	import type { ProductResource } from '$lib/internal-catalog/types';
	import {
		buildWhatsAppShareUrl,
		copyTextToClipboard
	} from '$lib/internal-catalog/shareActions';

	export interface UnifiedDoc {
		id: string;
		title: string;
		description: string | null;
		url: string;
		type: string;
		isPublic: boolean;
	}

	let {
		docs,
		equipmentName,
		onNotify
	}: {
		docs: UnifiedDoc[];
		equipmentName: string;
		onNotify?: (msg: string) => void;
	} = $props();

	function badgeLabel(type: string): string {
		if (type === 'pdf_ficha') return 'Ficha técnica';
		if (type === 'pdf_manual') return 'Manual';
		if (type === 'pdf_instalacion') return 'Instalación';
		return 'Documento PDF';
	}

	async function copyLink(doc: UnifiedDoc) {
		const ok = await copyTextToClipboard(doc.url);
		onNotify?.(ok ? `Enlace de "${doc.title}" copiado` : 'No se pudo copiar');
	}
</script>

{#if docs.length === 0}
	<p class="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
		No hay enlaces de Seafile (PDFs) registrados para este equipo.
	</p>
{:else}
	<div class="space-y-2.5">
		{#each docs as doc (doc.id)}
			<div class="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 space-y-2.5">
				<div class="flex items-start justify-between gap-2">
					<div class="min-w-0">
						<div class="flex flex-wrap items-center gap-1.5">
							<span class="rounded bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-300">
								{badgeLabel(doc.type)}
							</span>
							{#if !doc.isPublic}
								<span class="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
									Solo interno
								</span>
							{/if}
						</div>
						<h4 class="mt-1 text-sm font-semibold text-white">{doc.title}</h4>
						{#if doc.description}
							<p class="text-xs text-zinc-400">{doc.description}</p>
						{/if}
					</div>
				</div>

				<div class="grid grid-cols-3 gap-2">
					<a
						href={doc.url}
						target="_blank"
						rel="noopener noreferrer"
						class="rounded-lg bg-zinc-100 px-2.5 py-1.5 text-center text-xs font-bold text-zinc-950 hover:bg-white"
					>
						Abrir PDF
					</a>
					<button
						type="button"
						onclick={() => copyLink(doc)}
						class="rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
					>
						Copiar link
					</button>
					<a
						href={buildWhatsAppShareUrl(`📄 *${doc.title}* — ${equipmentName}:\n${doc.url}`)}
						target="_blank"
						rel="noopener noreferrer"
						class="rounded-lg bg-[#25D366] px-2.5 py-1.5 text-center text-xs font-bold text-zinc-950 hover:brightness-105"
					>
						WhatsApp
					</a>
				</div>
			</div>
		{/each}
	</div>
{/if}
