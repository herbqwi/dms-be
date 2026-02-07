/* eslint-disable no-console */
import { eq } from 'drizzle-orm';

import { auth } from '../src/auth';
import { SYSTEM_ROLES } from '../src/config/constants';
import { db } from '../src/db';
import * as schema from '../src/db/schema';
import {
  addMinutes,
  DEMO_BRANCHES,
  DEMO_DENTISTS,
  DEMO_PATIENTS,
  DEMO_PROCEDURES,
  DEMO_STOCK_ITEMS,
  generateInvoiceNumber,
  generatePaymentReference,
  generateTeethData,
  randomElement,
  randomElements,
  randomInt,
  randomPastDate,
  randomPaymentMethod,
  randomToothNumber,
  setTimeOnDate,
  TREATMENT_PLAN_TEMPLATES,
} from './demo-data';
import { assignPermissionsToRoles, seedPermissions, seedSystemRoles } from './seed-rbac';

const DEMO_ORG_ID = 'demo-organization';
const DEMO_ORG_SLUG = 'demo-clinic';
const DEMO_ORG_NAME = process.env.DEMO_ORG_NAME || 'عيادة فلسطين لطب الأسنان';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo123!';

interface SeededData {
  organizationId: string;
  branchIds: string[];
  userIds: string[];
  dentistIds: string[];
  patientIds: string[];
  treatmentPlanIds: string[];
  procedureIds: string[];
  appointmentIds: string[];
  invoiceIds: string[];
  paymentIds: string[];
  stockItemIds: string[];
  expenseIds: string[];
}

const seededData: SeededData = {
  organizationId: DEMO_ORG_ID,
  branchIds: [],
  userIds: [],
  dentistIds: [],
  patientIds: [],
  treatmentPlanIds: [],
  procedureIds: [],
  appointmentIds: [],
  invoiceIds: [],
  paymentIds: [],
  stockItemIds: [],
  expenseIds: [],
};

async function checkExistingDemoOrg(): Promise<boolean> {
  const existing = await db.query.organization.findFirst({
    where: eq(schema.organization.id, DEMO_ORG_ID),
  });
  return !!existing;
}

async function seedOrganization() {
  console.log('🏢 Creating demo organization...');

  await db.insert(schema.organization).values({
    id: DEMO_ORG_ID,
    name: DEMO_ORG_NAME,
    slug: DEMO_ORG_SLUG,
  });

  const periodEnd = new Date();
  periodEnd.setFullYear(periodEnd.getFullYear() + 1);

  await db.insert(schema.subscription).values({
    id: `sub-${DEMO_ORG_ID}`,
    plan: 'enterprise',
    referenceId: DEMO_ORG_ID,
    status: 'active',
    periodStart: new Date(),
    periodEnd,
  });

  console.log(`  ✓ Created organization: ${DEMO_ORG_NAME}`);
}

async function seedBranches() {
  console.log('🏥 Creating branches...');

  for (const branchData of DEMO_BRANCHES) {
    const [branch] = await db
      .insert(schema.branch)
      .values({
        ...branchData,
        isActive: true,
        organizationId: DEMO_ORG_ID,
      })
      .returning();

    seededData.branchIds.push(branch!.id);
    console.log(`  ✓ Created branch: ${branchData.name}`);
  }
}

async function seedUsersAndDentists() {
  console.log('👨‍⚕️ Creating dentists with login credentials...');
  console.log(`  📧 Default password: ${DEMO_PASSWORD}`);

  for (let i = 0; i < DEMO_DENTISTS.length; i++) {
    const dentistData = DEMO_DENTISTS[i]!;

    const signUpResult = await auth.api.signUpEmail({
      body: {
        name: dentistData.name,
        email: dentistData.email,
        password: DEMO_PASSWORD,
      },
    });

    if (!signUpResult.user) {
      throw new Error(`Failed to create user: ${dentistData.email}`);
    }

    const userId = signUpResult.user.id;
    seededData.userIds.push(userId);

    await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, userId));

    const roleMap = [
      SYSTEM_ROLES.OWNER,
      SYSTEM_ROLES.ADMIN,
      SYSTEM_ROLES.DENTIST,
      SYSTEM_ROLES.RECEPTIONIST,
    ];
    const role = roleMap[i] ?? SYSTEM_ROLES.DENTIST;
    await db.insert(schema.member).values({
      id: `demo-member-${i + 1}`,
      userId,
      organizationId: DEMO_ORG_ID,
      role,
    });

    const [dentist] = await db
      .insert(schema.dentist)
      .values({
        userId,
        organizationId: DEMO_ORG_ID,
        licenseNumber: dentistData.licenseNumber,
        specialization: dentistData.specialization,
        phone: dentistData.phone,
        bio: dentistData.bio,
        commissionRate: dentistData.commissionRate,
      })
      .returning();

    seededData.dentistIds.push(dentist!.id);
    console.log(`  ✓ Created dentist: ${dentistData.name} (${dentistData.email})`);
  }

  console.log('\n  🔐 Login credentials for all dentists:');
  for (const dentistData of DEMO_DENTISTS) {
    console.log(`     - ${dentistData.email} / ${DEMO_PASSWORD}`);
  }
}

