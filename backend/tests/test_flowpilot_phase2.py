"""Phase 2 tests: Supplier verification, PO validation, knowledge versioning, AI source attribution, and tenant isolation."""
from datetime import date, timedelta


def test_phase2_supplier_verification_po_knowledge_and_grounding(make_owner):
    owner_a = make_owner("fp_p2_a@example.com", "Alice P2", "P2 Corp A")
    owner_b = make_owner("fp_p2_b@example.com", "Bob P2", "P2 Corp B")

    # 1. Create & verify supplier
    sup_res = owner_a.post(
        "/api/v1/flowpilot/invoice-ops/suppliers",
        json={"name": "Nairobi Office Supplies", "tax_id": "P051234567A", "email": "billing@nos.co.ke", "currency": "KES"},
    )
    assert sup_res.status_code == 201
    sup_id = sup_res.json()["id"]
    assert sup_res.json()["verification_status"] == "UNVERIFIED"

    # Before verification, grounding flags supplier as unverified
    insp_unverified = owner_a.post(
        "/api/v1/flowpilot/knowledge/grounding/inspect",
        json={"operation_type": "INVOICE_RECONCILIATION", "supplier_name": "Nairobi Office Supplies", "po_number": "PO-MISSING"},
    )
    assert insp_unverified.status_code == 200
    assert insp_unverified.json()["has_gaps"] is True
    assert any("UNVERIFIED" in f for f in insp_unverified.json()["missing_or_unverified"])

    # Verify supplier
    ver_res = owner_a.post(
        f"/api/v1/flowpilot/invoice-ops/suppliers/{sup_id}/verify",
        json={"verification_status": "VERIFIED", "notes": "KRA PIN verified"},
    )
    assert ver_res.status_code == 200
    assert ver_res.json()["verification_status"] == "VERIFIED"

    # Tenant isolation: owner_b cannot inspect or verify owner_a's supplier
    assert owner_b.get(f"/api/v1/flowpilot/invoice-ops/suppliers/{sup_id}").status_code == 404
    assert owner_b.post(
        f"/api/v1/flowpilot/invoice-ops/suppliers/{sup_id}/verify",
        json={"verification_status": "FLAGGED"},
    ).status_code == 404

    # 2. Create PO & test duplicate validation
    po_res = owner_a.post(
        "/api/v1/flowpilot/invoice-ops/purchase-orders",
        json={"po_number": "PO-KE-2026-1", "supplier_name": "Nairobi Office Supplies", "currency": "KES", "total_amount": "45000.00"},
    )
    assert po_res.status_code == 201
    dup_po = owner_a.post(
        "/api/v1/flowpilot/invoice-ops/purchase-orders",
        json={"po_number": "PO-KE-2026-1", "supplier_name": "Nairobi Office Supplies", "currency": "KES", "total_amount": "45000.00"},
    )
    assert dup_po.status_code == 409

    # Supplier detail includes linked PO
    det = owner_a.get(f"/api/v1/flowpilot/invoice-ops/suppliers/{sup_id}")
    assert det.status_code == 200
    assert len(det.json()["purchase_orders"]) == 1

    # 3. Knowledge document versioning & verification
    d1 = owner_a.post(
        "/api/v1/flowpilot/knowledge/documents",
        json={"title": "Kenya VAT & Invoice SOP", "doc_type": "SOP", "content_text": "All supplier invoices require 16% VAT Pin check."},
    )
    assert d1.status_code == 201
    assert d1.json()["version"] == 1
    assert len(d1.json()["checksum"]) == 64

    d2 = owner_a.post(
        "/api/v1/flowpilot/knowledge/documents",
        json={"title": "Kenya VAT & Invoice SOP", "doc_type": "SOP", "content_text": "Updated: Verify KRA PIN and PO match within 2%."},
    )
    assert d2.status_code == 201
    assert d2.json()["version"] == 2
    doc_v2_id = d2.json()["id"]

    # owner_b cannot verify owner_a's knowledge document
    assert owner_b.post(f"/api/v1/flowpilot/knowledge/documents/{doc_v2_id}/verify").status_code == 404
    assert owner_a.post(f"/api/v1/flowpilot/knowledge/documents/{doc_v2_id}/verify").status_code == 200

    # 4. Grounding inspection now finds verified supplier, PO, and knowledge doc with 0 gaps
    insp_ok = owner_a.post(
        "/api/v1/flowpilot/knowledge/grounding/inspect",
        json={
            "operation_type": "INVOICE_RECONCILIATION",
            "supplier_name": "Nairobi Office Supplies",
            "po_number": "PO-KE-2026-1",
            "query_text": "KRA PIN",
        },
    )
    assert insp_ok.status_code == 200
    assert insp_ok.json()["has_gaps"] is False
    types = {s["source_type"] for s in insp_ok.json()["verified_sources"]}
    assert {"SUPPLIER", "PURCHASE_ORDER", "KNOWLEDGE_SOP"}.issubset(types)

    # 5. AI execution logs record grounding_sources when processing a case
    owner_a.post(
        "/api/v1/flowpilot/customer-ops/orders",
        json={
            "order_number": "ORD-P2-55",
            "customer_name": "John Kamau",
            "customer_email": "john@example.com",
            "order_date": (date.today() - timedelta(days=3)).isoformat(),
            "delivered_date": date.today().isoformat(),
            "currency": "KES",
            "total_amount": "5000.00",
        },
    )
    c_res = owner_a.post(
        "/api/v1/flowpilot/customer-ops/cases",
        json={
            "customer_name": "John Kamau",
            "customer_email": "john@example.com",
            "subject": "Question about ORD-P2-55",
            "body": "Please check KRA PIN and refund policy for ORD-P2-55.",
            "external_message_id": "msg-p2-case",
        },
    )
    assert c_res.status_code == 201

    logs = owner_a.get("/api/v1/flowpilot/ai/logs").json()["items"]
    assert len(logs) >= 1
    assert logs[0]["grounding_sources"]["verified_count"] >= 1
