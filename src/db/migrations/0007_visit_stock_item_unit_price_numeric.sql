ALTER TABLE "visit_stock_item"
ALTER COLUMN "unit_price" SET DATA TYPE numeric(30,12) USING "unit_price"::numeric(30,12);

ALTER TABLE "visit_stock_item" DROP CONSTRAINT IF EXISTS "visit_stock_item_unit_price_check";
ALTER TABLE "visit_stock_item" ADD CONSTRAINT "visit_stock_item_unit_price_check" CHECK ("unit_price" >= 0);