async function seedPatients() {
  console.log('👥 Creating patients...');

  for (let i = 0; i < DEMO_PATIENTS.length; i++) {
    const patientData = DEMO_PATIENTS[i]!;
    const primaryDentistId = randomElement(seededData.dentistIds);

    const [patient] = await db
      .insert(schema.patient)
      .values({
        customId: `P${String(i + 1).padStart(4, '0')}`,
        firstName: patientData.firstName,
        lastName: patientData.lastName,
        dateOfBirth: patientData.dateOfBirth,
        gender: patientData.gender,
        email: patientData.email,
        phone: patientData.phone,
        address: patientData.address,
        city: patientData.city,
        state: patientData.state,
        country: patientData.country,
        notes: patientData.notes,
        primaryDentistId,
        organizationId: DEMO_ORG_ID,
      })
      .returning();

    seededData.patientIds.push(patient!.id);
  }

  console.log(`  ✓ Created ${DEMO_PATIENTS.length} patients`);
}

async function seedTreatmentPlans() {
  console.log('📋 Creating treatment plans...');

  const procedureStatuses: schema.ProcedureStatus[] = ['pending', 'in_progress', 'completed'];

  const selectedPatients = randomElements(seededData.patientIds, 15);

  for (let i = 0; i < selectedPatients.length; i++) {
    const patientId = selectedPatients[i]!;
    const template = randomElement(TREATMENT_PLAN_TEMPLATES);
    const dentistId = randomElement(seededData.dentistIds);
    const branchId = randomElement(seededData.branchIds);

    let status: schema.TreatmentPlanStatus;
    if (i < 3) {
      status = 'completed';
    } else if (i < 8) {
      status = 'in_progress';
    } else if (i < 13) {
      status = 'pending';
    } else {
      status = 'cancelled';
    }

    let estimatedCost = 0;
    const procedureNames = template.procedures;
    for (const procName of procedureNames) {
      const proc = DEMO_PROCEDURES.find((p) => p.name === procName);
      if (proc) {
        estimatedCost += proc.cost;
      }
    }

    const [treatmentPlan] = await db
      .insert(schema.treatmentPlan)
      .values({
        patientId,
        dentistId,
        branchId,
        organizationId: DEMO_ORG_ID,
        title: template.title,
        description: template.description,
        status,
        estimatedCost,
        createdAt: randomPastDate(90),
      })
      .returning();

    seededData.treatmentPlanIds.push(treatmentPlan!.id);

    for (let j = 0; j < procedureNames.length; j++) {
      const procName = procedureNames[j]!;
      const procData = DEMO_PROCEDURES.find((p) => p.name === procName);
      if (!procData) continue;

      let procStatus: schema.ProcedureStatus;
      if (status === 'completed') {
        procStatus = 'completed';
      } else if (status === 'cancelled') {
        procStatus = randomElement(['pending', 'cancelled'] as const);
      } else if (status === 'in_progress') {
        procStatus = j < procedureNames.length / 2 ? 'completed' : randomElement(procedureStatuses);
      } else {
        procStatus = 'pending';
      }

      const toothNumbers = procData.typicalTeeth
        ? randomElements(procData.typicalTeeth, randomInt(1, 3))
        : [randomToothNumber()];

      const teethData = procData.typicalTeeth ? generateTeethData(toothNumbers) : null;

      const [procedure] = await db
        .insert(schema.treatmentProcedure)
        .values({
          treatmentPlanId: treatmentPlan!.id,
          dentistId,
          name: procData.name,
          description: procData.description,
          toothNumber: toothNumbers.join(','),
          teethData,
          status: procStatus,
          stepOrder: j + 1,
          cost: procData.cost,
        })
        .returning();

      seededData.procedureIds.push(procedure!.id);
    }
  }

  console.log(`  ✓ Created ${seededData.treatmentPlanIds.length} treatment plans`);
  console.log(`  ✓ Created ${seededData.procedureIds.length} procedures`);
}

