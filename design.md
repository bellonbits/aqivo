---
name: aqivo-design-system
description: Official Aqivo visual identity, typography, color tokens, light/dark surfaces, 3D curved hero carousel, asymmetric product showcases, and full-bleed SaaS analytics dashboard patterns. Copy this file as SKILL.md or reference it when building any Aqivo marketing page, product showcase, or SaaS workspace.
---

# Aqivo Design Skill & UI Specification

Use this specification whenever designing or implementing UI for **Aqivo** (marketing site, product showcases, and **Aqivo Analytics** / **Aqivo Store** / **Unitflow** SaaS workspaces).

---

## 1. Brand Positioning & Visual Tone

- **Identity**: Aqivo is a business technology, financial intelligence, and AI engineering company—clean, authoritative, high-contrast, and calm rather than noisy or generic.
- **Core Aesthetic**: Crisp white & cool slate light mode (`#f8fafc` / `#f4f5f7`), deep midnight navy dark mode (`#080d1a` / `#0b1222`), electric Aqivo blue (`#0a74cc`), and signature high-visibility lime-volt CTA accent (`#d2ff3a`).
- **Dual Mode**: Every marketing page and SaaS workspace **must** support both light mode and `html.dark` dark mode seamlessly (`@custom-variant dark (&:where(.dark, .dark *));`).

---

## 2. Color Tokens

### Brand & Accent Palette
| Token | Hex | Usage |
|---|---|---|
| `--color-brand` | `#0a74cc` | Primary brand blue, active highlights, links, featured KPI cards |
| `--color-brand-2` | `#085da6` | Hover / pressed state for brand blue |
| **Volt Lime CTA** | `#d2ff3a` (hover `#dcff63`) | Primary conversion pills (`Explore Aqivo Analytics`, `Get Started`), paired with `#0f172a` text |
| **Dark Teal Accent** | `#042a27` / `#062f2c` | Featured center showcase cards & product badges |
| **Analytics Warm Accent** | `#ff6b35` → `#e65100` | Secondary highlight KPI/chart accent in Aqivo Analytics |

### Light & Dark Surfaces
| Role | Light Mode | Dark Mode |
|---|---|---|
| Page Canvas | `#f8fafc` / `#ffffff` | `#080d1a` |
| Soft Section / Bento Canvas | `#f4f5f7` / `#f8f9fb` | `#0b1222` / `#0e1629` |
| Card Surface | `#ffffff` | `#111a2e` / `#0e1629` |
| Asymmetric Slate Card | `#dbe4e6` | `#0e1629` |
| Primary Ink | `#0f172a` | `#ffffff` / `#e2e8f0` |
| Secondary / Muted Ink | `#64748b` | `#94a3b8` |
| Hairline Border | `rgba(15, 23, 42, 0.08)` | `rgba(255, 255, 255, 0.10)` |

### Semantic Status Colors
- **Success / Active**: `#10b981` (`emerald-600` / `emerald-500/10` pill)
- **Warning / Pending**: `#f59e0b` (`amber-500` / `amber-500/10` pill)
- **Danger / Error**: `#ef4444` (`rose-600` / `rose-500/10` pill)

---

## 3. Typography & Hierarchy

Load Google Fonts (`Plus Jakarta Sans`, `Inter`, `Space Grotesk`):
- `--font-sans`: `"Plus Jakarta Sans", "Inter", "Manrope", ui-sans-serif, system-ui, sans-serif`
- `--font-editorial`: `"Space Grotesk", "Plus Jakarta Sans", "Inter", sans-serif`

Rules:
- **Headings (`h1`–`h4`)**: `font-extrabold tracking-tight` (or `font-medium tracking-[-0.03em] leading-[1.12]` for large editorial hero titles) with `text-wrap: balance`.
- **Body / Copy**: `text-xs sm:text-sm` or `15px` with `leading-relaxed` and `text-wrap: pretty`.
- **Eyebrow Badges**: Uppercase pill `text-[10px] font-bold uppercase tracking-[0.16em]`.
- **Financial Numbers**: Always format with `toLocaleString()` and clean alignment; keep labels concise above large `text-2xl font-bold` KPI figures.

---

## 4. Iconography & Motion

