import csv
import io
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
from sqlmodel import Session, select

from ..core.database import get_session
from ..core.models import BudgetGoal
from ..finance import core

router = APIRouter(prefix="/api/finance", tags=["finance"])

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "data" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


class ManualTransaction(BaseModel):
    date: str
    description: str
    debit: float = 0.0
    credit: float = 0.0
    category: str = ""
    account: str = "Main"


class CategoryUpdate(BaseModel):
    category: str = ""
    note: Optional[str] = None


class ConfirmUpdate(BaseModel):
    category: str
    note: str = ""


class BudgetGoalIn(BaseModel):
    category: str
    monthly_limit: float


@router.post("/upload")
async def finance_upload(file: UploadFile = File(...), account: str = Form("Main")):
    dest = UPLOAD_DIR / file.filename
    with open(dest, "wb") as f:
        content = await file.read()
        f.write(content)
    count, err = core.ingest_file(str(dest), account)
    if err:
        raise HTTPException(status_code=400, detail=err)
    return {"count": count, "message": f"{count} transactions imported", "filename": file.filename}


@router.get("/accounts")
def finance_accounts():
    return {"accounts": core.get_accounts()}


@router.get("/dashboard")
def finance_dashboard(period: str = "month", account: str = "All"):
    df = core.get_ledger_df()
    if account != "All" and not df.empty:
        df = df[df["Account"] == account]
    if df.empty:
        return {"empty": True, "stats": {}, "chart_data": {}}

    stats = core.summary_stats(df)
    chart_data = {}

    gp = core.group_by_period(df, period)
    if not gp.empty:
        chart_data["period"] = [
            {
                "label": (
                    f"{pd.Timestamp(row.Period):%b %y}" if period == "month"
                    else f"{pd.Timestamp(row.Period):%d %b}" if period == "week"
                    else f"Q{pd.Timestamp(row.Period).quarter} {pd.Timestamp(row.Period):%y}"
                ),
                "debit": round(float(row.Debit), 2),
                "credit": round(float(row.Credit), 2),
                "net": round(float(row.Net), 2),
            }
            for row in gp.itertuples()
        ]

    cat = core.category_breakdown(df)
    if not cat.empty:
        chart_data["category"] = [
            {"category": row.Category, "amount": round(float(row.Amount), 2)}
            for row in cat.itertuples()
        ]

    wd = core.weekday_avg_spending(df)
    if not wd.empty:
        chart_data["weekday"] = [
            {"day": row.Weekday[:3], "avg": round(float(row.AvgSpend), 2)}
            for row in wd.itertuples()
        ]

    bal_df = df[df["Balance"] > 0].sort_values("Date")
    if not bal_df.empty:
        sample = bal_df.tail(60)
        chart_data["balance"] = [
            {"date": str(row.Date)[:10], "balance": round(float(row.Balance), 2)}
            for row in sample.itertuples()
        ]

    return {"empty": False, "stats": stats, "chart_data": chart_data}


@router.get("/report")
def finance_report(account: str = "All"):
    df = core.get_ledger_df()
    if account != "All" and not df.empty:
        df = df[df["Account"] == account]
    if df.empty:
        return {"empty": True}
    report = core.generate_report(df)
    return {"empty": False, **report}


@router.get("/transactions")
def finance_transactions(
    category: str = "",
    search: str = "",
    sort_by: str = "date_desc",
    page: int = 1,
    limit: int = 50,
    account: str = "All"
):
    return core.get_transactions(category, search, sort_by, page, limit, account)


@router.post("/transactions/manual")
def finance_add_manual(txn: ManualTransaction):
    row = core.add_manual_transaction(
        txn.date, txn.description, txn.debit, txn.credit, txn.category, txn.account
    )
    return {"message": "Transaction added", "transaction": row}


@router.patch("/transactions/{txn_id}")
def finance_update_category(txn_id: str, body: CategoryUpdate):
    ok = core.update_transaction_category(txn_id, body.category, body.note)
    if not ok:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return {"message": "Transaction updated"}


@router.get("/ambiguous")
def finance_ambiguous():
    return {"transactions": core.get_ambiguous_transactions()}


@router.post("/transactions/{txn_id}/confirm")
def finance_confirm_txn(txn_id: str, body: ConfirmUpdate):
    ok = core.confirm_transaction(txn_id, body.category, body.note)
    if not ok:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return {"message": "Transaction confirmed"}


@router.get("/insights")
def finance_insights():
    return core.generate_ai_insights()


@router.get("/charts/{name}")
def finance_chart(name: str, period: str = "month"):
    data_dir = Path(__file__).resolve().parent.parent / "data"
    if name == "period":
        fp = data_dir / f"chart_period_{period}.png"
    else:
        chart_map = {
            "category": "chart_category.png",
            "weekday": "chart_weekday.png",
            "paytype": "chart_paytype.png",
            "balance": "chart_balance.png",
        }
        filename = chart_map.get(name)
        if not filename:
            raise HTTPException(status_code=404, detail="Chart not found")
        fp = data_dir / filename
    if not fp.exists():
        raise HTTPException(status_code=404, detail="Chart not generated yet")
    return FileResponse(str(fp), media_type="image/png", headers={"Cache-Control": "no-cache"})


@router.delete("/clear")
def finance_clear():
    core._save_ledger([])
    return {"message": "All finance data cleared"}


# ── Budgets ────────────────────────────────────────────────────────────────────

