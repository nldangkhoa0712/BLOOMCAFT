CREATE TABLE "commerce"."payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" varchar(20) NOT NULL,
	"attempt" integer NOT NULL,
	"txn_ref" varchar(100) NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"gateway_txn_no" varchar(50),
	"response_code" varchar(10),
	"bank_code" varchar(20),
	"paid_at" timestamp(3) with time zone,
	"expires_at" timestamp(3) with time zone NOT NULL,
	"raw_payload" jsonb,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_transactions_txn_ref_key" UNIQUE("txn_ref"),
	CONSTRAINT "payment_transactions_order_attempt_key" UNIQUE("order_id","attempt"),
	CONSTRAINT "payment_transactions_provider_check" CHECK ((provider)::text = ANY ((ARRAY['VNPAY'::character varying])::text[])),
	CONSTRAINT "payment_transactions_status_check" CHECK ((status)::text = ANY ((ARRAY['PENDING'::character varying, 'SUCCESS'::character varying, 'FAILED'::character varying, 'EXPIRED'::character varying, 'SUPERSEDED'::character varying])::text[])),
	CONSTRAINT "payment_transactions_amount_check" CHECK (amount > (0)::numeric),
	CONSTRAINT "payment_transactions_attempt_check" CHECK (attempt >= 1)
);
--> statement-breakpoint
ALTER TABLE "commerce"."payment_transactions" ADD CONSTRAINT "payment_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_payment_transactions_order_pending" ON "commerce"."payment_transactions" USING btree ("order_id" uuid_ops) WHERE status = 'PENDING';--> statement-breakpoint
CREATE INDEX "ix_payment_transactions_pending_expiry" ON "commerce"."payment_transactions" USING btree ("expires_at" timestamptz_ops) WHERE status = 'PENDING';