async function seedAppointments() {
  console.log('📅 Creating appointments...');

  const treatmentPlans = await db.query.treatmentPlan.findMany({
    where: eq(schema.treatmentPlan.organizationId, DEMO_ORG_ID),
    columns: { id: true, patientId: true, dentistId: true, branchId: true, status: true },
  });

  if (treatmentPlans.length === 0) {
    console.log('  ⚠️ No treatment plans found, skipping appointments');
    return;
  }

  const dentistSlots: Map<string, Array<{ start: Date; end: Date }>> = new Map();
  const patientSlots: Map<string, Array<{ start: Date; end: Date }>> = new Map();

  const hasOverlap = (
    slots: Array<{ start: Date; end: Date }> | undefined,
    start: Date,
    end: Date
  ): boolean => {
    if (!slots) return false;
    return slots.some((slot) => start < slot.end && end > slot.start);
  };

  const addSlot = (
    map: Map<string, Array<{ start: Date; end: Date }>>,
    id: string,
    start: Date,
    end: Date
  ) => {
    const existing = map.get(id) || [];
    existing.push({ start, end });
    map.set(id, existing);
  };

  const febDate = (day: number) => new Date(2026, 1, day);
  const janDate = (day: number) => new Date(2026, 0, day);

  const appointmentConfigs: Array<{ date: Date; status: schema.AppointmentStatus }> = [];

  for (let i = 0; i < 5; i++) {
    const day = randomInt(20, 31);
    appointmentConfigs.push({
      date: janDate(day),
      status: randomElement(['completed', 'completed', 'completed', 'cancelled', 'no_show']),
    });
  }

  for (let i = 0; i < 12; i++) {
    appointmentConfigs.push({
      date: febDate(1),
      status: randomElement(['scheduled', 'confirmed']),
    });
  }

  for (let i = 0; i < 12; i++) {
    appointmentConfigs.push({
      date: febDate(2),
      status: randomElement(['scheduled', 'confirmed']),
    });
  }

  for (let i = 0; i < 8; i++) {
    appointmentConfigs.push({
      date: febDate(3),
      status: randomElement(['scheduled', 'confirmed']),
    });
  }

  for (let i = 0; i < 8; i++) {
    const day = randomInt(4, 28);
    appointmentConfigs.push({
      date: febDate(day),
      status: randomElement(['scheduled', 'confirmed']),
    });
  }

  for (const config of appointmentConfigs) {
    const shuffledPlans = [...treatmentPlans].sort(() => Math.random() - 0.5);
    let created = false;

    for (const treatmentPlan of shuffledPlans) {
      const timeSlots = [
        { hour: 9, minute: 0 },
        { hour: 9, minute: 30 },
        { hour: 10, minute: 0 },
        { hour: 10, minute: 30 },
        { hour: 11, minute: 0 },
        { hour: 11, minute: 30 },
        { hour: 12, minute: 0 },
        { hour: 14, minute: 0 },
        { hour: 14, minute: 30 },
        { hour: 15, minute: 0 },
        { hour: 15, minute: 30 },
        { hour: 16, minute: 0 },
        { hour: 16, minute: 30 },
        { hour: 17, minute: 0 },
      ].sort(() => Math.random() - 0.5);

      for (const slot of timeSlots) {
        const startTime = setTimeOnDate(config.date, slot.hour, slot.minute);
        const duration = randomElement([30, 60]);
        const endTime = addMinutes(startTime, duration);

        const dentistBusy = hasOverlap(
          dentistSlots.get(treatmentPlan.dentistId),
          startTime,
          endTime
        );
        const patientBusy = hasOverlap(
          patientSlots.get(treatmentPlan.patientId),
          startTime,
          endTime
        );

        if (!dentistBusy && !patientBusy) {
          const procedure = randomElement(DEMO_PROCEDURES);

          const [appointment] = await db
            .insert(schema.appointment)
            .values({
              patientId: treatmentPlan.patientId,
              dentistId: treatmentPlan.dentistId,
              branchId: treatmentPlan.branchId!,
              treatmentPlanId: treatmentPlan.id,
              organizationId: DEMO_ORG_ID,
              title: procedure.name,
              startTime,
              endTime,
              status: config.status,
              notes: config.status === 'cancelled' ? 'تم الإلغاء بناءً على طلب المريض' : undefined,
              cancellationReason: config.status === 'cancelled' ? 'طلب المريض' : undefined,
            })
            .returning();

          seededData.appointmentIds.push(appointment!.id);
          addSlot(dentistSlots, treatmentPlan.dentistId, startTime, endTime);
          addSlot(patientSlots, treatmentPlan.patientId, startTime, endTime);
          created = true;
          break;
        }
      }

      if (created) break;
    }
  }

  console.log(`  ✓ Created ${seededData.appointmentIds.length} appointments`);
}