@router.get("/budgets")
def finance_get_budgets(
    month: Optional[str] = None,
    account: str = "All",
    session: Session = Depends(get_session),
):
    target_month = (month or "").strip() or datetime.now().strftime("%Y-%m")
    goals = session.exec(select(BudgetGoal)).all()

    df = core.get_ledger_df()
    actual_map: dict[str, float] = {}
    if not df.empty:
        if account != "All":
            df = df[df["Account"] == account]
        df["YM"] = df["Date"].astype(str).str[:7]
        month_df = df[(df["YM"] == target_month) & (df["Debit"] > 0)]
        if not month_df.empty:
            grouped = month_df.groupby("Category")["Debit"].sum()
            actual_map = {str(k): round(float(v), 2) for k, v in grouped.items()}

    items = []
    for g in sorted(goals, key=lambda x: x.category):
        actual = actual_map.get(g.category, 0.0)
        limit = float(g.monthly_limit)
        pct = round((actual / limit) * 100, 1) if limit > 0 else 0.0
        items.append({
            "category": g.category,
            "monthly_limit": round(limit, 2),
            "actual": actual,
            "remaining": round(limit - actual, 2),
            "percent": pct,
        })

    return {"month": target_month, "budgets": items}


@router.post("/budgets")
def finance_set_budget(body: BudgetGoalIn, session: Session = Depends(get_session)):
    cat = body.category.strip()
    if not cat:
        raise HTTPException(status_code=400, detail="Category is required")
    if body.monthly_limit < 0:
        raise HTTPException(status_code=400, detail="Monthly limit must be >= 0")

    existing = session.exec(select(BudgetGoal).where(BudgetGoal.category == cat)).first()
    if existing:
        existing.monthly_limit = float(body.monthly_limit)
        session.add(existing)
    else:
        session.add(BudgetGoal(category=cat, monthly_limit=float(body.monthly_limit)))
    session.commit()
    return {"message": "Budget saved", "category": cat, "monthly_limit": float(body.monthly_limit)}


@router.delete("/budgets/{category}")
def finance_delete_budget(category: str, session: Session = Depends(get_session)):
    existing = session.exec(select(BudgetGoal).where(BudgetGoal.category == category)).first()
    if not existing:
        raise HTTPException(status_code=404, detail="Budget goal not found")
    session.delete(existing)
    session.commit()
    return {"message": "Budget deleted"}


# ── CSV Export ─────────────────────────────────────────────────────────────────

@router.get("/export/csv")
def finance_export_csv(
    category: str = "",
    search: str = "",
    account: str = "All",
):
    data = core.get_transactions(category=category, search=search, sort_by="date_desc", page=1, limit=50000, account=account)
    rows = data.get("transactions", [])

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Date", "Description", "Debit", "Credit", "Balance", "Category", "Account", "Note"])
    for r in rows:
        writer.writerow([
            str(r.get("Date", ""))[:10],
            r.get("Description", ""),
            r.get("Debit", 0),
            r.get("Credit", 0),
            r.get("Balance", 0),
            r.get("Category", ""),
            r.get("Account", ""),
            r.get("note", ""),
        ])
    buf.seek(0)
    filename = f"transactions-{datetime.now().strftime('%Y-%m-%d')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ── Recurring Expense Detection ────────────────────────────────────────────────

def _normalize_merchant(desc: str) -> str:
    raw = str(desc or "").strip()
    if raw.upper().startswith("UPI/"):
        parts = raw.split("/")
        if len(parts) > 1 and parts[1].strip():
            raw = parts[1].strip()
    cleaned = re.sub(r"\d{4,}", "", raw)
    cleaned = re.sub(r"[^A-Za-z0-9\s&.-]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:48] or str(desc)[:48]


@router.get("/recurring")
def finance_recurring(account: str = "All"):
    df = core.get_ledger_df()
    if df.empty:
        return {"recurring": [], "total_monthly": 0.0}
    if account != "All":
        df = df[df["Account"] == account]
    debits = df[df["Debit"] > 0].copy()
    if debits.empty:
        return {"recurring": [], "total_monthly": 0.0}

    groups = defaultdict(list)
    for row in debits.itertuples():
        merchant = _normalize_merchant(getattr(row, "Description", ""))
        key = merchant.lower()
        date_str = str(getattr(row, "Date", ""))[:10]
        amt = float(getattr(row, "Debit", 0) or 0)
        cat = str(getattr(row, "Category", "Other"))
        groups[key].append((merchant, date_str, amt, cat))

    recurring = []
    for entries in groups.values():
        months = sorted({e[1][:7] for e in entries if len(e[1]) >= 7})
        if len(months) < 2:
            continue
        amounts = [e[2] for e in entries]
        avg_amt = sum(amounts) / len(amounts)
        if avg_amt <= 0:
            continue
        # Require amounts to be reasonably consistent (within 35% of mean)
        consistent = all(abs(a - avg_amt) / avg_amt <= 0.35 for a in amounts)
        if not consistent:
            continue
        entries_sorted = sorted(entries, key=lambda e: e[1])
        recurring.append({
            "merchant": entries_sorted[-1][0],
            "category": entries_sorted[-1][3],
            "avg_amount": round(avg_amt, 2),
            "occurrences": len(entries),
            "months": len(months),
            "last_date": entries_sorted[-1][1],
        })

    recurring.sort(key=lambda x: x["avg_amount"], reverse=True)
    total_monthly = round(sum(r["avg_amount"] for r in recurring), 2)
    return {"recurring": recurring, "total_monthly": total_monthly}
