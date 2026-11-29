CREATE TABLE "identity"."password_reset_otps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp(3) with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"consumed_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_otps_attempts_check" CHECK (attempts >= 0)
);
--> statement-breakpoint
CREATE TABLE "identity"."social_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" varchar(20) NOT NULL,
	"provider_user_id" varchar(255) NOT NULL,
	"email" varchar(255),
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_accounts_provider_user_key" UNIQUE("provider","provider_user_id"),
	CONSTRAINT "social_accounts_user_provider_key" UNIQUE("user_id","provider"),
	CONSTRAINT "social_accounts_provider_check" CHECK ((provider)::text = ANY ((ARRAY['GOOGLE'::character varying])::text[]))
);
--> statement-breakpoint
ALTER TABLE "identity"."password_reset_otps" ADD CONSTRAINT "password_reset_otps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."social_accounts" ADD CONSTRAINT "social_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_password_reset_otps_user_created" ON "identity"."password_reset_otps" USING btree ("user_id" uuid_ops,"created_at" timestamptz_ops);
