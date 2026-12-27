"""Generate Aqivo's 10-page A4 Corporate Company Profile (Digital PDF + 3mm Bleed Print-Ready PDF)."""
from __future__ import annotations

import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "docs" / "company-profile"
LOGO_DARK = ROOT / "frontend" / "public" / "aqivo-logo.png"
LOGO_WHITE = ROOT / "frontend" / "public" / "aqivo-logo-white.png"


def _b64(path: Path) -> str:
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def build_html(*, print_bleed: bool) -> str:
    logo_dark_uri = _b64(LOGO_DARK)
    logo_white_uri = _b64(LOGO_WHITE)

    page_w = "216mm" if print_bleed else "210mm"
    page_h = "303mm" if print_bleed else "297mm"
    bleed_pad = "3mm" if print_bleed else "0mm"

    def crop_marks() -> str:
        if not print_bleed:
            return ""
        return """
        <div class="crop-marks" aria-hidden="true">
          <span class="cm tl-h"></span><span class="cm tl-v"></span>
          <span class="cm tr-h"></span><span class="cm tr-v"></span>
          <span class="cm bl-h"></span><span class="cm bl-v"></span>
          <span class="cm br-h"></span><span class="cm br-v"></span>
        </div>
        """

    def chrome(page_num: str, section_label: str, dark: bool = False) -> str:
        cls = "page-chrome dark" if dark else "page-chrome"
        return f"""
        <div class="{cls}">
          <div class="chrome-top">
            <span class="chrome-brand">AQIVO</span>
            <span class="chrome-sec">{page_num} &nbsp;/&nbsp; {section_label}</span>
          </div>
          <div class="chrome-bottom">
            <span>Aqivo &mdash; Corporate Company Profile</span>
            <span>aqivo.shop &nbsp;&middot;&nbsp; {page_num}</span>
          </div>
        </div>
        """

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Aqivo — Corporate Company Profile</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {{
      size: {page_w} {page_h};
      margin: 0;
    }}
    * {{
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }}
    html, body {{
      width: {page_w};
      background: #ffffff;
      color: #0f172a;
      font-family: "Plus Jakarta Sans", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }}
    .sheet {{
      position: relative;
      width: {page_w};
      height: {page_h};
      padding: {bleed_pad};
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }}
    .sheet:last-child {{
      page-break-after: auto;
      break-after: auto;
    }}
    .sheet.navy {{
      background: #080d1a;
      color: #ffffff;
    }}
    .sheet.light {{
      background: #ffffff;
      color: #0f172a;
    }}
    .sheet.soft {{
      background: #f8fafc;
      color: #0f172a;
    }}
    .trim-area {{
      position: relative;
      width: 210mm;
      height: 297mm;
      padding: 20mm 18mm 20mm 18mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }}
    .trim-area.cover {{
      padding: 22mm 20mm;
    }}

    /* 3mm Bleed Crop Marks */
    .crop-marks {{
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 50;
    }}
    .cm {{
      position: absolute;
      background: rgba(100, 116, 139, 0.55);
    }}
    .tl-h {{ top: 3mm; left: 0; width: 2.2mm; height: 0.2mm; }}
    .tl-v {{ top: 0; left: 3mm; width: 0.2mm; height: 2.2mm; }}
    .tr-h {{ top: 3mm; right: 0; width: 2.2mm; height: 0.2mm; }}
    .tr-v {{ top: 0; right: 3mm; width: 0.2mm; height: 2.2mm; }}
    .bl-h {{ bottom: 3mm; left: 0; width: 2.2mm; height: 0.2mm; }}
    .bl-v {{ bottom: 0; left: 3mm; width: 0.2mm; height: 2.2mm; }}
    .br-h {{ bottom: 3mm; right: 0; width: 2.2mm; height: 0.2mm; }}
    .br-v {{ bottom: 0; right: 3mm; width: 0.2mm; height: 2.2mm; }}

    /* Running Chrome */
    .page-chrome {{
      position: absolute;
      inset: 11mm 18mm 10mm 18mm;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      z-index: 5;
    }}
    .chrome-top, .chrome-bottom {{
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.5pt;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #64748b;
      font-weight: 600;
    }}
    .chrome-top {{
      padding-bottom: 3mm;
      border-bottom: 0.25mm solid rgba(15, 23, 42, 0.08);
    }}
    .chrome-bottom {{
      padding-top: 3mm;
      border-top: 0.25mm solid rgba(15, 23, 42, 0.08);
      text-transform: none;
      letter-spacing: 0.04em;
    }}
    .chrome-brand {{
      color: #0a74cc;
      font-weight: 800;
      letter-spacing: 0.22em;
    }}
    .page-chrome.dark .chrome-top,
    .page-chrome.dark .chrome-bottom {{
      color: #94a3b8;
      border-color: rgba(255, 255, 255, 0.12);
    }}
    .page-chrome.dark .chrome-brand {{
      color: #d2ff3a;
    }}

    /* Content Layout */
    .page-body {{
      margin-top: 10mm;
      margin-bottom: 8mm;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }}
    .eyebrow {{
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 8pt;
      font-weight: 700;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: #0a74cc;
      margin-bottom: 4mm;
    }}
    .eyebrow .dot {{
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #0a74cc;
    }}
    h1, h2, h3 {{
      font-family: "Space Grotesk", "Plus Jakarta Sans", sans-serif;
      letter-spacing: -0.025em;
      line-height: 1.12;
    }}
    h2.page-title {{
      font-size: 24pt;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4mm;
    }}
    .lead {{
      font-size: 10.5pt;
      line-height: 1.6;
      color: #475569;
      max-width: 158mm;
    }}
    .grid-2 {{
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6mm;
    }}
    .grid-3 {{
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 5mm;
    }}
    .card {{
      background: #ffffff;
      border: 0.3mm solid rgba(15, 23, 42, 0.09);
      border-radius: 4mm;
      padding: 5.5mm;
    }}
    .card.soft {{
      background: #f4f5f7;
      border-color: transparent;
    }}
    .card.navy-card {{
      background: #080d1a;
      color: #ffffff;
      border-color: rgba(255, 255, 255, 0.1);
    }}
    .card-num {{
      font-family: "Space Grotesk", sans-serif;
      font-size: 9pt;
      font-weight: 700;
      color: #0a74cc;
      letter-spacing: 0.12em;
      margin-bottom: 2.5mm;
    }}
    .card.navy-card .card-num {{
      color: #d2ff3a;
    }}
    .card h3 {{
      font-size: 11.5pt;
      font-weight: 700;
      margin-bottom: 2mm;
    }}
    .card p {{
      font-size: 9pt;
      line-height: 1.55;
      color: #475569;
    }}
    .card.navy-card p {{
      color: #cbd5e1;
    }}
    .diagram-box {{
      background: #f8fafc;
      border: 0.3mm solid rgba(15, 23, 42, 0.08);
      border-radius: 4.5mm;
      padding: 5mm 6mm;
    }}
    .diagram-caption {{
      font-size: 7.5pt;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #64748b;
      margin-bottom: 3mm;
    }}
    .bullet-list {{
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 2.2mm;
      margin-top: 2.5mm;
    }}
    .bullet-list li {{
      font-size: 8.8pt;
      color: #334155;
      padding-left: 4mm;
      position: relative;
      line-height: 1.45;
    }}
    .bullet-list li::before {{
      content: "";
      position: absolute;
      left: 0;
      top: 1.7mm;
      width: 1.6mm;
      height: 1.6mm;
      border-radius: 999px;
      background: #0a74cc;
    }}
    .pill {{
      display: inline-block;
      padding: 1.4mm 3.5mm;
      border-radius: 999px;
      font-size: 7.5pt;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      background: rgba(10, 116, 204, 0.1);
      color: #0a74cc;
    }}
    .pill.lime {{
      background: #d2ff3a;
      color: #0f172a;
    }}
    .step-row {{
      display: grid;
      grid-template-columns: 32mm 1fr;
      gap: 5mm;
      align-items: center;
      padding: 4.2mm 5mm;
      border-radius: 3.5mm;
      background: #ffffff;
      border: 0.3mm solid rgba(15, 23, 42, 0.08);
    }}
    .step-badge {{
      font-family: "Space Grotesk", sans-serif;
      font-size: 9pt;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #0a74cc;
      background: rgba(10, 116, 204, 0.08);
      padding: 2.4mm 3mm;
      border-radius: 2.5mm;
      text-align: center;
      white-space: nowrap;
    }}
  </style>
