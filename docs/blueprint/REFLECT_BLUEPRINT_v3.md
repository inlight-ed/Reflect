# Reflect — Master UI/UX & Product Roadmap Blueprint v3

**Version:** 3.0  
**Updated:** 20 November 2026  
**Status:** Master roadmap / source of truth  
**Scope:** Frontend product experience, visual system, interaction patterns, data presentation, screen migration, quality and UX maturity

---

## 1. Purpose

Blueprint v3 consolidates the previous redesign blueprint and the wider product-experience gaps into one roadmap. It is the single planning reference for future UI/UX work on Reflect.

This is not a mandate to rebuild the product from scratch. It is a controlled evolution of the existing application: preserve what works, identify gaps, standardize patterns, and migrate incrementally.

### Product direction

**Quiet Technical Premium** — data-first, restrained, dense but readable, precise, calm, and trustworthy.

Reflect should feel like a professional analytical workspace rather than a generic dashboard template. Its interface should prioritize decisions and data over decoration.

### Priority hierarchy

1. Reliability
2. Consistency
3. UX clarity and interaction quality
4. Information hierarchy
5. Scalability
6. Visual polish

---

## 2. Non-negotiable guardrails

Unless a task explicitly scopes and approves these changes, redesign work must not alter:

- Backend services, API contracts, data models, or integrations
- Business logic, analytical formulas, KPI definitions, or calculation behavior
- Authentication, authorization, permissions, or access-control behavior
- Routing semantics or existing feature behavior
- Data fetching semantics, caching, refresh rules, or retry logic
- Existing user workflows and outputs

Do not replace, simplify, mock, hardcode, or silently reinterpret real data to make a screen easier to design.

### Required working approach

- Inspect the existing implementation before changing it.
- Reuse existing tokens, shared components, and established patterns whenever practical.
- Make changes in small, reviewable PRs with explicit scope.
- Avoid unrelated cleanup or refactoring.
- Keep existing functionality available unless a removal is explicitly approved.
- If a design improvement requires a behavior change, document it as a separate proposal rather than implementing it implicitly.
- Report limitations, assumptions, and any unverified states honestly.

---

## 3. Design references and interpretation

Reference products inform principles; they are not templates to copy.\n

### Linear — structure and restraint
- Calm dark workspace and neutral surfaces
- Compact navigation and controls
- Fine separators and clear hierarchy
- Subtle, purposeful interaction states
- Dense information presented without visual noise

### Vercel — technical clarity
- Clean information structure
- Precise typography and spacing
- Strong contrast between content levels
- Minimal decorative UI

### Steep — analytical storytelling
- Purposeful data visualization
- Contextual presentation of analytical signals
- Clear relationship between insight and action

### Cursor — selective comfort cues
- Comfortable spacing and neutral surfaces
- Use selectively; do not transplant its full visual language

### Refero — pattern discovery
- Use as a source of interaction and layout inspiration
- Evaluate patterns against Reflect's data-heavy workflows before adopting

### Reference rule
For each adopted pattern, explain what problem it solves in Reflect. Avoid copying logos, brand-specific shapes, proprietary illustrations, marketing copy, or signature visual motifs.


---

## 4. Visual language

### 4.1 Surface hierarchy
Use a small, predictable set of surface levels:

1. **Canvas** — main application background
2. **Surface** — standard panels, sections, tables, chart regions
3. **Raised / Overlay** — popovers, menus, dialogs, floating controls
4. **Border / Divider** — separation and structure, not decoration

Avoid stacking cards inside cards without a real grouping reason. Prefer layout, spacing, headings, and fine dividers. Cards are appropriate only when they provide meaningful grouping, containment, interaction, or context.

### 4.2 Typography
- Audit the existing typeface and tokens before introducing new fonts.
- Use the established font system consistently; Inter or an equivalent is a benchmark only if already present or intentionally adopted.
- Define a restrained hierarchy for page titles, section headings, body, labels, metadata, and numeric data.
- Use tabular numerals for comparable metrics where supported.
- Keep monospace for technical metadata, IDs, timestamps, provenance, or code-like content.
- Do not shrink text solely to imitate a reference.

### 4.3 Color roles
- Neutral colors carry the interface hierarchy.
- Accent color is reserved for actions, focus, and brand identity.
- Semantic colors communicate meaningful states: success, warning, error, and information.
- Chart colors must have stable semantic roles and remain distinguishable.
- Do not use red/green as the only signal of business direction or status.
- Validate contrast and color-blind accessibility.
- Avoid introducing arbitrary local colors.

