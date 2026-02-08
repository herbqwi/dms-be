import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { branch } from './branches.schema';
import { dentist } from './dentists.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { patient } from './patients.schema';

export const treatmentPlanStatusEnum = pgEnum('treatment_plan_status', [
  'pending',
  'in_progress',
  'completed',
  'cancelled',
]);

export const procedureStatusEnum = pgEnum('procedure_status', [
  'pending',
  'in_progress',
  'completed',
  'cancelled',
]);

type ProcedureTeethData = Record<
  string,
  {
    toothNumber: number;
    status: 'healthy' | 'warning' | 'danger';
    comment?: string | null;
    treatmentIds?: string[];
  }
>;

export const treatmentPlan = pgTable(
  'treatment_plan',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patient.id, { onDelete: 'cascade' }),
    dentistId: uuid('dentist_id')
      .notNull()
      .references(() => dentist.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id').references(() => branch.id, { onDelete: 'set null' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    toothNumber: text('tooth_number'),
    status: treatmentPlanStatusEnum('status').notNull().default('pending'),
    estimatedCost: integer('estimated_cost').notNull().default(0),
    notes: text('notes'),
    ...timestamps,
  },
  (table) => [
    index('treatment_plan_org_patient_idx').on(table.organizationId, table.patientId),
    index('treatment_plan_org_status_created_idx').on(
      table.organizationId,
      table.status,
      table.createdAt
    ),
    index('treatment_plan_org_dentist_idx').on(table.organizationId, table.dentistId),
    index('treatment_plan_patient_created_idx').on(table.patientId, table.createdAt),
    index('treatment_plan_branch_idx').on(table.branchId),
    check('treatment_plan_estimated_cost_check', sql`${table.estimatedCost} >= 0`),
  ]
);

export const treatmentProcedure = pgTable(
  'treatment_procedure',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    treatmentPlanId: uuid('treatment_plan_id')
      .notNull()
      .references(() => treatmentPlan.id, { onDelete: 'cascade' }),
    dentistId: uuid('dentist_id').references(() => dentist.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    description: text('description'),
    toothNumber: text('tooth_number'),
    teethData: jsonb('teeth_data').$type<ProcedureTeethData>(),
    status: procedureStatusEnum('status').notNull().default('pending'),
    stepOrder: integer('step_order').notNull().default(1),
    cost: integer('cost').notNull().default(0),
    notes: text('notes'),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('treatment_procedure_plan_idx').on(table.treatmentPlanId),
    index('treatment_procedure_dentist_idx').on(table.dentistId),
    index('treatment_procedure_status_idx').on(table.status),
    check('treatment_procedure_cost_check', sql`${table.cost} >= 0`),
  ]
);

export type TreatmentPlan = typeof treatmentPlan.$inferSelect;
export type NewTreatmentPlan = typeof treatmentPlan.$inferInsert;
export type TreatmentPlanStatus = (typeof treatmentPlanStatusEnum.enumValues)[number];

export type TreatmentProcedure = typeof treatmentProcedure.$inferSelect;
export type NewTreatmentProcedure = typeof treatmentProcedure.$inferInsert;
export type ProcedureStatus = (typeof procedureStatusEnum.enumValues)[number];