async function seedInvoicesAndPayments() {
  console.log('💰 Creating invoices and payments...');

  let invoiceIndex = 0;
  let paymentIndex = 0;

  const patientsWithPlans = await db.query.treatmentPlan.findMany({
    where: eq(schema.treatmentPlan.organizationId, DEMO_ORG_ID),
    columns: { id: true, patientId: true, estimatedCost: true, status: true },
  });

  const today = new Date();
  const recentDate = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d;
  };

  let planIndex = 0;
  for (const plan of patientsWithPlans) {
    if (plan.status === 'cancelled') continue;

    let status: schema.InvoiceStatus;
    if (plan.status === 'completed') {
      status = randomElement(['paid', 'paid', 'paid', 'partial']);
    } else if (plan.status === 'in_progress') {
      status = randomElement(['partial', 'pending', 'partial']);
    } else {
      status = 'pending';
    }

    const totalAmount = plan.estimatedCost;
    let paidAmount = 0;

    if (status === 'paid') {
      paidAmount = totalAmount;
    } else if (status === 'partial') {
      paidAmount = Math.floor(totalAmount * (randomInt(30, 70) / 100));
    }

    const invoiceNumber = generateInvoiceNumber(invoiceIndex);
    invoiceIndex++;

    const isRecentInvoice = planIndex < 5;
    const createdAt = isRecentInvoice ? recentDate(randomInt(0, 7)) : randomPastDate(90);
    const dueDate = new Date(createdAt);
    dueDate.setDate(dueDate.getDate() + 30);

    const [invoice] = await db
      .insert(schema.invoice)
      .values({
        invoiceNumber,
        patientId: plan.patientId,
        treatmentPlanId: plan.id,
        organizationId: DEMO_ORG_ID,
        title: `فاتورة علاج - ${invoiceNumber}`,
        totalAmount,
        paidAmount,
        status,
        dueDate,
        createdAt,
      })
      .returning();

    seededData.invoiceIds.push(invoice!.id);

    if (paidAmount > 0) {
      const numPayments = status === 'paid' ? randomInt(1, 3) : randomInt(1, 2);
      let remainingPaid = paidAmount;

      for (let p = 0; p < numPayments && remainingPaid > 0; p++) {
        const paymentAmount =
          p === numPayments - 1 ? remainingPaid : Math.floor(remainingPaid / (numPayments - p));
        remainingPaid -= paymentAmount;

        paymentIndex++;

        const paymentDate = isRecentInvoice
          ? recentDate(randomInt(0, 2))
          : (() => {
              const d = new Date(createdAt);
              d.setDate(d.getDate() + randomInt(1, 20) + p * 7);
              return d;
            })();

        const [payment] = await db
          .insert(schema.payment)
          .values({
            invoiceId: invoice!.id,
            organizationId: DEMO_ORG_ID,
            paymentNumber: paymentIndex,
            amount: paymentAmount,
            paymentMethod: randomPaymentMethod(),
            reference: generatePaymentReference(paymentIndex),
            receivedAt: paymentDate,
          })
          .returning();

        seededData.paymentIds.push(payment!.id);

        const dentistId = randomElement(seededData.dentistIds);
        const dentist = await db.query.dentist.findFirst({
          where: eq(schema.dentist.id, dentistId),
          columns: { commissionRate: true },
        });

        const commissionRate = dentist?.commissionRate ?? 40;
        const dentistShare = Math.floor(paymentAmount * (commissionRate / 100));
        const clinicShare = paymentAmount - dentistShare;

        await db.insert(schema.paymentDistribution).values({
          paymentId: payment!.id,
          dentistId,
          amount: paymentAmount,
          commissionRate,
          dentistShare,
          clinicShare,
        });
      }
    }

    planIndex++;
  }

  console.log(`  ✓ Created ${seededData.invoiceIds.length} invoices`);
  console.log(`  ✓ Created ${seededData.paymentIds.length} payments`);
}

