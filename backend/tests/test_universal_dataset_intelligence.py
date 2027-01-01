"""Integration tests for Universal Dataset Intelligence, Profiling, Querying, and Statistics."""
from app.services.dataset_intelligence import (
    analyze_dataset_with_ai,
    compute_dataset_statistics,
    execute_dataset_query,
    infer_dataset_schema_and_profile,
)

SALES_FIXTURE = [
    {
        "order_id": "ORD-1001",
        "order_date": "2026-01-05",
        "customer_id": "CUST-01",
        "customer_segment": "Enterprise",
        "region": "Nairobi",
        "product": "POS Pro",
        "category": "Hardware",
        "quantity": 2,
        "unit_price_kes": 15000,
        "discount_pct": 10,
        "gross_sales": 30000,
        "discount_kes": 3000,
        "net_order_value": 27000,
        "recognized_revenue": 27000,
        "unit_cost_kes": 9000,
        "total_cost_kes": 18000,
        "gross_profit": 9000,
        "sales_channel": "Direct",
        "payment_method": "M-Pesa",
        "order_status": "Completed",
    },
    {
        "order_id": "ORD-1002",
        "order_date": "2026-01-12",
        "customer_id": "CUST-02",
        "customer_segment": "SME",
        "region": "Mombasa",
        "product": "Cloud Plan",
        "category": "SaaS",
        "quantity": 5,
        "unit_price_kes": 4000,
        "discount_pct": 0,
        "gross_sales": 20000,
        "discount_kes": 0,
        "net_order_value": 20000,
        "recognized_revenue": 20000,
        "unit_cost_kes": 1000,
        "total_cost_kes": 5000,
        "gross_profit": 15000,
        "sales_channel": "Partner",
        "payment_method": "Card",
        "order_status": "Completed",
    },
    {
        "order_id": "ORD-1003",
        "order_date": "2026-02-02",
        "customer_id": "CUST-01",
        "customer_segment": "Enterprise",
        "region": "Nairobi",
        "product": "POS Pro",
        "category": "Hardware",
        "quantity": 1,
        "unit_price_kes": 15000,
        "discount_pct": 5,
        "gross_sales": 15000,
        "discount_kes": 750,
        "net_order_value": 14250,
        "recognized_revenue": 0,
        "unit_cost_kes": 9000,
        "total_cost_kes": 9000,
        "gross_profit": 0,
        "sales_channel": "Online",
        "payment_method": "M-Pesa",
        "order_status": "Pending",
    },
    {
        "order_id": "ORD-1004",
        "order_date": "2026-02-14",
        "customer_id": "CUST-03",
        "customer_segment": "Retail",
        "region": "Kisumu",
        "product": "Scanner",
        "category": "Hardware",
        "quantity": 3,
        "unit_price_kes": 5000,
        "discount_pct": 0,
        "gross_sales": 15000,
        "discount_kes": 0,
        "net_order_value": 15000,
        "recognized_revenue": 15000,
        "unit_cost_kes": 3000,
        "total_cost_kes": 9000,
        "gross_profit": 6000,
        "sales_channel": "Online",
        "payment_method": "Bank",
        "order_status": "Cancelled",
    },
]


def test_sales_dataset_schema_semantics_and_financial_interpretation():
    intel = infer_dataset_schema_and_profile(SALES_FIXTURE, dataset_name="Aqivo Sales 2026")
    cols = {c["name"]: c for c in intel["columns"]}

    assert cols["order_id"]["data_type"] == "identifier"
    assert cols["order_id"]["is_primary_key"] is True
    assert cols["order_date"]["data_type"] == "date"
    assert cols["region"]["semantic_type"] == "geographic_dimension"
    assert cols["gross_profit"]["semantic_type"] == "profitability_measure"
    assert cols["discount_pct"]["data_type"] == "percentage"

    assert "sales_commercial" in intel["domains"]
    assert "financial" in intel["domains"]

    for cap in ("descriptive", "financial", "commercial", "time_series", "customer", "statistical"):
        assert intel["capabilities"][cap]["available"] is True

    fin = intel["financial_interpretation"]
    assert fin is not None
    # Completed recognized = 27000 + 20000 = 47000; Cancelled (15000) and Pending (14250) separated
    assert fin["completed_recognized_revenue"] == 47000.0
    assert fin["pending_order_value"] == 14250.0
    assert fin["cancelled_or_returned_value"] == 15000.0
    assert len(intel["recommended_charts"]) >= 3


