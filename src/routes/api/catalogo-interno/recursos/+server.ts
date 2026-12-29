import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { authenticateInternalCatalogRequest } from '$lib/server/internalCatalogAuth';
import { extractYouTubeId, getYouTubeWatchUrl } from '$lib/internal-catalog/youtube';

const VALID_TYPES = new Set([
	'pdf_ficha',
	'pdf_manual',
	'pdf_instalacion',
	'pdf_otro',
	'video_youtube',
	'soporte_nota',
	'soporte_link'
]);

export const GET: RequestHandler = async ({ request, url }) => {
	const auth = await authenticateInternalCatalogRequest(request);
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const productId = url.searchParams.get('product_id')?.trim();
	let query = auth.supabaseAdmin
		.from('product_resources')
		.select('*')
		.order('display_order', { ascending: true })
		.order('created_at', { ascending: true });

	if (productId) {
		query = query.eq('product_id', productId);
	}

	const { data, error } = await query;
	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true, resources: data || [] });
};

export const POST: RequestHandler = async ({ request }) => {
	const auth = await authenticateInternalCatalogRequest(request, { requireManager: true });
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const body = await request.json().catch(() => null);
	if (!body) {
		return json({ success: false, error: 'Payload inválido' }, { status: 400 });
	}

	const product_id = String(body.product_id || '').trim();
	const resource_type = String(body.resource_type || '').trim();
	const title = String(body.title || '').trim();
	const description = body.description ? String(body.description).trim() : null;
	let urlVal = body.url ? String(body.url).trim() : null;
	let youtube_id = body.youtube_id ? String(body.youtube_id).trim() : null;
	const content = body.content ? String(body.content).trim() : null;
	const is_public =
		typeof body.is_public === 'boolean'
			? body.is_public
			: !resource_type.startsWith('soporte_');
	const display_order = Number.isFinite(Number(body.display_order))
		? Number(body.display_order)
		: 0;
	const is_active = body.is_active !== false;

	if (!product_id || !VALID_TYPES.has(resource_type) || !title) {
		return json(
			{ success: false, error: 'Equipo, tipo de recurso y título son obligatorios' },
			{ status: 400 }
		);
	}

	if (resource_type === 'video_youtube') {
		const parsedId = extractYouTubeId(youtube_id || urlVal);
		if (!parsedId) {
			return json(
				{
					success: false,
					error: 'Enlace o ID de YouTube inválido. Pega una URL de YouTube o un ID de 11 caracteres.'
				},
				{ status: 400 }
			);
		}
		youtube_id = parsedId;
		urlVal = urlVal || getYouTubeWatchUrl(parsedId);
	} else if (resource_type === 'soporte_nota') {
		if (!content) {
			return json(
				{ success: false, error: 'Escribe el contenido de la nota de soporte' },
				{ status: 400 }
			);
		}
	} else if (!urlVal) {
		return json(
			{ success: false, error: 'La URL pública (ej. enlace directo de Seafile) es obligatoria' },
			{ status: 400 }
		);
	}

	const { data, error } = await auth.supabaseAdmin
		.from('product_resources')
		.insert({
			product_id,
			resource_type,
			title,
			description,
			url: urlVal,
			youtube_id,
			content,
			is_public,
			display_order,
			is_active,
			created_by: auth.userId
		})
		.select()
		.single();

	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true, resource: data }, { status: 201 });
};

export const PATCH: RequestHandler = async ({ request }) => {
	const auth = await authenticateInternalCatalogRequest(request, { requireManager: true });
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const body = await request.json().catch(() => null);
	const id = String(body?.id || '').trim();
	if (!id) {
		return json({ success: false, error: 'ID de recurso requerido' }, { status: 400 });
	}

	const updates: Record<string, unknown> = {};
	if (typeof body.title === 'string') updates.title = body.title.trim();
	if ('description' in body) updates.description = body.description ? String(body.description).trim() : null;
	if (typeof body.resource_type === 'string' && VALID_TYPES.has(body.resource_type)) {
		updates.resource_type = body.resource_type;
	}
	if ('url' in body) updates.url = body.url ? String(body.url).trim() : null;
	if ('content' in body) updates.content = body.content ? String(body.content).trim() : null;
	if (typeof body.is_public === 'boolean') updates.is_public = body.is_public;
	if (typeof body.is_active === 'boolean') updates.is_active = body.is_active;
	if (typeof body.display_order === 'number' || typeof body.display_order === 'string') {
		const parsed = Number(body.display_order);
		if (Number.isFinite(parsed)) updates.display_order = parsed;
	}

	if (updates.resource_type === 'video_youtube' || body.youtube_id || (body.resource_type === 'video_youtube' && body.url)) {
		const parsedId = extractYouTubeId(body.youtube_id || body.url);
		if (parsedId) {
			updates.youtube_id = parsedId;
			if (!updates.url) updates.url = getYouTubeWatchUrl(parsedId);
		}
	}

	const { data, error } = await auth.supabaseAdmin
		.from('product_resources')
		.update(updates)
		.eq('id', id)
		.select()
		.single();

	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true, resource: data });
};

export const DELETE: RequestHandler = async ({ request, url }) => {
	const auth = await authenticateInternalCatalogRequest(request, { requireManager: true });
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const id = url.searchParams.get('id')?.trim();
	if (!id) {
		return json({ success: false, error: 'ID requerido' }, { status: 400 });
	}

	const { error } = await auth.supabaseAdmin.from('product_resources').delete().eq('id', id);
	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true });
};
