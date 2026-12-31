"""Integration tests for Aqivo Analytics Phase 2 (Organization & RBAC) and Phase 3 (Data Ingestion)."""
from __future__ import annotations

import io


def test_phase2_branches_departments_and_isolation(make_owner):
    owner_a = make_owner("org_a@example.com", "Alice", "Alpha Corp")
    owner_b = make_owner("org_b@example.com", "Bob", "Beta Ltd")

    # 1. Create branch
    r = owner_a.post(
        "/api/v1/org/branches",
        json={
            "name": "Nairobi HQ",
            "code": "NBO-HQ",
            "country": "KE",
            "city": "Nairobi",
            "currency": "KES",
            "is_headquarters": True,
        },
    )
    assert r.status_code == 201, r.text
    branch = r.json()
    branch_id = branch["id"]
    assert branch["code"] == "NBO-HQ"
    assert branch["is_headquarters"] is True

    # 2. Duplicate branch code -> 409
    r_dup = owner_a.post(
        "/api/v1/org/branches",
        json={"name": "Duplicate", "code": "NBO-HQ", "country": "KE", "currency": "KES"},
    )
    assert r_dup.status_code == 409

    # 3. Create department linked to branch
    r_dept = owner_a.post(
        "/api/v1/org/departments",
        json={
            "name": "Finance & FP&A",
            "code": "FIN",
            "branch_id": branch_id,
            "cost_center": "CC-100",
        },
    )
    assert r_dept.status_code == 201, r_dept.text
    dept = r_dept.json()
    dept_id = dept["id"]
    assert dept["branch_id"] == branch_id

    # Duplicate dept code -> 409
    assert (
        owner_a.post(
            "/api/v1/org/departments",
            json={"name": "Finance 2", "code": "FIN"},
        ).status_code
        == 409
    )

    # 4. Update branch & department
    assert owner_a.patch(f"/api/v1/org/branches/{branch_id}", json={"city": "Westlands"}).status_code == 200
    assert owner_a.patch(f"/api/v1/org/departments/{dept_id}", json={"cost_center": "CC-101"}).status_code == 200

    # 5. Cross-tenant isolation
    assert owner_b.get("/api/v1/org/branches").json()["items"] == []
    assert owner_b.get("/api/v1/org/departments").json()["items"] == []
    assert owner_b.patch(f"/api/v1/org/branches/{branch_id}", json={"city": "Hack"}).status_code == 404
    assert owner_b.delete(f"/api/v1/org/departments/{dept_id}").status_code == 404

    # 6. Currency rates
    r_fx = owner_a.post(
        "/api/v1/org/currencies",
        json={"base_currency": "USD", "quote_currency": "KES", "rate": "129.50", "source": "cbk"},
    )
    assert r_fx.status_code == 201, r_fx.text
    rates_data = owner_a.get("/api/v1/org/currencies").json()
    rates = rates_data["items"] if isinstance(rates_data, dict) else rates_data
    assert len(rates) == 1
    assert float(rates[0]["rate"]) == 129.5

    # 7. Audit logs recorded
    logs_data = owner_a.get("/api/v1/org/audit-logs").json()
    logs = logs_data["items"] if isinstance(logs_data, dict) else logs_data
    actions = {item["action"] for item in logs}
    assert "branch.create" in actions
    assert "department.create" in actions
    assert "currency_rate.create" in actions

    # 8. Delete department & branch
    assert owner_a.delete(f"/api/v1/org/departments/{dept_id}").status_code == 204
    assert owner_a.delete(f"/api/v1/org/branches/{branch_id}").status_code == 204
    assert owner_a.get("/api/v1/org/branches").json()["items"] == []


def test_phase2_invitations_and_member_scope(client, make_owner):
    owner = make_owner("inv_owner@example.com", "Owner", "Invite Corp")

    branch = owner.post(
        "/api/v1/org/branches",
        json={"name": "Mombasa", "code": "MBA", "country": "KE", "currency": "KES"},
    ).json()

    # Create invitation to revoke
    inv_rev = owner.post(
        "/api/v1/org/invitations",
        json={"email": "revoke_me@example.com", "role": "STAFF"},
    )
    assert inv_rev.status_code == 201, inv_rev.text
    rev_id = inv_rev.json()["id"]
    assert owner.post(f"/api/v1/org/invitations/{rev_id}/revoke").json()["status"] == "REVOKED"

    # Create invitation to accept
    inv = owner.post(
        "/api/v1/org/invitations",
        json={
            "email": "analyst@example.com",
            "role": "BUSINESS_MANAGER",
            "branch_id": branch["id"],
        },
    )
    assert inv.status_code == 201, inv.text
    token = inv.json()["invite_token"]

    # Register the invited user
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "analyst@example.com", "password": "Password123!", "full_name": "Analyst"},
    )
    assert reg.status_code == 201, reg.text
    analyst_token = reg.json()["access_token"]
    analyst_headers = {"Authorization": f"Bearer {analyst_token}"}

    # Accept invitation
    acc = client.post("/api/v1/org/invitations/accept", json={"token": token}, headers=analyst_headers)
    assert acc.status_code == 200, acc.text
    assert acc.json()["business_id"] == owner.id

    # Update member scope
    members_data = owner.get("/api/v1/org/members").json()
    members = members_data["items"] if isinstance(members_data, dict) else members_data
    analyst_member = next(m for m in members if m["email"] == "analyst@example.com")
    patch_scope = owner.patch(
        f"/api/v1/org/members/{analyst_member['id']}/scope",
        json={
            "branch_id": branch["id"],
            "allowed_modules": ["overview", "financials", "reports"],
        },
    )
    assert patch_scope.status_code == 200, patch_scope.text
    assert patch_scope.json()["allowed_modules"] == ["overview", "financials", "reports"]


