CREATE TABLE "contact_followups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" uuid,
	"message_id" uuid,
	"assignee_id" uuid,
	"next_step" text,
	"follow_up_on" date,
	"updated_by_label" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_followups_visitor_id_unique" UNIQUE("visitor_id"),
	CONSTRAINT "contact_followups_message_id_unique" UNIQUE("message_id"),
	CONSTRAINT "contact_followups_one_target" CHECK (num_nonnulls("contact_followups"."visitor_id", "contact_followups"."message_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "contact_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" uuid,
	"message_id" uuid,
	"body" text NOT NULL,
	"author_id" uuid,
	"author_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_notes_one_target" CHECK (num_nonnulls("contact_notes"."visitor_id", "contact_notes"."message_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "event_budgets" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"amount_cents" integer NOT NULL,
	"updated_by_label" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_receipts" (
	"expense_id" uuid PRIMARY KEY NOT NULL,
	"file_name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "participant_checkins" (
	"participant_id" uuid PRIMARY KEY NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_in_by" uuid,
	"checked_in_by_label" text
);
--> statement-breakpoint
ALTER TABLE "event_expenses" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "event_expenses" ADD COLUMN "needs_reimbursement" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "event_expenses" ADD COLUMN "reimbursed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event_expenses" ADD COLUMN "reimbursed_by_label" text;--> statement-breakpoint
ALTER TABLE "contact_followups" ADD CONSTRAINT "contact_followups_visitor_id_visitors_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "public"."visitors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_followups" ADD CONSTRAINT "contact_followups_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_followups" ADD CONSTRAINT "contact_followups_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_visitor_id_visitors_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "public"."visitors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_budgets" ADD CONSTRAINT "event_budgets_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_receipts" ADD CONSTRAINT "expense_receipts_expense_id_event_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."event_expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_checkins" ADD CONSTRAINT "participant_checkins_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant_checkins" ADD CONSTRAINT "participant_checkins_checked_in_by_users_id_fk" FOREIGN KEY ("checked_in_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_followups_assignee_idx" ON "contact_followups" USING btree ("assignee_id");--> statement-breakpoint
CREATE INDEX "contact_notes_visitor_idx" ON "contact_notes" USING btree ("visitor_id","created_at");--> statement-breakpoint
CREATE INDEX "contact_notes_message_idx" ON "contact_notes" USING btree ("message_id","created_at");--> statement-breakpoint
-- O papel Administrador não é editável no painel e o db:seed não altera papéis que já existem.
UPDATE "roles" SET "permissions" = ARRAY(SELECT DISTINCT unnest("permissions" || ARRAY['participantes.presenca']::text[])) WHERE "name" = 'Administrador' AND "is_system" = true;
