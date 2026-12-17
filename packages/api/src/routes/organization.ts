/**
 * Organization routes: the company profile and its departments, designations and locations.
 * Any signed-in user may read the profile; the lists need `organization:read`; every change needs
 * `organization:manage`.
 */
import {
  departmentCreateSchema,
  departmentUpdateSchema,
  designationCreateSchema,
  designationUpdateSchema,
  fields,
  listQuerySchema,
  locationCreateSchema,
  locationUpdateSchema,
  organizationProfileUpdateSchema,
  setActiveSchema,
} from "@peoplepay360/shared";
import type { schema } from "@peoplepay360/db";
import { Hono } from "hono";
import { z } from "zod";
import { currentAuth, requireAuth, requirePermission, scopeOf } from "../auth/middleware.js";
import type { AppEnv } from "../context.js";
import { timestamp } from "../format.js";
import { jsonBody, page, queryParams } from "../http.js";
import * as org from "../services/organization.js";

const lookupQuerySchema = listQuerySchema
  .pick({ page: true, pageSize: true, search: true, sortOrder: true })
  .extend({ active: fields.queryBool().optional() });
const designationQuerySchema = lookupQuerySchema.extend({
  department: z.string().trim().max(100).optional(),
});

const read = requirePermission("organization:read");
const manage = requirePermission("organization:manage");

type Org = typeof schema.organizations.$inferSelect;
type Department = typeof schema.departments.$inferSelect & { employeeCount: number };
type Designation = typeof schema.designations.$inferSelect & { employeeCount: number };
type Location = typeof schema.locations.$inferSelect;

const profileOut = (o: Org) => ({
  id: o.id,
  name: o.name,
  slug: o.slug,
  isActive: o.isActive,
  createdAt: timestamp(o.createdAt),
  updatedAt: timestamp(o.updatedAt),
});

const departmentOut = (d: Department) => ({
  id: d.id,
  name: d.name,
  code: d.code,
  description: d.description,
  managerName: d.managerName,
  isActive: d.isActive,
  employeeCount: d.employeeCount,
  createdAt: timestamp(d.createdAt),
  updatedAt: timestamp(d.updatedAt),
});

const designationOut = (d: Designation) => ({
  id: d.id,
  title: d.title,
  department: d.department,
  level: d.level,
  description: d.description,
  isActive: d.isActive,
  employeeCount: d.employeeCount,
  createdAt: timestamp(d.createdAt),
  updatedAt: timestamp(d.updatedAt),
});

const locationOut = (l: Location) => ({
  id: l.id,
  name: l.name,
  address: l.address,
  city: l.city,
  state: l.state,
  country: l.country,
  postalCode: l.postalCode,
  isHeadquarters: l.isHeadquarters,
  isActive: l.isActive,
  createdAt: timestamp(l.createdAt),
  updatedAt: timestamp(l.updatedAt),
});

export const organizationRoutes = new Hono<AppEnv>()
  // Profile: every signed-in user sees which company they are in.
  .get("/profile", requireAuth, (c) =>
    c.json({ data: profileOut(org.getProfile(c.var.deps.db, currentAuth(c).organizationId)) }),
  )
  .patch("/profile", manage, jsonBody(organizationProfileUpdateSchema), (c) => {
    const { db, clock } = c.var.deps;
    return c.json({
      data: profileOut(org.updateProfile(db, scopeOf(c), c.req.valid("json"), clock.now())),
    });
  })

  // Departments
  .get("/departments", read, queryParams(lookupQuerySchema), (c) => {
    const query = c.req.valid("query");
    const { items, total } = org.listDepartments(
      c.var.deps.db,
      currentAuth(c).organizationId,
      query,
    );
    return c.json({ data: page(items.map(departmentOut), total, query) });
  })
  .post("/departments", manage, jsonBody(departmentCreateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.createDepartment(db, scopeOf(c), c.req.valid("json"), clock.now());
    return c.json({ data: departmentOut(row) }, 201);
  })
  .get("/departments/:id", read, (c) =>
    c.json({
      data: departmentOut(
        org.getDepartment(c.var.deps.db, currentAuth(c).organizationId, c.req.param("id")),
      ),
    }),
  )
  .patch("/departments/:id", manage, jsonBody(departmentUpdateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.updateDepartment(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json"),
      clock.now(),
    );
    return c.json({ data: departmentOut(row) });
  })
  .post("/departments/:id/active", manage, jsonBody(setActiveSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.setDepartmentActive(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json").isActive,
      clock.now(),
    );
    return c.json({ data: departmentOut(row) });
  })

  // Designations
  .get("/designations", read, queryParams(designationQuerySchema), (c) => {
    const query = c.req.valid("query");
    const { items, total } = org.listDesignations(
      c.var.deps.db,
      currentAuth(c).organizationId,
      query,
    );
    return c.json({ data: page(items.map(designationOut), total, query) });
  })
  .post("/designations", manage, jsonBody(designationCreateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.createDesignation(db, scopeOf(c), c.req.valid("json"), clock.now());
    return c.json({ data: designationOut(row) }, 201);
  })
  .get("/designations/:id", read, (c) =>
    c.json({
      data: designationOut(
        org.getDesignation(c.var.deps.db, currentAuth(c).organizationId, c.req.param("id")),
      ),
    }),
  )
  .patch("/designations/:id", manage, jsonBody(designationUpdateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.updateDesignation(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json"),
      clock.now(),
    );
    return c.json({ data: designationOut(row) });
  })
  .post("/designations/:id/active", manage, jsonBody(setActiveSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.setDesignationActive(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json").isActive,
      clock.now(),
    );
    return c.json({ data: designationOut(row) });
  })

  // Locations
  .get("/locations", read, queryParams(lookupQuerySchema), (c) => {
    const query = c.req.valid("query");
    const { items, total } = org.listLocations(c.var.deps.db, currentAuth(c).organizationId, query);
    return c.json({ data: page(items.map(locationOut), total, query) });
  })
  .post("/locations", manage, jsonBody(locationCreateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.createLocation(db, scopeOf(c), c.req.valid("json"), clock.now());
    return c.json({ data: locationOut(row) }, 201);
  })
  .get("/locations/:id", read, (c) =>
    c.json({
      data: locationOut(
        org.getLocation(c.var.deps.db, currentAuth(c).organizationId, c.req.param("id")),
      ),
    }),
  )
  .patch("/locations/:id", manage, jsonBody(locationUpdateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.updateLocation(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json"),
      clock.now(),
    );
    return c.json({ data: locationOut(row) });
  })
  .post("/locations/:id/active", manage, jsonBody(setActiveSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = org.setLocationActive(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json").isActive,
      clock.now(),
    );
    return c.json({ data: locationOut(row) });
  });
