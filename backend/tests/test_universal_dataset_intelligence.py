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
