"""Admin-only maintenance and equipment breakdown management."""

from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, get_db
from app.models import BreakdownReport as BreakdownReportModel
from app.models import Equipment as EquipmentModel
from app.models import Maintenance as MaintenanceModel
from app.models import User as UserModel
from app.schemas import (
    AdminBreakdownReportRead,
    AdminMaintenanceRead,
    BreakdownReportCreate,
    BreakdownReportUpdate,
    BreakdownStatus,
    MaintenanceCreate,
    MaintenanceStatusUpdate,
    MaintenanceUpdate,
)

router = APIRouter(prefix="/admin/maintenance", tags=["Admin Maintenance"])
MAINTENANCE_TRANSITIONS = {
    "scheduled": {"in_progress", "completed"},
    "overdue": {"in_progress", "completed"},
    "in_progress": {"completed"},
    "completed": set(),
}
BREAKDOWN_TRANSITIONS = {
    "reported": {"assigned", "cancelled"},
    "assigned": {"in_progress", "cancelled"},
    "in_progress": {"resolved", "cancelled"},
    "resolved": set(),
    "cancelled": set(),
}


def require_maintenance_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict all maintenance records and reports to Admin accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can manage maintenance.",
        )
    return current_user


def _normalized_status(value: str) -> str:
    return value.strip().lower().replace(" ", "_")


def _maintenance_response(record: MaintenanceModel) -> AdminMaintenanceRead:
    return AdminMaintenanceRead(
        id=record.id,
        equipment_id=record.equipment_id,
        equipment_name=record.equipment.name,
        maintenance_type=record.maintenance_type,
        description=record.description,
        maintenance_date=record.maintenance_date,
        next_service_date=record.next_service_date,
        operating_hours=record.operating_hours,
        cost=record.cost,
        maintenance_status=_normalized_status(record.maintenance_status),
        service_personnel=record.service_personnel,
        created_at=record.created_at,
    )


def _breakdown_response(report: BreakdownReportModel) -> AdminBreakdownReportRead:
    return AdminBreakdownReportRead(
        id=report.id,
        equipment_id=report.equipment_id,
        equipment_name=report.equipment.name,
        incident_description=report.incident_description,
        reported_at=report.reported_at,
        assigned_service_personnel=report.assigned_service_personnel,
        status=_normalized_status(report.status),
        created_at=report.created_at,
    )


def _equipment_or_404(equipment_id: int, db: Session) -> EquipmentModel:
    try:
        equipment = db.get(EquipmentModel, equipment_id)
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Equipment could not be loaded.",
        ) from None
    if equipment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Equipment was not found.",
        )
    return equipment


def _maintenance_or_404(record_id: int, db: Session) -> MaintenanceModel:
    try:
        record = db.scalar(
            select(MaintenanceModel)
            .options(joinedload(MaintenanceModel.equipment))
            .where(MaintenanceModel.id == record_id)
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Maintenance record could not be loaded.",
        ) from None
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Maintenance record was not found.",
        )
    return record


def _breakdown_or_404(report_id: int, db: Session) -> BreakdownReportModel:
    try:
        report = db.scalar(
            select(BreakdownReportModel)
            .options(joinedload(BreakdownReportModel.equipment))
            .where(BreakdownReportModel.id == report_id)
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Breakdown report could not be loaded.",
        ) from None
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Breakdown report was not found.",
        )
    return report