def test_sales_query_statistics_and_ai_analyst():
    intel = infer_dataset_schema_and_profile(SALES_FIXTURE, dataset_name="Aqivo Sales 2026")
    q_res = execute_dataset_query(
        SALES_FIXTURE,
        {
            "dimensions": ["region"],
            "measures": [{"column": "recognized_revenue", "aggregation": "sum", "alias": "rev"}],
            "filters": [{"column": "order_status", "op": "eq", "value": "Completed"}],
        },
    )
    by_region = {r["region"]: r["rev"] for r in q_res["rows"]}
    assert by_region == {"Nairobi": 27000.0, "Mombasa": 20000.0}

    stats = compute_dataset_statistics(SALES_FIXTURE, intel["columns"])
    assert stats["row_count"] == 4
    assert len(stats["descriptive"]) >= 5
    assert len(stats["correlations"]) >= 1

    ai = analyze_dataset_with_ai(SALES_FIXTURE, intel, "Compare recognized_revenue by region")
    assert "region" in ai["cited_fields"]
    assert len(ai["query_result"]["rows"]) >= 2


def test_customer_and_employee_datasets_without_financial_fields():
    customers = [
        {"customer_id": "C-01", "full_name": "Alice", "email": "alice@example.com", "country": "Kenya", "segment": "VIP"},
        {"customer_id": "C-02", "full_name": "Bob", "email": "bob@example.com", "country": "Uganda", "segment": "Standard"},
    ]
    cust_intel = infer_dataset_schema_and_profile(customers, dataset_name="Customers", record_type_filter="CUSTOMER")
    assert cust_intel["capabilities"]["descriptive"]["available"] is True
    assert cust_intel["capabilities"]["customer"]["available"] is True
    assert cust_intel["capabilities"]["financial"]["available"] is False
    assert "financial/currency measure column" in cust_intel["capabilities"]["financial"]["missing"]

    employees = [
        {"employee_id": "EMP-1", "department": "Engineering", "salary": 180000, "tenure_years": 3},
        {"employee_id": "EMP-2", "department": "Sales", "salary": 120000, "tenure_years": 2},
        {"employee_id": "EMP-3", "department": "Engineering", "salary": 210000, "tenure_years": 5},
    ]
    emp_intel = infer_dataset_schema_and_profile(employees, dataset_name="Employees", record_type_filter="EMPLOYEE")
    assert "hr" in emp_intel["domains"]
    emp_q = execute_dataset_query(
        employees,
        {"dimensions": ["department"], "measures": [{"column": "salary", "aggregation": "avg", "alias": "avg_salary"}]},
    )
    depts = {r["department"]: r["avg_salary"] for r in emp_q["rows"]}
    assert depts["Engineering"] == 195000.0
    assert depts["Sales"] == 120000.0


def test_2000_row_sales_ingestion_classification_and_amount_integrity():
    import uuid
    from decimal import Decimal
    from app.services.ingestion_engine import _prepare_universal_rows

    rows_2000 = [
        {
            "order_id": f"AQV-{i:05d}",
            "order_date": "01/01/2026",
            "customer_id": f"CUST-{(i % 200) + 1:04d}",
            "customer_segment": "SME",
            "region": "Mombasa" if i % 2 == 0 else "Nairobi",
            "product": "Notebook Paper",
            "category": "Stationery",
            "quantity": 2,
            "unit_price_kes": "650",
            "discount_pct": "5%",
            "gross_sales": "1,300",
            "discount_kes": "65",
            "net_order_value": "1,235",
            "recognized_revenue": "0" if i % 5 == 0 else "1,235",
            "unit_cost_kes": "400",
            "total_cost_kes": "800",
            "gross_profit": "0" if i % 5 == 0 else "435",
            "sales_channel": "Direct",
            "payment_method": "M-Pesa",
            "order_status": "Cancelled" if i % 5 == 0 else "Completed",
        }
        for i in range(1, 2001)
    ]

    biz_id = uuid.uuid4()
    # 1. Without primary_measure: amount must be None (never 0), rec_type must be ORDER even if default was CUSTOMER
    prepared, dup_cnt, err_cnt, errors = _prepare_universal_rows(
        business_id=biz_id,
        raw_rows=rows_2000,
        mapping={},
        schema_config={"gross_sales": {"type": "currency"}, "discount_pct": {"type": "percentage"}},
        existing_fps=set(),
        default_currency="KES",
        default_record_type="CUSTOMER",
        dataset_domain="Sales and Commercial",
        primary_measure=None,
    )
    assert err_cnt == 0, errors
    assert dup_cnt == 0
    assert len(prepared) == 2000
    first = prepared[0]
    assert first["rec_type"] == "ORDER"
    assert first["external_id"] == "AQV-00001"
    assert first["amount"] is None
    assert "amount" not in first["normalized_payload"]
    assert first["normalized_payload"]["customer_id"] == "CUST-0002"
    assert first["normalized_payload"]["gross_sales"] == "1300.0000"
    assert first["normalized_payload"]["discount_pct"] == "5.0000"

    # 2. With explicit primary_measure='net_order_value': amount equals 1235.0000
    prepared_m, _, err_m, _ = _prepare_universal_rows(
        business_id=biz_id,
        raw_rows=rows_2000[:10],
        mapping={},
        schema_config={},
        existing_fps=set(),
        default_currency="KES",
        default_record_type="CUSTOMER",
        dataset_domain="Sales and Commercial",
        primary_measure="net_order_value",
    )
    assert err_m == 0
    assert prepared_m[0]["amount"] == Decimal("1235.0000")
    assert prepared_m[0]["normalized_payload"]["_primary_measure"] == "net_order_value"