### 4.4 Spacing and density
- Use consistent spacing tokens.
- Dense analytical layouts must remain legible and scannable, not cramped.
- Establish spacing rules for page header, controls, sections, charts, tables, and metadata.
- Optimize for information hierarchy before adding whitespace.
- Avoid oversized marketing-style whitespace in operational screens.

### 4.5 Radius, borders, and elevation
- Radius is role-based, not universal.
- A 12px radius may be a reference ceiling for larger panels, not a mandatory value.
- Use fine borders and subtle surface contrast for most analytical regions.
- Shadows are reserved mainly for overlays and raised elements.
- Do not add glow or heavy elevation to routine operational UI.

### 4.6 Icons and controls
- Use a consistent icon family and sizing system.
- Icons should communicate function, not decorate.
- Controls must have coherent hover, focus, active, disabled, loading, and selected states.
- Pill-shaped controls are used only where the shape and semantics justify them.

### 4.7 Motion
- Motion should clarify state changes, feedback, or spatial relationships.
- Define consistent duration/easing tokens if motion is used.
- Respect reduced-motion preferences.
- Avoid elaborate transitions for routine navigation or data refresh.

---

## 5. Information architecture and navigation

Review navigation against real user scenarios and the product's analytical mental model.

### Audit goals
- Every route has a clear purpose and place in navigation.
- Related analytical workflows are grouped logically.
- Primary destinations are easy to discover.
- Secondary or utility destinations do not compete with core workflows.
- Navigation labels are clear and consistent.
- Current route and navigation state are obvious.

### UX patterns to evaluate
- Global search / quick navigation, if useful and supported by the product scope
- Keyboard shortcuts and discoverability
- Contextual actions
- Breadcrumbs where hierarchy benefits from them
- Workspace or project context retention
- Navigation behavior on narrower viewports

Do not add navigation features simply because other products have them. Confirm that they solve a Reflect use case.

---

## 6. Interaction system

Define consistent reusable patterns before implementing them across screens.

### 6.1 Filters
- Clear distinction between available and applied filters
- Visible applied-filter state
- Clear/reset behavior
- Consistent dropdown, chip, date-range, and search interactions
- Preserve filter context where expected
- Saved filters/views only if product requirements justify them

### 6.2 Tables and lists
- Sorting and sort indicators
- Filtering and search
- Column sizing and overflow
- Sticky headers where useful
- Row density options only if they can be maintained consistently
- Selection and bulk actions, when supported
- Pagination or virtualized behavior consistent with current implementation
- Numeric, currency, percentage, date, and unit formatting
- Empty, loading, partial, and error states
- Row-level actions and drill-down behavior

### 6.3 Dialogs, drawers, and contextual panels
- Use dialogs for focused tasks requiring interruption or confirmation.
- Use drawers/side panels when context should remain visible.
- Preserve the originating screen and context when closing.
- Define consistent focus, dismissal, escape-key, and keyboard behavior.
- Avoid nested modal stacks unless unavoidable.

### 6.4 Feedback and actions
- Provide clear confirmation for successful actions.
- Provide actionable errors and recovery where possible.
- Define recommendation feedback only if the product has a real feedback workflow.
- Avoid feedback mechanisms that collect data but have no defined use.

### 6.5 Selection and state persistence
Audit which state should persist across navigation or sessions:
- Period/date range
- Filters
- Sorting
- Selected workspace/entity
- Panel or column preferences
- Density preferences
- Saved views (if supported)

Persistence must be intentional, documented, and consistent. Do not introduce persistence or storage changes as an incidental UI refactor.

---

## 7. Analytics UI standards

Analytics is the core of Reflect. Charts, tables, KPI blocks, and recommendations must share predictable presentation rules.

### 7.1 KPI and metric blocks
- Metric label, value, unit, and context are clear.
- Comparison period and delta are unambiguous.
- Positive/negative direction is based on metric semantics, not color alone.
- Loading, unavailable, stale, estimated, and partial values are distinct.
- Avoid unnecessary KPI cards or duplicate information.

### 7.2 Charts
Define consistent rules for:
- Chart type selection and when each type is appropriate
- Series color assignment and meaning
- Axis labels, ticks, scale, and units
- Legends and series visibility
- Tooltip content and precision
- Period comparison and baseline display
- Missing data, gaps, zero values, and outliers
- Responsive behavior and minimum readable chart size
- Loading and empty states
- Accessible descriptions and non-color cues

