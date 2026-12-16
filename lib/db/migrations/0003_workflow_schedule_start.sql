ALTER TABLE "workflow_schedules" ALTER COLUMN "next_run_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workflow_schedules" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "workflow_schedules" ADD COLUMN "once" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workflow_schedules" ADD COLUMN "authorized_by" text;--> statement-breakpoint
ALTER TABLE "workflow_schedules" ADD COLUMN "development" boolean;