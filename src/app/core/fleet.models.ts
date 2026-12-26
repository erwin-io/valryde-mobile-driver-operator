// Agent A fleet / workflow / transit DTOs. Display-only: the server owns every status.
export type JeepneyStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'ACTIVE' | 'INACTIVE' | 'REJECTED';
export type RecordStatus = 'ACTIVE' | 'INACTIVE';
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type GpsSetupStatus = 'PENDING' | 'APPROVED' | 'SCHEDULED' | 'INSTALLED' | 'REJECTED';
export type GpsVerificationStatus = 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'FAILED';

export interface Jeepney {
  id: string;
  operatorId: string | null;
  plateNo: string;
  colorHex: string;
  description: string | null;
  status: JeepneyStatus;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Create fields an Operator may send; owner and status are always server-derived. */
export interface JeepneyCreate {
  plateNo: string;
  colorHex: string;
  description?: string;
}

/** Update fields an Operator may send; the plate is immutable and status is Admin-only. */
export interface JeepneyUpdate {
  colorHex?: string;
  description?: string | null;
}

export interface FleetGroup {
  id: string;
  operatorId: string;
  name: string;
  description: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FleetGroupCreate {
  name: string;
  description?: string;
}

export interface FleetGroupUpdate {
  name?: string;
  description?: string | null;
  status?: RecordStatus;
}

export interface VehicleApplication {
  id: string;
  jeepneyId: string;
  submittedByUserId: string;
  status: ApplicationStatus;
  applicantNotes: string | null;
  reviewNotes: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RouteDirection {
  id: string;
  routeId: string;
  directionLabel: string;
  originName: string;
  destinationName: string;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  corridorM: number;
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface EffectiveRoute {
  source: 'DIRECT' | 'GROUP';
  assignmentId: string;
  groupId: string | null;
  activeFrom: string;
  routeId: string;
  route: Omit<TransitRoute, 'directions'>;
  directions: RouteDirection[];
  direction: RouteDirection | null;
}

export interface GpsSetupRequest {
  id: string;
  vehicleApplicationId: string;
  jeepneyId: string;
  requestedByUserId: string;
  status: GpsSetupStatus;
  verificationStatus: GpsVerificationStatus;
  contactName?: string | null;
  contactPhone?: string | null;
  preferredInstallationAt?: string | null;
  scheduledAt: string | null;
  installedAt: string | null;
  rejectedReason: string | null;
  verificationChecks: Record<string, unknown>;
  verifiedByUserId: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransitRoute {
  id: string;
  routeCode: string;
  publicName: string;
  description: string | null;
  routeColorHex: string;
  status: RouteDirection['status'];
  createdAt: string;
  updatedAt: string;
  directions: RouteDirection[];
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Approved G1 directory DTO (Agent A PR #8 contract; implementation PR #12 under review). */
export interface DriverDirectoryEntry {
  driverId: string;
  userId: string;
  email: string;
  displayName: string;
  status: 'ACTIVE' | 'DISABLED';
  userStatus: 'ACTIVE' | 'DISABLED';
  emailVerified: boolean;
  operatorId: string | null;
  activeJeepneyId: string | null;
  groupIds: string[];
  createdAt: string;
}

export interface DriverDirectoryQuery {
  q?: string;
  status?: DriverDirectoryEntry['status'];
  page?: number;
  pageSize?: number;
}

export interface DriverAssignment {
  id: string;
  driverId: string;
  jeepneyId: string;
  assignedByUserId: string;
  activeFrom: string;
  activeTo: string | null;
}

/** Exactly one target; the server rejects both or neither (400). */
export type RouteAssignmentTarget = { jeepneyId: string } | { groupId: string };

/** Server-authoritative G2 member records deliberately omit private account information. */
export type GroupMemberType = 'DRIVER' | 'JEEPNEY';
export interface GroupDriverMember {
  memberType: 'DRIVER';
  driverId: string;
  displayName: string;
  status: 'ACTIVE' | 'DISABLED';
  activeJeepneyId: string | null;
  joinedAt: string;
}
export interface GroupJeepneyMember {
  memberType: 'JEEPNEY';
  jeepneyId: string;
  plateNo: string;
  colorHex: string;
  description: string | null;
  status: JeepneyStatus;
  activeDriverId: string | null;
  joinedAt: string;
}
export type GroupMember = GroupDriverMember | GroupJeepneyMember;
export interface DriverAssociation {
  driverId: string;
  userId: string;
  email: string;
  displayName: string;
  operatorId: string;
}

export interface GpsRequestDetails {
  contactName: string;
  contactPhone: string;
  preferredInstallationAt: string;
}

export type RouteChangeInput = RouteAssignmentTarget & { routeId: string; reason?: string };

export interface RouteChangeRequest {
  id: string;
  operatorId: string;
  submittedByUserId: string;
  submittedByName: string;
  jeepneyId: string | null;
  groupId: string | null;
  currentAssignmentId: string;
  currentRouteId: string;
  routeId: string;
  reason: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reviewNotes: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  approvedAssignmentId: string | null;
  createdAt: string;
  updatedAt: string;
  currentRouteCode: string;
  routeCode: string;
  jeepneyPlateNo: string | null;
  groupName: string | null;
  operatorName: string;
}
