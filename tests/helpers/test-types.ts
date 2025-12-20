export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ErrorResponse {
  success: false;
  error: {
    message: string;
    code: string;
    status: number;
  };
  timestamp: string;
  path: string;
}

export interface BranchResponse {
  id: string;
  name: string;
  code: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  isMain: boolean;
  isActive: boolean;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientResponse {
  id: string;
  customId: string | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  notes: string | null;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientSummaryResponse {
  id: string;
  customId: string | null;
  firstName: string;
  lastName: string;
}

export interface DentistResponse {
  id: string;
  userId: string;
  organizationId: string;
  licenseNumber: string;
  specialization: string | null;
  phone: string | null;
  bio: string | null;
  createdAt: string;
  updatedAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
}

export interface DentistSummaryResponse {
  id: string;
  licenseNumber: string;
  specialization: string | null;
  user: {
    id: string;
    name: string;
    image: string | null;
  };
}

export interface AppointmentResponse {
  id: string;
  patientId: string;
  dentistId: string;
  organizationId: string;
  startTime: string;
  endTime: string;
  status: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceResponse {
  id: string;
  invoiceNumber: string;
  patientId: string;
  organizationId: string;
  title: string;
  totalAmount: number;
  paidAmount: number;
  status: string;
  dueDate: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentResponse {
  id: string;
  invoiceId: string;
  amount: number;
  paymentMethod: string;
  reference: string | null;
  notes: string | null;
  paymentDate: string;
  createdAt: string;
}

export interface TreatmentPlanResponse {
  id: string;
  patientId: string;
  dentistId: string;
  organizationId: string;
  title: string;
  description: string | null;
  toothNumber: string | null;
  status: string;
  estimatedCost: number;
  actualCost: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  procedures?: ProcedureResponse[];
}

export interface ProcedureResponse {
  id: string;
  treatmentPlanId: string;
  name: string;
  description: string | null;
  toothNumber: string | null;
  status: string;
  stepOrder: number;
  cost: number;
  createdAt: string;
  updatedAt: string;
}

export interface DentistScheduleResponse {
  dentistId: string;
  startDate: string;
  endDate: string;
  slots: Array<{
    date: string;
    appointments: Array<{
      id: string;
      startTime: string;
      endTime: string;
      status: string;
      patient: {
        id: string;
        firstName: string;
        lastName: string;
      };
    }>;
  }>;
}
