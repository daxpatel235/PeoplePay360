/**
 * Company profile, departments, designations and locations. Old `routers/organization.py`.
 * The old app could only create these; edits, renames and deactivation are new, so every domain
 * has a create schema (with defaults) and an update schema (`.partial()` of the fields, no defaults).
 */
import { z } from "zod";
import { optionalText, requiredText } from "./fields.js";

/** The company's display name. The slug never changes once created. */
export const organizationProfileUpdateSchema = z
  .strictObject({
    name: requiredText(200),
  })
  .partial();
export type OrganizationProfileUpdate = z.output<typeof organizationProfileUpdateSchema>;

const departmentFields = {
  name: requiredText(100),
  code: requiredText(30),
  description: optionalText(1000),
  managerName: optionalText(200),
};

export const departmentCreateSchema = z.strictObject(departmentFields);
export type DepartmentCreate = z.output<typeof departmentCreateSchema>;
export const departmentUpdateSchema = z.strictObject(departmentFields).partial();
export type DepartmentUpdate = z.output<typeof departmentUpdateSchema>;

const designationFields = {
  title: requiredText(120),
  /** Name of an existing department of the same company. */
  department: requiredText(100),
  level: requiredText(50),
  description: optionalText(1000),
};

export const designationCreateSchema = z.strictObject({
  ...designationFields,
  level: designationFields.level.default("Mid-Level"),
});
export type DesignationCreate = z.output<typeof designationCreateSchema>;
export const designationUpdateSchema = z.strictObject(designationFields).partial();
export type DesignationUpdate = z.output<typeof designationUpdateSchema>;

const locationFields = {
  name: requiredText(150),
  address: optionalText(255),
  city: requiredText(100),
  state: optionalText(100),
  country: requiredText(100),
  postalCode: optionalText(20),
  /** Only one location is the headquarters; marking another one moves it. */
  isHeadquarters: z.boolean({ error: "Must be true or false." }),
};

export const locationCreateSchema = z.strictObject({
  ...locationFields,
  country: locationFields.country.default("India"),
  isHeadquarters: locationFields.isHeadquarters.default(false),
});
export type LocationCreate = z.output<typeof locationCreateSchema>;
export const locationUpdateSchema = z.strictObject(locationFields).partial();
export type LocationUpdate = z.output<typeof locationUpdateSchema>;
