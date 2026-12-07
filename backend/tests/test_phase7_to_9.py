"""Integration tests for Aqivo Analytics Phases 7, 8, and 9."""
from __future__ import annotations

import io


def test_phase7_to_9_consolidation_governance_widgets_and_keys(make_owner):
    owner_a = make_owner("ent_a@example.com", "Alice Ent", "Enterprise Alpha")
    owner_b = make_owner("ent_b@example.com", "Bob Ent", "Enterprise Beta")

    # 1. Create two branches (one KES, one USD) + FX rate
    b_ke = owner_a.post(
        "/api/v1/org/branches",
        json={"name": "Kenya HQ", "code": "KE-HQ", "country": "KE", "currency": "KES", "is_headquarters": True},
    ).json()
    b_us = owner_a.post(
        "/api/v1/org/branches",
        json={"name": "US Subsidiary", "code": "US-SUB", "country": "US", "currency": "USD"},
    ).json()
    assert owner_a.post(
        "/api/v1/org/currencies",
        json={"base_currency": "USD", "quote_currency": "KES", "rate": "130.00"},
    ).status_code == 201

    # Ingest revenue into US branch (100 USD -> 13,000 KES)
    csv_us = (
        "date,type,amount,currency,category,reference\n"
        "2026-12-01,REVENUE,100,USD,Licensing,US-001\n"
    ).encode("utf-8")
    up = owner_a.post(
        "/api/v1/ingestion/upload",
        files={"file": ("us.csv", io.BytesIO(csv_us), "text/csv")},
        data={"default_record_type": "REVENUE", "mapping_json": "{}", "branch_id": b_us["id"]},
    )
    assert up.status_code == 201, up.text

    # Phase 7: Inter-company elimination & consolidation
    elim = owner_a.post(
        "/api/v1/enterprise/eliminations",
        json={
            "period_key": "2026-12",
            "from_branch_id": b_ke["id"],
            "to_branch_id": b_us["id"],
            "elimination_type": "REVENUE_EXPENSE",
            "amount": 1000,
            "currency": "KES",
            "description": "Internal management fee",
        },
    )
    assert elim.status_code == 201, elim.text

    cons = owner_a.get("/api/v1/enterprise/consolidation", params={"target_currency": "KES", "period_key": "2026-12"}).json()
    assert cons["consolidated_revenue"] == 12000.0
    assert cons["eliminated_revenue_expense"] == 1000.0

    # Phase 7: Scheduled report definition & dispatch
    defn = owner_a.post(
        "/api/v1/analytics-intel/reports/definitions",
        json={
            "name": "Board Monthly P&L",
            "report_type": "PNL",
            "export_format": "PDF",
            "schedule_cron": "0 8 1 * *",
            "recipients": ["cfo@example.com"],
        },
    )
    assert defn.status_code == 201, defn.text
    disp = owner_a.post(f"/api/v1/enterprise/reports/definitions/{defn.json()['id']}/dispatch")
    assert disp.status_code == 200, disp.text
    assert disp.json()["deliveries"][0]["recipient"] == "cfo@example.com"
    assert len(owner_a.get("/api/v1/enterprise/reports/deliveries").json()["items"]) == 1

    # Phase 8: Alert Rule -> Evaluate -> Incident -> Acknowledge + Webhook
    rule = owner_a.post(
        "/api/v1/enterprise/alerts/rules",
        json={"name": "Low Cash Guard", "metric": "CASH_BALANCE", "operator": "LT", "threshold": 50000},
    )
    assert rule.status_code == 201, rule.text
    ev = owner_a.post("/api/v1/enterprise/alerts/evaluate").json()
    assert ev["triggered_count"] >= 1
    inc_id = ev["incidents"][0]["id"]
    ack = owner_a.post(f"/api/v1/enterprise/alerts/incidents/{inc_id}/acknowledge")
    assert ack.status_code == 200
    assert ack.json()["status"] == "ACKNOWLEDGED"

    wh = owner_a.post(
        "/api/v1/enterprise/webhooks",
        json={"name": "SIEM Hook", "url": "https://siem.example.com/hook", "secret": "super-secret-key"},
    )
    assert wh.status_code == 201, wh.text
    assert "super-secret-key" not in str(wh.json())

    # Phase 9: Custom KPI Widgets, API Keys & Compliance Summary
    w = owner_a.post(
        "/api/v1/enterprise/widgets",
        json={"title": "Quarterly Revenue Target", "metric_key": "TOTAL_REVENUE", "target_value": 200},
    )
    assert w.status_code == 201, w.text
    widgets = owner_a.get("/api/v1/enterprise/widgets").json()["items"]
    assert len(widgets) == 1
    assert widgets[0]["current_value"] == 100.0
    assert widgets[0]["target_attainment_pct"] == 50.0

    key_res = owner_a.post("/api/v1/enterprise/api-keys", json={"name": "BI Connector"})
    assert key_res.status_code == 201, key_res.text
    assert key_res.json()["raw_key"].startswith("aqv_")
    assert owner_a.delete(f"/api/v1/enterprise/api-keys/{key_res.json()['id']}").status_code == 204

    comp = owner_a.get("/api/v1/enterprise/compliance/summary").json()
    assert comp["tenant_isolation"] == "ENFORCED"
    assert comp["active_alert_rules"] >= 1

    # Cross-tenant isolation
    assert owner_b.get("/api/v1/enterprise/eliminations").json()["items"] == []
    assert owner_b.get("/api/v1/enterprise/alerts/rules").json()["items"] == []
    assert owner_b.get("/api/v1/enterprise/widgets").json()["items"] == []
    assert owner_b.get("/api/v1/enterprise/api-keys").json()["items"] == []
