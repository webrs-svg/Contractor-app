export type PaymentType = 'cash' | 'transfer' | 'account' | 'prepaid' | 'cheque';
export type BusinessStatus = 'active' | 'paused' | 'onRequest' | 'removed';
export type NotDoneReason = 'closed' | 'askedNot' | 'notDue' | 'noTime' | 'other';
export type RoundId =
  | 'MON1'
  | 'MON2'
  | 'MON3'
  | 'MON4'
  | 'MON5'
  | 'FRI1'
  | 'FRI2'
  | 'FRI3'
  | 'FRI4'
  | 'FRI5'
  | 'MONTHLY1';

export type ClientType = 'business' | 'house';

export interface ClientLocation {
  lat: number;
  lng: number;
}

export interface ClientPriceHistoryEntry {
  date: string;
  from?: number;
  to: number;
  by?: string;
  jobDescription?: string;
  source?: 'quote' | 'schedule' | 'manual';
}

export interface ClientPhoto {
  id: string;
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: number;
  createdBy: string;
}

export interface Quote {
  id: string;
  clientType: ClientType;
  name: string;
  suburb: string;
  street?: string;
  address?: string;
  mapsUrl?: string;
  location?: ClientLocation;
  defaultPayment: PaymentType;
  accountCycle?: string;
  accessInfo?: string;
  contacts?: string;
  email?: string;
  permanentNotes?: string;
  jobDescription: string;
  price: number;
  photoCount?: number;
  createdAt: number;
  createdBy: string;
  updatedAt: number;
  updatedBy: string;
}

export interface Business {
  id: string;
  clientType?: ClientType;
  name: string;
  suburb: string;
  street?: string;
  address?: string;
  mapsUrl?: string;
  location?: ClientLocation;
  defaultPayment: PaymentType;
  accountCycle?: string;
  accessInfo?: string;
  contacts?: string;
  email?: string;
  permanentNotes?: string;
  status: BusinessStatus;
  statusNote?: string;
  priceHistory?: ClientPriceHistoryEntry[];
  updatedAt: number;
  updatedBy: string;
}

export interface Round {
  id: RoundId;
  name: string;
  weekday: 'mon' | 'fri' | 'monthly';
  week: 1 | 2 | 3 | 4 | 5;
  startNote?: string;
}

export interface RoundEntry {
  id: string;
  businessId: string;
  jobId?: string;
  roundId: RoundId;
  order: number;
  group: string;
  jobDescription: string;
  extraInfo?: string;
  frequency: string;
  irregular: boolean;
  price: number;
  priceHistory: { date: string; from: number; to: number; by: string }[];
  lastDoneDate?: string;
  active: boolean;
}

export interface Day {
  id: string;
  date: string;
  roundId: RoundId;
  bankedAmount?: number;
  bankedNote?: string;
  bankedBy?: string;
  bankedAt?: number;
  closed: boolean;
  startedAt?: number;
  closedAt?: number;
  contractorEmail?: string;
  contractorName?: string;
  contractorShare?: number;
}

export type DocType = 'invoice' | 'receipt';

export type VisitEditSource = 'run' | 'summary' | 'pending' | 'notes' | 'history';

export interface VisitEditEntry {
  at: number;
  by: string;
  source: VisitEditSource;
  changes: string[];
}

export interface Visit {
  id: string;
  roundEntryId?: string;
  businessId?: string;
  jobId?: string;
  name: string;
  jobDescription?: string;
  order: number;
  group: string;
  price: number;
  status: 'pending' | 'done' | 'notDone';
  notDoneReason?: NotDoneReason;
  amount: number;
  payment: PaymentType;
  isExtra: boolean;
  note?: string;
  noteAuthor?: string;
  updatedBy: string;
  updatedAt: number;
  doneAt?: number;
  docType?: DocType;
  docNumber?: string;
  emailStatus?: 'sending' | 'sent' | 'error';
  emailTo?: string;
  emailedAt?: number;
  emailError?: string;
  emailSendingAt?: number;
  gmailMessageId?: string;
  paid?: boolean;
  paidAt?: number;
  unpaid?: boolean;
  solvedAt?: number;
  solvedFromUnpaid?: boolean;
  frequency?: string;
  followUp?: boolean;
  prevLastDoneDate?: string;
  reboundUpdated?: boolean;
  noteId?: string;
  lastModifiedBy?: string;
  lastModifiedAt?: number;
  editHistory?: VisitEditEntry[];
  contractorEmail?: string;
}

export interface Note {
  id: string;
  businessId?: string;
  dayId?: string;
  visitId?: string;
  date: string;
  text: string;
  followUp: boolean;
  resolved: boolean;
  author: string;
  updatedBy?: string;
  updatedAt?: number;
}

export interface InvoiceProfile {
  tradingName: string;
  abn: string;
  address?: string;
  phone?: string;
  senderEmail: string;
  bankName?: string;
  bsb?: string;
  accountNumber?: string;
  accountName?: string;
  paymentTermsDays: number;
}

export type UserRole = 'admin' | 'contractor';

export interface LeavePeriod {
  startDate: string;
  endDate: string;
}

export interface RoundAssignment {
  allRounds: boolean;
  roundIds: RoundId[];
  startDate?: string;
  endDate?: string;
}

export interface UserAccount {
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  share?: number;
  roundAssignment?: RoundAssignment;
  leavePeriod?: LeavePeriod;
}

export interface Settings {
  contractorShare: number;
  allowedEmails: string[];
  adminEmails?: string[];
  users?: UserAccount[];
  legacyContractorEmail?: string;
  legacyContractorShare?: number;
  invoiceProfile?: InvoiceProfile;
}

export interface DocumentData {
  type: DocType;
  number: string;
  issueDate: string;
  dueDate?: string;
  seller: InvoiceProfile;
  customer: {
    name: string;
    address?: string;
    email: string[];
  };
  lines: {
    description: string;
    amount: number;
  }[];
  total: number;
  paymentMethod: PaymentType;
  accountCycle?: string;
}

export interface BusinessCleanRecord {
  id: string;
  dayId: string;
  date: string;
  roundId?: RoundId;
  status: 'pending' | 'done' | 'notDone';
  notDoneReason?: NotDoneReason;
  price: number;
  amount: number;
  payment: PaymentType;
  paid?: boolean;
  paidAt?: number;
  unpaid?: boolean;
  solvedAt?: number;
  solvedFromUnpaid?: boolean;
  followUp?: boolean;
  noteId?: string;
  isExtra: boolean;
  note?: string;
  docType?: DocType;
  docNumber?: string;
  emailStatus?: 'sending' | 'sent' | 'error';
  updatedBy?: string;
  updatedAt?: number;
  doneAt?: number;
  group?: string;
  frequency?: string;
  jobDescription?: string;
  contractorEmail?: string;
  contractorName?: string;
}