def test_phase3_ingestion_csv_dedup_and_sources(make_owner):
    owner_a = make_owner("ing_a@example.com", "Ingest A", "Ingest Alpha")
    owner_b = make_owner("ing_b@example.com", "Ingest B", "Ingest Beta")

    # 1. List connectors
    connectors = owner_a.get("/api/v1/ingestion/connectors").json()["items"]
    types = {c["connector_type"] for c in connectors}
    assert {"CSV", "EXCEL", "REST_API", "POSTGRESQL", "MYSQL"}.issubset(types)

    # 2. Upload CSV with 2 valid rows and 1 invalid row (bad amount)
    csv_body = (
        "date,type,amount,currency,category,reference\n"
        "2026-10-01,REVENUE,1500.50,USD,SaaS Subscriptions,INV-1001\n"
        "2026-10-02,EXPENSE,420.00,USD,Cloud Hosting,BILL-2001\n"
        "2026-10-03,REVENUE,NOT_A_NUMBER,USD,SaaS Subscriptions,INV-BAD\n"
    ).encode("utf-8")

    r_up = owner_a.post(
        "/api/v1/ingestion/upload",
        files={"file": ("october.csv", io.BytesIO(csv_body), "text/csv")},
        data={"default_record_type": "REVENUE", "mapping_json": "{}"},
    )
    assert r_up.status_code == 201, r_up.text
    job1 = r_up.json()
    assert job1["total_rows"] == 3
    assert job1["valid_rows"] == 2
    assert job1["error_rows"] == 1
    assert job1["duplicate_rows"] == 0
    assert job1["status"] == "COMPLETED"

    # 3. Re-upload identical valid rows -> SHA-256 deduplication skips duplicates
    csv_dedup = (
        "date,type,amount,currency,category,reference\n"
        "2026-10-01,REVENUE,1500.50,USD,SaaS Subscriptions,INV-1001\n"
        "2026-10-02,EXPENSE,420.00,USD,Cloud Hosting,BILL-2001\n"
    ).encode("utf-8")
    r_up2 = owner_a.post(
        "/api/v1/ingestion/upload",
        files={"file": ("october_retry.csv", io.BytesIO(csv_dedup), "text/csv")},
        data={"default_record_type": "REVENUE", "mapping_json": "{}"},
    )
    assert r_up2.status_code == 201, r_up2.text
    job2 = r_up2.json()
    assert job2["valid_rows"] == 0
    assert job2["duplicate_rows"] == 2
    assert job2["status"] == "COMPLETED"

    # 4. Query ingested records
    recs_data = owner_a.get("/api/v1/ingestion/records").json()
    recs = recs_data["items"] if isinstance(recs_data, dict) else recs_data
    assert len(recs) == 2
    assert {r["record_type"] for r in recs} == {"REVENUE", "EXPENSE"}

    # 5. Create DataSource with encrypted credentials
    r_src = owner_a.post(
        "/api/v1/ingestion/sources",
        json={
            "name": "ERP Ledger API",
            "connector_type": "REST_API",
            "config": {"url": "https://erp.example.com/v1/ledger", "api_key": "secret-token-123"},
            "mapping_schema": {"amount": "total_amount", "date": "posted_at"},
        },
    )
    assert r_src.status_code == 201, r_src.text
    src = r_src.json()
    assert src["connector_type"] == "REST_API"
    assert "secret-token-123" not in str(src)

    # 6. Cross-tenant isolation for ingestion
    assert owner_b.get("/api/v1/ingestion/sources").json()["items"] == []
    assert owner_b.get("/api/v1/ingestion/jobs").json()["items"] == []
    recs_b = owner_b.get("/api/v1/ingestion/records").json()
    assert (recs_b["items"] if isinstance(recs_b, dict) else recs_b) == []
    assert owner_b.get(f"/api/v1/ingestion/jobs/{job1['id']}").status_code == 404
    assert owner_b.delete(f"/api/v1/ingestion/sources/{src['id']}").status_code == 404

    # 7. Cleanup data source
    assert owner_a.delete(f"/api/v1/ingestion/sources/{src['id']}").status_code == 204


def test_phase1_create_and_list_workspaces(make_owner):
    owner_a = make_owner("ws_a@example.com", "Alice WS", "Workspace Alpha")
    owner_b = make_owner("ws_b@example.com", "Bob WS", "Workspace Beta")

    r_create = owner_a.post(
        "/api/v1/org/workspaces",
        json={"name": "East Africa Holdings", "currency": "KES", "country_code": "KE", "city": "Nairobi"},
    )
    assert r_create.status_code == 201, r_create.text
    ws = r_create.json()
    assert ws["name"] == "East Africa Holdings"
    assert ws["currency"] == "KES"
    assert ws["role"] == "BUSINESS_OWNER"

    ws_a_list = owner_a.get("/api/v1/org/workspaces").json()["items"]
    assert any(w["id"] == ws["id"] for w in ws_a_list)

    ws_b_list = owner_b.get("/api/v1/org/workspaces").json()["items"]
    assert not any(w["id"] == ws["id"] for w in ws_b_list)