Charts should answer a specific question. Avoid chart decoration that does not improve interpretation.

### 7.3 Data tables
Define a shared table standard for:
- Header hierarchy and alignment
- Row height and density
- Numeric alignment and formatting
- Sorting, filters, and column resizing (where supported)
- Sticky headers and columns (where justified)
- Horizontal overflow and responsive fallback
- Row selection and actions
- Pagination / virtualization consistency
- Empty, loading, error, and partial-data states

### 7.4 Trust and provenance
Data trust cues should be contextual, close to the affected data:
- Source
- Last update / freshness
- Period covered
- Calculation or assumption context
- Confidence or estimated status, when actually available
- Partial coverage or unavailable source

Do not fabricate confidence scores or provenance metadata. Distinguish **zero**, **missing**, **unavailable**, **not applicable**, **stale**, **estimated**, and **partial**.

### 7.5 Recommendations and decision support
- Separate observed data from derived interpretation.
- Explain why a recommendation is presented when context is available.
- Make actions and their expected consequences clear.
- Avoid implying causality when the data only shows correlation.
- Provide drill-down paths where users need to verify a signal.

---

## 8. Common UI states and resilience

Every data-backed screen and reusable component must consider applicable states.

### State coverage
- Initial loading
- Skeleton loading (only when it improves perceived continuity and avoids layout shift)
- Empty / first-use state
- Filtered empty state
- Success state, where relevant
- Error state
- Network or timeout failure
- Source unavailable
- Partial data
- Stale data
- Background refresh
- Retry and recovery
- Disabled / permission-limited state

### State rules
- Do not convert errors into empty data.
- Do not treat missing data as zero.
- Preserve already-loaded data when safe and useful during refresh/failure.
- Retry controls must use existing retry behavior or an explicitly reviewed implementation.
- Avoid duplicate fetch/retry frameworks.
- State changes must be accessible to assistive technology.
- Reduced motion must be respected.

---

## 9. Responsive design

Responsive behavior is a layout strategy, not a simple scale-down.

### Viewports to validate
At minimum, use representative:
- Narrow mobile: 375px
- Wider mobile: 390–430px
- Tablet: around 768px
- Laptop: around 1280px
- Desktop: around 1440px and wider when supported

Exact breakpoints should be based on current layout constraints and content, not copied from reference websites.

### Responsive rules
- Prioritize the most important content when reflowing.
- Define sidebar collapse/overlay behavior.
- Ensure filters and controls remain usable.
- Tables and charts must have a planned narrow-screen behavior.
- Avoid clipped actions, unreadable labels, and accidental horizontal overflow.
- Verify dialogs, drawers, popovers, and keyboard behavior at each relevant size.

---

## 10. Accessibility baseline

Accessibility is part of implementation acceptance, not a final polish phase.

- Keyboard navigation for interactive elements
- Visible focus states
- Logical focus order
- Semantic headings and landmarks
- Accessible names and labels
- Screen-reader announcements for meaningful state changes
- Sufficient text and control contrast
- Non-color status cues
- Reduced-motion support
- Usable zoom and reflow
- Charts and complex data have accessible summaries or alternatives where feasible

Do not claim full compliance without testing. Record limitations.

---

## 11. Onboarding and product experience

Evaluate the product from the perspective of a first-time or returning user.

### Audit scenarios
- First launch
- No connected data sources
- Source connection or setup in progress
- No workspace/project/entity selected
- No historical data
- User returns after a long absence
- User encounters a new feature

### Goals
- Explain the next useful step without overwhelming the user.
- Distinguish setup requirements from optional actions.
- Avoid empty screens without guidance.
- Keep onboarding contextual and dismissible where appropriate.
- Do not invent setup steps or source capabilities.

Implement onboarding only after audit and prioritization; do not add tutorial overlays by default.

---

## 12. Preferences, saved views, and notifications

These are candidate product capabilities requiring validation, not automatic commitments.

### Preferences to audit
- Theme, if multiple themes are supported
- Density
- Date/period defaults
- Table columns and ordering
- Chart preferences
- Saved filters/views
- Workspace-specific defaults

### Notifications to audit
- Priority and severity
- Read/unread state
- Dismissal
- Persistence
- Clear user value and trigger definition

