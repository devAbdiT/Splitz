export interface TripData {
  id: number;
  name: string;
  description: string | null;
  type: string;
  baseCurrency: string;
  coverImageUrl?: string | null;
}

export interface TripMember {
  id: number;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  role: string;
  joinedAt: string;
}

export interface ExpenseSplitRow {
  expenseId?: number;
  userId: number;
  amountCents: number;
  percentage: number | null;
  userName: string | null;
  userEmail: string;
}

export interface TripExpense {
  id: number;
  description: string;
  amountCents: number;
  currency: string;
  exchangeRate?: number | null;
  baseAmountCents?: number;
  date: string;
  category: string | null;
  splitType: string;
  receiptUrl?: string | null;
  createdById?: number | null;
  createdAt: string;
  paidBy: {
    id: number;
    name: string | null;
    email: string;
    avatarUrl?: string | null;
  };
  splits: ExpenseSplitRow[];
  myShareCents: number;
  myNetCents: number;
  involved: boolean;
}

export interface MemberBalance {
  user: {
    id: number;
    name: string | null;
    email: string;
    avatarUrl: string | null;
  };
  netBalanceCents: number;
  totalPaidCents: number;
  totalOwedCents: number;
}

export interface ProposedSettlement {
  fromUser: MemberBalance['user'];
  toUser: MemberBalance['user'];
  amountCents: number;
}

export interface SettlementHistoryItem {
  id: number;
  amountCents: number;
  status: string;
  settledAt: string | null;
  note: string | null;
  fromUser: MemberBalance['user'];
  toUser: MemberBalance['user'];
}

export interface SettlementPlanMeta {
  strategy: 'optimal' | 'greedy';
  transferCount: number;
  baselineCount: number;
  savedCount: number;
  fallbackReason?: 'group_too_large' | 'budget_exceeded';
}

export interface BalancesResponse {
  balances: MemberBalance[];
  proposedSettlements: ProposedSettlement[];
  pendingSettlements: SettlementHistoryItem[];
  settlementHistory: SettlementHistoryItem[];
  plan: SettlementPlanMeta;
  currentUserId: number;
}
