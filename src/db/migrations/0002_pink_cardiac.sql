CREATE INDEX "clinic_owner_idx" ON "clinic" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "clinic_member_user_idx" ON "clinic_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "clinic_member_clinic_idx" ON "clinic_member" USING btree ("clinic_id");--> statement-breakpoint
ALTER TABLE "clinic_member" ADD CONSTRAINT "clinic_member_user_clinic_unique" UNIQUE("user_id","clinic_id");