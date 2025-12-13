import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { organization } from './organization.schema';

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
    patientId: uuid('patient_id').notNull(),
    dentistId: uuid('dentist_id').notNull(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id'),
    treatmentPlanId: uuid('treatment_plan_id'),
    startTime: timestamp('start_time', { mode: 'date', withTimezone: true }).notNull(),
    endTime: timestamp('end_time', { mode: 'date', withTimezone: true }).notNull(),
    status: appointmentStatusEnum('status').notNull().default('scheduled'),
    notes: text('notes'),
    cancellationReason: text('cancellation_reason'),
    ...timestamps,
  },
  (table) => [
    index('appointment_organization_idx').on(table.organizationId),
    index('appointment_patient_idx').on(table.patientId),
    index('appointment_dentist_idx').on(table.dentistId),
    index('appointment_branch_idx').on(table.branchId),
    index('appointment_start_time_idx').on(table.startTime),
    index('appointment_status_idx').on(table.status),
  ]
);

export type Appointment = typeof appointment.$inferSelect;
export type NewAppointment = typeof appointment.$inferInsert;
export type AppointmentStatus = (typeof appointmentStatusEnum.enumValues)[number];
