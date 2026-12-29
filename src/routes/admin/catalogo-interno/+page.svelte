<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { supabase } from '$lib/supabaseClient';
	import { textMatchesSearch } from '$lib/utils';
	import { AVAILABLE_TEMPLATE_VARIABLES } from '$lib/internal-catalog/templateVariables';
	import { PRIORITY_GROUP_META } from '$lib/internal-catalog/categoryPriority';
	import { extractYouTubeId, getYouTubeThumbnailUrl } from '$lib/internal-catalog/youtube';
	import type {
		InternalEquipmentSummary,
		MessageTemplate,
		MessageTemplateCategory,
		ProductResource,
		ProductResourceType
	} from '$lib/internal-catalog/types';

	let equipments = $state<InternalEquipmentSummary[]>([]);
	let equipmentSearch = $state('');
	let selectedProductId = $state<string>('global');
	let loadingCatalog = $state(true);
	let loadingDetails = $state(false);
	let saving = $state(false);
	let feedback = $state<{ type: 'ok' | 'err'; text: string } | null>(null);

	let templates = $state<MessageTemplate[]>([]);
	let resources = $state<ProductResource[]>([]);

	// Formulario de plantilla
	let editingTemplateId = $state<string | null>(null);
	let tplTitulo = $state('');
	let tplCategoria = $state<MessageTemplateCategory>('ventas');
	let tplContenido = $state('');
	let tplOrden = $state(0);
	let tplActivo = $state(true);

	// Formulario de recurso (Seafile PDF / YouTube / Soporte)
	let editingResourceId = $state<string | null>(null);
	let resType = $state<ProductResourceType>('pdf_ficha');
	let resTitle = $state('');
	let resDescription = $state('');
	let resUrl = $state('');
	let resContent = $state('');
	let resIsPublic = $state(true);
	let resOrder = $state(0);

	const selectedEquipment = $derived(
		selectedProductId === 'global'
			? null
			: equipments.find((e) => e.id === selectedProductId) ?? null
	);

	const filteredEquipments = $derived.by(() => {
		const q = equipmentSearch.trim();
		if (!q) return equipments;
		return equipments.filter((e) =>
			textMatchesSearch(`${e.name} ${e.sku || ''} ${e.category_name || ''}`, q)
		);
	});

	const previewYoutubeId = $derived(
		resType === 'video_youtube' ? extractYouTubeId(resUrl) : null
	);

	async function getAuthHeaders(): Promise<Record<string, string>> {
		const {
			data: { session }
		} = await supabase.auth.getSession();
		return {
			Authorization: `Bearer ${session?.access_token || ''}`,
			'Content-Type': 'application/json'
		};
	}

	function notify(type: 'ok' | 'err', text: string) {
		feedback = { type, text };
		setTimeout(() => {
			if (feedback?.text === text) feedback = null;
		}, 3500);
	}

	async function loadEquipments() {
		loadingCatalog = true;
		try {
			const headers = await getAuthHeaders();
			const res = await fetch('/api/catalogo-interno/equipos', { headers });
			const data = await res.json();
			if (res.ok && data.success) {
				equipments = data.items || [];
			}
		} finally {
			loadingCatalog = false;
		}
	}

	async function loadSelectedData(productId: string) {
		loadingDetails = true;
		resetTemplateForm();
		resetResourceForm();
		try {
			const headers = await getAuthHeaders();
			const tplRes = await fetch(
				`/api/catalogo-interno/plantillas?equipo_id=${encodeURIComponent(productId)}`,
				{ headers }
			);
			const tplData = await tplRes.json();
			templates = tplData.templates || [];

			if (productId !== 'global') {
				const rRes = await fetch(
					`/api/catalogo-interno/recursos?product_id=${encodeURIComponent(productId)}`,
					{ headers }
				);
				const rData = await rRes.json();
				resources = rData.resources || [];
			} else {
				resources = [];
			}
		} finally {
			loadingDetails = false;
		}
	}

	onMount(async () => {
		await loadEquipments();
		const paramProduct = $page.url.searchParams.get('product');
		if (paramProduct && equipments.some((e) => e.id === paramProduct)) {
			selectedProductId = paramProduct;
		}
		await loadSelectedData(selectedProductId);
	});

	function selectScope(id: string) {
		selectedProductId = id;
		void loadSelectedData(id);
	}

	function resetTemplateForm() {
		editingTemplateId = null;
		tplTitulo = '';
		tplCategoria = 'ventas';
		tplContenido = '';
		tplOrden = templates.length + 1;
		tplActivo = true;
	}

	function startEditTemplate(tpl: MessageTemplate) {
		editingTemplateId = tpl.id;
		tplTitulo = tpl.titulo;
		tplCategoria = tpl.categoria;
		tplContenido = tpl.contenido;
		tplOrden = tpl.orden;
		tplActivo = tpl.activo;
	}

	function insertVariable(token: string) {
		tplContenido = tplContenido ? `${tplContenido}${tplContenido.endsWith(' ') ? '' : ' '}${token}` : token;
	}

	async function saveTemplate(e: Event) {
		e.preventDefault();
		saving = true;
		try {
			const headers = await getAuthHeaders();
			const payload = {
				id: editingTemplateId || undefined,
				equipo_id: selectedProductId === 'global' ? null : selectedProductId,
				titulo: tplTitulo,
				categoria: tplCategoria,
				contenido: tplContenido,
				orden: tplOrden,
				activo: tplActivo
			};
			const res = await fetch('/api/catalogo-interno/plantillas', {
				method: editingTemplateId ? 'PATCH' : 'POST',
				headers,
				body: JSON.stringify(payload)
			});
			const data = await res.json();
			if (!res.ok || !data.success) {
				notify('err', data.error || 'Error guardando plantilla');
				return;
			}
			notify('ok', editingTemplateId ? 'Plantilla actualizada' : 'Plantilla creada');
			await loadSelectedData(selectedProductId);
		} finally {
			saving = false;
		}
	}

	async function deleteTemplate(id: string) {
		if (!confirm('¿Eliminar esta plantilla de mensaje?')) return;
		const headers = await getAuthHeaders();
		const res = await fetch(`/api/catalogo-interno/plantillas?id=${encodeURIComponent(id)}`, {
			method: 'DELETE',
			headers
		});
		const data = await res.json();
		if (res.ok && data.success) {
			notify('ok', 'Plantilla eliminada');
			await loadSelectedData(selectedProductId);
		} else {
			notify('err', data.error || 'Error al eliminar');
		}
	}

	function resetResourceForm() {
		editingResourceId = null;
		resType = 'pdf_ficha';
		resTitle = '';
		resDescription = '';
		resUrl = '';
		resContent = '';
		resIsPublic = true;
		resOrder = resources.length + 1;
	}

	function startEditResource(r: ProductResource) {
		editingResourceId = r.id;
		resType = r.resource_type;
		resTitle = r.title;
		resDescription = r.description || '';
		resUrl = r.url || r.youtube_id || '';
		resContent = r.content || '';
		resIsPublic = r.is_public;
		resOrder = r.display_order;
	}

	function handleResourceTypeChange() {
		resIsPublic = !resType.startsWith('soporte_');
	}

	async function saveResource(e: Event) {
		e.preventDefault();
		if (selectedProductId === 'global') return;
		saving = true;
		try {
			const headers = await getAuthHeaders();
			const payload = {
				id: editingResourceId || undefined,
				product_id: selectedProductId,
				resource_type: resType,
				title: resTitle,
				description: resDescription || null,
				url: resType === 'soporte_nota' ? null : resUrl || null,
				youtube_id: resType === 'video_youtube' ? resUrl : null,
				content: resType === 'soporte_nota' ? resContent : null,
				is_public: resIsPublic,
				display_order: resOrder
			};
			const res = await fetch('/api/catalogo-interno/recursos', {
				method: editingResourceId ? 'PATCH' : 'POST',
				headers,
				body: JSON.stringify(payload)
			});
			const data = await res.json();
			if (!res.ok || !data.success) {
				notify('err', data.error || 'Error guardando recurso');
				return;
			}
			notify('ok', editingResourceId ? 'Recurso actualizado' : 'Recurso agregado');
			await loadSelectedData(selectedProductId);
		} finally {
			saving = false;
		}
	}

	async function deleteResource(id: string) {
		if (!confirm('¿Eliminar este recurso?')) return;
		const headers = await getAuthHeaders();
		const res = await fetch(`/api/catalogo-interno/recursos?id=${encodeURIComponent(id)}`, {
			method: 'DELETE',
			headers
		});
		const data = await res.json();
		if (res.ok && data.success) {
			notify('ok', 'Recurso eliminado');
			await loadSelectedData(selectedProductId);
		} else {
			notify('err', data.error || 'Error al eliminar');
		}
	}

	function resourceTypeLabel(type: ProductResourceType): string {
		const map: Record<ProductResourceType, string> = {
			pdf_ficha: 'PDF · Ficha técnica (Seafile)',
			pdf_manual: 'PDF · Manual (Seafile)',
			pdf_instalacion: 'PDF · Guía de instalación (Seafile)',
			pdf_otro: 'PDF · Otro documento (Seafile)',
			video_youtube: 'Video · YouTube (No listado)',
			soporte_nota: 'Soporte · Nota técnica interna',
			soporte_link: 'Soporte · Enlace externo'
		};
		return map[type] || type;
	}