Before implementing any preference or notification, confirm its use case, persistence model, and impact on existing product behavior.

---

## 13. Localization and formatting

Audit localization and data formatting across screens:
- Currency and number formatting
- Percentages and precision
- Dates and time
- Time zone handling
- Units
- Long translated labels
- Pluralization
- Text expansion and overflow

Use existing localization infrastructure. Do not introduce new locale assumptions or change analytical meaning through formatting.


---

## 14. Performance UX

Improve perceived performance without changing underlying data semantics.

- Avoid layout shift.
- Use skeletons selectively.
- Maintain stable layouts during loading and refresh.
- Provide clear background-refresh states.
- Keep interactions responsive.
- Review large tables/charts for rendering bottlenecks.
- Avoid unnecessary animation and expensive decorative effects.
- Do not introduce caching, data-fetching, or virtualization changes without a separate technical assessment when they affect behavior.

---

## 15. Design governance

This section establishes rules to prevent UI drift as the product grows.

### Single source of truth
- Tokens and shared component styles should live in the established design-system location.
- Do not create competing token sets or parallel UI foundations.
- Document the location of the source of truth in the repository after confirming it.

### Component governance
- Reuse existing components by default.
- Create a new shared component only when it solves a recurring pattern or has a clear scope.
- Avoid screen-specific abstractions that add complexity without reuse.
- Local style deviations must be intentional and documented.

### Design change process
For significant visual or interaction changes:
1. Identify the current pattern and problem.
2. Propose the change and affected screens/components.
3. Confirm token/component implications.
4. Implement in a scoped PR.
5. Validate screenshots and relevant tests.
6. Update the design documentation when a reusable rule changes.

### UI Definition of Done
A UI change is not complete until:
- Existing tokens/shared components were considered.
- Scope and behavior are preserved or explicitly approved.
- Relevant loading, empty, error, partial, and disabled states are handled.
- Responsive behavior is checked at relevant viewports.
- Keyboard/focus and contrast were considered.
- Tests/build pass as applicable.
- Visual comparison/screenshots are reviewed for affected and neighboring screens.
- Documentation and screen migration status are updated when relevant.

### Visual review checklist
- [ ] Hierarchy is clear without excessive bold/color.
- [ ] Surface nesting is justified.
- [ ] Spacing uses established tokens.
- [ ] Typography is consistent and readable.
- [ ] Color is meaningful and contrast checked.
- [ ] Charts/tables follow shared standards.
- [ ] States are represented accurately.
- [ ] Responsive behavior is checked.
- [ ] Focus/keyboard behavior is considered.
- [ ] No unrelated UI or logic changed.

---

## 16. Screen inventory and migration management

Before broad screen migration, create and maintain a complete inventory.

### Inventory fields
- Route / screen name
- Primary user scenario
- Usage importance (if known; do not invent usage analytics)
- Data density and component complexity
- Dependencies / shared patterns
- Current UI status
- State coverage
- Responsive status
- Accessibility status
- Priority
- Migration PR / owner / notes

### Screen families
Group screens into reusable families where appropriate:
- Overview / decision dashboards
- KPI / performance analytics
- Trend and comparison views
- Data tables / catalogs
- Detail / drill-down pages
- Settings / source configuration
- Utility and support screens

### Prioritization
Use a transparent scoring approach based on impact, usage evidence (if available), complexity, dependency, risk, and readiness. Do not assume usage frequency without analytics or stakeholder evidence.

Maintain a migration matrix with statuses such as:
- Not audited
- Audited
- Planned
- In progress
- Implemented
- QA passed
- Blocked

---

## 17. Roadmap and PR sequence

The roadmap is phased, but phases can overlap only when dependencies are satisfied. Each phase should produce a reviewable artifact and clear exit criteria.

### Phase 0 — Baseline and guardrails
**Status:** Foundation/guardrails established; validate remaining evidence.

- Confirm app architecture and constraints.
- Preserve API/backend/business logic/calculations/routing/permissions.
- Record test and build baseline.
- Capture screenshots of representative routes and viewport sizes if missing.
- Identify existing design-system locations and UI conventions.

**Exit:** Current baseline is reproducible and redesign constraints are documented.

### Phase 1 — Design foundation
**Status:** Reported completed in prior roadmap; verify merged state in GitHub.

Reported PRs:
- PR #20 — B01 Design Tokens
- PR #21 — B02 UI Foundation
- PR #22 — B03 App Shell
- PR #23 — B04 Data Trust

