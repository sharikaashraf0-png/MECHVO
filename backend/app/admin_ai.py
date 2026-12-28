"""Read-only, authenticated MECHVO admin intelligence.
Natural-language routing is deterministic; only existing model calls perform ML.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal
import re
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from app.auth import get_db
from app.admin_reports import ELIGIBLE, TIMEZONE, read_admin_reports, require_reports_admin
from app.business_forecasting import forecast_business
from app.predictive_maintenance_service import equipment_assessments
from app.predictive_maintenance_inference import predict_equipment
from app.admin_ai_evaluation import (maintenance_evaluation, business_evaluation)

router = APIRouter(prefix="/admin/ai", tags=["MECHVO AI"])
TOPICS = {
    "forecast_evaluation": "Business Forecasting Evaluation",
    "model_evaluation": "ML Model Evaluation",
    "summary": "Business overview", "bookings": "Booking status", "payments": "Outstanding payments",
    "fleet": "Fleet availability", "maintenance": "Service and breakdown review",
    "prediction": "Equipment failure model", "forecast": "Demand, revenue and profit scenario",
    "performance": "Equipment performance", "customers": "Customer activity",
    "support": "Support inbox", "mobilization": "Dispatch and returns",
    "priority": "Daily priority planner", "anomalies": "Record consistency checks",
    "margin": "Equipment income less maintenance", "season": "Recorded monthly trends",
    "pricing": "Rental rate what-if", "allocation": "Equipment allocation shortlist",
    "expansion": "Fleet expansion review", "replacement": "Replacement review",
    "search": "Search equipment and booking IDs", "usage": "Equipment usage",
    "notifications": "My unread notifications", "help": "Available questions",
}
PAGE = {"dashboard":"summary","bookings":"bookings","payments":"payments","equipment":"fleet",
        "rental-listings":"fleet","maintenance":"maintenance","reports":"summary","support":"support",
        "customers":"customers","mobilization":"mobilization","operations":"usage","notifications":"notifications"}
LINK = {"forecast_evaluation":"reports","model_evaluation":"maintenance","summary":"reports","performance":"reports","margin":"reports","season":"reports","forecast":"reports",
        "expansion":"reports","pricing":"rental-listings","allocation":"equipment","fleet":"equipment",
        "replacement":"maintenance","prediction":"maintenance","priority":"dashboard","anomalies":"reports",
        "usage":"operations","search":"equipment","customers":"customers","support":"support",
        "mobilization":"mobilization","notifications":"notifications","payments":"payments","bookings":"bookings",
        "maintenance":"maintenance"}
PERIODS = {"last_7_days","last_30_days","this_quarter","year_to_date"}
class ChatRequest(BaseModel):
    message: str = Field(default="", max_length=500)
    topic: str | None = Field(default=None, max_length=30)
    prior_topic: str | None = Field(default=None, max_length=30)
    page: str = Field(default="", max_length=80)
    period: Literal["last_7_days","last_30_days","this_quarter","year_to_date"] = "last_30_days"
    language: Literal["en","ml"] = "en"
    equipment_id: int | None = Field(default=None, gt=0)
    search: str = Field(default="", max_length=120)
    start_date: date | None = None
    end_date: date | None = None
    rate_change: float = Field(default=10, ge=-50, le=50)
    market_index: float = Field(default=1, ge=.75, le=1.25)
    available_ratio: float = Field(default=.85, ge=.72, le=.98)
    average_rental_days: float = Field(default=4, ge=2, le=6)
    collection_ratio: float = Field(default=.8, ge=.65, le=.95)
    operating_cost_ratio: float = Field(default=.65, ge=.45, le=.85)

def route_question(q):
    if q.topic in TOPICS:
        return q.topic
    s = q.message.casefold().strip()
    rules = [
        ("forecast_evaluation", r"(?:forecast|demand|revenue|profit).*(?:evaluation|accuracy|performance|metrics|r.squared|mae|rmse)|(?:evaluation|accuracy|performance|metrics|r.squared|mae|rmse).*(?:forecast|demand|revenue|profit)|business model evaluation"),
        ("model_evaluation", r"model evaluation|model accuracy|model performance|confusion matrix|roc.auc|balanced accuracy|validation metrics|f1.score"),
        ("prediction", r"failure risk|predictive maintenance|failure prediction|risk score|പരാജയ സാധ്യത"),
        ("forecast", r"forecast|predict|future demand|next month|പ്രവചനം"),
        ("anomalies", r"anomal|inconsisten|leakage|overpaid|duplicate"),
        ("pricing", r"pricing|price change|rate change|what.if|വില"),
        ("allocation", r"allocat|assign equipment|available for|free equipment"),
        ("expansion", r"expansion|expand fleet|buy more"),
        ("replacement", r"replacement|replace equipment|root cause|recurring fault"),
        ("margin", r"profitability|margin|income less|equipment profit"),
        ("priority", r"daily plan|priorit|today.*(task|work)|urgent|ഇന്ന്"),
        ("search", r"^search\b|^find\b|\bbk-\d+|\beq-\d+"),
        ("season", r"season|monthly trend|revenue trend|booking trend"),
        ("performance", r"most rented|most booked|popular|performance|top equipment"),
        ("payments", r"payment|outstanding|invoice|balance|പേയ്മെന്റ്|കുടിശ്ശിക"),
        ("maintenance", r"maintenance|breakdown|service|പരിപാലന|മെയിന്റനൻസ്"),
        ("mobilization", r"dispatch|return|delivery|mobilization|മടക്ക"),
        ("support", r"support|ticket|complaint|സഹായ"),
        ("notifications", r"notification|unread|അറിയിപ്പ്"),
        ("usage", r"usage|fuel|operating hour|downtime"),
        ("customers", r"customer|client|ഉപഭോക്ത"),
        ("bookings", r"booking|rental request|ബുക്കിംഗ്"),
        ("fleet", r"fleet|equipment|machine|യന്ത്ര|ഉപകരണ"),
        ("summary", r"overview|summary|summari|dashboard|income|revenue|report|സംഗ്രഹ"),
    ]
    for key, pattern in rules:
        if re.search(pattern, s):
            return key
    if re.search(r"this page|current page|ഈ പേജ്", s):
        return PAGE.get(q.page.rsplit("/",1)[-1], "summary")
    if q.prior_topic in TOPICS and re.search(r"last (7|30) days|this quarter|year to date|again|refresh|what about|same|വീണ്ടും", s):
        return q.prior_topic
    return "help"

def period_for(q):
    s=q.message.casefold()
    for phrase,p in (("last 7 days","last_7_days"),("last 30 days","last_30_days"),("this quarter","this_quarter"),("year to date","year_to_date")):
        if phrase in s: return p
    return q.period

def money(v):
    return round(float(v or 0),2)

def display(v):
    if v is None: return "Not recorded"
    if isinstance(v, Decimal): return float(v)
    if isinstance(v, (datetime,date)): return v.isoformat()
    return v

def table(rows, keys, labels=None, limit=40):
    return {"columns": labels or keys, "rows": [[display(r.get(k)) for k in keys] for r in rows[:limit]], "row_count": len(rows)}

def card(label,value,unit=""):
    return {"label":label,"value":display(value),"unit":unit}

@router.post("/chat")
def chat(q: ChatRequest, db: Session=Depends(get_db), admin=Depends(require_reports_admin)):
    if not admin.is_active:
        raise HTTPException(403,"Inactive account")
    topic=route_question(q)
    period=period_for(q)
    today=datetime.now(TIMEZONE).date()
    response={"topic":topic,"period":period,"title":TOPICS[topic],"reply":"","source":"Recorded database data",
              "as_of":datetime.now(TIMEZONE).isoformat(),"cards":[],"tables":[],"chart":[],
              "notes":[],"links":[]}
    if topic in LINK:
        response["links"]=[{"label":"Open "+LINK[topic].replace("-"," ").title(),"href":"/admin/"+LINK[topic]}]
    def rows(sql, **params):
        return [dict(r) for r in db.execute(text(sql),params).mappings().all()]
    def one(sql, **params):
        return rows(sql, **params)[0]
    def add_table(data, keys, labels=None):
        response["tables"].append(table(data,keys,labels))
    def note(*values): response["notes"].extend(values)
    def cards(*values): response["cards"].extend(values)
    def say(en,ml):
        response["reply"]=ml if q.language=="ml" else en
    def equipment_id():
        match=re.search(r"(?:eq-|equipment\s*#?|#)(\d+)",q.message,re.I)
        return q.equipment_id or (int(match.group(1)) if match else None)
    try:
        if topic=="forecast_evaluation":
            try:
                response.update(business_evaluation())
            except (
                OSError, ValueError, KeyError,
                TypeError, IndexError
            ) as exc:
                raise HTTPException(
                    503,
                    "Business model evaluation is unavailable."
                ) from exc

        elif topic=="model_evaluation":
            try:
                response.update(maintenance_evaluation())
            except (
                OSError, ValueError, KeyError,
                TypeError, IndexError
            ) as exc:
                raise HTTPException(
                    503,
                    "Stored ML evaluation is unavailable or invalid."
                ) from exc
        elif topic=="help":
            response["source"]="Assistant capabilities"
            say("Choose a topic or ask a supported question. This assistant does not execute arbitrary instructions or database changes.",
                "ഒരു വിഷയം തിരഞ്ഞെടുക്കുക. ഈ അസിസ്റ്റന്റ് ഡാറ്റ മാറ്റുകയോ അനിയന്ത്രിത നിർദ്ദേശങ്ങൾ നടപ്പാക്കുകയോ ചെയ്യില്ല.")
            add_table([{"topic":v} for v in TOPICS.values() if v!=TOPICS["help"]],["topic"],["Supported topic"])
        elif topic in {"summary","performance","customers","season","expansion"}:
            report=read_admin_reports(period,db,admin)
            s=report["summary"]
            note(f"Report period: {report['start_date']} to {report['end_date']}.",*report["limitations"])
            if topic=="summary":
                say("Here is the recorded business overview for the selected period.","തിരഞ്ഞെടുത്ത കാലയളവിലെ രേഖപ്പെടുത്തിയ ബിസിനസ് വിവരങ്ങൾ.")
                cards(card("Equipment",s["total_equipment"]),card("Bookings",s["total_bookings"]),
                      card("Recorded income",s["recorded_income"],"INR"),card("Maintenance cost",s["maintenance_cost"],"INR"),
                      card("Booking utilization",s["booking_utilization_percent"],"%"),
                      card("Outstanding (all time)",report["current_ledger"]["outstanding"],"INR"))
                response["chart"]=[{"label":x["month"],"value":x["bookings"]} for x in report["monthly_trends"]]
                response["chart_label"]="Bookings by creation month"
                add_table(report["booking_statuses"],["status","bookings"])
            elif topic=="customers":
                a=report["customer_activity"]
                say("Customer activity is based on confirmed bookings. Review accounts with unpaid balances; these are not credit scores.","സ്ഥിരീകരിച്ച ബുക്കിംഗുകളുടെ ഉപഭോക്തൃ വിവരങ്ങൾ. ഇത് ക്രെഡിറ്റ് സ്കോർ അല്ല.")
                cards(*(card(k.replace("_"," ").title(),v) for k,v in a.items()))
                items=rows(f"""WITH paid AS (SELECT booking_id,SUM(amount) total FROM payments WHERE payment_status='paid' GROUP BY booking_id)
                    SELECT b.customer_id,COUNT(*) bookings,SUM(GREATEST(b.total_amount-COALESCE(p.total,0),0)) outstanding
                    FROM bookings b LEFT JOIN paid p ON p.booking_id=b.id WHERE {ELIGIBLE}
                    GROUP BY b.customer_id HAVING SUM(GREATEST(b.total_amount-COALESCE(p.total,0),0))>0 ORDER BY outstanding DESC LIMIT 100""")
                add_table(items,["customer_id","bookings","outstanding"],["Customer ID","Payable bookings","Outstanding INR"])
                note("Outstanding accounts cover all dates, not just the report period. No automatic customer ratings.")
            elif topic=="season":
                say("Monthly booking and collection trends are historical observations, not seasonality predictions.","പ്രതിമാസ ബുക്കിംഗും വരുമാനവും രേഖപ്പെടുത്തിയ ചരിത്രമാണ്; പ്രവചനം അല്ല.")
                add_table(report["monthly_trends"],["month","bookings","recorded_income"],["Month","Bookings","Recorded income INR"])
                response["chart"]=[{"label":x["month"],"value":x["bookings"]} for x in report["monthly_trends"]]
                response["chart_label"]="Bookings by month"
                note("No seasonal demand claim without sufficient multi-year records.")
            else:
                p=report["equipment_performance"]
                say("Ranked by confirmed bookings created during the selected period.","തിരഞ്ഞെടുത്ത കാലയളവിലെ സ്ഥിരീകരിച്ച ബുക്കിംഗുകൾ അടിസ്ഥാനമാക്കിയ പട്ടിക.")
                if topic=="expansion":
                    note("Review high-booking categories for unmet demand, utilization and margins before adding assets. Booking counts alone are not evidence to buy equipment.")
                    items=rows(f"""SELECT e.category,COUNT(DISTINCT e.id) fleet_count,
                        COUNT(b.id) FILTER (WHERE {ELIGIBLE} AND (b.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN :start AND :end) bookings
                        FROM equipment e LEFT JOIN bookings b ON b.equipment_id=e.id
                        GROUP BY e.category ORDER BY bookings DESC,e.category""",start=report["start_date"],end=report["end_date"])
                    add_table(items,["category","fleet_count","bookings"])
                else:
                    add_table(p,["equipment_id","equipment_name","bookings","booking_value","recorded_paid"],
                              ["ID","Equipment","Bookings","Booking value INR","Paid INR"])
                response["chart"]=[{"label":x["equipment_name"]+" #"+str(x["equipment_id"]),"value":x["bookings"]} for x in p[:8]]
                response["chart_label"]="Top equipment by bookings"
        elif topic=="bookings":
            status_filter="pending" if "pending" in q.message.casefold() else None
            counts=rows("SELECT booking_status status,COUNT(*) count FROM bookings GROUP BY 1 ORDER BY 1")
            cards(*(card(r["status"].replace("_"," ").title(),r["count"]) for r in counts))
            items=rows("""SELECT b.id,e.name equipment,b.booking_status status,b.start_date,b.end_date,b.total_amount
                FROM bookings b JOIN equipment e ON e.id=b.equipment_id
                WHERE (CAST(:status AS text) IS NULL OR b.booking_status=:status) ORDER BY b.created_at DESC LIMIT 100""",status=status_filter)
            say("Current booking states and recent matching records.","നിലവിലെ ബുക്കിംഗ് സ്റ്റാറ്റസും പൊരുത്തപ്പെടുന്ന രേഖകളും.")
            add_table(items,["id","equipment","status","start_date","end_date","total_amount"],["Booking ID","Equipment","Status","Start","End","Amount INR"])
            note("All-time current booking states. Pending is not approved or payable.")
        elif topic=="payments":
            a=read_admin_reports(period,db,admin)["current_ledger"]
            cards(card("Payable booking value",a["booking_total"],"INR"),card("Paid",a["paid_total"],"INR"),
                  card("Outstanding",a["outstanding"],"INR"),card("Overpaid",a["overpaid"],"INR"))
            items=rows(f"""WITH paid AS (SELECT booking_id,SUM(amount) total FROM payments WHERE payment_status='paid' GROUP BY booking_id)
                SELECT b.id booking_id,e.name equipment,b.total_amount,COALESCE(p.total,0) paid,
                GREATEST(b.total_amount-COALESCE(p.total,0),0) outstanding FROM bookings b
                JOIN equipment e ON e.id=b.equipment_id LEFT JOIN paid p ON p.booking_id=b.id
                WHERE {ELIGIBLE} AND b.total_amount>COALESCE(p.total,0) ORDER BY outstanding DESC LIMIT 100""")
            say("Current payable balances from the manual payment ledger.","മാനുവൽ പേയ്മെന്റ് രേഖകളിലെ നിലവിലെ കുടിശ്ശിക.")
            add_table(items,["booking_id","equipment","total_amount","paid","outstanding"],["Booking ID","Equipment","Total INR","Paid INR","Outstanding INR"])
            note("Balances are not bank-verified, and outstanding balances are not necessarily overdue or revenue leakage.")
        elif topic=="fleet":
            counts=rows("SELECT availability_status status,COUNT(*) count FROM equipment GROUP BY 1 ORDER BY 1")
            cards(*(card(r["status"].title(),r["count"]) for r in counts))
            items=rows("SELECT id,name,category,availability_status status,daily_rate FROM equipment ORDER BY id LIMIT 100")
            say("Fleet records and current availability flags.","ഫ്ലീറ്റിന്റെ നിലവിലെ ലഭ്യതാ രേഖകൾ.")
            add_table(items,["id","name","category","status","daily_rate"],["ID","Equipment","Category","Status","Daily rate INR"])
            note("Availability flag does not establish that an asset is free for your dates.")
        elif topic in {"maintenance","replacement","prediction"}:
            items=equipment_assessments(db)
            if topic=="prediction":
                eid=equipment_id()
                if not eid:
                    say("Enter an equipment ID (for example, EQ-ID) to check the existing model.","നിലവിലെ മോഡൽ പരിശോധിക്കാൻ ഉപകരണ ID നൽകുക.")
                    response["source"]="Input required"
                else:
                    result=predict_equipment(db,eid)
                    response["source"]="Experimental ML / synthetic training"
                    say("30-day experimental model result. No score is shown if verified data is missing or stale.","30 ദിവസത്തെ പരീക്ഷണ മോഡൽ. വിവരങ്ങൾ അപര്യാപ്തമാണെങ്കിൽ സ്കോർ കാണിക്കില്ല.")
                    cards(card("Equipment",result.get("equipment_name",eid)),card("Status",result["prediction_status"]))
                    if result.get("risk_percent") is not None:
                        cards(card("Experimental model score",result["risk_percent"],"%"))
                    if result.get("missing_fields"):
                        add_table([{"field":x.replace("_"," ")} for x in result["missing_fields"]],["field"],["Required information"])
                    note("Trained on synthetic history; not validated on real failures. Never a safety clearance. Verify on the maintenance page.")
            else:
                order={"immediate_attention":0,"service_overdue":1,"service_due_soon":2,"history_review":3,"insufficient_data":4}
                items.sort(key=lambda x:(order.get(x["assessment_status"],5),x["equipment_id"]))
                cards(card("Needs attention",sum(x["requires_attention"] for x in items)),
                      card("History review",sum(x["assessment_status"]=="history_review" for x in items)),
                      card("Insufficient data",sum(x["assessment_status"]=="insufficient_data" for x in items)))
                eid=equipment_id()
                items=[x for x in items if (not eid or x["equipment_id"]==eid)]
                for x in items:
                    x["actions"]="; ".join(x["recommendations"])
                    x["indicators"]="; ".join(x["risk_factors"])
                say("Review service dates and recorded incidents. Recommendations come from recorded indicators, not a failure prediction.","സർവീസ് തീയതികളും രേഖപ്പെടുത്തിയ തകരാറുകളും പരിശോധിക്കുക. ഇത് പരാജയ പ്രവചനം അല്ല.")
                add_table(items,["equipment_id","equipment_name","assessment_status","next_service_date","active_breakdowns","indicators","actions"],
                          ["ID","Equipment","Review status","Next service","Active incidents","Indicators","Recommended checks"])
                if topic=="replacement": note("Investigate recurring faults, costs and inspection findings. No root cause or replacement recommendation can be established without verified technician evidence and lifetime costs.")
        elif topic=="forecast":
            result=forecast_business(market_index=q.market_index,available_ratio=q.available_ratio,
                average_rental_days=q.average_rental_days,collection_ratio=q.collection_ratio,
                operating_cost_ratio=q.operating_cost_ratio,db=db,current_user=admin)
            response["source"]="Experimental XGBoost / synthetic training"
            say("Next-month scenario using the existing XGBoost models and your stated assumptions.","നൽകിയ അനുമാനങ്ങൾ ഉപയോഗിച്ചുള്ള അടുത്ത മാസത്തെ പരീക്ഷണ XGBoost പ്രവചനം.")
            t=result["totals"]
            cards(card("Scenario month",result["forecast_month"]),card("Estimated bookings",t["predicted_bookings"]),
                  card("Simulated revenue",t["predicted_revenue"],"INR"),card("Simulated operating profit",t["predicted_profit"],"INR"))
            add_table(result["categories"],["category","predicted_bookings","predicted_revenue","predicted_profit"],["Category","Bookings","Revenue INR","Profit INR"])
            response["chart"]=[{"label":x["category"],"value":x["predicted_bookings"]} for x in result["categories"]]
            response["chart_label"]="Scenario demand by category"
            note(*result["limitations"],"Assumptions: "+", ".join(f"{k}={v}" for k,v in result["assumptions"].items()))
            if result["excluded_categories"]: note("Some categories excluded by the model; see Reports.")
        elif topic=="support":
            items=rows("SELECT request_number,subject,category,status,created_at FROM support_requests WHERE LOWER(status) IN ('open','in progress') ORDER BY created_at LIMIT 100")
            say("Open and in-progress support requests for review.","തീർപ്പാക്കാത്ത ഉപഭോക്തൃ സപ്പോർട്ട് അഭ്യർത്ഥനകൾ.")
            add_table(items,["request_number","subject","category","status","created_at"])
        elif topic=="mobilization":
            items=rows("""SELECT m.booking_id,e.name equipment,m.status,m.scheduled_dispatch_at,m.scheduled_collection_at FROM mobilizations m JOIN bookings b ON b.id=m.booking_id JOIN equipment e ON e.id=b.equipment_id WHERE m.status NOT IN ('returned','cancelled') ORDER BY m.scheduled_dispatch_at NULLS LAST LIMIT 100""")
            say("Active dispatch and return records.","നിലവിലെ ഡിസ്‌പാച്ച്, റിട്ടേൺ രേഖകൾ.")
            add_table(items,["booking_id","equipment","status","scheduled_dispatch_at","scheduled_collection_at"])
            note("Check individual delivery and inspection records before acting.")
        elif topic=="priority":
            s=one("""SELECT (SELECT COUNT(*) FROM bookings WHERE booking_status='pending') pending,
                    (SELECT COUNT(*) FROM bookings WHERE booking_status='active' AND end_date<:today) overdue_returns,
                    (SELECT COUNT(*) FROM support_requests WHERE LOWER(status) IN ('open','in progress')) support,
                    (SELECT COUNT(*) FROM mobilizations WHERE status='pending_dispatch' AND scheduled_dispatch_at<=CURRENT_TIMESTAMP) dispatch_due""",today=today)
            audits=equipment_assessments(db)
            priorities=[{"task":"Review active breakdowns / overdue service / upcoming service","count":sum(x["requires_attention"] for x in audits)},
                        {"task":"Verify overdue active returns","count":s["overdue_returns"]},{"task":"Review due dispatches","count":s["dispatch_due"]},
                        {"task":"Review pending bookings","count":s["pending"]},{"task":"Respond to open support","count":s["support"]}]
            say("Administrative review queue ordered by type, not by a learned risk score.","പരിശോധിക്കേണ്ട ഇന്നത്തെ അഡ്മിൻ ജോലികൾ.")
            add_table(priorities,["task","count"],["Review","Count"])
            response["links"]=[{"label":"Open "+p.title(),"href":"/admin/"+p} for p in ("maintenance","mobilization","bookings","support")]
        elif topic=="anomalies":
            items=rows(f"""WITH paid AS (SELECT booking_id,SUM(amount) total FROM payments WHERE payment_status='paid' GROUP BY booking_id)
                SELECT 'Overpaid booking' issue,b.id reference FROM bookings b JOIN paid p ON p.booking_id=b.id WHERE p.total>b.total_amount
                UNION ALL SELECT 'Paid on non-payable booking',b.id FROM bookings b JOIN paid p ON p.booking_id=b.id WHERE NOT ({ELIGIBLE})
                UNION ALL SELECT 'Overlapping confirmed bookings',a.id FROM bookings a JOIN bookings b ON a.equipment_id=b.equipment_id AND a.id<b.id
                AND a.start_date<=b.end_date AND b.start_date<=a.end_date WHERE a.booking_status IN ('approved','active') AND b.booking_status IN ('approved','active') LIMIT 100""")
            say("Deterministic checks for possible ledger and booking inconsistencies.","ലെഡ്ജറും ബുക്കിംഗും പരിശോധിക്കേണ്ട വൈരുദ്ധ്യങ്ങൾ.")
            add_table(items,["issue","reference"],["Review indicator","Booking ID"])
            note("Flags are not proof of fraud or revenue leakage; no anomaly-learning model is trained.")
        elif topic=="margin":
            items=rows("""WITH p AS (SELECT b.equipment_id,SUM(p.amount) income FROM payments p JOIN bookings b ON b.id=p.booking_id WHERE p.payment_status='paid' GROUP BY 1),
                m AS (SELECT equipment_id,SUM(cost) cost FROM maintenance WHERE LOWER(maintenance_status)='completed' AND maintenance_date<=CURRENT_DATE GROUP BY 1)
                SELECT e.id,e.name,COALESCE(p.income,0) income,COALESCE(m.cost,0) maintenance,
                COALESCE(p.income,0)-COALESCE(m.cost,0) difference FROM equipment e LEFT JOIN p ON p.equipment_id=e.id LEFT JOIN m ON m.equipment_id=e.id
                WHERE p.income IS NOT NULL OR m.cost IS NOT NULL ORDER BY difference DESC LIMIT 100""")
            say("All-time recorded collections less completed maintenance, per asset.","ഉപകരണങ്ങൾക്കുള്ള രേഖപ്പെടുത്തിയ വരുമാനം മൈനസ് മെയിന്റനൻസ് ചെലവ്.")
            add_table(items,["id","name","income","maintenance","difference"],["ID","Equipment","Paid INR","Maintenance INR","Difference INR"])
            note("Not profitability: fuel, salaries, ownership, transport, tax and other costs are missing.")
        elif topic=="pricing":
            eid=equipment_id()
            if not eid:
                say("Choose an equipment ID and rate change to compare hypothetical daily rates.","ഉപകരണ IDയും വില മാറ്റവും നൽകുക.")
                response["source"]="Input required"
            else:
                e=rows("SELECT id,name,daily_rate FROM equipment WHERE id=:id",id=eid)
                if not e: raise HTTPException(404,"Equipment not found")
                base=money(e[0]["daily_rate"]); new=round(base*(1+q.rate_change/100),2)
                response["source"]="Arithmetic what-if scenario"
                say("Compare the recorded physical equipment rate with your hypothetical rate.","നിലവിലെ നിരക്കും സാങ്കല്പിക നിരക്കും താരതമ്യം ചെയ്യുക.")
                cards(card("Equipment",e[0]["name"]),card("Current daily rate",base,"INR"),card("Scenario daily rate",new,"INR"),card("Scenario change",q.rate_change,"%"))
                note("No rate is changed. Listing prices may differ. Demand response and profit cannot be inferred from this arithmetic.")
        elif topic=="allocation":
            start=q.start_date; end=q.end_date
            if not start or not end or start<today or end<start or (end-start).days>365:
                say("Select a valid future rental date range (up to one year).","സാധുവായ ഭാവി വാടക തീയതി പരിധി നൽകുക.")
                response["source"]="Input required"
            else:
                items=rows("""SELECT e.id,e.name,e.category,e.daily_rate FROM equipment e
                    WHERE e.availability_status='available' AND (:needle='' OR e.name ILIKE :pattern OR e.category ILIKE :pattern)
                    AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.equipment_id=e.id AND b.booking_status IN ('pending','approved','active','cancellation_requested') AND (b.booking_status='active' OR (b.start_date<=:end AND b.end_date>=:start)))
                    AND NOT EXISTS (SELECT 1 FROM maintenance m WHERE m.equipment_id=e.id AND LOWER(REPLACE(m.maintenance_status,' ','_')) IN ('scheduled','in_progress') AND (LOWER(REPLACE(m.maintenance_status,' ','_'))='in_progress' OR m.maintenance_date<=:end))
                    AND NOT EXISTS (SELECT 1 FROM equipment_breakdown_reports r WHERE r.equipment_id=e.id AND r.status IN ('reported','assigned','in_progress'))
                    ORDER BY daily_rate,e.id LIMIT 100""",start=start,end=end,needle=q.search,pattern="%"+q.search+"%")
                say("Conservative availability shortlist from recorded bookings, maintenance and active breakdowns.","ബുക്കിംഗ്, മെയിന്റനൻസ്, തകരാർ രേഖകളിൽ നിന്നുള്ള പ്രാഥമിക ലഭ്യതാ പട്ടിക.")
                add_table(items,["id","name","category","daily_rate"],["ID","Equipment","Category","Daily rate INR"])
                note(f"Requested dates: {start} to {end}. Confirm inspection, listing, transport, and live availability before approving. No reservation created.")
        elif topic=="search":
            ref=re.search(r"\bbk-(\d+)\b",q.message,re.I)
            if ref:
                items=rows("SELECT b.id,e.name equipment,b.booking_status status,b.start_date,b.end_date FROM bookings b JOIN equipment e ON e.id=b.equipment_id WHERE b.id=:id",id=int(ref.group(1)))
                add_table(items,["id","equipment","status","start_date","end_date"])
                response["links"]=[{"label":"Open Bookings","href":"/admin/bookings"}]
            else:
                eid=equipment_id()
                needle=q.search.strip() or re.sub(r"^(search|find)\s*","",q.message,flags=re.I).strip()
                items=rows("SELECT id,name,category,availability_status FROM equipment WHERE (CAST(:id AS integer) IS NOT NULL AND id=:id) OR (CAST(:id AS integer) IS NULL AND (name ILIKE :pattern OR category ILIKE :pattern)) ORDER BY id LIMIT 100",id=eid,pattern="%"+needle+"%")
                add_table(items,["id","name","category","availability_status"])
            say("Matching recorded equipment or booking records.","പൊരുത്തപ്പെടുന്ന ഉപകരണ / ബുക്കിംഗ് രേഖകൾ.")

        elif topic=="usage":

            import math

            recorded = rows("""
                SELECT
                    b.equipment_id,
                    e.name,
                    u.start_time,
                    u.end_time,
                    u.idle_hours,
                    u.breakdown_hours,
                    u.fuel_liters

                FROM equipment_usage_logs u

                JOIN bookings b
                    ON b.id=u.booking_id

                JOIN equipment e
                    ON e.id=b.equipment_id

                WHERE u.work_date<=CURRENT_DATE
            """)

            grouped = {}

            invalid_records = 0

            for row in recorded:

                try:

                    start_time = datetime.strptime(
                        row["start_time"],
                        "%H:%M"
                    )

                    end_time = datetime.strptime(
                        row["end_time"],
                        "%H:%M"
                    )

                    if end_time <= start_time:
                        raise ValueError("Invalid shift")

                    shift_hours = (
                        end_time-start_time
                    ).total_seconds()/3600

                    idle_hours = float(row["idle_hours"])

                    breakdown_hours = float(
                        row["breakdown_hours"]
                    )

                    fuel_liters = float(
                        row["fuel_liters"]
                    )

                    working_hours = (
                        shift_hours
                        - idle_hours
                        - breakdown_hours
                    )

                    values = (
                        working_hours,
                        idle_hours,
                        breakdown_hours,
                        fuel_liters
                    )

                    if not all(
                        math.isfinite(v) and v>=0
                        for v in values
                    ):
                        raise ValueError("Invalid usage values")

                    equipment_id = row["equipment_id"]

                    item = grouped.setdefault(
                        equipment_id,
                        {
                            "equipment_id": equipment_id,
                            "name": row["name"],
                            "working_hours": 0.0,
                            "idle_hours": 0.0,
                            "breakdown_hours": 0.0,
                            "fuel_liters": 0.0,
                            "logs": 0
                        }
                    )

                    item["working_hours"] += working_hours

                    item["idle_hours"] += idle_hours

                    item["breakdown_hours"] += breakdown_hours

                    item["fuel_liters"] += fuel_liters

                    item["logs"] += 1

                except (ValueError, TypeError, OverflowError):

                    invalid_records += 1

            items = sorted(
                grouped.values(),
                key=lambda item: item["working_hours"],
                reverse=True
            )

            for item in items:

                for field in (
                    "working_hours",
                    "idle_hours",
                    "breakdown_hours",
                    "fuel_liters"
                ):

                    item[field] = round(item[field], 2)

            say(
                "Calculated working hours, downtime and fuel totals.",
                "Calculated working hours, downtime and fuel totals."
            )

            cards(
                card("Valid usage logs", len(recorded)-invalid_records),
                card("Invalid usage logs excluded", invalid_records)
            )

            add_table(
                items,
                [
                    "equipment_id",
                    "name",
                    "working_hours",
                    "idle_hours",
                    "breakdown_hours",
                    "fuel_liters",
                    "logs"
                ]
            )

            note(
                "Working hours = shift duration minus idle and breakdown hours.",
                "Invalid daily shifts are excluded and counted.",
                "Manual all-time usage records; not telemetry."
            )

        elif topic=="notifications":
            items=rows("SELECT title,event_type,created_at FROM admin_notifications WHERE admin_id=:id AND NOT is_read ORDER BY created_at DESC LIMIT 100",id=admin.id)
            say("Unread alerts saved for your admin account.","ഈ അഡ്മിൻ അക്കൗണ്ടിലെ വായിക്കാത്ത അറിയിപ്പുകൾ.")
            add_table(items,["title","event_type","created_at"])
        if response["tables"]:
            note("Tables display up to 40 rows per query; some queries retrieve at most 100 records. Use the linked module for the complete list.")
        if response["source"]=="Recorded database data":
            note("Records may include project test entries. This is a read-only, rule-based database interpretation.")
        if q.language=="ml":
            note("Malayalam routing and short explanations are supported; database fields and detailed model notes remain in English.")
        return response
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(503,"MECHVO records could not be loaded.") from exc
