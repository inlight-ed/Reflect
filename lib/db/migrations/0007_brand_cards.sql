CREATE TABLE "brand_cards" (
	"workspace_id" text NOT NULL,
	"kaspi_sku" text NOT NULL,
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_cards_workspace_id_kaspi_sku_pk" PRIMARY KEY("workspace_id","kaspi_sku")
);
--> statement-breakpoint
ALTER TABLE "brand_cards" ADD CONSTRAINT "brand_cards_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;