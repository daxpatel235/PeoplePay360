"""Business exception hierarchy with stable machine-readable error codes.

Every exception maps to a code the frontend can branch on, plus an HTTP status.
"""

from __future__ import annotations

from typing import Any


class AppException(Exception):
    """Base for all handled application errors."""

    code: str = "INTERNAL_ERROR"
    status_code: int = 500
    message: str = "An unexpected error occurred."

    def __init__(
        self,
        message: str | None = None,
        *,
        details: Any = None,
        code: str | None = None,
        status_code: int | None = None,
    ) -> None:
        self.message = message or self.__class__.message
        self.details = details
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code
        super().__init__(self.message)

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.details is not None:
            payload["details"] = self.details
        return {"error": payload}


# --------------------------------------------------------------------------
# Generic
# --------------------------------------------------------------------------


class NotFoundError(AppException):
    code = "NOT_FOUND"
    status_code = 404
    message = "The requested resource was not found."


class ValidationError(AppException):
    code = "VALIDATION_ERROR"
    status_code = 422
    message = "The submitted data is invalid."


class ConflictError(AppException):
    code = "CONFLICT"
    status_code = 409
    message = "The request conflicts with the current state."


class AuthenticationError(AppException):
    code = "UNAUTHENTICATED"
    status_code = 401
    message = "Authentication is required."


class PermissionDeniedError(AppException):
    code = "FORBIDDEN"
    status_code = 403
    message = "You do not have permission to perform this action."


# --------------------------------------------------------------------------
# Contract domain
# --------------------------------------------------------------------------


class NoApplicableContractError(AppException):
    code = "NO_APPLICABLE_CONTRACT"
    status_code = 409
    message = "No applicable contract exists for this payroll period."


class ConcurrentContractsError(AppException):
    code = "CONCURRENT_CONTRACTS"
    status_code = 409
    message = "Multiple overlapping active contracts exist for this period."


class ContractExpiredError(AppException):
    code = "CONTRACT_EXPIRED"
    status_code = 409
    message = "The contract has expired for the requested period."


class ContractInvalidForPeriodError(AppException):
    code = "CONTRACT_INVALID_FOR_PERIOD"
    status_code = 409
    message = "The contract is not valid for the requested payroll period."


# --------------------------------------------------------------------------
# Time off domain
# --------------------------------------------------------------------------


class InsufficientLeaveBalanceError(AppException):
    code = "INSUFFICIENT_LEAVE_BALANCE"
    status_code = 409
    message = "The employee does not have enough leave balance."


class OverlappingTimeOffError(AppException):
    code = "OVERLAPPING_TIME_OFF"
    status_code = 409
    message = "An overlapping time off request already exists."


class NoAllocationError(AppException):
    code = "NO_ALLOCATION"
    status_code = 409
    message = "No valid allocation exists for this time off type and period."


class InvalidTimeOffStateError(AppException):
    code = "INVALID_TIME_OFF_STATE"
    status_code = 409
    message = "The time off request is not in a state allowing this operation."


# --------------------------------------------------------------------------
# Attendance domain
# --------------------------------------------------------------------------


class DuplicateAttendanceError(AppException):
    code = "DUPLICATE_ATTENDANCE"
    status_code = 409
    message = "An attendance record already exists for this employee and date."


class MissingCheckoutError(AppException):
    code = "MISSING_CHECKOUT"
    status_code = 422
    message = "The attendance record has no check-out time."


class InvalidAttendanceTimesError(AppException):
    code = "INVALID_ATTENDANCE_TIMES"
    status_code = 422
    message = "Check-out must be after check-in."


# --------------------------------------------------------------------------
# Payroll domain
# --------------------------------------------------------------------------


class DuplicatePayslipError(AppException):
    code = "DUPLICATE_PAYSLIP"
    status_code = 409
    message = "A payslip already exists for this employee and payroll period."


class InvalidSalaryRuleError(AppException):
    code = "INVALID_SALARY_RULE"
    status_code = 422
    message = "The salary rule configuration is invalid."


class FormulaEvaluationError(AppException):
    code = "FORMULA_ERROR"
    status_code = 422
    message = "The salary rule formula could not be evaluated safely."


class PayrunAlreadyValidatedError(AppException):
    code = "PAYRUN_ALREADY_VALIDATED"
    status_code = 409
    message = "This payrun has already been validated."


class PayrunAlreadyPaidError(AppException):
    code = "PAYRUN_ALREADY_PAID"
    status_code = 409
    message = "This payrun has already been marked as paid."


class PayrunHasBlockingErrorsError(AppException):
    code = "PAYRUN_HAS_BLOCKING_ERRORS"
    status_code = 409
    message = "This payrun has blocking errors and cannot be validated."


class InvalidPayrunStateError(AppException):
    code = "INVALID_PAYRUN_STATE"
    status_code = 409
    message = "The payrun is not in a state allowing this operation."


class MissingBankDetailsError(AppException):
    code = "MISSING_BANK_DETAILS"
    status_code = 422
    message = "The employee is missing bank details required for payment."


class InvalidPayrollPeriodError(AppException):
    code = "INVALID_PAYROLL_PERIOD"
    status_code = 422
    message = "The payroll period is invalid."


class MissingSalaryStructureError(AppException):
    code = "MISSING_SALARY_STRUCTURE"
    status_code = 409
    message = "No salary structure is available for this calculation."
