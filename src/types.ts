export type PayMethod = "zelle" | "cash" | "venmo" | "paypal";

export type Tech = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  address: string;
  hourlyRate: number;
  commissionRate: number;
  payMethod: PayMethod;
  initials: string;
  active: boolean;
  startedOn: string;
};

export type JobLine = {
  id: string;
  name: string;
  billedHours: number;
  laborAmount: number;
  earnableHours: number;
  techId: string;
};

export type Reimbursement = {
  id: string;
  techId: string;
  label: string;
  amount: number;
};

export type TravelKind = "local" | "extended";

export type RateSnapshot = {
  techId: string;
  hourlyRate: number;
  commissionRate: number;
};

export type ShopRates = {
  localTrip: number;
  extendedTrip: number;
  mileageRate: number;
};

export type ChangeLogEntry = {
  id: string;
  at: string;
  area: "shop" | "tech";
  techId?: string;
  subject: string;
  changes: { field: string; from: string; to: string }[];
};

export type RepairOrder = {
  id: string;
  roNumber: string;
  completedOn: string;
  customerName: string;
  vehicle: string;
  lines: JobLine[];
  travelKind: TravelKind;
  additionalMiles: number;
  tripOverride: number | null;
  travelTechId: string;
  reimbursements: Reimbursement[];
  rateSnapshot: RateSnapshot[];
  appliedShop: ShopRates | null;
  sourceText: string;
  historicalTotal?: number | null;
  historyWeek?: string;
};

export type PayoutKind = "advance" | "daily" | "week";

export type Payout = {
  id: string;
  techId: string;
  orderId: string;
  amount: number;
  method: PayMethod;
  confirmation: string;
  paidOn: string;
  kind: PayoutKind;
  weekOf?: string;
  includedInSettlement?: boolean;
};

export type Settings = {
  shopName: string;
  localTrip: number;
  extendedTrip: number;
  mileageRate: number;
  weekStartsOn: 1;
};

export type PayrollData = {
  settings: Settings;
  techs: Tech[];
  orders: RepairOrder[];
  payouts: Payout[];
  changelog: ChangeLogEntry[];
};

export const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: "zelle", label: "Zelle" },
  { id: "cash", label: "Cash" },
  { id: "venmo", label: "Venmo" },
  { id: "paypal", label: "PayPal" },
];

export const METHOD_LABEL: Record<PayMethod, string> = {
  zelle: "ZELLE",
  cash: "CASH",
  venmo: "VENMO",
  paypal: "PAYPAL",
};
