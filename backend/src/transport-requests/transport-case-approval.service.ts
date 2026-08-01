import { Injectable } from '@nestjs/common';
import {
  CaseApprovalActionType,
  CaseTimelineEventType,
  TransportRequestStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '@prisma/client';
import { TransportCaseTimelineService } from './transport-case-timeline.service';

const timelineForAction: Record<
  CaseApprovalActionType,
  { eventType: CaseTimelineEventType; title: string; audit: AuditAction }
> = {
  SUBMIT: {
    eventType: CaseTimelineEventType.SUBMITTED,
    title: 'Case Submitted',
    audit: AuditAction.UPDATE,
  },
  START_REVIEW: {
    eventType: CaseTimelineEventType.UNDER_REVIEW,
    title: 'Under Review',
    audit: AuditAction.UPDATE,
  },
  APPROVE: {
    eventType: CaseTimelineEventType.APPROVED,
    title: 'Case Approved',
    audit: AuditAction.APPROVE,
  },
  REJECT: {
    eventType: CaseTimelineEventType.REJECTED,
    title: 'Case Rejected',
    audit: AuditAction.REJECT,
  },
  RETURN: {
    eventType: CaseTimelineEventType.RETURNED,
    title: 'Returned for Revision',
    audit: AuditAction.UPDATE,
  },
  CANCEL: {
    eventType: CaseTimelineEventType.CANCELLED,
    title: 'Case Cancelled',
    audit: AuditAction.UPDATE,
  },
};

@Injectable()
export class TransportCaseApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly timeline: TransportCaseTimelineService,
  ) {}

  async record(input: {
    transportRequestId: string;
    action: CaseApprovalActionType;
    actorUserId: string;
    fromStatus: TransportRequestStatus;
    toStatus: TransportRequestStatus;
    comment?: string;
    reason?: string;
    metadata?: Record<string, unknown>;
  }) {
    const meta = timelineForAction[input.action];

    const approval = await this.prisma.transportCaseApprovalAction.create({
      data: {
        transportRequestId: input.transportRequestId,
        action: input.action,
        actorUserId: input.actorUserId,
        comment: input.comment,
        reason: input.reason,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
      },
    });

    await this.timeline.record({
      transportRequestId: input.transportRequestId,
      eventType: meta.eventType,
      title: meta.title,
      body: input.reason || input.comment,
      actorUserId: input.actorUserId,
      metadata: {
        action: input.action,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        ...(input.metadata ?? {}),
      },
    });

    await this.audit.log({
      action: meta.audit,
      entityType: 'TransportRequest',
      entityId: input.transportRequestId,
      userId: input.actorUserId,
      metadata: {
        approvalAction: input.action,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        reason: input.reason,
        comment: input.comment,
        ...(input.metadata ?? {}),
      },
    });

    return approval;
  }

  async list(transportRequestId: string) {
    return this.prisma.transportCaseApprovalAction.findMany({
      where: { transportRequestId },
      orderBy: { createdAt: 'asc' },
      include: {
        actorUser: {
          select: { id: true, fullName: true, role: true, email: true },
        },
      },
    });
  }
}