async function seedStockAndExpenses() {
  console.log('📦 Creating stock items...');

  for (const stockData of DEMO_STOCK_ITEMS) {
    const [stockItem] = await db
      .insert(schema.stockItem)
      .values({
        organizationId: DEMO_ORG_ID,
        name: stockData.name,
        category: stockData.category,
        sku: stockData.sku,
        vendor: stockData.vendor,
        description: stockData.description,
        assetValue: stockData.assetValue,
        tags: stockData.tags,
        lowStockThreshold: stockData.lowStockThreshold,
      })
      .returning();

    seededData.stockItemIds.push(stockItem!.id);

    for (const branchId of seededData.branchIds) {
      const quantityMultiplier = branchId === seededData.branchIds[0] ? 1 : randomInt(5, 8) / 10;
      const quantity = Math.floor(stockData.initialQuantity * quantityMultiplier);

      await db.insert(schema.branchStock).values({
        stockItemId: stockItem!.id,
        branchId,
        quantity,
      });
    }
  }

  console.log(`  ✓ Created ${seededData.stockItemIds.length} stock items`);

  console.log('💸 Creating expenses...');

  const today = new Date();
  const recentDate = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d;
  };

  for (let i = 0; i < 10; i++) {
    const branchId = randomElement(seededData.branchIds);
    const selectedItems = randomElements(seededData.stockItemIds, randomInt(2, 5));

    let totalAmount = 0;
    const expenseItemsData: {
      stockItemId: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
    }[] = [];

    for (const stockItemId of selectedItems) {
      const stockItem = await db.query.stockItem.findFirst({
        where: eq(schema.stockItem.id, stockItemId),
        columns: { assetValue: true },
      });

      const quantity = randomInt(10, 50);
      const unitPrice = stockItem?.assetValue ?? 100;
      const totalPrice = quantity * unitPrice;
      totalAmount += totalPrice;

      expenseItemsData.push({
        stockItemId,
        quantity,
        unitPrice,
        totalPrice,
      });
    }

    const isRecentExpense = i < 4;
    const expenseDate = isRecentExpense ? recentDate(randomInt(0, 1)) : randomPastDate(60);

    const [expense] = await db
      .insert(schema.expense)
      .values({
        organizationId: DEMO_ORG_ID,
        branchId,
        category: 'stock_purchase',
        totalAmount,
        notes: `طلب شراء مستلزمات - ${i + 1}`,
        createdAt: expenseDate,
      })
      .returning();

    seededData.expenseIds.push(expense!.id);

    for (const itemData of expenseItemsData) {
      await db.insert(schema.expenseItem).values({
        expenseId: expense!.id,
        stockItemId: itemData.stockItemId,
        quantity: itemData.quantity,
        unitPrice: itemData.unitPrice,
        totalPrice: itemData.totalPrice,
      });
    }
  }

  console.log(`  ✓ Created ${seededData.expenseIds.length} expenses`);
}

