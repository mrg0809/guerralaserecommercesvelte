import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$env/static/public';
import { SUPABASE_SERVICE_ROLE_KEY } from '$env/static/private';

export type InternalCatalogAuthResult =
	| {
			ok: true;
			userId: string;
			email: string | null;
			roles: string[];
			canManage: boolean;
			supabaseAdmin: SupabaseClient;
	  }
	| {
			ok: false;
			status: number;
			error: string;
	  };

const ALLOWED_STAFF_ROLES = new Set(['admin', 'superadmin', 'tecnico', 'ventas']);
const MANAGER_ROLES = new Set(['admin', 'superadmin']);

export async function authenticateInternalCatalogRequest(
	request: Request,
	options?: { requireManager?: boolean }
): Promise<InternalCatalogAuthResult> {
	const authHeader = request.headers.get('authorization');
	if (!authHeader || !authHeader.startsWith('Bearer ')) {
		return { ok: false, status: 401, error: 'Sesión requerida' };
	}

	const token = authHeader.slice(7).trim();
	if (!token) {
		return { ok: false, status: 401, error: 'Token vacío' };
	}

	const supabaseAuth = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		auth: { autoRefreshToken: false, persistSession: false }
	});

	const {
		data: { user },
		error: authError
	} = await supabaseAuth.auth.getUser(token);

	if (authError || !user) {
		return { ok: false, status: 401, error: 'Sesión inválida o expirada' };
	}

	const supabaseAdmin = createClient(PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
		auth: { autoRefreshToken: false, persistSession: false }
	});

	const { data: roleRows, error: roleError } = await supabaseAdmin
		.from('user_roles')
		.select('roles(name)')
		.eq('user_id', user.id)
		.eq('is_active', true);

	if (roleError) {
		return { ok: false, status: 500, error: 'No se pudieron validar permisos del usuario' };
	}

	const roles = (roleRows || [])
		.map((row: any) => row?.roles?.name)
		.filter((name): name is string => typeof name === 'string');

	let hasInternalAccess = roles.some((role) => ALLOWED_STAFF_ROLES.has(role));

	if (!hasInternalAccess) {
		const { data: hasPerm } = await supabaseAdmin.rpc('user_has_permission', {
			user_uuid: user.id,
			permission_name: 'use_internal_catalog'
		});
		hasInternalAccess = hasPerm === true;
	}

	if (!hasInternalAccess) {
		return {
			ok: false,
			status: 403,
			error: 'Tu cuenta no tiene acceso al catálogo interno de Guerra Láser'
		};
	}

	const canManage = roles.some((role) => MANAGER_ROLES.has(role));
	if (options?.requireManager && !canManage) {
		return {
			ok: false,
			status: 403,
			error: 'Solo administradores pueden modificar plantillas o recursos'
		};
	}

	return {
		ok: true,
		userId: user.id,
		email: user.email ?? null,
		roles,
		canManage,
		supabaseAdmin
	};
}
