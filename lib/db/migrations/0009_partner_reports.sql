CREATE TABLE "partner_report_rows" (
	"workspace_id" text NOT NULL,
	"day" date NOT NULL,
	"partner" text NOT NULL,
	"orders" double precision NOT NULL,
	CONSTRAINT "partner_report_rows_workspace_id_day_partner_pk" PRIMARY KEY("workspace_id","day","partner")
);
--> statement-breakpoint
CREATE TABLE "partner_reports" (
	"workspace_id" text PRIMARY KEY NOT NULL,
	"file_name" text NOT NULL,
	"rows_processed" integer NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "partner_report_rows" ADD CONSTRAINT "partner_report_rows_workspace_id_partner_reports_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."partner_reports"("workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_reports" ADD CONSTRAINT "partner_reports_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;