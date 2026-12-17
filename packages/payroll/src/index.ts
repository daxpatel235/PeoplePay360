/**
 * Public entry point of @peoplepay360/payroll, the pure payroll engine (no database, no I/O).
 * Exports decimals, dates, schedules, contract resolution, formulas, the engine, payslips and
 * validation.
 */
export * from "./errors.js";
export * from "./dates.js";
export {
  PyDecimal,
  dec,
  fromScaled,
  quantizeHalfEven,
  toPaiseHalfUp,
  toScaledInteger,
  type Dec,
} from "./decimal.js";
export * from "./schedule.js";
export * from "./contracts.js";
export * from "./formula/index.js";
export * from "./context.js";
export * from "./engine.js";
export * from "./payslip.js";
export * from "./validation.js";
