export type TransitProposalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

export interface TransitProposalInput {
  proposedRouteCode?: string;
  publicName: string;
  originName: string;
  destinationName: string;
  reason: string;
}

export interface TransitProposal {
  id: string;
  operatorId: string;
  operatorName: string;
  submittedByUserId: string;
  submittedByName: string;
  proposedRouteCode: string | null;
  publicName: string;
  originName: string;
  destinationName: string;
  reason: string;
  status: TransitProposalStatus;
  reviewNotes: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