</script>

<div class="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-2xl font-bold text-gray-900">Catálogo Interno (PWA) · Plantillas y Recursos</h1>
			<p class="text-sm text-gray-600">
				Configura mensajes listos de WhatsApp, enlaces PDF de Seafile, videos no listados de YouTube y notas de soporte.
			</p>
		</div>
		<div class="flex gap-2">
			<a
				href="/app"
				target="_blank"
				rel="noopener noreferrer"
				class="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
			>
				Abrir PWA (/app) ↗
			</a>
		</div>
	</div>

	{#if feedback}
		<div
			class="rounded-lg border px-4 py-3 text-sm font-medium {feedback.type === 'ok'
				? 'border-emerald-200 bg-emerald-50 text-emerald-800'
				: 'border-red-200 bg-red-50 text-red-800'}"
		>
			{feedback.text}
		</div>
	{/if}

	<div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
		<!-- Columna izquierda: selector de ámbito / equipo -->
		<aside class="lg:col-span-4 space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
			<h2 class="text-sm font-bold text-gray-900">1. Selecciona equipo o global</h2>

			<button
				type="button"
				onclick={() => selectScope('global')}
				class="w-full rounded-lg border px-3 py-2.5 text-left text-sm font-semibold transition {selectedProductId === 'global'
					? 'border-red-500 bg-red-50 text-red-800'
					: 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'}"
			>
				🌐 Plantillas globales (aplican a todos los equipos)
			</button>

			<input
				type="search"
				bind:value={equipmentSearch}
				placeholder="Filtrar máquina, chiller, tubo..."
				class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
			/>

			<div class="max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
				{#if loadingCatalog}
					<p class="py-6 text-center text-xs text-gray-500">Cargando equipos...</p>
				{:else}
					{#each filteredEquipments as eq (eq.id)}
						<button
							type="button"
							onclick={() => selectScope(eq.id)}
							class="w-full rounded-lg border px-3 py-2 text-left transition {selectedProductId === eq.id
								? 'border-red-500 bg-red-50'
								: 'border-gray-100 hover:bg-gray-50'}"
						>
							<div class="flex items-center justify-between gap-2">
								<span class="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600">
									{PRIORITY_GROUP_META[eq.priority_group].shortLabel}
								</span>
								<span class="text-[11px] text-gray-400">
									💬 {eq.template_count} · 📄 {eq.doc_count} · ▶ {eq.video_count}
								</span>
							</div>
							<p class="mt-1 line-clamp-1 text-sm font-semibold text-gray-900">{eq.name}</p>
							{#if eq.sku}
								<p class="font-mono text-[11px] text-gray-500">{eq.sku}</p>
							{/if}
						</button>
					{/each}
				{/if}
			</div>
		</aside>

		<!-- Columna derecha: editor -->
		<section class="lg:col-span-8 space-y-6">
			<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
				<div>
					<p class="text-xs font-semibold uppercase tracking-wider text-gray-400">Editando</p>
					<h2 class="text-lg font-bold text-gray-900">
						{selectedEquipment ? selectedEquipment.name : 'Plantillas globales (todos los equipos)'}
					</h2>
				</div>
				{#if selectedEquipment}
					<div class="flex gap-2">
						<a
							href="/app/equipo/{selectedEquipment.slug}"
							target="_blank"
							rel="noopener noreferrer"
							class="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
						>
							Ver en /app ↗
						</a>
						<a
							href="/info/{selectedEquipment.slug}"
							target="_blank"
							rel="noopener noreferrer"
							class="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
						>
							Ver ficha pública /info ↗
						</a>
					</div>
				{/if}
			</div>

			<!-- BLOQUE 1: Plantillas de mensajes WhatsApp -->
			<div class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
				<div class="flex items-center justify-between">
					<h3 class="text-base font-bold text-gray-900">
						💬 Plantillas de mensajes ({templates.length})
					</h3>
					{#if editingTemplateId}
						<button
							type="button"
							onclick={resetTemplateForm}
							class="text-xs font-semibold text-gray-500 hover:text-gray-800"
						>
							Cancelar edición
						</button>
					{/if}
				</div>

				<form onsubmit={saveTemplate} class="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
					<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
						<div class="sm:col-span-2">
							<label for="tpl-title" class="block text-xs font-semibold text-gray-700">Título *</label>
							<input
								id="tpl-title"
								type="text"
								required
								bind:value={tplTitulo}
								placeholder="Ej. Cotización rápida / Requisitos de instalación"
								class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
							/>
						</div>
						<div>
							<label for="tpl-cat" class="block text-xs font-semibold text-gray-700">Categoría</label>
							<select
								id="tpl-cat"
								bind:value={tplCategoria}
								class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
							>
								<option value="ventas">Ventas</option>
								<option value="cotizacion">Cotización</option>
								<option value="instalacion">Instalación</option>
								<option value="soporte">Soporte</option>
								<option value="seguimiento">Seguimiento</option>
								<option value="general">General</option>
							</select>
						</div>
					</div>

					<div>
						<label for="tpl-body" class="block text-xs font-semibold text-gray-700">
							Mensaje (soporta *negritas*, viñetas, emojis y variables) *
						</label>
						<div class="mt-1.5 flex flex-wrap gap-1">
							{#each AVAILABLE_TEMPLATE_VARIABLES as v (v.token)}
								<button
									type="button"
									onclick={() => insertVariable(v.token)}
									title={v.description}
									class="rounded border border-gray-300 bg-white px-2 py-0.5 font-mono text-[11px] text-gray-700 hover:border-red-400 hover:text-red-700"
								>
									{v.token}
								</button>
							{/each}
						</div>
						<textarea
							id="tpl-body"
							rows="5"
							required
							bind:value={tplContenido}
							placeholder="Hola 👋 te comparto la ficha de *{'{nombre}'}*..."
							class="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-mono text-xs"
						></textarea>
					</div>

					<div class="flex flex-wrap items-center justify-between gap-3">
						<div class="flex items-center gap-4">
							<label class="flex items-center gap-1.5 text-xs text-gray-700">
								Orden:
								<input
									type="number"
									bind:value={tplOrden}
									class="w-16 rounded border border-gray-300 bg-white px-2 py-1 text-xs"
								/>
							</label>
							<label class="flex items-center gap-1.5 text-xs text-gray-700">
								<input type="checkbox" bind:checked={tplActivo} />
								Activa
							</label>
						</div>
						<button
							type="submit"
							disabled={saving}
							class="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
						>
							{editingTemplateId ? 'Guardar cambios' : 'Agregar plantilla'}
						</button>
					</div>
				</form>

				{#if loadingDetails}
					<p class="text-xs text-gray-500">Cargando...</p>
				{:else if templates.length === 0}
					<p class="text-xs text-gray-500">Sin plantillas registradas en este ámbito.</p>
				{:else}
					<div class="space-y-2.5">
						{#each templates as tpl (tpl.id)}
							<div class="rounded-lg border border-gray-200 p-3 space-y-2">
								<div class="flex items-start justify-between gap-2">
									<div>
										<span class="font-semibold text-sm text-gray-900">{tpl.titulo}</span>
										<span class="ml-2 rounded bg-gray-100 px-2 py-0.5 text-[10px] uppercase text-gray-600">
											{tpl.categoria}
										</span>
										{#if !tpl.activo}
											<span class="ml-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">
												Inactiva
											</span>
										{/if}
									</div>
									<div class="flex gap-2">
										<button
											type="button"
											onclick={() => startEditTemplate(tpl)}
											class="text-xs font-semibold text-blue-600 hover:underline"
										>
											Editar
										</button>
										<button
											type="button"
											onclick={() => deleteTemplate(tpl.id)}
											class="text-xs font-semibold text-red-600 hover:underline"
										>
											Eliminar
										</button>
									</div>
								</div>
								<pre class="whitespace-pre-wrap rounded bg-gray-50 p-2.5 font-sans text-xs text-gray-700">{tpl.contenido}</pre>
							</div>
						{/each}
					</div>
				{/if}
			</div>

			<!-- BLOQUE 2: Recursos externos del equipo (Seafile PDFs, YouTube, Soporte) -->
			{#if selectedEquipment}
				<div class="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-4">
					<div class="flex items-center justify-between">
						<div>
							<h3 class="text-base font-bold text-gray-900">
								📄🎬 Recursos de {selectedEquipment.name} ({resources.length})
							</h3>
							<p class="text-xs text-gray-500">
								PDFs de Seafile, videos no listados de YouTube y notas internas de soporte.
							</p>
						</div>
						{#if editingResourceId}
							<button
								type="button"
								onclick={resetResourceForm}
								class="text-xs font-semibold text-gray-500 hover:text-gray-800"
							>
								Cancelar edición
							</button>
						{/if}
					</div>

					<form onsubmit={saveResource} class="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4">
						<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div>
								<label for="res-type" class="block text-xs font-semibold text-gray-700">Tipo de recurso *</label>
								<select
									id="res-type"
									bind:value={resType}
									onchange={handleResourceTypeChange}
									class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
								>
									<option value="pdf_ficha">PDF · Ficha técnica (Seafile)</option>
									<option value="pdf_manual">PDF · Manual (Seafile)</option>
									<option value="pdf_instalacion">PDF · Guía de instalación (Seafile)</option>
									<option value="pdf_otro">PDF · Otro documento (Seafile)</option>
									<option value="video_youtube">Video · YouTube (No listado)</option>
									<option value="soporte_nota">Soporte · Nota técnica interna</option>
									<option value="soporte_link">Soporte · Enlace externo</option>
								</select>
							</div>
							<div>
								<label for="res-title" class="block text-xs font-semibold text-gray-700">Título *</label>
								<input
									id="res-title"
									type="text"
									required
									bind:value={resTitle}
									placeholder="Ej. Ficha Técnica 2026 / Demo corte acrílico 6mm"
									class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
								/>
							</div>
						</div>

						<div>
							<label for="res-desc" class="block text-xs font-semibold text-gray-700">Descripción breve (opcional)</label>
							<input
								id="res-desc"
								type="text"
								bind:value={resDescription}
								placeholder="Ej. Incluye dimensiones, consumo eléctrico y accesorios"
								class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
							/>
						</div>

						{#if resType === 'soporte_nota'}
							<div>
								<label for="res-content" class="block text-xs font-semibold text-gray-700">Contenido técnico *</label>
								<textarea
									id="res-content"
									rows="4"
									required
									bind:value={resContent}
									placeholder="Pasos de diagnóstico, parámetros recomendados, checklist..."
									class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs"
								></textarea>
							</div>
						{:else}
							<div>
								<label for="res-url" class="block text-xs font-semibold text-gray-700">
									{resType === 'video_youtube'
										? 'URL o ID de YouTube (modo No listado) *'
										: 'Enlace público directo (Seafile) *'}
								</label>
								<input
									id="res-url"
									type="text"
									required
									bind:value={resUrl}
									placeholder={resType === 'video_youtube'
										? 'https://youtu.be/xxxxxxxxxxx o ID de 11 caracteres'
										: 'https://seafile.tu-dominio.com/f/.../?dl=1'}
									class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
								/>
								{#if previewYoutubeId}
									<div class="mt-2 flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-2">
										<img
											src={getYouTubeThumbnailUrl(previewYoutubeId)}
											alt="Miniatura YouTube"
											class="h-14 w-24 rounded object-cover"
										/>
										<span class="font-mono text-xs text-emerald-700">
											✓ ID detectado: {previewYoutubeId}
										</span>
									</div>
								{/if}
							</div>
						{/if}

						<div class="flex flex-wrap items-center justify-between gap-3">
							<div class="flex items-center gap-4">
								<label class="flex items-center gap-1.5 text-xs text-gray-700">
									Orden:
									<input
										type="number"
										bind:value={resOrder}
										class="w-16 rounded border border-gray-300 bg-white px-2 py-1 text-xs"
									/>
								</label>
								<label class="flex items-center gap-1.5 text-xs text-gray-700">
									<input type="checkbox" bind:checked={resIsPublic} />
									Visible en ficha pública <code class="text-[11px]">/info/[slug]</code>
								</label>
							</div>
							<button
								type="submit"
								disabled={saving}
								class="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
							>
								{editingResourceId ? 'Guardar recurso' : 'Agregar recurso'}
							</button>
						</div>
					</form>

					{#if resources.length === 0}
						<p class="text-xs text-gray-500">
							Aún no hay recursos adicionales cargados para este equipo (si el producto ya tiene PDFs en "Gestión de Productos", también se muestran automáticamente).
						</p>
					{:else}
						<div class="divide-y divide-gray-100 rounded-lg border border-gray-200">
							{#each resources as r (r.id)}
								<div class="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
									<div class="min-w-0">
										<div class="flex flex-wrap items-center gap-1.5">
											<span class="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-700">
												{resourceTypeLabel(r.resource_type)}
											</span>
											<span
												class="rounded px-2 py-0.5 text-[10px] font-semibold {r.is_public
													? 'bg-emerald-50 text-emerald-700'
													: 'bg-amber-50 text-amber-700'}"
											>
												{r.is_public ? 'Público (/info)' : 'Solo interno (/app)'}
											</span>
										</div>
										<p class="mt-1 text-sm font-semibold text-gray-900">{r.title}</p>
										{#if r.url}
											<a
												href={r.url}
												target="_blank"
												rel="noopener noreferrer"
												class="block truncate text-xs text-blue-600 hover:underline"
											>
												{r.url}
											</a>
										{/if}
										{#if r.content}
											<p class="mt-1 line-clamp-2 text-xs text-gray-600">{r.content}</p>
										{/if}
									</div>
									<div class="flex flex-shrink-0 gap-3">
										<button
											type="button"
											onclick={() => startEditResource(r)}
											class="text-xs font-semibold text-blue-600 hover:underline"
										>
											Editar
										</button>
										<button
											type="button"
											onclick={() => deleteResource(r.id)}
											class="text-xs font-semibold text-red-600 hover:underline"
										>
											Eliminar
										</button>
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</section>
	</div>
</div>