def test_governed_financial_extraction_respects_order_status():
    from datetime import datetime, timezone
    import uuid
    from app.models.ingestion import IngestedRecord
    from app.services.data_sync import extract_record_financials

    completed = IngestedRecord(
        business_id=uuid.uuid4(),
        import_job_id=uuid.uuid4(),
        record_type="ORDER",
        fingerprint="fp-1",
        occurred_at=datetime.now(timezone.utc),
        amount=None,
        currency="KES",
        category="Stationery",
        description="Notebook Paper",
        normalized_payload={
            "gross_sales": "1300",
            "net_order_value": "1235",
            "recognized_revenue": "1235",
            "gross_profit": "435",
            "order_status": "Completed",
            "sales_channel": "Direct",
            "region": "Mombasa",
            "customer_id": "CUST-0199",
        },
    )
    cancelled = IngestedRecord(
        business_id=completed.business_id,
        import_job_id=completed.import_job_id,
        record_type="ORDER",
        fingerprint="fp-2",
        occurred_at=datetime.now(timezone.utc),
        amount=None,
        currency="KES",
        category="Stationery",
        description="Notebook Paper",
        normalized_payload={
            "gross_sales": "1300",
            "net_order_value": "1235",
            "recognized_revenue": "1235",
            "gross_profit": "0",
            "order_status": "Cancelled",
        },
    )

    f1 = extract_record_financials(completed)
    f2 = extract_record_financials(cancelled)
    assert float(f1["revenue"]) == 1235.0
    assert float(f2["revenue"]) == 0.0
    assert f2["is_excluded"] is True
    assert f1["channel"] == "Direct"
    assert f1["region"] == "Mombasa"
    assert f1["customer_id"] == "CUST-0199"


