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

export interface Business {
  id: string;
  name: string;
  suburb: string;
  street?: string;
  address?: string;
  defaultPayment: PaymentType;
  accountCycle?: string;
  accessInfo?: string;
  contacts?: string;
  permanentNotes?: string;
  status: BusinessStatus;
  statusNote?: string;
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
  closed: boolean;
}

export interface Visit {
  id: string;
  roundEntryId?: string;
  businessId?: string;
  name: string;
  order: number;
  group: string;
  price: number;
  status: 'pending' | 'done' | 'notDone';
  notDoneReason?: NotDoneReason;
  amount: number;
  payment: PaymentType;
  isExtra: boolean;
  note?: string;
  updatedBy: string;
  updatedAt: number;
}

export interface Note {
  id: string;
  businessId?: string;
  dayId?: string;
  date: string;
  text: string;
  followUp: boolean;
  resolved: boolean;
  author: string;
}

export interface Settings {
  contractorShare: number;
  allowedEmails: string[];
}
