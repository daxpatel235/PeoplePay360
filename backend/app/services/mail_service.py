"""Internal, in-app mail (see app.models.mail.Mail). Generates fully-formed,
fake "emails" stored straight in the database - never sent anywhere. Used
today for time-off decisions; designed to be reused for other events."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.exceptions import NotFoundError
from app.core.tenancy import scoped
from app.models.mail import Mail


class MailService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    def send(
        self,
        *,
        recipient_user_id: uuid.UUID,
        sender_name: str,
        category: str,
        subject: str,
        body: str,
        related_entity_type: str | None = None,
        related_entity_id: str | None = None,
    ) -> Mail:
        mail = Mail(
            organization_id=self.organization_id,
            recipient_user_id=recipient_user_id,
            sender_name=sender_name,
            category=category,
            subject=subject,
            body=body,
            related_entity_type=related_entity_type,
            related_entity_id=related_entity_id,
        )
        self.db.add(mail)
        self.db.flush()
        return mail

    def list_for_user(self, user_id: uuid.UUID) -> list[Mail]:
        stmt = (
            scoped(select(Mail), Mail, self.organization_id)
            .where(Mail.recipient_user_id == user_id)
            .order_by(Mail.created_at.desc())
        )
        return list(self.db.execute(stmt).scalars().all())

    def unread_count(self, user_id: uuid.UUID) -> int:
        stmt = (
            scoped(select(Mail), Mail, self.organization_id)
            .where(Mail.recipient_user_id == user_id)
            .where(Mail.read_at.is_(None))
        )
        return len(list(self.db.execute(stmt).scalars().all()))

    def mark_all_read(self, user_id: uuid.UUID) -> int:
        """Marks every unread item for `user_id` read; returns how many.

        Backs the "mark all read" affordance on the notifications screen,
        which previously called an endpoint that did not exist.
        """
        stmt = (
            scoped(select(Mail), Mail, self.organization_id)
            .where(Mail.recipient_user_id == user_id)
            .where(Mail.read_at.is_(None))
        )
        unread = list(self.db.execute(stmt).scalars().all())
        now = utcnow()
        for mail in unread:
            mail.read_at = now
        self.db.flush()
        return len(unread)

    def mark_read(self, mail_id: uuid.UUID, user_id: uuid.UUID) -> Mail:
        mail = self.db.get(Mail, mail_id)
        if (
            mail is None
            or mail.organization_id != self.organization_id
            or mail.recipient_user_id != user_id
        ):
            raise NotFoundError("Mail not found.")
        if mail.read_at is None:
            mail.read_at = utcnow()
            self.db.flush()
        return mail


def time_off_allocation_mail(
    *,
    employee_full_name: str,
    time_off_type_name: str,
    allocated_amount: str,
    unit: str,
    validity_start: str,
    validity_end: str | None,
    granted_by_name: str,
) -> tuple[str, str]:
    """Builds the (subject, body) telling an employee a new leave balance
    has been granted to them."""
    window = (
        f"from {validity_start} to {validity_end}"
        if validity_end
        else f"from {validity_start} onwards"
    )
    subject = f"You have been allocated {allocated_amount} {unit.lower()} of {time_off_type_name}"
    body = (
        f"Hi {employee_full_name},\n\n"
        f"{granted_by_name} has allocated you {allocated_amount} {unit.lower()} "
        f"of {time_off_type_name}, valid {window}.\n\n"
        "You can view your balance and request time off from My Workspace.\n\n"
        "— PeoplePay360 Payroll System"
    )
    return subject, body


def time_off_decision_mail(
    *,
    employee_full_name: str,
    time_off_type_name: str,
    start_date: str,
    end_date: str,
    approved: bool,
    decided_by_name: str,
    rejection_reason: str | None,
) -> tuple[str, str]:
    """Builds the (subject, body) of a time-off decision "email"."""
    if approved:
        subject = f"Your {time_off_type_name} request has been approved"
        body = (
            f"Hi {employee_full_name},\n\n"
            f"Your time off request for {time_off_type_name} "
            f"from {start_date} to {end_date} has been approved by {decided_by_name}.\n\n"
            "Enjoy your time off!\n\n"
            "— PeoplePay360 Payroll System"
        )
    else:
        subject = f"Your {time_off_type_name} request was declined"
        reason_line = f"\n\nReason: {rejection_reason}" if rejection_reason else ""
        body = (
            f"Hi {employee_full_name},\n\n"
            f"Your time off request for {time_off_type_name} "
            f"from {start_date} to {end_date} was declined by {decided_by_name}."
            f"{reason_line}\n\n"
            "If you have questions, please reach out to your HR Payroll Manager.\n\n"
            "— PeoplePay360 Payroll System"
        )
    return subject, body


def time_off_request_submitted_mail(
    *,
    employee_full_name: str,
    time_off_type_name: str,
    start_date: str,
    end_date: str,
    duration: str,
    reason: str | None,
) -> tuple[str, str]:
    """Builds the (subject, body) telling an approver a request is waiting.

    The counterpart to time_off_decision_mail: that one closes the loop back
    to the employee, this one opens it toward whoever can act. Without it a
    submitted request sat in the queue with nothing telling anyone to look.
    """
    span = start_date if start_date == end_date else f"{start_date} to {end_date}"
    subject = f"Time off request from {employee_full_name}"
    reason_line = f"\n\nReason given: {reason}" if reason else ""
    body = (
        f"{employee_full_name} has submitted a time off request.\n\n"
        f"Type: {time_off_type_name}\n"
        f"Dates: {span}\n"
        f"Duration: {duration}"
        f"{reason_line}\n\n"
        "Open Time Off to approve or refuse it.\n\n"
        "— PeoplePay360 Payroll System"
    )
    return subject, body


def payslip_available_mail(
    *,
    employee_full_name: str,
    period_start: str,
    period_end: str,
    net_salary: str,
    payment_date: str | None,
) -> tuple[str, str]:
    """Builds the (subject, body) telling an employee their payslip is ready.

    Marking a payrun paid is the moment money is committed to an employee, and
    it was the one major workflow that changed their records without telling
    them anything.
    """
    subject = f"Your payslip for {period_start} to {period_end} is available"
    paid_line = f"\n\nPayment date: {payment_date}" if payment_date else ""
    body = (
        f"Hi {employee_full_name},\n\n"
        f"Your payslip for the period {period_start} to {period_end} has been "
        f"finalised and is ready to view.\n\n"
        f"Net pay: {net_salary}"
        f"{paid_line}\n\n"
        "Open My Payroll to view or download it.\n\n"
        "— PeoplePay360 Payroll System"
    )
    return subject, body