Audit these implementations rather than rebuilding them. Validate token usage, shared components, shell consistency, and data trust patterns against actual repository code.

**Exit:** Foundation is usable, coherent, and the verified source of truth is documented.

### Phase 2 — Visual direction benchmark and governance
**Suggested next phase / PR #25 — B05.5 Visual Direction Benchmark & Integration**

Scope:
- Audit Linear, Refero, Vercel, Steep, and selectively Cursor against Reflect.
- Produce Keep / Adapt / Reject decisions grounded in the existing code.
- Audit actual tokens and components, not only reference screenshots.
- Compare App Shell and Overview screenshots.
- Refine surfaces, typography, density, hierarchy, borders, spacing, chart emphasis, and control states only where evidence shows a problem.
- Define analytics-specific layout and density rules.
- Establish design governance and UI PR gate.
- Implement a representative slice in App Shell + Overview, not a broad migration.
- Capture updated screenshots and validate neighboring screens.

**Deliverables:**
- `REFLECT_VISUAL_DIRECTION.md`
- Token/component mapping and design rules
- Keep / Adapt / Reject benchmark
- Screenshot evidence and baselines
- UI PR gate checklist

**Exit:** Visual direction is code-aligned, major decisions are resolved, reusable rules are documented, and no broad unresolved styling decisions remain.

### Phase 3 — Core Overview
**PR #24 — B07 Overview Redesign (reported open/review; verify actual status)**

Overview sections reported in scope:
- Period and source freshness
- Business KPIs
- Assumptions
- Action recommendations
- Trends and forecast
- Market signals
- Decision outcomes
- Event log

Actions:
- Review and merge only after current visual direction is validated.
- If Phase 2 identifies changes, use a focused refinement PR rather than mixing unrelated scope.
- Validate hierarchy, data trust, partial/missing/stale states, and responsiveness.
- Keep business logic unchanged.

**Exit:** Overview communicates the key signals and next actions clearly, and all represented data states are truthful.

### Phase 4 — Interaction system

Standardize reusable interaction patterns:
- Filters and applied state
- Search and navigation
- Dialogs, drawers, popovers
- Contextual actions and confirmation
- Selection and bulk actions (where supported)
- Focus, keyboard, escape/dismiss behavior
- State persistence audit
- Feedback patterns

**Deliverables:** Interaction pattern inventory, shared component updates where justified, usage guidance, representative implementation and tests.

**Exit:** Core interaction patterns are consistent across representative screens and documented for migration.

### Phase 5 — Analytics UI system

Standardize:
- KPI blocks
- Chart rules
- Data table rules
- Data formatting
- Comparisons and periods
- Drill-down
- Trust/provenance cues
- Missing/zero/partial/stale/estimated states

**Deliverables:** Analytics UI standards document, shared components/tokens where appropriate, representative chart and table implementations, test coverage.

**Exit:** Common analytics components have predictable behavior and presentation rules.

### Phase 6 — Common UI states and resilience

Cover:
- Initial loading and skeletons
- First-use and empty states
- Filtered empty states
- API/network/timeout errors
- Source unavailable
- Partial/stale data
- Background refresh
- Retry and recovery
- Disabled/permission states
- Accessible state announcements

Integrate into Overview and at least one representative data-heavy screen before rolling out widely.

**Exit:** Reusable state patterns are validated, preserve loaded data where safe, and do not misrepresent failures as empty results.

### Phase 7 — Screen inventory and migration planning

- Inventory all routes/screens.
- Map scenarios, screen families, dependencies, complexity, state coverage, responsive and accessibility status.
- Establish evidence-based priorities.
- Build and maintain migration matrix.

**Exit:** Every known screen has an audit status, priority rationale, dependencies, and migration path.

### Phase 8 — Incremental screen migration

For each screen or coherent screen family:
1. Audit current implementation and behavior.
2. Capture baseline screenshots.
3. Map existing UI to shared tokens and components.
4. Identify visual/UX gaps and edge states.
5. Implement scoped UI changes.
6. Validate responsive behavior, accessibility, states, and interactions.
7. Run relevant tests/build and visual regression review.
8. Compare neighboring screens for consistency.
9. Update migration matrix and changelog.

Use independent PRs. Avoid multi-screen mega-PRs.

**Exit:** Migrated screens meet the design and UX gates, and no regressions are introduced.

