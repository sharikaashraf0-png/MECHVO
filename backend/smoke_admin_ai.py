"""Run against local backend after installing. Read-only database checks."""
from datetime import datetime, timedelta
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from app.auth import get_db
from app.models import User, Equipment
from app.main import app
from app.admin_ai import ChatRequest, TOPICS, chat, route_question, period_for
from app.admin_reports import require_reports_admin, TIMEZONE

assert "/admin/ai/chat" in app.openapi()["paths"]
print("PASS: API route registered")
client = TestClient(app)
assert client.post("/admin/ai/chat",json={"message":"summary"}).status_code in (401,403)
print("PASS: unauthenticated requests blocked")
assert route_question(ChatRequest(message="pending payments"))=="payments"
assert route_question(ChatRequest(message="failure risk equipment #21"))=="prediction"
assert route_question(ChatRequest(message="ബുക്കിംഗ് വിവരങ്ങൾ"))=="bookings"
assert route_question(ChatRequest(message="last 7 days",prior_topic="payments"))=="payments"
assert route_question(ChatRequest(message="this page",page="/admin/maintenance"))=="maintenance"
assert period_for(ChatRequest(message="last 7 days"))=="last_7_days"
print("PASS: intent, Malayalam, page and follow-up routing")

session=get_db()
db=next(session)
failures=[]
try:
    # PostgreSQL enforces read-only mode for the entire test transaction.
    db.execute(text("SET TRANSACTION READ ONLY"))
    admin=db.scalar(select(User).where(User.role=="admin",User.is_active.is_(True)).limit(1))
    customer=db.scalar(select(User).where(User.role=="customer").limit(1))
    assert admin is not None, "An active admin is required"
    if customer is not None:
        from fastapi import HTTPException
        try:
            require_reports_admin(customer)
            raise AssertionError("Customer incorrectly allowed")
        except HTTPException as exc:
            assert exc.status_code==403
        print("PASS: customer role rejected")
    equip=db.scalar(select(Equipment.id).limit(1))
    today=datetime.now(TIMEZONE).date()
    for topic in TOPICS:
        # Intentionally skip forecast if unsupported model artifacts; report as failure.
        try:
            result=chat(ChatRequest(topic=topic,equipment_id=equip,start_date=today,end_date=today+timedelta(days=2)),db,admin)
            assert result["topic"]==topic
            assert isinstance(result["tables"],list)
            if topic=="prediction":
                assert "Experimental" in result["source"] or result["source"]=="Input required"
            if topic=="forecast":
                assert "Experimental" in result["source"]
            print("PASS:",topic)
        except Exception as exc:
            db.rollback()
            db.execute(text("SET TRANSACTION READ ONLY"))
            failures.append(topic)
            print("FAIL:",topic,type(exc).__name__,getattr(exc,"detail",str(exc)))
finally:
    db.rollback()
    session.close()
    print("Read-only transaction closed")
if failures:
    raise SystemExit("Failed checks: "+", ".join(failures))
print("MECHVO AI: ALL BACKEND SMOKE CHECKS PASSED")
