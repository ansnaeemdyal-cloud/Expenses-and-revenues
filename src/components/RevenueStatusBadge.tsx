import { CheckCircle2, Clock, Lock, XCircle } from 'lucide-react';
import { STATUS_LABELS } from '../lib/revenueStatus';
import type { RevenueStatus } from '../types';

const STYLES: Record<RevenueStatus, string> = {
  pending: 'border-accent/50 bg-accent/15 text-accent',
  approved: 'border-profit/40 bg-profit/15 text-profit',
  rejected: 'border-loss/40 bg-loss/15 text-loss',
  posted: 'border-sky-400/40 bg-sky-400/15 text-sky-400',
};

export function RevenueStatusBadge({ status }: { status: RevenueStatus }) {
  const Icon = status === 'pending' ? Clock : status === 'approved' ? CheckCircle2 : status === 'rejected' ? XCircle : Lock;
  return (
    <span className={`badge ${STYLES[status]}`}>
      <Icon className="icon-sm" />
      {STATUS_LABELS[status].replace(' 🔒', '')}
    </span>
  );
}