### Phase 9 — Product experience maturity

Audit and selectively implement:
- First-use onboarding and contextual setup guidance
- User preferences
- Saved filters/views
- Workspace and context persistence
- Notifications and alert experience
- Contextual actions and shortcuts
- Feedback workflows

These are discovery candidates; each feature requires a defined user problem, acceptance criteria, and implementation plan.

**Exit:** Approved product-experience features have a clear purpose, behavior, persistence model, and measurable or reviewable acceptance criteria.

### Phase 10 — Quality, accessibility, performance, and refinement

- Responsive QA across supported viewport classes
- Keyboard and focus QA
- Contrast and screen-reader checks
- Visual regression baseline coverage
- Loading and layout-shift review
- Large chart/table performance UX audit
- Localization and formatting QA
- Cross-screen consistency audit
- Remove obsolete styles only when safe and in scope
- Revisit design governance based on actual migration learnings

**Exit:** Quality checklist is complete for migrated scope, known limitations are documented, and design-system rules reflect validated patterns.

---

## 18. PR acceptance and release gate

Each UI/UX PR should include:

- [ ] Explicit scope and affected routes/components
- [ ] Baseline and before/after screenshots where visual changes are meaningful
- [ ] No unauthorized business logic, API, data, routing, or permission changes
- [ ] Existing shared tokens/components reused or deviations explained
- [ ] Loading/empty/error/partial/stale/disabled states considered as applicable
- [ ] Responsive review at relevant viewport sizes
- [ ] Keyboard/focus/accessibility review
- [ ] Tests/build completed and results recorded
- [ ] Neighboring-screen consistency checked
- [ ] No unrelated refactoring
- [ ] Migration matrix/documentation updated
- [ ] Known limitations clearly reported

### PR scope principle
A PR should be small enough to review its behavior and visual outcome with confidence. If implementation requires a broad refactor, split it into technical groundwork and UI delivery unless a single change is demonstrably safer.

---

## 19. Documentation and source of truth

Maintain these documents as implementation evolves:

- **`REFLECT_BLUEPRINT_v3.md`** — master roadmap, phases, guardrails, priorities, acceptance criteria
- **`REFLECT_VISUAL_DIRECTION.md`** — visual principles, token mapping, component rules, reference benchmark, governance
- **Screen migration matrix** — route status, priority, dependencies, PR, QA
- **Analytics UI standards** — chart/table/KPI/data presentation standards
- **Interaction pattern inventory** — filters, navigation, dialogs, actions, persistence, keyboard
- **QA / screenshot baseline index** — routes, viewports, dates/commit, regression status

Avoid duplicating rules across documents. The Blueprint owns roadmap and acceptance gates; supporting docs own detailed specifications.


---

## 20. Suggested immediate sequence

1. Verify actual GitHub PR and branch statuses (#20–#24) before treating reported statuses as current.
2. Audit the current repository foundation and existing Overview implementation.
3. Execute Phase 2 / PR #25: Visual Direction Benchmark & Integration.
4. Review PR #24 B07 Overview against the validated visual direction; merge or create focused refinements as appropriate.
5. Build the interaction pattern inventory and prioritize high-impact inconsistencies.
6. Define and implement Analytics UI standards.
7. Implement common states in Overview and one data-heavy screen.
8. Inventory all routes and establish the migration matrix.
9. Migrate remaining screens in small, prioritized PRs.
10. Audit product-experience candidates; implement only validated needs.
11. Run final quality, accessibility, responsive, performance UX, and consistency pass.

---

## 21. Success criteria

Reflect's redesign is successful when:

- The interface has a recognizable, consistent visual system without reference-product imitation.
- Data and decision context take priority over decorative containers.
- Users can distinguish current, stale, missing, partial, estimated, and unavailable data.
- Core analytical screens share predictable chart, table, KPI, and interaction behavior.
- Navigation and workflows are coherent across the product.
- Screens reflow intelligently across supported viewport sizes.
- Accessibility and state handling are part of normal implementation.
- New UI work follows design governance and does not drift.
- Migration is incremental, testable, and low-risk.
- Business logic and analytical outputs remain intact unless separately approved.

---

## 22. Final principle

**Reflect should become more coherent with every PR—not merely more polished.**

Every new screen, component, and interaction should strengthen the same product system: reliable data, clear decisions, consistent patterns, restrained visual design, and an interface that can scale without accumulating UI debt.
