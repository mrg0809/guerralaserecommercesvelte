-- ============================================================
-- PWA Interna de Catálogo de Equipos y Ventas - Guerra Láser
-- Tablas: plantillas_mensajes, product_resources
-- Roles/Permisos: rol 'ventas' + permiso 'use_internal_catalog'
-- ============================================================

-- 1. Rol opcional 'ventas' y permiso 'use_internal_catalog'
INSERT INTO public.roles (name, display_name, description)
VALUES ('ventas', 'Ventas', 'Equipo de ventas con acceso a la PWA interna de equipos')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.permissions (name, display_name, description, category)
VALUES (
	'use_internal_catalog',
	'Usar Catálogo Interno (PWA)',
	'Consultar fichas internas, precios, plantillas y recursos de equipos',
	'products'
)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.name = 'use_internal_catalog'
WHERE r.name IN ('admin', 'superadmin', 'tecnico', 'ventas')
ON CONFLICT DO NOTHING;

-- Helpers de autorización basados en user_roles (SECURITY INVOKER; usan RPCs existentes)
CREATE OR REPLACE FUNCTION public.can_access_internal_catalog()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
	SELECT (SELECT auth.uid()) IS NOT NULL
	AND COALESCE(
		public.user_has_permission((SELECT auth.uid()), 'use_internal_catalog')
		OR public.user_has_role((SELECT auth.uid()), 'admin')
		OR public.user_has_role((SELECT auth.uid()), 'superadmin')
		OR public.user_has_role((SELECT auth.uid()), 'tecnico')
		OR public.user_has_role((SELECT auth.uid()), 'ventas'),
		false
	);
$$;

CREATE OR REPLACE FUNCTION public.can_manage_internal_catalog()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
	SELECT (SELECT auth.uid()) IS NOT NULL
	AND COALESCE(
		public.user_has_role((SELECT auth.uid()), 'admin')
		OR public.user_has_role((SELECT auth.uid()), 'superadmin'),
		false
	);
$$;

-- Trigger helper con search_path fijo
CREATE OR REPLACE FUNCTION public.set_internal_catalog_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
	NEW.updated_at = now();
	RETURN NEW;
END;
$$;

