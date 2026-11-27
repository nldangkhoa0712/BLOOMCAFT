CREATE TABLE "catalog"."banners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(150) NOT NULL,
	"subtitle" varchar(300),
	"image_url" text NOT NULL,
	"image_public_id" varchar(255) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "banners_image_public_id_key" UNIQUE("image_public_id"),
	CONSTRAINT "banners_sort_order_check" CHECK (sort_order >= 0)
);
--> statement-breakpoint
CREATE INDEX "ix_banners_active_sort" ON "catalog"."banners" USING btree ("is_active" bool_ops,"sort_order" int4_ops);
