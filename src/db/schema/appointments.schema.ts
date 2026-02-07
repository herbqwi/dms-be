import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { branch } from './branches.schema';
import { dentist } from './dentists.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { patient } from './patients.schema';
import { treatmentPlan, treatmentProcedure } from './treatment-plans.schema';

export const appointmentStatusEnum = pgEnum('appointment_status', [
  'scheduled',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
]);

export const appointment = pgTable(
  'appointment',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patient.id, { onDelete: 'cascade' }),
    dentistId: uuid('dentist_id')
      .notNull()
      .references(() => dentist.id, { onDelete: 'restrict' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').references(() => branch.id, { onDelete: 'set null' }),
    treatmentPlanId: uuid('treatment_plan_id').references(() => treatmentPlan.id, {
      onDelete: 'set null',
    }),
    procedureId: uuid('procedure_id').references(() => treatmentProcedure.id, {
      onDelete: 'set null',
    }),
    title: text('title'),
    startTime: timestamp('start_time', { withTimezone: true }).notNull(),
    endTime: timestamp('end_time', { withTimezone: true }).notNull(),
    status: appointmentStatusEnum('status').notNull().default('scheduled'),
    notes: text('notes'),
    cancellationReason: text('cancellation_reason'),
    ...timestamps,
  },
  (table) => [
    index('appointment_org_start_time_idx').on(table.organizationId, table.startTime),
    index('appointment_org_dentist_start_idx').on(
      table.organizationId,
      table.dentistId,
      table.startTime
    ),
    index('appointment_org_patient_idx').on(table.organizationId, table.patientId),
    index('appointment_org_status_idx').on(table.organizationId, table.status),
    index('appointment_branch_idx').on(table.branchId),
    index('appointment_procedure_idx').on(table.procedureId),
  ]
);

export type Appointment = typeof appointment.$inferSelect;
export type NewAppointment = typeof appointment.$inferInsert;
export type AppointmentStatus = (typeof appointmentStatusEnum.enumValues)[number];