-- ============================================================
-- 2. Tabla: plantillas_mensajes
-- ============================================================
CREATE TABLE IF NOT EXISTS public.plantillas_mensajes (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	equipo_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
	titulo text NOT NULL,
	categoria text NOT NULL DEFAULT 'ventas'
		CHECK (categoria IN ('ventas', 'cotizacion', 'instalacion', 'soporte', 'seguimiento', 'general')),
	contenido text NOT NULL,
	orden integer NOT NULL DEFAULT 0,
	activo boolean NOT NULL DEFAULT true,
	created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_plantillas_mensajes_equipo_orden
	ON public.plantillas_mensajes (equipo_id, orden)
	WHERE activo = true;

CREATE INDEX IF NOT EXISTS idx_plantillas_mensajes_global
	ON public.plantillas_mensajes (orden)
	WHERE equipo_id IS NULL AND activo = true;

DROP TRIGGER IF EXISTS trg_plantillas_mensajes_updated_at ON public.plantillas_mensajes;
CREATE TRIGGER trg_plantillas_mensajes_updated_at
	BEFORE UPDATE ON public.plantillas_mensajes
	FOR EACH ROW EXECUTE FUNCTION public.set_internal_catalog_updated_at();

COMMENT ON TABLE public.plantillas_mensajes IS 'Plantillas de mensajes para WhatsApp/correo ligadas a productos o globales (equipo_id NULL)';

-- ============================================================
-- 3. Tabla: product_resources (Seafile PDFs, YouTube no listado, soporte)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.product_resources (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
	resource_type text NOT NULL
		CHECK (resource_type IN (
			'pdf_ficha',
			'pdf_manual',
			'pdf_instalacion',
			'pdf_otro',
			'video_youtube',
			'soporte_nota',
			'soporte_link'
		)),
	title text NOT NULL,
	description text,
	url text,
	youtube_id text,
	content text,
	is_public boolean NOT NULL DEFAULT true,
	display_order integer NOT NULL DEFAULT 0,
	is_active boolean NOT NULL DEFAULT true,
	created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_resources_product_order
	ON public.product_resources (product_id, resource_type, display_order)
	WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_product_resources_updated_at ON public.product_resources;
CREATE TRIGGER trg_product_resources_updated_at
	BEFORE UPDATE ON public.product_resources
	FOR EACH ROW EXECUTE FUNCTION public.set_internal_catalog_updated_at();

COMMENT ON TABLE public.product_resources IS 'Recursos externos por equipo: PDFs de Seafile, videos no listados de YouTube y notas de soporte técnico';

-- ============================================================
-- 4. RLS y permisos de Data API
-- ============================================================
ALTER TABLE public.plantillas_mensajes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_resources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "internal_staff_select_plantillas" ON public.plantillas_mensajes;
CREATE POLICY "internal_staff_select_plantillas"
	ON public.plantillas_mensajes FOR SELECT
	TO authenticated
	USING (public.can_access_internal_catalog());

DROP POLICY IF EXISTS "admins_insert_plantillas" ON public.plantillas_mensajes;
CREATE POLICY "admins_insert_plantillas"
	ON public.plantillas_mensajes FOR INSERT
	TO authenticated
	WITH CHECK (public.can_manage_internal_catalog());

DROP POLICY IF EXISTS "admins_update_plantillas" ON public.plantillas_mensajes;
CREATE POLICY "admins_update_plantillas"
	ON public.plantillas_mensajes FOR UPDATE
	TO authenticated
	USING (public.can_manage_internal_catalog())
	WITH CHECK (public.can_manage_internal_catalog());

DROP POLICY IF EXISTS "admins_delete_plantillas" ON public.plantillas_mensajes;
CREATE POLICY "admins_delete_plantillas"
	ON public.plantillas_mensajes FOR DELETE
	TO authenticated
	USING (public.can_manage_internal_catalog());

DROP POLICY IF EXISTS "public_select_public_resources" ON public.product_resources;
CREATE POLICY "public_select_public_resources"
	ON public.product_resources FOR SELECT
	TO anon, authenticated
	USING (is_active = true AND is_public = true);

DROP POLICY IF EXISTS "internal_staff_select_all_resources" ON public.product_resources;
CREATE POLICY "internal_staff_select_all_resources"
	ON public.product_resources FOR SELECT
	TO authenticated
	USING (public.can_access_internal_catalog());

DROP POLICY IF EXISTS "admins_insert_resources" ON public.product_resources;
CREATE POLICY "admins_insert_resources"
	ON public.product_resources FOR INSERT
	TO authenticated
	WITH CHECK (public.can_manage_internal_catalog());

DROP POLICY IF EXISTS "admins_update_resources" ON public.product_resources;
CREATE POLICY "admins_update_resources"
	ON public.product_resources FOR UPDATE
	TO authenticated
	USING (public.can_manage_internal_catalog())
	WITH CHECK (public.can_manage_internal_catalog());

DROP POLICY IF EXISTS "admins_delete_resources" ON public.product_resources;
CREATE POLICY "admins_delete_resources"
	ON public.product_resources FOR DELETE
	TO authenticated
	USING (public.can_manage_internal_catalog());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.plantillas_mensajes TO authenticated;
GRANT SELECT ON public.product_resources TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_resources TO authenticated;

-- ============================================================
-- 5. Plantillas globales iniciales (solo si la tabla está vacía)
-- ============================================================
INSERT INTO public.plantillas_mensajes (equipo_id, titulo, categoria, contenido, orden, activo)
SELECT NULL, v.titulo, v.categoria, v.contenido, v.orden, true
FROM (
	VALUES
		(
			'Cotización rápida',
			'cotizacion',
			E'Hola 👋 te comparto la información de *{nombre}*:\n\n💰 *Precio:* {precio}\n📌 *Ficha completa, fotos y videos:*\n{link_info}\n\n📄 *Ficha técnica PDF:*\n{link_pdf}\n\nQuedo pendiente si deseas cotización formal, opciones de envío o agendar demostración.',
			1
		),
		(
			'Requisitos de instalación',
			'instalacion',
			E'📋 *Requisitos previos para {nombre}*\n\n• Espacio libre y nivelado con acceso amplio para maniobra\n• Conexión eléctrica regulada con tierra física\n• Ventilación/extracción adecuada en el área de trabajo\n\n📄 *Manual / documentación:*\n{link_manual}\n\n📌 *Detalles del equipo:*\n{link_info}\n\nSi tienes dudas con tu instalación eléctrica o espacio, compárteme fotos y te apoyamos.',
			2
		),
		(
			'Seguimiento comercial',
			'seguimiento',
			E'Hola 👋 solo para dar seguimiento a tu interés en *{nombre}* ({precio}).\n\nAquí tienes de nuevo la ficha con fotos y videos por si quieres revisarla con tu equipo:\n{link_info}\n\n¿Te gustaría que revisemos disponibilidad inmediata o tiempos de entrega a tu ciudad?',
			3
		)
) AS v(titulo, categoria, contenido, orden)
WHERE NOT EXISTS (SELECT 1 FROM public.plantillas_mensajes LIMIT 1);
