"""Integration tests for Aqivo Analytics Phases 4, 5, and 6."""
from __future__ import annotations

import io
import zipfile


def test_phase4_double_entry_statements_ar_ap_and_period_close(make_owner):
    owner_a = make_owner("fin_a@example.com", "Alice Fin", "Fin Alpha")
    owner_b = make_owner("fin_b@example.com", "Bob Fin", "Fin Beta")

    # 1. Default Chart of Accounts auto-seeded
    accounts = owner_a.get("/api/v1/finance/accounts").json()["items"]
    by_code = {a["code"]: a["id"] for a in accounts}
    assert {"1000", "4000", "6000"}.issubset(by_code.keys())

    # 2. Reject unbalanced journal entry
    bad_je = owner_a.post(
        "/api/v1/finance/journal-entries",
        json={
            "entry_date": "2026-11-10",
            "description": "Unbalanced test",
            "lines": [
                {"account_id": by_code["1000"], "debit": 1000, "credit": 0},
                {"account_id": by_code["4000"], "debit": 0, "credit": 900},
            ],
        },
    )
    assert bad_je.status_code == 400

    # 3. Post balanced revenue entry (Debit Cash 1000, Credit Revenue 4000)
    ok_je = owner_a.post(
        "/api/v1/finance/journal-entries",
        json={
            "entry_date": "2026-11-10",
            "description": "Enterprise Retainer",
            "lines": [
                {"account_id": by_code["1000"], "debit": 5000, "credit": 0},
                {"account_id": by_code["4000"], "debit": 0, "credit": 5000},
            ],
        },
    )
    assert ok_je.status_code == 201, ok_je.text

    # Post balanced expense entry (Debit OpEx 6000, Credit Cash 1000)
    ok_exp = owner_a.post(
        "/api/v1/finance/journal-entries",
        json={
            "entry_date": "2026-11-12",
            "description": "Cloud Infrastructure",
            "lines": [
                {"account_id": by_code["6000"], "debit": 1200, "credit": 0},
                {"account_id": by_code["1000"], "debit": 0, "credit": 1200},
            ],
        },
    )
    assert ok_exp.status_code == 201, ok_exp.text

    # 4. AR/AP tracking & partial payment
    ar = owner_a.post(
        "/api/v1/finance/ar-ap",
        json={
            "kind": "RECEIVABLE",
            "counterparty": "Acme Ltd",
            "invoice_number": "INV-901",
            "issue_date": "2026-11-01",
            "due_date": "2026-11-30",
            "amount": 2000,
        },
    )
    assert ar.status_code == 201, ar.text
    ar_id = ar.json()["id"]
    pay = owner_a.patch(f"/api/v1/finance/ar-ap/{ar_id}", json={"payment_amount": 500})
    assert pay.status_code == 200
    assert pay.json()["remaining_amount"] == 1500.0
    assert pay.json()["status"] == "PARTIAL"

    # 5. Statements & ratios
    stmts = owner_a.get("/api/v1/finance/statements").json()
    assert stmts["profit_and_loss"]["total_revenue"] == 5000.0
    assert stmts["profit_and_loss"]["operating_expenses"] == 1200.0
    assert stmts["profit_and_loss"]["net_profit"] == 3800.0
    assert stmts["balance_sheet"]["open_receivables"] == 1500.0
    assert stmts["cash_flow"]["ending_cash_balance"] == 3800.0

    # 6. Close fiscal period 2026-11 -> blocks new entries in 2026-11
    close_res = owner_a.post("/api/v1/finance/periods/2026-11/close")
    assert close_res.status_code == 200
    assert close_res.json()["status"] == "CLOSED"

    locked_je = owner_a.post(
        "/api/v1/finance/journal-entries",
        json={
            "entry_date": "2026-11-20",
            "description": "Late entry",
            "lines": [
                {"account_id": by_code["1000"], "debit": 100, "credit": 0},
                {"account_id": by_code["4000"], "debit": 0, "credit": 100},
            ],
        },
    )
    assert locked_je.status_code == 400

    # 7. Cross-tenant isolation
    assert owner_b.get("/api/v1/finance/journal-entries").json()["items"] == []
    assert owner_b.get("/api/v1/finance/statements").json()["profit_and_loss"]["total_revenue"] == 0.0

    # 8. Reconciliation & Variance endpoint
    recon_a = owner_a.get("/api/v1/finance/reconciliation")
    assert recon_a.status_code == 200
    r_json = recon_a.json()
    assert r_json["trial_balance"]["balanced"] is True
    assert r_json["trial_balance"]["total_debits"] == r_json["trial_balance"]["total_credits"] == 6200.0
    assert r_json["source_reconciliation"]["ledger_revenue"] == 5000.0
    assert r_json["source_reconciliation"]["ledger_expenses"] == 1200.0

    recon_b = owner_b.get("/api/v1/finance/reconciliation")
    assert recon_b.status_code == 200
    assert recon_b.json()["trial_balance"]["total_debits"] == 0.0


