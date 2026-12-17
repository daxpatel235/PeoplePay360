/** Departments, designations and locations. Old `routers/organization.py`. */
import { z } from "zod";
import { optionalText, requiredText } from "./fields.js";

export const departmentCreateSchema = z.strictObject({
  name: requiredText(100),
  code: requiredText(30),
  description: optionalText(1000),
  managerName: optionalText(200),
});
export type DepartmentCreate = z.output<typeof departmentCreateSchema>;

export const designationCreateSchema = z.strictObject({
  title: requiredText(120),
  department: requiredText(100),
  level: requiredText(50).default("Mid-Level"),
  description: optionalText(1000),
});
export type DesignationCreate = z.output<typeof designationCreateSchema>;

export const locationCreateSchema = z.strictObject({
  name: requiredText(150),
  address: optionalText(255),
  city: requiredText(100),
  state: optionalText(100),
  country: requiredText(100).default("India"),
  postalCode: optionalText(20),
  isHeadquarters: z.boolean().default(false),
});
export type LocationCreate = z.output<typeof locationCreateSchema>;
