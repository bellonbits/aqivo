"""Tests for /api/v1/commercial/{marketing,churn,sales-team} endpoints."""
import io
from datetime import datetime, timedelta, timezone


def test_commercial_marketing_churn_and_sales_team(owner):
    now = datetime.now(timezone.utc)
    prev_dt = (now.replace(day=1) - timedelta(days=5)).replace(day=10).strftime("%Y-%m-%d")
    curr_dt = now.replace(day=10).strftime("%Y-%m-%d") if now.day >= 10 else now.strftime("%Y-%m-%d")

    csv_body = (
        "date,type,amount,currency,category,reference,campaign,utm_source,ad_spend,impressions,clicks,conversions,attributed_revenue,customer_id,customer_name,sales_rep,quota,sales_channel\n"
        f"{curr_dt},MARKETING,500,KES,Paid Social,M-1,Meta Q1,meta,500,10000,400,20,2500,,,,,\n"
        f"{prev_dt},SALE,1000,KES,Retail,S-1,Meta Q1,meta,,,,,,CUST-A,Alpha Ltd,Jane Doe,5000,Online\n"
        f"{prev_dt},SALE,800,KES,Retail,S-2,,,,,,,,CUST-B,Beta Co,John Smith,,Direct\n"
        f"{curr_dt},SALE,1200,KES,Retail,S-3,,,,,,,,CUST-A,Alpha Ltd,Jane Doe,5000,Online\n"
    ).encode("utf-8")

    up = owner.post(
        "/api/v1/ingestion/upload",
        files={"file": ("commercial.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "SALE", "mapping_json": "{}"},
    )
    assert up.status_code == 201, up.text
    assert up.json()["valid_rows"] == 4

    m_res = owner.get("/api/v1/commercial/marketing", params={"days": 365})
    assert m_res.status_code == 200
    m_data = m_res.json()
    assert m_data["has_campaign_data"] is True
    assert m_data["summary"]["total_spend"] == 500.0
    assert m_data["summary"]["roas"] is not None
    assert any(c["campaign"] == "Meta Q1" for c in m_data["campaigns"])

    c_res = owner.get("/api/v1/commercial/churn", params={"days": 365})
    assert c_res.status_code == 200
    c_data = c_res.json()
    assert c_data["has_customer_data"] is True
    assert c_data["summary"]["total_customers"] == 2
    assert c_data["summary"]["churned_latest_period"] == 1
    assert c_data["summary"]["logo_churn_pct"] == 50.0
    assert any(cust["customer_id"] == "CUST-B" for cust in c_data["at_risk_customers"])

    s_res = owner.get("/api/v1/commercial/sales-team", params={"days": 365})
    assert s_res.status_code == 200
    s_data = s_res.json()
    assert s_data["has_rep_attribution"] is True
    assert s_data["reps_count"] == 2
    assert s_data["reps"][0]["rep"] == "Jane Doe"
    assert s_data["reps"][0]["revenue"] == 2200.0
    assert s_data["reps"][0]["attainment_pct"] == 44.0