</head>
<body>

<!-- PAGE 1: COVER -->
<section class="sheet navy">
  {crop_marks()}
  <svg viewBox="0 0 216 303" style="position:absolute;inset:0;width:100%;height:100%;opacity:0.32;" aria-hidden="true">
    <defs>
      <radialGradient id="g1" cx="78%" cy="22%" r="55%">
        <stop offset="0%" stop-color="#0a74cc" stop-opacity="0.7" />
        <stop offset="100%" stop-color="#080d1a" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="g2" cx="20%" cy="85%" r="45%">
        <stop offset="0%" stop-color="#0a74cc" stop-opacity="0.35" />
        <stop offset="100%" stop-color="#080d1a" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="216" height="303" fill="url(#g1)" />
    <rect width="216" height="303" fill="url(#g2)" />
    <g stroke="#38bdf8" stroke-opacity="0.22" stroke-width="0.35" fill="none">
      <circle cx="165" cy="70" r="38" />
      <circle cx="165" cy="70" r="64" />
      <circle cx="165" cy="70" r="92" />
      <path d="M 18 220 L 92 146 L 165 146 L 204 107" />
      <path d="M 18 242 L 106 154 L 185 154" />
      <circle cx="92" cy="146" r="1.8" fill="#d2ff3a" stroke="none" />
      <circle cx="165" cy="146" r="1.8" fill="#38bdf8" stroke="none" />
      <circle cx="106" cy="154" r="1.5" fill="#ffffff" stroke="none" />
    </g>
  </svg>
  <div class="trim-area cover" style="position:relative;z-index:2;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <img src="{logo_white_uri}" alt="AQIVO" style="height:10mm;width:auto;" />
      <span class="pill lime">Corporate Profile</span>
    </div>

    <div style="margin-top:auto;margin-bottom:28mm;">
      <p style="font-size:8.5pt;font-weight:700;letter-spacing:0.22em;text-transform:uppercase;color:#7fb7ff;margin-bottom:5mm;">
        Software &middot; Data &middot; Artificial Intelligence
      </p>
      <h1 style="font-size:36pt;font-weight:700;line-height:1.06;color:#ffffff;margin-bottom:6mm;">
        Engineering Intelligence.<br />
        <span style="color:#d2ff3a;">Building Possibilities.</span>
      </h1>
      <p style="font-size:11pt;line-height:1.6;color:#cbd5e1;max-width:142mm;">
        A technology and digital transformation partner helping organizations design, build, modernize, and scale software infrastructure, data analytics, and intelligent systems.
      </p>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:flex-end;border-top:0.3mm solid rgba(255,255,255,0.16);padding-top:6mm;font-size:8.5pt;color:#94a3b8;">
      <div>
        <div style="color:#ffffff;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;font-size:7.5pt;margin-bottom:1mm;">Digital Presence</div>
        <div>aqivo.shop</div>
      </div>
      <div style="text-align:right;">
        <div style="color:#ffffff;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;font-size:7.5pt;margin-bottom:1mm;">Direct Enquiries</div>
        <div>petergatitu61@gmail.com</div>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 2: WHO WE ARE -->
