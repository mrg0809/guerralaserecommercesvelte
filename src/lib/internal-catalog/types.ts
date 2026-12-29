export type PriorityGroup =
	| 'maquinas'
	| 'chillers'
	| 'compresores'
	| 'extractores'
	| 'tubos'
	| 'otros';

export type CatalogFilterKey = 'principales' | PriorityGroup | 'todo';

export type MessageTemplateCategory =
	| 'ventas'
	| 'cotizacion'
	| 'instalacion'
	| 'soporte'
	| 'seguimiento'
	| 'general';

export type ProductResourceType =
	| 'pdf_ficha'
	| 'pdf_manual'
	| 'pdf_instalacion'
	| 'pdf_otro'
	| 'video_youtube'
	| 'soporte_nota'
	| 'soporte_link';

export interface MessageTemplate {
	id: string;
	equipo_id: string | null;
	titulo: string;
	categoria: MessageTemplateCategory;
	contenido: string;
	orden: number;
	activo: boolean;
	created_at?: string;
	updated_at?: string;
}

export interface ProductResource {
	id: string;
	product_id: string;
	resource_type: ProductResourceType;
	title: string;
	description: string | null;
	url: string | null;
	youtube_id: string | null;
	content: string | null;
	is_public: boolean;
	display_order: number;
	is_active: boolean;
	created_at?: string;
	updated_at?: string;
}

export interface EquipmentSpec {
	id: string;
	specification_key: string;
	specification_value: string;
	data_type?: string | null;
}

export interface EquipmentVariant {
	id: string;
	name: string;
	sku: string | null;
	price: number;
	stock_quantity: number | null;
	is_active: boolean | null;
	attributes?: Record<string, unknown> | null;
}

export interface EquipmentMediaItem {
	id: string;
	url: string;
	thumbnail_url: string | null;
	alt_text: string | null;
	is_primary: boolean | null;
	display_order: number | null;
	media_type: string;
}

export interface EquipmentBundle {
	id: string;
	name: string;
	description: string | null;
	bundle_price: number;
	discount_percentage: number | null;
	sku: string | null;
	stock_quantity: number | null;
}

export interface SupportKnowledgeArticle {
	id: string;
	title: string;
	content: string;
	channel: string;
	tags: string[] | null;
	source_url: string | null;
	updated_at: string;
}

export interface EquipmentVariantSummary {
	id: string;
	name: string;
	price: number;
	sku: string | null;
}

export interface InternalEquipmentSummary {
	id: string;
	name: string;
	slug: string;
	sku: string | null;
	short_description: string | null;
	base_price: number;
	min_price: number;
	has_variants: boolean;
	variant_count: number;
	variant_names: string[];
	variant_options?: EquipmentVariantSummary[];
	stock_quantity: number;
	is_active: boolean;
	category_id: string | null;
	category_name: string | null;
	category_slug: string | null;
	root_category_name: string | null;
	root_category_slug: string | null;
	subcategory_label: string | null;
	priority_group: PriorityGroup;
	priority_rank: number;
	primary_image_url: string;
	technical_sheet_url: string | null;
	manual_pdf_url: string | null;
	specs_preview: Array<{ key: string; value: string }>;
	tags: string[];
	template_count: number;
	video_count: number;
	doc_count: number;
}

export interface InternalEquipmentDetail extends InternalEquipmentSummary {
	description: string | null;
	meta_title: string | null;
	meta_description: string | null;
	media: EquipmentMediaItem[];
	variants: EquipmentVariant[];
	bundles: EquipmentBundle[];
	specifications: EquipmentSpec[];
	templates: MessageTemplate[];
	resources: ProductResource[];
	support_articles: SupportKnowledgeArticle[];
}