@router.get("", response_model=list[AdminMaintenanceRead])
def list_maintenance(
    status_filter: str | None = Query(default=None, alias="status"),
    equipment_id: int | None = Query(default=None, gt=0),
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> list[AdminMaintenanceRead]:
    """List database-backed maintenance records with optional filters."""
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_from must be on or before date_to.",
        )
    if status_filter not in {None, "scheduled", "in_progress", "completed", "overdue"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported maintenance status filter.",
        )

    statement = (
        select(MaintenanceModel)
        .options(joinedload(MaintenanceModel.equipment))
        .order_by(
            MaintenanceModel.maintenance_date.desc(),
            MaintenanceModel.id.desc(),
        )
    )
    if equipment_id is not None:
        statement = statement.where(MaintenanceModel.equipment_id == equipment_id)
    if date_from is not None:
        statement = statement.where(MaintenanceModel.maintenance_date >= date_from)
    if date_to is not None:
        statement = statement.where(MaintenanceModel.maintenance_date <= date_to)
    if status_filter == "overdue":
        statement = statement.where(
            or_(
                func.lower(MaintenanceModel.maintenance_status) == "overdue",
                and_(
                    func.lower(MaintenanceModel.maintenance_status) == "scheduled",
                    MaintenanceModel.maintenance_date < date.today(),
                ),
            )
        )
    elif status_filter == "scheduled":
        statement = statement.where(
            func.lower(MaintenanceModel.maintenance_status) == "scheduled",
            MaintenanceModel.maintenance_date >= date.today(),
        )
    elif status_filter is not None:
        statement = statement.where(
            func.lower(MaintenanceModel.maintenance_status) == status_filter
        )

    try:
        records = db.scalars(statement).unique().all()
        return [_maintenance_response(record) for record in records]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Maintenance records could not be loaded.",
        ) from None


@router.get("/breakdown-reports", response_model=list[AdminBreakdownReportRead])
def list_breakdown_reports(
    status_filter: BreakdownStatus | None = Query(default=None, alias="status"),
    equipment_id: int | None = Query(default=None, gt=0),
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> list[AdminBreakdownReportRead]:
    """List real equipment breakdown reports, newest reports first."""
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_from must be on or before date_to.",
        )
    statement = (
        select(BreakdownReportModel)
        .options(joinedload(BreakdownReportModel.equipment))
        .order_by(BreakdownReportModel.reported_at.desc(), BreakdownReportModel.id.desc())
    )
    if status_filter is not None:
        statement = statement.where(
            func.lower(BreakdownReportModel.status) == status_filter
        )
    if equipment_id is not None:
        statement = statement.where(
            BreakdownReportModel.equipment_id == equipment_id
        )
    if date_from is not None:
        statement = statement.where(BreakdownReportModel.reported_at >= date_from)
    if date_to is not None:
        statement = statement.where(BreakdownReportModel.reported_at <= date_to)

    try:
        reports = db.scalars(statement).unique().all()
        return [_breakdown_response(report) for report in reports]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Breakdown reports could not be loaded.",
        ) from None


@router.post(
    "/breakdown-reports",
    response_model=AdminBreakdownReportRead,
    status_code=status.HTTP_201_CREATED,
)
def create_breakdown_report(
    report_data: BreakdownReportCreate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> AdminBreakdownReportRead:
    """Record a reported equipment incident against an existing equipment row."""
    equipment = _equipment_or_404(report_data.equipment_id, db)
    report = BreakdownReportModel(
        equipment_id=equipment.id,
        incident_description=report_data.incident_description,
        reported_at=report_data.reported_at,
        assigned_service_personnel=report_data.assigned_service_personnel,
    )
    db.add(report)
    try:
        db.commit()
        db.refresh(report)
        return _breakdown_response(report)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The breakdown report conflicts with a database constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The breakdown report could not be saved.",
        ) from None


@router.get(
    "/breakdown-reports/{report_id}",
    response_model=AdminBreakdownReportRead,
)
def read_breakdown_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> AdminBreakdownReportRead:
    return _breakdown_response(_breakdown_or_404(report_id, db))


