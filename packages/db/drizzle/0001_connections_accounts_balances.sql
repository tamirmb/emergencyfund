CREATE TYPE "public"."account_classification" AS ENUM('asset', 'liability');--> statement-breakpoint
CREATE TYPE "public"."account_type" AS ENUM('cash', 'credit', 'loan', 'investment', 'retirement', 'property', 'other');--> statement-breakpoint
CREATE TYPE "public"."account_visibility" AS ENUM('private', 'summary', 'balance', 'full');--> statement-breakpoint
CREATE TYPE "public"."connection_status" AS ENUM('active', 'needs_reauth', 'error', 'disconnected');--> statement-breakpoint
CREATE TYPE "public"."provider" AS ENUM('plaid', 'manual');--> statement-breakpoint
CREATE TYPE "public"."snapshot_source" AS ENUM('sync', 'manual', 'backfill');--> statement-breakpoint
CREATE TABLE "account_owner" (
	"account_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"share_bps" integer NOT NULL,
	CONSTRAINT "account_owner_account_id_member_id_pk" PRIMARY KEY("account_id","member_id"),
	CONSTRAINT "account_owner_share_bps_range" CHECK ("account_owner"."share_bps" between 1 and 10000)
);
--> statement-breakpoint
CREATE TABLE "balance_snapshot" (
	"account_id" uuid NOT NULL,
	"as_of" date NOT NULL,
	"balance_minor" bigint NOT NULL,
	"available_minor" bigint,
	"limit_minor" bigint,
	"source" "snapshot_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "balance_snapshot_account_id_as_of_pk" PRIMARY KEY("account_id","as_of")
);
--> statement-breakpoint
CREATE TABLE "connection" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"created_by_member_id" uuid,
	"provider" "provider" NOT NULL,
	"provider_item_id" text,
	"access_token_enc" text,
	"institution_id" text,
	"institution_name" text,
	"status" "connection_status" DEFAULT 'active' NOT NULL,
	"error_code" text,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "financial_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"provider_account_id" text NOT NULL,
	"name" text NOT NULL,
	"official_name" text,
	"mask" text,
	"type" "account_type" NOT NULL,
	"subtype" text,
	"classification" "account_classification" NOT NULL,
	"currency" text NOT NULL,
	"visibility" "account_visibility" DEFAULT 'balance' NOT NULL,
	"is_hidden" boolean DEFAULT false NOT NULL,
	"include_in_net_worth" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account_owner" ADD CONSTRAINT "account_owner_account_id_financial_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."financial_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_owner" ADD CONSTRAINT "account_owner_member_id_household_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."household_member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "balance_snapshot" ADD CONSTRAINT "balance_snapshot_account_id_financial_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."financial_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection" ADD CONSTRAINT "connection_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection" ADD CONSTRAINT "connection_created_by_member_id_household_member_id_fk" FOREIGN KEY ("created_by_member_id") REFERENCES "public"."household_member"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_account" ADD CONSTRAINT "financial_account_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_account" ADD CONSTRAINT "financial_account_connection_id_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_owner_member_id_index" ON "account_owner" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "connection_household_id_index" ON "connection" USING btree ("household_id");--> statement-breakpoint
CREATE UNIQUE INDEX "connection_provider_provider_item_id_index" ON "connection" USING btree ("provider","provider_item_id");--> statement-breakpoint
CREATE INDEX "financial_account_household_id_index" ON "financial_account" USING btree ("household_id");--> statement-breakpoint
CREATE UNIQUE INDEX "financial_account_connection_id_provider_account_id_index" ON "financial_account" USING btree ("connection_id","provider_account_id");