async function clearDemoData() {
  console.log('🗑️  Clearing demo data...');

  const org = await db.query.organization.findFirst({
    where: eq(schema.organization.id, DEMO_ORG_ID),
  });

  if (!org) {
    console.log('  - No demo organization found');
    return;
  }

  // Delete audit logs and notifications first (no cascading dependencies)
  await db.delete(schema.auditLog).where(eq(schema.auditLog.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted audit logs');

  await db.delete(schema.notification).where(eq(schema.notification.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted notifications');

  // Delete patient attachments
  await db
    .delete(schema.patientAttachment)
    .where(eq(schema.patientAttachment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted patient attachments');

  // Delete expenses (expense_items cascade from expense delete)
  await db.delete(schema.expense).where(eq(schema.expense.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted expenses');

  // Delete branch stock before stock items and branches
  await db.delete(schema.branchStock);
  console.log('  ✓ Deleted branch stock');

  await db.delete(schema.stockItem).where(eq(schema.stockItem.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted stock items');

  // Delete payments before invoices (payment_distributions cascade from payment delete)
  await db.delete(schema.payment).where(eq(schema.payment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted payments');

  await db.delete(schema.invoice).where(eq(schema.invoice.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted invoices');

  // Delete appointments before treatment plans
  await db.delete(schema.appointment).where(eq(schema.appointment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted appointments');

  // Delete treatment plans (treatment_procedures cascade from plan delete)
  await db.delete(schema.treatmentPlan).where(eq(schema.treatmentPlan.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted treatment plans');

  await db.delete(schema.patient).where(eq(schema.patient.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted patients');

  await db.delete(schema.dentist).where(eq(schema.dentist.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted dentists');

  await db.delete(schema.branch).where(eq(schema.branch.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted branches');

  await db.delete(schema.member).where(eq(schema.member.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted members');

  // Delete demo users, their sessions, and accounts
  const demoUsers = await db.query.user.findMany({
    where: (users, { like }) => like(users.email, '%@demo.com'),
    columns: { id: true, email: true },
  });

  for (const demoUser of demoUsers) {
    await db.delete(schema.session).where(eq(schema.session.userId, demoUser.id));
    await db.delete(schema.account).where(eq(schema.account.userId, demoUser.id));
    await db.delete(schema.user).where(eq(schema.user.id, demoUser.id));
  }
  console.log(`  ✓ Deleted ${demoUsers.length} demo users and their sessions/accounts`);

  await db.delete(schema.subscription).where(eq(schema.subscription.referenceId, DEMO_ORG_ID));
  console.log('  ✓ Deleted subscription');

  await db.delete(schema.organization).where(eq(schema.organization.id, DEMO_ORG_ID));
  console.log('  ✓ Deleted organization');

  console.log('\n✅ Demo data cleared successfully!');
}

async function main() {
  const args = process.argv.slice(2);
  const shouldClear = args.includes('--clear');

  console.log('\n========================================');
  console.log('  Demo Data Seed Script');
  console.log('========================================\n');

  try {
    if (shouldClear) {
      await clearDemoData();
      process.exit(0);
    }

    const exists = await checkExistingDemoOrg();
    if (exists) {
      console.log('⚠️  Demo organization already exists!');
      console.log('   Run with --clear flag to remove existing data first.');
      console.log('   Example: bun run scripts/seed-demo.ts --clear\n');
      process.exit(1);
    }

    // Ensure permissions and system roles exist (idempotent)
    console.log('🔐 Ensuring RBAC (permissions & roles) are seeded...\n');
    await seedPermissions();
    await seedSystemRoles();
    await assignPermissionsToRoles();

    await seedOrganization();
    await seedBranches();
    await seedUsersAndDentists();
    await seedPatients();
    await seedTreatmentPlans();
    await seedAppointments();
    await seedInvoicesAndPayments();
    await seedStockAndExpenses();

    console.log('\n========================================');
    console.log('  ✅ Demo data seeding completed!');
    console.log('========================================');
    console.log('\nSummary:');
    console.log(`  - Organization: ${DEMO_ORG_NAME}`);
    console.log(`  - Branches: ${seededData.branchIds.length}`);
    console.log(`  - Dentists: ${seededData.dentistIds.length}`);
    console.log(`  - Patients: ${seededData.patientIds.length}`);
    console.log(`  - Treatment Plans: ${seededData.treatmentPlanIds.length}`);
    console.log(`  - Procedures: ${seededData.procedureIds.length}`);
    console.log(`  - Appointments: ${seededData.appointmentIds.length}`);
    console.log(`  - Invoices: ${seededData.invoiceIds.length}`);
    console.log(`  - Payments: ${seededData.paymentIds.length}`);
    console.log(`  - Stock Items: ${seededData.stockItemIds.length}`);
    console.log(`  - Expenses: ${seededData.expenseIds.length}`);
    console.log('\n');
  } catch (error) {
    console.error('\n❌ Error seeding demo data:', error);
    process.exit(1);
  }

  process.exit(0);
}

main();
