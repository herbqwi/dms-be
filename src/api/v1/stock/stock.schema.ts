import { z } from '@hono/zod-openapi';

import {
  createPaginatedResponseSchema,
  sanitizedString,
  timestampsSchema,
} from '../../../lib/schema-helpers';

// Stock status enum values
export const stockStatusValues = ['in_stock', 'low_stock', 'out_of_stock'] as const;
export type StockStatus = (typeof stockStatusValues)[number];

// Branch stock schema for creating/updating
export const branchStockInputSchema = z.object({
  branchId: z.string().uuid(),
  quantity: z.number().int().min(0),
  status: z.enum(stockStatusValues),
});

// Create stock item schema
export const createStockItemSchema = z.object({
  name: sanitizedString(1, 255),
  category: z.string().max(100).optional().nullable(),
  imageUrl: z.string().url().optional().nullable(),
  sku: z.string().max(50).optional().nullable(),
  vendor: z.string().max(255).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  tags: z.array(z.string().max(50)).max(20).optional().nullable(),
  assetValue: z.number().int().min(0).optional().default(0),
  branchStocks: z.array(branchStockInputSchema).optional(),
});

// Update stock item schema
export const updateStockItemSchema = createStockItemSchema.partial().omit({ branchStocks: true });

// Branch stock response schema
export const branchStockResponseSchema = z.object({
  id: z.string().uuid(),
  stockItemId: z.string().uuid(),
  branchId: z.string().uuid(),
  branchName: z.string().optional(),
  quantity: z.number().int(),
  status: z.enum(stockStatusValues),
  ...timestampsSchema,
});

// Stock item response schema
export const stockItemResponseSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string(),
  name: z.string(),
  category: z.string().nullish(),
  imageUrl: z.string().nullish(),
  sku: z.string().nullish(),
  vendor: z.string().nullish(),
  description: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
  assetValue: z.number().int(),
  totalQuantity: z.number().int().optional(),
  branchStocks: z.array(branchStockResponseSchema).optional(),
  ...timestampsSchema,
});

// Stock item list response schema (without branch details for performance)
export const stockItemListResponseSchema = createPaginatedResponseSchema(
  stockItemResponseSchema.omit({ branchStocks: true }).extend({
    quantity: z.number().int().optional(),
    status: z.enum(stockStatusValues).optional(),
  })
);

// Stock item query schema
export const stockItemQuerySchema = z.object({
  search: z.string().optional(),
  category: z.string().optional(),
  vendor: z.string().optional(),
  status: z.enum(stockStatusValues).optional(),
  branchId: z.string().uuid().optional(),
});

// Update branch stock schema
export const updateBranchStockSchema = z.object({
  quantity: z.number().int().min(0).optional(),
  status: z.enum(stockStatusValues).optional(),
});

// Add branch stock schema
export const addBranchStockSchema = z.object({
  branchId: z.string().uuid(),
  quantity: z.number().int().min(0).default(0),
  status: z.enum(stockStatusValues).default('in_stock'),
});

// Autocomplete response schemas
export const categoriesResponseSchema = z.object({
  data: z.array(z.string()),
});

export const vendorsResponseSchema = z.object({
  data: z.array(z.string()),
});

// Type exports
export type CreateStockItemInput = z.infer<typeof createStockItemSchema>;
export type UpdateStockItemInput = z.infer<typeof updateStockItemSchema>;
export type StockItemResponse = z.infer<typeof stockItemResponseSchema>;
export type BranchStockResponse = z.infer<typeof branchStockResponseSchema>;
export type StockItemQueryFilters = z.infer<typeof stockItemQuerySchema>;
export type UpdateBranchStockInput = z.infer<typeof updateBranchStockSchema>;
export type AddBranchStockInput = z.infer<typeof addBranchStockSchema>;
export type BranchStockInput = z.infer<typeof branchStockInputSchema>;
