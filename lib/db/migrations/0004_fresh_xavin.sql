CREATE TABLE "workflow_assistant_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" text NOT NULL,
	"workflow_id" uuid NOT NULL,
	"user_id" text,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"proposed_graph" jsonb,
	"issues" jsonb,
	"applied" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workflows" ADD COLUMN "assistant_brief" text;--> statement-breakpoint
ALTER TABLE "workflow_assistant_messages" ADD CONSTRAINT "workflow_assistant_messages_workflow_id_workflows_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."workflows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workflow_assistant_messages_workflow_created_idx" ON "workflow_assistant_messages" USING btree ("workflow_id","created_at");