- **Icons**: Prefer `@heroicons/react/24/outline` (with `size-4`, `size-4.5`, or `size-5`) across all public marketing pages and Aqivo Analytics views.
- **Animation**:
  - Use **Framer Motion** (`motion.div`, `initial`, `whileInView`, `whileHover`, `viewport={{ once: true, margin: '-50px' }}`) for smooth, spring-based entrances and subtle lift-on-hover (`whileHover={{ y: -6 }}`).
  - Respect `useReducedMotion()` (`<MotionConfig reducedMotion="user">`).
  - Use **Anime.js** (`createTimeline`, `stagger`) only for subtle ambient decorative icons/particles, never fighting Framer Motion transforms on the same DOM node.

---

## 5. Signature Layout Patterns

### A. Primary Conversion Pill CTA
```tsx
<Link
  to="/analytics-suite"
  className="inline-flex items-center gap-2.5 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-5 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-sm transition active:scale-95"
>
  <span>Explore Aqivo Analytics</span>
  <span className="grid size-7 place-items-center rounded-full bg-[#0f172a] text-white">
    <ArrowUpRightIcon className="size-3.5" />
  </span>
</Link>
```

### B. 3D Cylindrical Hero Carousel (`CurvedCardCarousel`)
- **Desktop (`>= 1024px`)**: `maxVisible: 5`, `radius: 860`, `angleStep: 14.2°`, `perspective: 1150px`, `h-[240px]`.
- **Tablet (`640px–1023px`)**: `maxVisible: 3`, `radius: 600`, `angleStep: 17°`, `perspective: 960px`.
- **Mobile (`< 640px`)**: `maxVisible: 1` (3 visible cards), `radius: 245`, `angleStep: 28°`, `perspective: 680px`, `h-[205px]`, center scale `0.92`, side scale `0.76` so cards never clip awkwardly on 375px screens.
- Cards sit on a convex cylinder arc: `x = sin(θ) * radius`, `z = (cos(θ) - 1) * radius + zOffset`, `rotateY = θ`.

### C. Product Showcase — 3-Column Asymmetric Peeking Cards
Used on `/products` for **Aqivo Store**, **Unitflow**, and **Aqivo Analytics**:
- **Left Card**: `rounded-tl-2xl rounded-tr-xl rounded-br-xl rounded-bl-[44px] bg-[#dbe4e6] dark:bg-[#0e1629]` with `tilt="left"`.
- **Center Featured Card**: `rounded-xl bg-[#042a27] dark:bg-[#0b1f3a] text-white` with `tilt="none"`.
- **Right Card**: `rounded-tl-xl rounded-tr-[44px] rounded-br-xl rounded-bl-2xl bg-[#dbe4e6] dark:bg-[#0e1629]` with `tilt="right"`.
- Inside each card: circular icon badge (`size-9 rounded-full bg-[#0a74cc] text-white`), bold title, concise 2-line description, and a bottom-anchored `PeekingPassCard`.

### D. Aqivo Analytics Full-Bleed SaaS Shell (`AnalyticsLayout`)
- **Full-Width, Full-Height**: `min-h-screen w-full bg-[#f8f9fb] dark:bg-[#0b1222] flex flex-col` (never wrap the app shell in a centered card).
- **Top Navigation Bar**: Brand logo + `ANALYTICS` pill on the left; centered floating pill nav (`Overview`, `Financials`, `Commercial`, `Forecast & AI`, `Enterprise`, `Organization`, `Data & ETL`) with `bg-[#0f172a] text-white` active pill; search, alerts, and user profile pill on the right.
- **Left Icon Rail**: Narrow `w-16` vertical rail with theme switcher (`SunIcon` / `MoonIcon`) at top, module icons in the middle, and support/exit icons at the bottom.
- **Bento Cards**: `rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm`.

---

## 6. Guardrails & Integrity Rules

1. **No Fake Proof**: Never invent fake client logos, fabricated testimonials, or unverified metrics/certifications.
2. **Real Data Only in Dashboards**: All KPIs, charts, statements, and tables must bind to live API data or empty-state guidance.
3. **Mobile-First Verification**: Check narrow viewports (`375px`) for horizontal overflow, button wrapping, and 3D transform clipping before shipping.
4. **Accessibility & Performance**: Semantic HTML, clear contrast in both light and dark modes, `aria-label` on icon-only buttons, and `tsc -b && vite build` passing with zero errors.
