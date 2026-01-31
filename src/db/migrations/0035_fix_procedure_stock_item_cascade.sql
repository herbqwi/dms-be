ALTER TABLE "procedure_stock_item" DROP CONSTRAINT "procedure_stock_item_stock_item_id_stock_item_id_fk";--> statement-breakpoint
ALTER TABLE "procedure_stock_item" DROP CONSTRAINT "procedure_stock_item_branch_id_branch_id_fk";--> statement-breakpoint
ALTER TABLE "procedure_stock_item" ADD CONSTRAINT "procedure_stock_item_stock_item_id_stock_item_id_fk" FOREIGN KEY ("stock_item_id") REFERENCES "public"."stock_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "procedure_stock_item" ADD CONSTRAINT "procedure_stock_item_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE cascade ON UPDATE no action;
