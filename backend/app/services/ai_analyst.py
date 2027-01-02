"""Phase 6 AI Financial Analyst: grounded in live database statements, commercial metrics, and forecasts."""
from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.services.commercial_intel import compute_expense_intelligence, compute_sales_intelligence
from app.services.financial_engine import compute_financial_statements
from app.services.forecasting_engine import compute_forecast, compute_risk_alerts


def answer_financial_question(
    db: Session,
    business_id: uuid.UUID,
    question: str,
) -> dict[str, Any]:
    stmts = compute_financial_statements(db, business_id)
    sales = compute_sales_intelligence(db, business_id, days=90)
    if sales["total_sales"] == 0:
        all_sales = compute_sales_intelligence(db, business_id, days=0)
        if all_sales["total_sales"] > 0:
            sales = all_sales
    expenses = compute_expense_intelligence(db, business_id, days=90)
    if expenses["total_expenses"] == 0:
        all_exp = compute_expense_intelligence(db, business_id, days=0)
        if all_exp["total_expenses"] > 0:
            expenses = all_exp
    forecast = compute_forecast(db, business_id, horizon_months=6, scenario="base")
    risks = compute_risk_alerts(db, business_id, stmts=stmts, exp=expenses)

    pnl = stmts["profit_and_loss"]
    cf = stmts["cash_flow"]
    ratios = stmts["ratios"]
    q_lower = question.lower()

    highlights: list[str] = []
    recommendations: list[str] = []

    if any(k in q_lower for k in ("cash", "liquid", "runway", "balance")):
        answer = (
            f"Your ending cash balance stands at {cf['ending_cash_balance']:,.2f}, "
            f"with net operating cash flow of {cf['net_operating_cash_flow']:,.2f} "
            f"(inflow {cf['operating_inflow']:,.2f} vs outflow {cf['operating_outflow']:,.2f}). "
            f"Open receivables total {ratios['open_receivables']:,.2f} against {ratios['open_payables']:,.2f} in payables."
        )
        highlights.append(f"Current Ratio: {ratios['current_ratio']}")
        if ratios["open_receivables"] > 0:
            recommendations.append("Accelerate collection on open receivables to strengthen short-term liquidity.")
    elif any(k in q_lower for k in ("expense", "cost", "spend", "anomal", "burn")):
        top_cat = expenses["by_category"][0] if expenses["by_category"] else None
        top_txt = f"{top_cat['category']} ({top_cat['amount']:,.2f})" if top_cat else "N/A"
        answer = (
            f"Total 90-day expenses are {expenses['total_expenses']:,.2f} across {expenses['expense_count']} records. "
            f"The highest spending category is {top_txt}. "
            f"Detected {len(expenses['anomalies'])} statistical expense anomaly(ies) and {len(expenses['recurring_expenses'])} recurring cost categories."
        )
        if expenses["anomalies"]:
            recommendations.append(f"Review flagged expense spike in {expenses['anomalies'][0]['category']} ({expenses['anomalies'][0]['amount']:,.2f}).")
        else:
            recommendations.append("Expense distribution is within normal historical variance; keep monitoring recurring categories.")
    elif any(k in q_lower for k in ("forecast", "predict", "future", "next", "project")):
        answer = (
            f"Based on your historical trajectory (base scenario), 6-month projected revenue is "
            f"{forecast['projected_total_revenue']:,.2f} against projected expenses of "
            f"{forecast['projected_total_expense']:,.2f}, yielding a projected net cash flow of "
            f"{forecast['projected_net_cash_flow']:,.2f}."
        )
        recommendations.append("Compare base, optimistic (+15%), and pessimistic (-15%) scenarios before committing fixed CapEx.")
    elif any(k in q_lower for k in ("sale", "revenue", "reveu", "revnue", "growth", "product", "channel", "income", "turnover")):
        top_rev = sales["by_category"][0] if sales["by_category"] else None
        top_txt = f"{top_rev['category']} ({top_rev['amount']:,.2f})" if top_rev else "N/A"
        win_label = f"{sales['window_days']}-day" if sales.get("window_days") else "All-time"
        answer = (
            f"{win_label} sales total {sales['total_sales']:,.2f} ({sales['growth_pct']:+.1f}% vs prior period) "
            f"across {sales['transaction_count']} transactions (average ticket {sales['average_ticket']:,.2f}). "
            f"Top revenue driver: {top_txt}."
        )
        recommendations.append("Double down on your highest-converting category while diversifying concentrated revenue streams.")
    else:
        eff_rev = pnl["total_revenue"] if pnl["total_revenue"] > 0 else sales["total_sales"]
        eff_exp = pnl["operating_expenses"] if pnl["operating_expenses"] > 0 else expenses["total_expenses"]
        eff_net = round(eff_rev - eff_exp, 2)
        eff_margin = round((eff_net / eff_rev) * 100, 1) if eff_rev > 0 else 0.0
        answer = (
            f"Executive Summary: Total revenue is {eff_rev:,.2f}, operating expenses are "
            f"{eff_exp:,.2f}, and net profit is {eff_net:,.2f} "
            f"(net margin {eff_margin}%, gross margin {ratios['gross_margin_pct']}%). "
            f"6-month projected net cash flow is {forecast['projected_net_cash_flow']:,.2f}."
        )
        if risks:
            recommendations.append(f"Address {risks[0]['title']}: {risks[0]['detail']}")
        else:
            recommendations.append("Financial health indicators are stable with no critical anomalies flagged.")

    return {
        "question": question,
        "answer": answer,
        "key_metrics": {
            "total_revenue": pnl["total_revenue"],
            "operating_expenses": pnl["operating_expenses"],
            "net_profit": pnl["net_profit"],
            "net_margin_pct": ratios["net_margin_pct"],
            "ending_cash_balance": cf["ending_cash_balance"],
            "projected_6m_net_cash_flow": forecast["projected_net_cash_flow"],
        },
        "risks": risks,
        "highlights": highlights,
        "recommendations": recommendations,
    }
