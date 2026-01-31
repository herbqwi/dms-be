import { z } from '@hono/zod-openapi';

import {
  createPaginatedResponseSchema,
  createSortBySchema,
  sanitizedString,
  sortOrderSchema,
  timestampsSchema,
} from '../../../lib/schema-helpers';

// Stock status enum values (computed from quantity and threshold)
export const stockStatusValues = ['in_stock', 'low_stock', 'out_of_stock'] as const;
export type StockStatus = (typeof stockStatusValues)[number];

// Helper to compute stock status from quantity and threshold
export function computeStockStatus(quantity: number, lowStockThreshold: number): StockStatus {
  if (quantity === 0) return 'out_of_stock';
  if (quantity <= lowStockThreshold) return 'low_stock';
  return 'in_stock';
}

// Branch stock schema for creating/updating
export const branchStockInputSchema = z.object({
  branchId: z.string().uuid(),
  quantity: z.number().int().min(0),
  lowStockThreshold: z.number().int().min(0).default(5),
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
  lowStockThreshold: z.number().int(),
  status: z.enum(stockStatusValues), // Computed from quantity and threshold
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
export const stockSortByValues = ['createdAt', 'name', 'category', 'sku', 'vendor', 'quantity', 'assetValue'] as const;
export type StockSortBy = (typeof stockSortByValues)[number];

export const stockItemQuerySchema = z.object({
  search: z.string().optional(),
  category: z.string().optional(),
  vendor: z.string().optional(),
  status: z.enum(stockStatusValues).optional(),
  branchId: z.string().uuid().optional(),
  sortBy: createSortBySchema(stockSortByValues),
  sortOrder: sortOrderSchema,
});

// Update branch stock schema
export const updateBranchStockSchema = z.object({
  quantity: z.number().int().min(0).optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
});

// Add branch stock schema
export const addBranchStockSchema = z.object({
  branchId: z.string().uuid(),
  quantity: z.number().int().min(0).default(0),
  lowStockThreshold: z.number().int().min(0).default(5),
});

// Bulk restock schema
export const bulkRestockSchema = z.object({
  branchId: z.string().uuid(),
  items: z
    .array(
      z.object({
        stockItemId: z.string().uuid(),
        quantity: z.number().int().min(1),
      })
    )
    .min(1),
  notes: z.string().max(500).optional(),
  recordExpense: z.boolean().optional().default(false),
});

// Bulk restock response schema
export const bulkRestockResponseSchema = z.object({
  success: z.boolean(),
  updatedCount: z.number().int(),
  branchId: z.string().uuid(),
  expenseId: z.string().uuid().optional(),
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
export type BulkRestockInput = z.infer<typeof bulkRestockSchema>;
export type BulkRestockResponse = z.infer<typeof bulkRestockResponseSchema>;