@router.patch(
    "/breakdown-reports/{report_id}",
    response_model=AdminBreakdownReportRead,
)
def update_breakdown_report(
    report_id: int,
    report_data: BreakdownReportUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> AdminBreakdownReportRead:
    report = _breakdown_or_404(report_id, db)
    changes = report_data.model_dump(exclude_unset=True)
    requested_status = changes.pop("status", None)
    current_status = _normalized_status(report.status)
    effective_status = requested_status if requested_status is not None else current_status
    effective_personnel = (
        changes["assigned_service_personnel"]
        if "assigned_service_personnel" in changes
        else report.assigned_service_personnel
    )
    if requested_status is not None:
        if requested_status not in BREAKDOWN_TRANSITIONS.get(current_status, set()):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Breakdown report cannot move from {current_status} to {requested_status}.",
            )
    if effective_status in {"assigned", "in_progress"} and not effective_personnel:
        if (
            "assigned_service_personnel" in changes
            and changes["assigned_service_personnel"] is None
            and current_status in {"assigned", "in_progress"}
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    "Assigned service personnel cannot be cleared while a breakdown "
                    "report is assigned or in progress."
                ),
            )
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Assign service personnel before starting breakdown work.",
        )
    if requested_status is not None:
        report.status = requested_status

    for field, value in changes.items():
        if value is None and field in {"incident_description", "reported_at"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field} cannot be set to null.",
            )
        setattr(report, field, value)

    try:
        db.commit()
        db.refresh(report)
        return _breakdown_response(report)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The breakdown report conflicts with a database constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The breakdown report could not be updated.",
        ) from None


@router.get("/{record_id}", response_model=AdminMaintenanceRead)
def read_maintenance(
    record_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> AdminMaintenanceRead:
    """Return one maintenance record without private account data."""
    return _maintenance_response(_maintenance_or_404(record_id, db))


@router.post(
    "",
    response_model=AdminMaintenanceRead,
    status_code=status.HTTP_201_CREATED,
)
def create_maintenance(
    record_data: MaintenanceCreate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> AdminMaintenanceRead:
    """Schedule a service record for existing equipment."""
    equipment = _equipment_or_404(record_data.equipment_id, db)
    record = MaintenanceModel(
        equipment_id=equipment.id,
        maintenance_type=record_data.maintenance_type,
        description=record_data.description,
        maintenance_date=record_data.maintenance_date,
        next_service_date=record_data.next_service_date,
        operating_hours=record_data.operating_hours,
        cost=record_data.cost,
        service_personnel=record_data.service_personnel,
        maintenance_status="scheduled",
    )
    db.add(record)
    try:
        db.commit()
        db.refresh(record)
        return _maintenance_response(record)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The maintenance record conflicts with a database constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The maintenance record could not be saved.",
        ) from None


@router.put("/{record_id}", response_model=AdminMaintenanceRead)
def update_maintenance(
    record_id: int,
    record_data: MaintenanceUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> AdminMaintenanceRead:
    """Update maintenance details without changing its workflow status."""
    record = _maintenance_or_404(record_id, db)
    changes = record_data.model_dump(exclude_unset=True)
    for field, value in changes.items():
        if value is None and field in {
            "equipment_id",
            "maintenance_type",
            "description",
            "maintenance_date",
            "cost",
        }:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field} cannot be set to null.",
            )
        if field == "equipment_id" and value is not None:
            record.equipment = _equipment_or_404(value, db)
        setattr(record, field, value)

    if (
        record.next_service_date is not None
        and record.next_service_date < record.maintenance_date
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Next service date must be on or after service date.",
        )

    try:
        db.commit()
        db.refresh(record)
        return _maintenance_response(record)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The maintenance record conflicts with a database constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The maintenance record could not be updated.",
        ) from None


@router.patch("/{record_id}/status", response_model=AdminMaintenanceRead)
def update_maintenance_status(
    record_id: int,
    status_update: MaintenanceStatusUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_maintenance_admin),
) -> AdminMaintenanceRead:
    """Apply one supported maintenance status transition."""
    record = _maintenance_or_404(record_id, db)
    current_status = _normalized_status(record.maintenance_status)
    if status_update.status not in MAINTENANCE_TRANSITIONS.get(current_status, set()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maintenance cannot move from {current_status} to {status_update.status}.",
        )
    record.maintenance_status = status_update.status
    try:
        db.commit()
        db.refresh(record)
        return _maintenance_response(record)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Maintenance status could not be updated.",
        ) from None


__all__ = ["router"]