def test_phase5_and_phase6_commercial_forecast_export_and_ai(make_owner):
    owner = make_owner("intel@example.com", "Intel Owner", "Intel Corp")

    # Seed realistic multi-month revenue + expense + anomaly via Phase 3 CSV upload
    csv_body = (
        "date,type,amount,currency,category,reference\n"
        "2026-10-05,REVENUE,3000,USD,Subscriptions,R-1\n"
        "2026-11-05,REVENUE,4200,USD,Subscriptions,R-2\n"
        "2026-12-01,REVENUE,5500,USD,Enterprise,R-3\n"
        "2026-10-10,EXPENSE,200,USD,Hosting,E-1\n"
        "2026-11-10,EXPENSE,220,USD,Hosting,E-2\n"
        "2026-11-18,EXPENSE,210,USD,Hosting,E-3\n"
        "2026-11-22,EXPENSE,215,USD,Hosting,E-4\n"
        "2026-12-02,EXPENSE,4500,USD,Equipment,E-SPIKE\n"
    ).encode("utf-8")

    up = owner.post(
        "/api/v1/ingestion/upload",
        files={"file": ("ledger.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "REVENUE", "mapping_json": "{}"},
    )
    assert up.status_code == 201, up.text
    assert up.json()["valid_rows"] == 8

    # Phase 5: Sales & Expense Intelligence + Anomaly detection
    sales = owner.get("/api/v1/commercial/sales", params={"days": 365}).json()
    assert sales["total_sales"] == 12700.0
    assert len(sales["by_category"]) >= 2

    exp = owner.get("/api/v1/commercial/expenses", params={"days": 365}).json()
    assert exp["total_expenses"] == 5345.0
    assert len(exp["anomalies"]) >= 1
    assert exp["anomalies"][0]["category"] == "Equipment"

    # Phase 6: Forecasting & Risks
    fc_base = owner.get("/api/v1/analytics-intel/forecast", params={"horizon_months": 6, "scenario": "base"}).json()
    fc_opt = owner.get("/api/v1/analytics-intel/forecast", params={"horizon_months": 6, "scenario": "optimistic"}).json()
    assert len(fc_base["forecast"]) == 6
    assert fc_opt["projected_total_revenue"] > fc_base["projected_total_revenue"]

    risks = owner.get("/api/v1/analytics-intel/risks").json()["items"]
    assert any(r["code"] == "EXPENSE_ANOMALY" for r in risks)

    # Phase 6: Report Exports (CSV, XLSX, PDF)
    r_csv = owner.post("/api/v1/analytics-intel/reports/export", json={"report_type": "PNL", "export_format": "CSV"})
    assert r_csv.status_code == 200
    assert b"Total Revenue" in r_csv.content

    r_xlsx = owner.post("/api/v1/analytics-intel/reports/export", json={"report_type": "PNL", "export_format": "XLSX"})
    assert r_xlsx.status_code == 200
    with zipfile.ZipFile(io.BytesIO(r_xlsx.content)) as zf:
        assert "xl/worksheets/sheet1.xml" in zf.namelist()

    r_pdf = owner.post("/api/v1/analytics-intel/reports/export", json={"report_type": "PNL", "export_format": "PDF"})
    assert r_pdf.status_code == 200
    assert r_pdf.content.startswith(b"%PDF-1.4")

    # Phase 6: AI Financial Analyst
    ai_res = owner.post("/api/v1/analytics-intel/ai/ask", json={"question": "How are our expenses and anomalies looking?"})
    assert ai_res.status_code == 200, ai_res.text
    body = ai_res.json()
    assert "answer" in body
    assert body["key_metrics"]["total_revenue"] == 12700.0


def test_phase5_statistical_analysis_and_phase6_ml_models(make_owner):
    owner_a = make_owner("ml_a@example.com", "Alice ML", "ML Alpha")
    owner_b = make_owner("ml_b@example.com", "Bob ML", "ML Beta")

    csv_body = (
        "date,type,amount,currency,category,reference\n"
        "2026-08-01,REVENUE,1000,USD,SaaS,M-1\n"
        "2026-09-01,REVENUE,1200,USD,SaaS,M-2\n"
        "2026-10-01,REVENUE,1400,USD,SaaS,M-3\n"
        "2026-11-01,REVENUE,1600,USD,SaaS,M-4\n"
        "2026-12-01,REVENUE,1800,USD,SaaS,M-5\n"
        "2027-01-01,REVENUE,2000,USD,SaaS,M-6\n"
        "2026-12-05,EXPENSE,400,USD,Cloud,E-1\n"
        "2026-12-06,EXPENSE,450,USD,Cloud,E-2\n"
    ).encode("utf-8")
    assert owner_a.post(
        "/api/v1/ingestion/upload",
        files={"file": ("ml.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "REVENUE", "mapping_json": "{}"},
    ).status_code == 201

    # Phase 5: Reproducible Statistical, Regression & Hypothesis Analysis
    an = owner_a.post("/api/v1/analytics-bi/advanced/analyze", json={})
    assert an.status_code == 200, an.text
    an_json = an.json()
    assert an_json["sample_size"] == 8
    assert an_json["descriptive"]["median"] > 0
    assert "r_squared" in an_json["regression"]
    assert an_json["hypothesis_test"]["group_a"] == "REVENUE"
    assert an_json["hypothesis_test"]["group_b"] == "EXPENSE"
    assert len(an_json["time_series"]) == 8

    # Phase 6: Train, Evaluate, Registry, Deploy & Predict ML Models
    tr_reg = owner_a.post(
        "/api/v1/analytics-intel/models/train",
        json={"name": "Revenue OLS", "model_type": "REGRESSION", "record_type": "REVENUE"},
    )
    assert tr_reg.status_code == 201, tr_reg.text
    m_reg = tr_reg.json()
    assert m_reg["algorithm"] == "OLS_LINEAR"
    assert "rmse" in m_reg["metrics"]
    assert m_reg["metrics"]["r_squared"] >= 0.9

    tr_cls = owner_a.post(
        "/api/v1/analytics-intel/models/train",
        json={"name": "Spend Risk Classifier", "model_type": "CLASSIFICATION"},
    )
    assert tr_cls.status_code == 201
    assert "f1_score" in tr_cls.json()["metrics"]

    models_list = owner_a.get("/api/v1/analytics-intel/models").json()["items"]
    assert len(models_list) >= 2

    dep = owner_a.post(f"/api/v1/analytics-intel/models/{m_reg['id']}/deploy")
    assert dep.status_code == 200
    assert dep.json()["status"] == "DEPLOYED"

    pred = owner_a.post(f"/api/v1/analytics-intel/models/{m_reg['id']}/predict", json={"horizon_steps": 4})
    assert pred.status_code == 200
    assert len(pred.json()["predictions"]) == 4
    assert pred.json()["predictions"][0]["predicted_value"] > 1800.0

    # Tenant isolation
    assert owner_b.get("/api/v1/analytics-intel/models").json()["items"] == []
    assert owner_b.post(f"/api/v1/analytics-intel/models/{m_reg['id']}/predict", json={"horizon_steps": 2}).status_code == 404