<section class="sheet light">
  {crop_marks()}
  {chrome("02", "Who We Are")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Company Overview</div>
        <h2 class="page-title">Who We Are</h2>
        <p class="lead">
          Aqivo is a technology and digital transformation company focused on helping businesses build durable digital capabilities. We combine software engineering, data architecture, business intelligence, and applied artificial intelligence to turn operational complexity into reliable, scalable systems.
        </p>
      </div>

      <div class="grid-2">
        <div class="card soft">
          <div class="card-num">OUR ROLE</div>
          <h3>A Long-Term Technology Partner</h3>
          <p>
            Modern organizations need more than disconnected tools or short-term code delivery. Aqivo partners with founders, executives, and institutional teams to architect core platforms, unify fragmented operational data, and establish dependable engineering foundations.
          </p>
        </div>
        <div class="card navy-card">
          <div class="card-num">CORE PHILOSOPHY</div>
          <h3>Practical Systems Built for Scale</h3>
          <p>
            Every system we engineer is designed around real business workflows, strict data integrity, security, and maintainability—ensuring technology compounds business value over time rather than creating technical debt.
          </p>
        </div>
      </div>

      <div class="diagram-box">
        <div class="diagram-caption">Four Integrated Pillars of Capability</div>
        <div class="grid-2" style="gap:4mm;">
          <div class="card" style="padding:4.5mm;">
            <div class="card-num">01 &middot; SOFTWARE ENGINEERING</div>
            <h3>Custom &amp; Enterprise Platforms</h3>
            <p>Web, mobile, and backend systems engineered for reliability, security, and clean integration.</p>
          </div>
          <div class="card" style="padding:4.5mm;">
            <div class="card-num">02 &middot; DATA &amp; ANALYTICS</div>
            <h3>Business &amp; Financial Intelligence</h3>
            <p>Unified data pipelines, executive dashboards, and automated financial reporting.</p>
          </div>
          <div class="card" style="padding:4.5mm;">
            <div class="card-num">03 &middot; ARTIFICIAL INTELLIGENCE</div>
            <h3>Intelligent Workflows &amp; ML</h3>
            <p>Applied AI systems grounded in verified organizational data and human oversight.</p>
          </div>
          <div class="card" style="padding:4.5mm;">
            <div class="card-num">04 &middot; TECHNOLOGY CONSULTING</div>
            <h3>Architecture &amp; Advisory</h3>
            <p>Strategic roadmaps, systems assessment, cloud readiness, and technical team enablement.</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 3: MISSION, VISION & VALUES -->
<section class="sheet soft">
  {crop_marks()}
  {chrome("03", "Mission, Vision & Values")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Purpose &amp; Principles</div>
        <h2 class="page-title">Mission, Vision &amp; Values</h2>
        <p class="lead">
          Our work is guided by a commitment to clarity, engineering discipline, and measurable operational utility for every organization we serve.
        </p>
      </div>

      <div class="grid-2">
        <div class="card navy-card" style="padding:7mm;">
          <span class="pill lime" style="margin-bottom:4mm;">Our Mission</span>
          <h3 style="font-size:13.5pt;margin-bottom:3mm;">Empowering Smarter Operations</h3>
          <p style="font-size:9.5pt;">
            To help businesses and institutions design, build, and operate dependable software, data, and AI systems that simplify complexity, improve decision-making, and unlock sustainable growth.
          </p>
        </div>
        <div class="card" style="padding:7mm;">
          <span class="pill" style="margin-bottom:4mm;">Our Vision</span>
          <h3 style="font-size:13.5pt;margin-bottom:3mm;">Trusted Digital Infrastructure</h3>
          <p style="font-size:9.5pt;">
            To be a premier technology and intelligence partner recognized globally for engineering excellence, transparent data systems, and practical digital transformation.
          </p>
        </div>
      </div>

      <div>
        <div class="diagram-caption" style="margin-bottom:4mm;">Core Values</div>
        <div class="grid-2" style="gap:5mm;">
          <div class="card">
            <div class="card-num">01</div>
            <h3>Engineering Rigor</h3>
            <p>We prioritize clean architecture, automated testing, security by design, and durable technical standards over shortcuts.</p>
          </div>
          <div class="card">
            <div class="card-num">02</div>
            <h3>Data Integrity &amp; Trust</h3>
            <p>Financial, operational, and customer data demands accuracy, auditability, and strict tenant isolation at every layer.</p>
          </div>
          <div class="card">
            <div class="card-num">03</div>
            <h3>Practical Innovation</h3>
            <p>We adopt modern cloud, analytics, and AI capabilities where they deliver clear operational value—never complexity for its own sake.</p>
          </div>
          <div class="card">
            <div class="card-num">04</div>
            <h3>Strategic Partnership</h3>
            <p>We align closely with leadership goals, communicate transparently, and build systems that internal teams can confidently own.</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 4: SOFTWARE ENGINEERING -->
<section class="sheet light">
  {crop_marks()}
  {chrome("04", "Software Engineering")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Core Service 01</div>
        <h2 class="page-title">Software Engineering</h2>
        <p class="lead">
          We design and build resilient software products and enterprise applications tailored to complex business operations, multi-user workflows, and long-term scalability.
        </p>
      </div>

      <div class="grid-2" style="gap:5mm;">
        <div class="card soft">
          <div class="card-num">01 &middot; CUSTOM SOFTWARE</div>
          <h3>Custom Software Development</h3>
          <p>Purpose-built applications engineered around your exact domain rules, operational controls, and business logic.</p>
        </div>
        <div class="card soft">
          <div class="card-num">02 &middot; WEB &amp; MOBILE</div>
          <h3>Web &amp; Mobile Applications</h3>
          <p>Responsive web platforms and mobile experiences featuring clean interfaces, accessibility, and fast performance.</p>
        </div>
        <div class="card soft">
          <div class="card-num">03 &middot; ENTERPRISE SYSTEMS</div>
          <h3>Enterprise Business Applications</h3>
          <p>Multi-tenant SaaS platforms, internal operations portals, role-based access control, and auditable workflows.</p>
        </div>
        <div class="card soft">
          <div class="card-num">04 &middot; INTEGRATIONS</div>
          <h3>API Development &amp; Integrations</h3>
          <p>RESTful APIs, webhook pipelines, payment gateways, and ERP/CRM connectors linking your entire software stack.</p>
        </div>
      </div>

      <div class="diagram-box">
        <div class="diagram-caption">Reference System Architecture</div>
        <svg viewBox="0 0 680 130" style="width:100%;height:auto;" aria-hidden="true">
          <g font-family="Plus Jakarta Sans, sans-serif">
            <rect x="10" y="20" width="140" height="90" rx="10" fill="#ffffff" stroke="#cbd5e1" />
            <text x="80" y="52" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">Client Layer</text>
            <text x="80" y="72" text-anchor="middle" font-size="9" fill="#64748b">Web Portals &amp; Mobile</text>
            <text x="80" y="88" text-anchor="middle" font-size="9" fill="#0a74cc">Role-Scoped UI</text>

            <path d="M 150 65 L 188 65" stroke="#0a74cc" stroke-width="2" />
            <polygon points="188,61 196,65 188,69" fill="#0a74cc" />

            <rect x="196" y="20" width="150" height="90" rx="10" fill="#080d1a" />
            <text x="271" y="52" text-anchor="middle" font-size="11" font-weight="700" fill="#ffffff">API &amp; Domain Core</text>
            <text x="271" y="72" text-anchor="middle" font-size="9" fill="#94a3b8">Auth, RBAC &amp; Validation</text>
            <text x="271" y="88" text-anchor="middle" font-size="9" fill="#d2ff3a">Business Logic Engine</text>

            <path d="M 346 65 L 384 65" stroke="#0a74cc" stroke-width="2" />
            <polygon points="384,61 392,65 384,69" fill="#0a74cc" />

            <rect x="392" y="20" width="135" height="90" rx="10" fill="#ffffff" stroke="#cbd5e1" />
            <text x="459" y="52" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">Data &amp; Ledger</text>
            <text x="459" y="72" text-anchor="middle" font-size="9" fill="#64748b">PostgreSQL &amp; Audit</text>
            <text x="459" y="88" text-anchor="middle" font-size="9" fill="#0a74cc">Encrypted Vault</text>

            <path d="M 527 65 L 555 65" stroke="#0a74cc" stroke-width="2" />
            <polygon points="555,61 563,65 555,69" fill="#0a74cc" />

            <rect x="563" y="20" width="107" height="90" rx="10" fill="#eff6ff" stroke="#93c5fd" />
            <text x="616" y="55" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0a74cc">External APIs</text>
            <text x="616" y="74" text-anchor="middle" font-size="8.5" fill="#334155">ERP, Payments,</text>
            <text x="616" y="88" text-anchor="middle" font-size="8.5" fill="#334155">Webhooks &amp; BI</text>
          </g>
        </svg>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 5: DATA & BUSINESS INTELLIGENCE -->
<section class="sheet soft">
  {crop_marks()}
  {chrome("05", "Data & Business Intelligence")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Core Service 02</div>
        <h2 class="page-title">Data &amp; Business Intelligence</h2>
        <p class="lead">
          We transform scattered spreadsheets, databases, and operational logs into governed analytics environments and automated financial reporting systems.
        </p>
      </div>

      <div class="grid-2" style="gap:5mm;">
        <div class="card">
          <div class="card-num">01 &middot; DATA ENGINEERING</div>
          <h3>Data Pipelines &amp; Architecture</h3>
          <p>Automated ETL ingestion from CSV, Excel, SQL databases, and REST APIs with validation and deduplication.</p>
        </div>
        <div class="card">
          <div class="card-num">02 &middot; VISUALIZATION</div>
          <h3>Analytics &amp; Executive Dashboards</h3>
          <p>Clear KPI tracking, multi-branch comparisons, revenue/expense trends, and interactive drill-downs.</p>
        </div>
        <div class="card">
          <div class="card-num">03 &middot; FINANCIAL REPORTING</div>
          <h3>Automated Reporting Systems</h3>
          <p>Consistent P&amp;L, Balance Sheet, Cash Flow, and scheduled PDF/Excel/CSV report distribution.</p>
        </div>
        <div class="card">
          <div class="card-num">04 &middot; DECISION SUPPORT</div>
          <h3>Forecasting &amp; Variance Analysis</h3>
          <p>Budget-versus-actual tracking, multi-currency consolidation, and scenario modeling for leadership.</p>
        </div>
      </div>

      <div class="diagram-box" style="background:#ffffff;">
        <div class="diagram-caption">Data-to-Decision Pipeline</div>
        <svg viewBox="0 0 680 124" style="width:100%;height:auto;" aria-hidden="true">
          <g font-family="Plus Jakarta Sans, sans-serif">
            <rect x="8" y="18" width="142" height="86" rx="10" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="79" y="50" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">Source Systems</text>
            <text x="79" y="70" text-anchor="middle" font-size="8.5" fill="#64748b">CSV, Excel, ERP,</text>
            <text x="79" y="84" text-anchor="middle" font-size="8.5" fill="#64748b">Postgres, MySQL, APIs</text>

            <path d="M 150 61 L 178 61" stroke="#0a74cc" stroke-width="2" />
            <polygon points="178,57 186,61 178,65" fill="#0a74cc" />

            <rect x="186" y="18" width="146" height="86" rx="10" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="259" y="50" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">ETL &amp; Validation</text>
            <text x="259" y="70" text-anchor="middle" font-size="8.5" fill="#64748b">Schema Mapping,</text>
            <text x="259" y="84" text-anchor="middle" font-size="8.5" fill="#0a74cc">Hash Deduplication</text>

            <path d="M 332 61 L 360 61" stroke="#0a74cc" stroke-width="2" />
            <polygon points="360,57 368,61 360,65" fill="#0a74cc" />

            <rect x="368" y="18" width="146" height="86" rx="10" fill="#080d1a" />
            <text x="441" y="50" text-anchor="middle" font-size="11" font-weight="700" fill="#ffffff">Analytics Core</text>
            <text x="441" y="70" text-anchor="middle" font-size="8.5" fill="#94a3b8">Ledger, FX Rates &amp;</text>
            <text x="441" y="84" text-anchor="middle" font-size="8.5" fill="#d2ff3a">KPI Aggregation</text>

            <path d="M 514 61 L 542 61" stroke="#0a74cc" stroke-width="2" />
            <polygon points="542,57 550,61 542,65" fill="#0a74cc" />

            <rect x="550" y="18" width="122" height="86" rx="10" fill="#eff6ff" stroke="#93c5fd" />
            <text x="611" y="50" text-anchor="middle" font-size="11" font-weight="700" fill="#0a74cc">Executive Output</text>
            <text x="611" y="70" text-anchor="middle" font-size="8.5" fill="#334155">Dashboards, Alerts,</text>
            <text x="611" y="84" text-anchor="middle" font-size="8.5" fill="#334155">PDF / XLSX Reports</text>
          </g>
        </svg>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 6: ARTIFICIAL INTELLIGENCE -->
<section class="sheet light">
  {crop_marks()}
  {chrome("06", "Artificial Intelligence")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Core Service 03</div>
        <h2 class="page-title">Artificial Intelligence</h2>
        <p class="lead">
          We build grounded, auditable AI capabilities that connect directly to verified business data—helping teams automate repetitive analysis, surface anomalies, and act faster.
        </p>
      </div>

      <div class="grid-2" style="gap:5mm;">
        <div class="card soft">
          <div class="card-num">01 &middot; AI INTEGRATION</div>
          <h3>AI Integration &amp; Automation</h3>
          <p>Embed intelligent document processing, classification, and natural-language querying into existing software workflows.</p>
        </div>
        <div class="card soft">
          <div class="card-num">02 &middot; WORKFLOWS</div>
          <h3>Intelligent Business Workflows</h3>
          <p>Automate routing, summarization, and operational triage while preserving human approval for critical actions.</p>
        </div>
        <div class="card soft">
          <div class="card-num">03 &middot; PREDICTIVE ML</div>
          <h3>Forecasting &amp; Anomaly Detection</h3>
          <p>Apply statistical modeling and machine learning to detect spending spikes, cash risks, and demand trends.</p>
        </div>
        <div class="card soft">
          <div class="card-num">04 &middot; DOMAIN ASSISTANTS</div>
          <h3>AI-Powered Business Applications</h3>
          <p>Build permission-aware AI assistants that answer executive questions using live, authorized organizational records.</p>
        </div>
      </div>

      <div class="card navy-card" style="padding:6mm;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4mm;">
          <span class="pill lime">Grounded AI Governance</span>
          <span style="font-size:8pt;color:#94a3b8;">Zero Fabricated Figures &middot; Auditable Outputs</span>
        </div>
        <div class="grid-3" style="gap:4mm;">
          <div style="background:rgba(255,255,255,0.05);padding:4mm;border-radius:3mm;">
            <div style="font-size:8pt;font-weight:700;color:#7fb7ff;margin-bottom:1.5mm;">1. AUTHORIZED DATA</div>
            <p style="font-size:8.2pt;color:#cbd5e1;">Queries are scoped strictly to tenant-isolated database records and user permissions.</p>
          </div>
          <div style="background:rgba(255,255,255,0.05);padding:4mm;border-radius:3mm;">
            <div style="font-size:8pt;font-weight:700;color:#d2ff3a;margin-bottom:1.5mm;">2. VERIFIED CONTEXT</div>
            <p style="font-size:8.2pt;color:#cbd5e1;">Outputs reference actual metrics, trends, and anomalies rather than ungrounded guesses.</p>
          </div>
          <div style="background:rgba(255,255,255,0.05);padding:4mm;border-radius:3mm;">
            <div style="font-size:8pt;font-weight:700;color:#7fb7ff;margin-bottom:1.5mm;">3. HUMAN CONTROL</div>
            <p style="font-size:8.2pt;color:#cbd5e1;">AI never mutates financial records autonomously without explicit approval and audit trails.</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 7: TECHNOLOGY CONSULTING -->
<section class="sheet soft">
  {crop_marks()}
  {chrome("07", "Technology Consulting")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Core Service 04</div>
        <h2 class="page-title">Technology Consulting</h2>
        <p class="lead">
          Beyond building software, Aqivo advises leadership teams on how to structure systems, modernize legacy infrastructure, and establish high-performing technical operations.
        </p>
      </div>

      <div class="grid-2" style="gap:5.5mm;">
        <div class="card">
          <div class="card-num">01 &middot; STRATEGY</div>
          <h3>Digital Transformation Strategy</h3>
          <p>Align technology investments with commercial priorities, sequencing initiatives for practical ROI and minimal operational disruption.</p>
          <ul class="bullet-list">
            <li>Build-vs-buy platform evaluation</li>
            <li>Phased modernization roadmaps</li>
          </ul>
        </div>
        <div class="card">
          <div class="card-num">02 &middot; ARCHITECTURE</div>
          <h3>Technology Architecture</h3>
          <p>Design modular, secure, cloud-ready architectures capable of supporting multi-branch scale and strict compliance.</p>
          <ul class="bullet-list">
            <li>Multi-tenant database &amp; API design</li>
            <li>Security, encryption &amp; isolation blueprints</li>
          </ul>
        </div>
        <div class="card">
          <div class="card-num">03 &middot; ASSESSMENT</div>
          <h3>Systems Assessment &amp; Optimization</h3>
          <p>Audit existing applications, databases, and workflows to eliminate bottlenecks, reduce manual work, and improve reliability.</p>
          <ul class="bullet-list">
            <li>Performance &amp; query optimization</li>
            <li>Data quality &amp; integration audits</li>
          </ul>
        </div>
        <div class="card">
          <div class="card-num">04 &middot; ENABLEMENT</div>
          <h3>Team &amp; Infrastructure Setup</h3>
          <p>Establish CI/CD workflows, observability, documentation, and technical standards so your organization scales confidently.</p>
          <ul class="bullet-list">
            <li>Deployment pipelines &amp; monitoring</li>
            <li>Engineering standards &amp; handoff readiness</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 8: INDUSTRIES WE SERVE -->
<section class="sheet light">
  {crop_marks()}
  {chrome("08", "Industries We Serve")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Sector Expertise</div>
        <h2 class="page-title">Industries We Serve</h2>
        <p class="lead">
          Aqivo applies adaptable software, data, and AI architectures across sectors where operational accuracy, visibility, and speed matter most.
        </p>
      </div>

      <div class="grid-2" style="gap:4.5mm;">
        <div class="card soft">
          <div class="card-num">01</div>
          <h3>Financial Services</h3>
          <p>Automated financial reporting, ledger integrity, reconciliation workflows, risk alerts, and executive analytics.</p>
        </div>
        <div class="card soft">
          <div class="card-num">02</div>
          <h3>Retail &amp; E-Commerce</h3>
          <p>Digital storefronts, inventory management, order workflows, customer CRM, and multi-channel sales intelligence.</p>
        </div>
        <div class="card soft">
          <div class="card-num">03</div>
          <h3>Real Estate &amp; Property</h3>
          <p>Centralized portfolio management, tenant &amp; lease tracking, rent operations, and property yield analytics.</p>
        </div>
        <div class="card soft">
          <div class="card-num">04</div>
          <h3>Logistics &amp; Supply Chain</h3>
          <p>Operational visibility, multi-branch coordination, vendor tracking, and automated exception reporting.</p>
        </div>
        <div class="card soft">
          <div class="card-num">05</div>
          <h3>Education &amp; Training</h3>
          <p>Learning portals, administrative systems, student/cohort tracking, and institutional performance dashboards.</p>
        </div>
        <div class="card soft">
          <div class="card-num">06</div>
          <h3>Healthcare</h3>
          <p>Appointment booking workflows, operational portals, structured record handling, and secure service coordination.</p>
        </div>
      </div>

      <div class="card navy-card" style="padding:5mm 6mm;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div class="card-num" style="margin-bottom:1mm;">07 &middot; PROFESSIONAL SERVICES</div>
          <h3 style="margin-bottom:1mm;">Advisory, Legal, Engineering &amp; Agencies</h3>
          <p>Client portals, project &amp; billing intelligence, departmental budgeting, and automated executive reporting.</p>
        </div>
        <span class="pill lime" style="flex-shrink:0;margin-left:6mm;">Cross-Industry Core</span>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 9: OUR APPROACH -->
<section class="sheet soft">
  {crop_marks()}
  {chrome("09", "Our Approach")}
  <div class="trim-area">
    <div class="page-body">
      <div>
        <div class="eyebrow"><span class="dot"></span> Delivery Methodology</div>
        <h2 class="page-title">Our Five-Stage Approach</h2>
        <p class="lead">
          We follow a structured, transparent engineering methodology that reduces delivery risk and keeps business outcomes at the center of every milestone.
        </p>
      </div>

      <div style="display:flex;flex-direction:column;gap:4mm;">
        <div class="step-row">
          <div class="step-badge">01 &middot; DISCOVER</div>
          <div>
            <h3 style="font-size:11pt;margin-bottom:1mm;">Understand Business Needs</h3>
            <p style="font-size:8.8pt;color:#475569;line-height:1.5;">Map current workflows, data sources, operational bottlenecks, and compliance requirements with key stakeholders.</p>
          </div>
        </div>
        <div class="step-row">
          <div class="step-badge">02 &middot; STRATEGIZE</div>
          <div>
            <h3 style="font-size:11pt;margin-bottom:1mm;">Define the Technology Roadmap</h3>
            <p style="font-size:8.8pt;color:#475569;line-height:1.5;">Establish system architecture, data schemas, integration boundaries, security controls, and phased delivery milestones.</p>
          </div>
        </div>
        <div class="step-row">
          <div class="step-badge">03 &middot; ENGINEER</div>
          <div>
            <h3 style="font-size:11pt;margin-bottom:1mm;">Design and Build Solutions</h3>
            <p style="font-size:8.8pt;color:#475569;line-height:1.5;">Develop clean, modular software, ETL pipelines, and AI workflows backed by automated testing and peer review.</p>
          </div>
        </div>
        <div class="step-row">
          <div class="step-badge">04 &middot; IMPLEMENT</div>
          <div>
            <h3 style="font-size:11pt;margin-bottom:1mm;">Deploy and Integrate Systems</h3>
            <p style="font-size:8.8pt;color:#475569;line-height:1.5;">Roll out into production with database migrations, encrypted credentials, team onboarding, and zero-disruption cutovers.</p>
          </div>
        </div>
        <div class="step-row" style="border-color:#0a74cc;background:#eff6ff;">
          <div class="step-badge" style="background:#0a74cc;color:#ffffff;">05 &middot; OPTIMIZE</div>
          <div>
            <h3 style="font-size:11pt;margin-bottom:1mm;color:#0f172a;">Monitor, Improve and Scale</h3>
            <p style="font-size:8.8pt;color:#334155;line-height:1.5;">Track system health, refine analytics and AI accuracy, and evolve capabilities as your organization grows.</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- PAGE 10: CONTACT & CLOSING -->
<section class="sheet navy">
  {crop_marks()}
  <svg viewBox="0 0 216 303" style="position:absolute;inset:0;width:100%;height:100%;opacity:0.28;" aria-hidden="true">
    <defs>
      <radialGradient id="g3" cx="25%" cy="25%" r="60%">
        <stop offset="0%" stop-color="#0a74cc" stop-opacity="0.65" />
        <stop offset="100%" stop-color="#080d1a" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="216" height="303" fill="url(#g3)" />
    <g stroke="#38bdf8" stroke-opacity="0.2" stroke-width="0.35" fill="none">
      <circle cx="45" cy="240" r="45" />
      <circle cx="45" cy="240" r="80" />
      <circle cx="45" cy="240" r="115" />
    </g>
  </svg>
  <div class="trim-area cover" style="position:relative;z-index:2;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <img src="{logo_white_uri}" alt="AQIVO" style="height:10mm;width:auto;" />
      <span style="font-size:8pt;letter-spacing:0.16em;text-transform:uppercase;color:#94a3b8;font-weight:600;">10 / Contact &amp; Closing</span>
    </div>

    <div style="margin-top:auto;margin-bottom:auto;">
      <span class="pill lime" style="margin-bottom:6mm;">Partner With Aqivo</span>
      <h1 style="font-size:38pt;font-weight:700;line-height:1.06;color:#ffffff;margin-bottom:6mm;">
        Let&rsquo;s Build<br />
        <span style="color:#d2ff3a;">What&rsquo;s Next.</span>
      </h1>
      <p style="font-size:11pt;line-height:1.65;color:#cbd5e1;max-width:146mm;margin-bottom:12mm;">
        Whether you are launching a new software platform, consolidating multi-branch financial intelligence, or modernizing enterprise systems, Aqivo is ready to help you engineer what comes next.
      </p>

      <div class="grid-2" style="gap:6mm;max-width:155mm;">
        <div style="background:rgba(255,255,255,0.06);border:0.3mm solid rgba(255,255,255,0.14);border-radius:4mm;padding:6mm;">
          <div style="font-size:7.5pt;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#7fb7ff;margin-bottom:2mm;">Website</div>
          <div style="font-size:13pt;font-weight:700;color:#ffffff;">aqivo.shop</div>
          <div style="font-size:8.5pt;color:#94a3b8;margin-top:1.5mm;">Products, solutions &amp; consultation requests</div>
        </div>
        <div style="background:rgba(255,255,255,0.06);border:0.3mm solid rgba(255,255,255,0.14);border-radius:4mm;padding:6mm;">
          <div style="font-size:7.5pt;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#d2ff3a;margin-bottom:2mm;">Email</div>
          <div style="font-size:12pt;font-weight:700;color:#ffffff;">petergatitu61@gmail.com</div>
          <div style="font-size:8.5pt;color:#94a3b8;margin-top:1.5mm;">Proposals, partnerships &amp; enterprise enquiries</div>
        </div>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;border-top:0.3mm solid rgba(255,255,255,0.16);padding-top:6mm;font-size:8pt;color:#94a3b8;">
      <span>AQIVO &mdash; Engineering Intelligence. Building Possibilities.</span>
      <span>aqivo.shop</span>
    </div>
  </div>
</section>

</body>
</html>
"""


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "aqivo-company-profile.html").write_text(build_html(print_bleed=False), encoding="utf-8")
    (OUT_DIR / "aqivo-company-profile-print.html").write_text(build_html(print_bleed=True), encoding="utf-8")
    print(f"Wrote HTML sources in {OUT_DIR}")


if __name__ == "__main__":
    main()