def test_full_schema_preservation_23_columns_including_unknown_fields():
    import uuid
    from datetime import datetime, timezone
    from app.models.ingestion import IngestedRecord
    from app.services.dataset_intelligence import extract_row_dict
    from app.services.ingestion_engine import _prepare_universal_rows

    sample_rows = [
        {
            "order_id": "ORD-9001",
            "customer_id": "CUST-501",
            "customer_name": "Jane Doe",
            "product_name": "Router X",
            "product_category": "Networking",
            "quantity": 3,
            "unit_price": "1200.50",
            "gross_sales": "3601.50",
            "discount": "101.50",
            "net_sales": "3500.00",
            "currency": "KES",
            "payment_status": "Paid",
            "order_status": "Completed",
            "order_date": "2026-06-15",
            "region": "Nairobi",
            "country": "Kenya",
            "sales_channel": "Web",
            "conversion_rate": "4.2%",
            "profit_margin": "28.5%",
            "delivery_days": 2,
            "is_returned": "false",
            "custom_reference": "REF-77",
            "custom_loyalty_tier": "Platinum",
        },
        {
            "order_id": "ORD-9002",
            "customer_id": "CUST-502",
            "customer_name": "John Smith",
            "product_name": "Switch Y",
            "product_category": "Networking",
            "quantity": 0,
            "unit_price": "0",
            "gross_sales": "0",
            "discount": None,
            "net_sales": "0",
            "currency": "KES",
            "payment_status": "Unpaid",
            "order_status": "Cancelled",
            "order_date": "2026-06-16",
            "region": "Kisumu",
            "country": "Kenya",
            "sales_channel": "Direct",
            "conversion_rate": None,
            "profit_margin": "0%",
            "delivery_days": None,
            "is_returned": "true",
            "custom_reference": "REF-78",
            "custom_loyalty_tier": "Gold",
        },
    ]

    prepared, _, err_cnt, errors = _prepare_universal_rows(
        business_id=uuid.uuid4(),
        raw_rows=sample_rows,
        mapping={},
        schema_config={},
        existing_fps=set(),
        default_currency="KES",
        default_record_type="GENERAL",
        dataset_domain="Sales and Commercial",
    )
    assert err_cnt == 0, errors
    assert len(prepared) == 2

    recs = [
        IngestedRecord(
            business_id=uuid.uuid4(),
            import_job_id=uuid.uuid4(),
            record_type=p["rec_type"],
            external_id=p["external_id"],
            fingerprint=p["fp"],
            occurred_at=p["occurred_at"],
            amount=p["amount"],
            currency=p["currency"],
            category=p["category"],
            description=p["description"],
            raw_payload=p["raw_payload"],
            normalized_payload=p["normalized_payload"],
        )
        for p in prepared
    ]

    extracted = [extract_row_dict(r) for r in recs]
    assert list(extracted[0].keys()) == list(sample_rows[0].keys())
    assert "custom_loyalty_tier" in extracted[0]
    assert "currency" in extracted[0]
    assert extracted[1]["discount"] is None
    assert extracted[1]["quantity"] == 0

    intel = infer_dataset_schema_and_profile(extracted, dataset_name="Full 23 Cols")
    assert intel["column_count"] == 23
    cols_by_name = {c["name"]: c for c in intel["columns"]}
    assert cols_by_name["custom_loyalty_tier"]["original_name"] == "custom_loyalty_tier"
    assert cols_by_name["conversion_rate"]["data_type"] == "percentage"
    assert cols_by_name["is_returned"]["data_type"] == "boolean"
    assert cols_by_name["delivery_days"]["nullable"] is True
    assert "sum" in cols_by_name["quantity"]["allowed_aggregations"]
    assert "sum" not in cols_by_name["customer_id"]["allowed_aggregations"]


def test_phase1_parameterised_sql_non_additive_and_top_n_other():
    import pytest
    from app.services.dataset_intelligence import build_parameterised_dataset_sql

    allowed = {"region", "order_date", "gross_sales", "discount_kes", "discount_pct", "unit_price_kes"}
    sql_res = build_parameterised_dataset_sql(
        allowed,
        {
            "dimensions": ["order_date", "region"],
            "measures": [{"column": "gross_sales", "aggregation": "sum", "alias": "m_0"}],
            "filters": [{"column": "region", "op": "eq", "value": "Nairobi"}],
            "date_grain": "month",
        },
    )
    assert "DATE_TRUNC('month'" in sql_res["sql"]
    assert ":p_0" in sql_res["sql"]
    assert sql_res["params"] == {"p_0": "Nairobi"}

    with pytest.raises(ValueError):
        build_parameterised_dataset_sql(allowed, {"dimensions": ["evil; DROP TABLE users"], "measures": []})

    # Non-additive rules & weighted discount_pct
    intel = infer_dataset_schema_and_profile(SALES_FIXTURE, dataset_name="Aqivo Sales 2026")
    cols = {c["name"]: c for c in intel["columns"]}
    assert "sum" not in cols["unit_price_kes"]["allowed_aggregations"]
    assert cols["unit_price_kes"]["default_aggregation"] == "avg"
    assert "sum" not in cols["discount_pct"]["allowed_aggregations"]
    assert cols["discount_pct"]["default_aggregation"] == "avg"

    # Weighted discount_pct = (3000 + 0 + 750 + 0) / (30000 + 20000 + 15000 + 15000) * 100 = 3750 / 80000 * 100 = 4.69%
    w_res = execute_dataset_query(
        SALES_FIXTURE,
        {"dimensions": [], "measures": [{"column": "discount_pct", "aggregation": "avg", "alias": "m_0"}]},
    )
    assert w_res["rows"][0]["m_0"] == 4.69

    # Top N with Other
    top_res = execute_dataset_query(
        SALES_FIXTURE,
        {
            "dimensions": ["region"],
            "measures": [{"column": "gross_sales", "aggregation": "sum", "alias": "m_0"}],
            "top_n": 1,
            "include_other": True,
        },
    )
    assert len(top_res["rows"]) == 2
    assert top_res["rows"][1]["region"] == "Other"
    assert top_res["rows"][1]["m_0"] == 35000.0




