import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { authenticateInternalCatalogRequest } from '$lib/server/internalCatalogAuth';

const VALID_CATEGORIES = new Set([
	'ventas',
	'cotizacion',
	'instalacion',
	'soporte',
	'seguimiento',
	'general'
]);

export const GET: RequestHandler = async ({ request, url }) => {
	const auth = await authenticateInternalCatalogRequest(request);
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const equipoId = url.searchParams.get('equipo_id');
	let query = auth.supabaseAdmin
		.from('plantillas_mensajes')
		.select('*')
		.order('orden', { ascending: true })
		.order('created_at', { ascending: true });

	if (equipoId === 'global') {
		query = query.is('equipo_id', null);
	} else if (equipoId) {
		query = query.eq('equipo_id', equipoId);
	}

	const { data, error } = await query;
	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true, templates: data || [] });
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

	const titulo = String(body.titulo || '').trim();
	const contenido = String(body.contenido || '').trim();
	const categoria = VALID_CATEGORIES.has(body.categoria) ? body.categoria : 'ventas';
	const equipo_id = body.equipo_id ? String(body.equipo_id).trim() : null;
	const orden = Number.isFinite(Number(body.orden)) ? Number(body.orden) : 0;
	const activo = body.activo !== false;

	if (!titulo || !contenido) {
		return json(
			{ success: false, error: 'El título y el contenido del mensaje son obligatorios' },
			{ status: 400 }
		);
	}

	const { data, error } = await auth.supabaseAdmin
		.from('plantillas_mensajes')
		.insert({
			equipo_id: equipo_id || null,
			titulo,
			categoria,
			contenido,
			orden,
			activo,
			created_by: auth.userId
		})
		.select()
		.single();

	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true, template: data }, { status: 201 });
};

export const PATCH: RequestHandler = async ({ request }) => {
	const auth = await authenticateInternalCatalogRequest(request, { requireManager: true });
	if (!auth.ok) {
		return json({ success: false, error: auth.error }, { status: auth.status });
	}

	const body = await request.json().catch(() => null);
	const id = String(body?.id || '').trim();
	if (!id) {
		return json({ success: false, error: 'ID de plantilla requerido' }, { status: 400 });
	}

	const updates: Record<string, unknown> = {};
	if (typeof body.titulo === 'string') updates.titulo = body.titulo.trim();
	if (typeof body.contenido === 'string') updates.contenido = body.contenido.trim();
	if (typeof body.categoria === 'string' && VALID_CATEGORIES.has(body.categoria)) {
		updates.categoria = body.categoria;
	}
	if ('equipo_id' in body) updates.equipo_id = body.equipo_id || null;
	if (typeof body.orden === 'number' || typeof body.orden === 'string') {
		const parsed = Number(body.orden);
		if (Number.isFinite(parsed)) updates.orden = parsed;
	}
	if (typeof body.activo === 'boolean') updates.activo = body.activo;

	const { data, error } = await auth.supabaseAdmin
		.from('plantillas_mensajes')
		.update(updates)
		.eq('id', id)
		.select()
		.single();

	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true, template: data });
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

	const { error } = await auth.supabaseAdmin.from('plantillas_mensajes').delete().eq('id', id);
	if (error) {
		return json({ success: false, error: error.message }, { status: 500 });
	}

	return json({ success: true });
};
