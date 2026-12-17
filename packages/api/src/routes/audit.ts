/**
 * Audit log route: a paged list of the company's audit entries (Admin only, `audit:read`).
 * Filters by action, entity type and entity id; newest first.
 */
import { listQuerySchema } from "@peoplepay360/shared";
import { Hono } from "hono";
import { z } from "zod";
import { listAuditLogs } from "../audit.js";
import { currentAuth, requirePermission } from "../auth/middleware.js";
import type { AppEnv } from "../context.js";
import { page, queryParams } from "../http.js";

const auditQuerySchema = listQuerySchema.pick({ page: true, pageSize: true }).extend({
  action: z.string().trim().max(100).optional(),
  entityType: z.string().trim().max(64).optional(),
  entityId: z.string().trim().max(64).optional(),
});

export const auditRoutes = new Hono<AppEnv>().get(
  "/",
  requirePermission("audit:read"),
  queryParams(auditQuerySchema),
  (c) => {
    const query = c.req.valid("query");
    const { items, total } = listAuditLogs(c.var.deps.db, currentAuth(c).organizationId, query);
    return c.json({
      data: page(
        items.map((e) => ({
          id: e.id,
          action: e.action,
          actorName: e.actorName,
          userId: e.userId,
          entityType: e.entityType,
          entityId: e.entityId,
          oldValues: e.oldValues,
          newValues: e.newValues,
          ipAddress: e.ipAddress,
          note: e.note,
          createdAt: e.createdAt.toISOString(),
        })),
        total,
        query,
      ),
    });
  },
);
