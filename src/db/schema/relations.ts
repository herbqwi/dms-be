import { relations } from 'drizzle-orm';

import { appointment } from './appointments.schema';
import { auditLog } from './audit.schema';
import {
  account,
  pendingAccountDeletion,
  session,
  subscription,
  twoFactor,
  user,
} from './auth.schema';
import { branch } from './branches.schema';
import { dentist } from './dentists.schema';
import { expense, expenseItem } from './expenses.schema';
import { exportJob } from './exports.schema';
import { invoice, payment, paymentDistribution } from './invoices.schema';
import { notification } from './notifications.schema';
import { invitation, member, organization } from './organization.schema';
import { ownershipTransferOtp } from './ownership-transfer.schema';
import { patientAttachment } from './patient-attachments.schema';
import { patient } from './patients.schema';
import { memberPermission, permission, role, rolePermission } from './rbac.schema';
import { branchStock, procedureStockItem, stockItem } from './stock.schema';
import { treatmentPlan, treatmentProcedure } from './treatment-plans.schema';
import { treatment } from './treatments.schema';
import { userPreferences } from './user-preferences.schema';

export const userRelations = relations(user, ({ one, many }) => ({
  sessions: many(session),
  accounts: many(account),
  members: many(member),
  dentistProfiles: many(dentist),
  notifications: many(notification),
  exportJobsCreated: many(exportJob),
  preferences: one(userPreferences),
  twoFactor: one(twoFactor),
  pendingAccountDeletions: many(pendingAccountDeletion),
  auditLogs: many(auditLog),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
  organization: one(organization, {
    fields: [session.activeOrganizationId],
    references: [organization.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const organizationRelations = relations(organization, ({ many }) => ({
  members: many(member),
  invitations: many(invitation),
  branches: many(branch),
  patients: many(patient),
  dentists: many(dentist),
  appointments: many(appointment),
  treatmentPlans: many(treatmentPlan),
  invoices: many(invoice),
  payments: many(payment),
  roles: many(role),
  notifications: many(notification),
  stockItems: many(stockItem),
  expenses: many(expense),
  treatments: many(treatment),
  exportJobs: many(exportJob),
  subscriptions: many(subscription),
  auditLogs: many(auditLog),
  patientAttachments: many(patientAttachment),
}));

export const memberRelations = relations(member, ({ one, many }) => ({
  user: one(user, {
    fields: [member.userId],
    references: [user.id],
  }),
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  memberPermissions: many(memberPermission),
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  inviter: one(user, {
    fields: [invitation.inviterId],
    references: [user.id],
  }),
}));

export const branchRelations = relations(branch, ({ one, many }) => ({
  organization: one(organization, {
    fields: [branch.organizationId],
    references: [organization.id],
  }),
  appointments: many(appointment),
  branchStocks: many(branchStock),
  procedureStockItems: many(procedureStockItem),
  expenses: many(expense),
  exportJobs: many(exportJob),
}));

export const patientRelations = relations(patient, ({ one, many }) => ({
  organization: one(organization, {
    fields: [patient.organizationId],
    references: [organization.id],
  }),
  primaryDentist: one(dentist, {
    fields: [patient.primaryDentistId],
    references: [dentist.id],
  }),
  appointments: many(appointment),
  treatmentPlans: many(treatmentPlan),
  invoices: many(invoice),
  attachments: many(patientAttachment),
}));

export const patientAttachmentRelations = relations(patientAttachment, ({ one }) => ({
  patient: one(patient, {
    fields: [patientAttachment.patientId],
    references: [patient.id],
  }),
  organization: one(organization, {
    fields: [patientAttachment.organizationId],
    references: [organization.id],
  }),
}));

export const dentistRelations = relations(dentist, ({ one, many }) => ({
  user: one(user, {
    fields: [dentist.userId],
    references: [user.id],
  }),
  organization: one(organization, {
    fields: [dentist.organizationId],
    references: [organization.id],
  }),
  appointments: many(appointment),
  treatmentPlans: many(treatmentPlan),
  primaryPatients: many(patient),
  paymentDistributions: many(paymentDistribution),
}));

export const appointmentRelations = relations(appointment, ({ one }) => ({
  organization: one(organization, {
    fields: [appointment.organizationId],
    references: [organization.id],
  }),
  patient: one(patient, {
    fields: [appointment.patientId],
    references: [patient.id],
  }),
  dentist: one(dentist, {
    fields: [appointment.dentistId],
    references: [dentist.id],
  }),
  branch: one(branch, {
    fields: [appointment.branchId],
    references: [branch.id],
  }),
  treatmentPlan: one(treatmentPlan, {
    fields: [appointment.treatmentPlanId],
    references: [treatmentPlan.id],
  }),
  procedure: one(treatmentProcedure, {
    fields: [appointment.procedureId],
    references: [treatmentProcedure.id],
  }),
}));

export const treatmentPlanRelations = relations(treatmentPlan, ({ one, many }) => ({
  organization: one(organization, {
    fields: [treatmentPlan.organizationId],
    references: [organization.id],
  }),
  patient: one(patient, {
    fields: [treatmentPlan.patientId],
    references: [patient.id],
  }),
  dentist: one(dentist, {
    fields: [treatmentPlan.dentistId],
    references: [dentist.id],
  }),
  branch: one(branch, {
    fields: [treatmentPlan.branchId],
    references: [branch.id],
  }),
  procedures: many(treatmentProcedure),
  invoices: many(invoice),
  appointments: many(appointment),
}));

export const treatmentProcedureRelations = relations(treatmentProcedure, ({ one, many }) => ({
  treatmentPlan: one(treatmentPlan, {
    fields: [treatmentProcedure.treatmentPlanId],
    references: [treatmentPlan.id],
  }),
  dentist: one(dentist, {
    fields: [treatmentProcedure.dentistId],
    references: [dentist.id],
  }),
  appointments: many(appointment),
  procedureStockItems: many(procedureStockItem),
  paymentDistributions: many(paymentDistribution),
}));

export const invoiceRelations = relations(invoice, ({ one, many }) => ({
  organization: one(organization, {
    fields: [invoice.organizationId],
    references: [organization.id],
  }),
  patient: one(patient, {
    fields: [invoice.patientId],
    references: [patient.id],
  }),
  treatmentPlan: one(treatmentPlan, {
    fields: [invoice.treatmentPlanId],
    references: [treatmentPlan.id],
  }),
  payments: many(payment),
}));

export const paymentRelations = relations(payment, ({ one, many }) => ({
  invoice: one(invoice, {
    fields: [payment.invoiceId],
    references: [invoice.id],
  }),
  distributions: many(paymentDistribution),
}));

export const paymentDistributionRelations = relations(paymentDistribution, ({ one }) => ({
  payment: one(payment, {
    fields: [paymentDistribution.paymentId],
    references: [payment.id],
  }),
  dentist: one(dentist, {
    fields: [paymentDistribution.dentistId],
    references: [dentist.id],
  }),
  procedure: one(treatmentProcedure, {
    fields: [paymentDistribution.procedureId],
    references: [treatmentProcedure.id],
  }),
}));

export const roleRelations = relations(role, ({ one, many }) => ({
  organization: one(organization, {
    fields: [role.organizationId],
    references: [organization.id],
  }),
  rolePermissions: many(rolePermission),
}));

export const permissionRelations = relations(permission, ({ many }) => ({
  rolePermissions: many(rolePermission),
  memberPermissions: many(memberPermission),
}));

export const rolePermissionRelations = relations(rolePermission, ({ one }) => ({
  role: one(role, {
    fields: [rolePermission.roleId],
    references: [role.id],
  }),
  permission: one(permission, {
    fields: [rolePermission.permissionId],
    references: [permission.id],
  }),
}));

export const memberPermissionRelations = relations(memberPermission, ({ one }) => ({
  member: one(member, {
    fields: [memberPermission.memberId],
    references: [member.id],
  }),
  permission: one(permission, {
    fields: [memberPermission.permissionId],
    references: [permission.id],
  }),
}));

export const notificationRelations = relations(notification, ({ one }) => ({
  user: one(user, {
    fields: [notification.userId],
    references: [user.id],
  }),
  organization: one(organization, {
    fields: [notification.organizationId],
    references: [organization.id],
  }),
}));

export const exportJobRelations = relations(exportJob, ({ one }) => ({
  organization: one(organization, {
    fields: [exportJob.organizationId],
    references: [organization.id],
  }),
  createdByUser: one(user, {
    fields: [exportJob.createdByUserId],
    references: [user.id],
  }),
  branch: one(branch, {
    fields: [exportJob.branchId],
    references: [branch.id],
  }),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
  user: one(user, {
    fields: [auditLog.userId],
    references: [user.id],
  }),
  organization: one(organization, {
    fields: [auditLog.organizationId],
    references: [organization.id],
  }),
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(user, {
    fields: [userPreferences.userId],
    references: [user.id],
  }),
}));

export const stockItemRelations = relations(stockItem, ({ one, many }) => ({
  organization: one(organization, {
    fields: [stockItem.organizationId],
    references: [organization.id],
  }),
  branchStocks: many(branchStock),
  procedureStockItems: many(procedureStockItem),
  expenseItems: many(expenseItem),
}));

export const treatmentRelations = relations(treatment, ({ one }) => ({
  organization: one(organization, {
    fields: [treatment.organizationId],
    references: [organization.id],
  }),
}));

export const branchStockRelations = relations(branchStock, ({ one }) => ({
  stockItem: one(stockItem, {
    fields: [branchStock.stockItemId],
    references: [stockItem.id],
  }),
  branch: one(branch, {
    fields: [branchStock.branchId],
    references: [branch.id],
  }),
}));

export const procedureStockItemRelations = relations(procedureStockItem, ({ one }) => ({
  procedure: one(treatmentProcedure, {
    fields: [procedureStockItem.procedureId],
    references: [treatmentProcedure.id],
  }),
  stockItem: one(stockItem, {
    fields: [procedureStockItem.stockItemId],
    references: [stockItem.id],
  }),
  branch: one(branch, {
    fields: [procedureStockItem.branchId],
    references: [branch.id],
  }),
}));

export const expenseRelations = relations(expense, ({ one, many }) => ({
  organization: one(organization, {
    fields: [expense.organizationId],
    references: [organization.id],
  }),
  branch: one(branch, {
    fields: [expense.branchId],
    references: [branch.id],
  }),
  items: many(expenseItem),
}));

export const expenseItemRelations = relations(expenseItem, ({ one }) => ({
  expense: one(expense, {
    fields: [expenseItem.expenseId],
    references: [expense.id],
  }),
  stockItem: one(stockItem, {
    fields: [expenseItem.stockItemId],
    references: [stockItem.id],
  }),
}));

export const ownershipTransferOtpRelations = relations(ownershipTransferOtp, ({ one }) => ({
  organization: one(organization, {
    fields: [ownershipTransferOtp.organizationId],
    references: [organization.id],
  }),
  currentOwner: one(user, {
    fields: [ownershipTransferOtp.currentOwnerId],
    references: [user.id],
    relationName: 'currentOwnerTransfers',
  }),
  newOwner: one(user, {
    fields: [ownershipTransferOtp.newOwnerId],
    references: [user.id],
    relationName: 'newOwnerTransfers',
  }),
}));

export const pendingAccountDeletionRelations = relations(pendingAccountDeletion, ({ one }) => ({
  user: one(user, {
    fields: [pendingAccountDeletion.userId],
    references: [user.id],
  }),
}));

export const twoFactorRelations = relations(twoFactor, ({ one }) => ({
  user: one(user, {
    fields: [twoFactor.userId],
    references: [user.id],
  }),
}));

export const subscriptionRelations = relations(subscription, ({ one }) => ({
  organization: one(organization, {
    fields: [subscription.referenceId],
    references: [organization.id],
  }),
}));
