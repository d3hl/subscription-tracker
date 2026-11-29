export const css = `
:root {
  color-scheme: light;
  --color-bg: #f3f5f9;
  --color-surface: #ffffff;
  --color-surface-alt: #eef1f6;
  --color-border: #d8dee8;
  --color-input-border: #d8dee8;
  --color-text: #171c26;
  --color-muted: #667085;
  --color-accent: #1f7f66;
  --color-on-accent: #ffffff;
  --color-accent-soft: #e3f4ee;
  --color-warning: #9a5b00;
  --color-warning-bg: #fff3dc;
  --color-danger: #b3261e;
  --color-danger-bg: #fdecea;
  --color-success: #157347;
  --color-success-bg: #e3f4ee;
  --cat-0: #5cc4a6;
  --cat-1: #f1b24a;
  --cat-2: #8cbde0;
  --cat-3: #c98bbb;
  --cat-4: #5e6458;
  --radius: 12px;
  --control-height: 2.25rem;
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-5: 1.5rem;
  --space-6: 2rem;
  --text-xs: 0.75rem;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-lg: 1.25rem;
  --text-xl: 1.75rem;
  --text-2xl: 2.25rem;
}

@media (prefers-color-scheme: dark) {
:root:not([data-theme]) {
  color-scheme: dark;
  --color-bg: #131512;
  --color-surface: #1b1e1a;
  --color-surface-alt: #242822;
  --color-border: #343a31;
  --color-input-border: #6c7366;
  --color-text: #eef0ec;
  --color-muted: #9ba096;
  --color-accent: #5cc4a6;
  --color-on-accent: #131512;
  --color-accent-soft: #2a3a31;
  --color-warning: #f1b24a;
  --color-warning-bg: #3a2b12;
  --color-danger: #ff8a80;
  --color-danger-bg: #3d1b18;
  --color-success: #5cc4a6;
  --color-success-bg: #1b3a31;
  --cat-0: #5cc4a6;
  --cat-1: #f1b24a;
  --cat-2: #8cbde0;
  --cat-3: #c98bbb;
  --cat-4: #5e6458;
}
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --color-bg: #131512;
  --color-surface: #1b1e1a;
  --color-surface-alt: #242822;
  --color-border: #343a31;
  --color-input-border: #6c7366;
  --color-text: #eef0ec;
  --color-muted: #9ba096;
  --color-accent: #5cc4a6;
  --color-on-accent: #131512;
  --color-accent-soft: #2a3a31;
  --color-warning: #f1b24a;
  --color-warning-bg: #3a2b12;
  --color-danger: #ff8a80;
  --color-danger-bg: #3d1b18;
  --color-success: #5cc4a6;
  --color-success-bg: #1b3a31;
  --cat-0: #5cc4a6;
  --cat-1: #f1b24a;
  --cat-2: #8cbde0;
  --cat-3: #c98bbb;
  --cat-4: #5e6458;
}

:root[data-theme="light"] {
  color-scheme: light;
  --color-bg: #f3f5f9;
  --color-surface: #ffffff;
  --color-surface-alt: #eef1f6;
  --color-border: #d8dee8;
  --color-input-border: #d8dee8;
  --color-text: #171c26;
  --color-muted: #667085;
  --color-accent: #1f7f66;
  --color-on-accent: #ffffff;
  --color-accent-soft: #e3f4ee;
  --color-warning: #9a5b00;
  --color-warning-bg: #fff3dc;
  --color-danger: #b3261e;
  --color-danger-bg: #fdecea;
  --color-success: #157347;
  --color-success-bg: #e3f4ee;
  --cat-0: #5cc4a6;
  --cat-1: #f1b24a;
  --cat-2: #8cbde0;
  --cat-3: #c98bbb;
  --cat-4: #5e6458;
}

* {
  box-sizing: border-box;
}

[hidden] {
  display: none !important;
}

body {
  margin: 0 auto;
  max-width: 76rem;
  padding: var(--space-6);
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  line-height: 1.5;
  color: var(--color-text);
  background: var(--color-bg);
}

a {
  color: var(--color-accent);
}

h1,
h2 {
  line-height: 1.2;
}

.money {
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum';
}

.page-header {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: var(--space-5);
}

.page-heading h1 {
  margin: 0;
  font-size: var(--text-2xl);
}

.sub-line {
  margin: var(--space-1) 0 0;
  color: var(--color-muted);
  font-size: var(--text-sm);
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.header-actions form {
  margin: 0;
}

.primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--control-height);
  padding: 0 var(--space-4);
  border: 0;
  border-radius: var(--radius);
  background: var(--color-accent);
  color: var(--color-on-accent);
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--control-height);
  padding: 0 var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-height);
  height: var(--control-height);
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  cursor: pointer;
}

.icon-button svg {
  width: 18px;
  height: 18px;
}

.icon-moon {
  display: none;
}

.icon-sun {
  display: inline;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) .icon-moon {
    display: inline;
  }

  :root:not([data-theme]) .icon-sun {
    display: none;
  }
}

:root[data-theme="dark"] .icon-moon {
  display: inline;
}

:root[data-theme="dark"] .icon-sun {
  display: none;
}

:root[data-theme="light"] .icon-moon {
  display: none;
}

:root[data-theme="light"] .icon-sun {
  display: inline;
}

.period-switch {
  display: inline-flex;
  align-items: stretch;
  height: var(--control-height);
  padding: 2px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.period-switch button {
  border: 0;
  border-radius: calc(var(--radius) - 3px);
  padding: 0 var(--space-3);
  background: transparent;
  color: var(--color-muted);
  font: inherit;
  cursor: pointer;
}

.period-switch button.active {
  background: var(--color-surface-alt);
  color: var(--color-text);
  font-weight: 600;
}

.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-5);
}

.stat {
  margin: 0;
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.stat h2 {
  margin: 0;
  color: var(--color-muted);
  font-size: var(--text-xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.stat.accent {
  border-color: transparent;
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.stat.accent h2,
.stat.accent .stat-note {
  color: inherit;
  opacity: 0.8;
}

.stat-value {
  margin: var(--space-2) 0 0;
  font-size: var(--text-xl);
  font-weight: 700;
}

.stat-note {
  margin: var(--space-1) 0 0;
  color: var(--color-muted);
  font-size: var(--text-xs);
}

.dashboard-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(18rem, 1fr);
  gap: var(--space-5);
  align-items: start;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.toolbar input,
.toolbar select {
  font: inherit;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-input-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: inherit;
}

.toolbar input {
  flex: 1 1 14rem;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  width: 100%;
}

.chip {
  border: 1px solid var(--color-border);
  border-radius: 999px;
  padding: var(--space-1) var(--space-3);
  background: var(--color-surface);
  color: var(--color-muted);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.chip.active {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-weight: 600;
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  overflow: hidden;
}

.row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto auto;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--color-border);
}

.row:last-child {
  border-bottom: 0;
}

.avatar {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 999px;
  background: var(--color-surface-alt);
  color: var(--color-text);
  font-weight: 700;
  box-shadow: inset 0 -4px 0 var(--row-cat, var(--cat-4));
}

.cat-0 {
  --row-cat: var(--cat-0);
}

.cat-1 {
  --row-cat: var(--cat-1);
}

.cat-2 {
  --row-cat: var(--cat-2);
}

.cat-3 {
  --row-cat: var(--cat-3);
}

.cat-4 {
  --row-cat: var(--cat-4);
}

.row-main {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.row-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.row-meta {
  color: var(--color-muted);
  font-size: var(--text-xs);
}

.badge {
  border-radius: 999px;
  padding: 2px var(--space-2);
  background: var(--color-surface-alt);
  color: var(--color-muted);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
}

.badge.warning {
  background: var(--color-warning-bg);
  color: var(--color-warning);
}

.badge.success {
  background: var(--color-success-bg);
  color: var(--color-success);
}

.badge.danger {
  background: var(--color-danger-bg);
  color: var(--color-danger);
}

.row-price {
  display: grid;
  gap: 2px;
  justify-items: end;
  font-weight: 600;
  white-space: nowrap;
}

.row-price s {
  color: var(--color-muted);
}

.normalised {
  display: block;
  color: var(--color-muted);
  font-size: var(--text-xs);
  font-weight: 400;
}

.row.inactive {
  color: var(--color-muted);
  opacity: 0.7;
}

.row-menu {
  position: relative;
}

.row-menu summary {
  list-style: none;
  cursor: pointer;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius);
  color: var(--color-muted);
}

.row-menu summary::-webkit-details-marker {
  display: none;
}

.menu-panel {
  position: absolute;
  right: 0;
  top: calc(100% + 4px);
  z-index: 20;
  display: grid;
  min-width: 9rem;
  padding: var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.18);
}

.menu-panel a,
.menu-panel button {
  display: block;
  width: 100%;
  border: 0;
  border-radius: var(--space-1);
  padding: var(--space-2);
  background: transparent;
  color: var(--color-text);
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.menu-panel a:hover,
.menu-panel button:hover {
  background: var(--color-surface-alt);
}

.menu-panel form {
  margin: 0;
  max-width: none;
}

.panel {
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  margin-bottom: var(--space-4);
}

.panel h2 {
  margin: 0 0 var(--space-3);
  font-size: var(--text-sm);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-muted);
}

.bar {
  display: flex;
  height: 0.75rem;
  border-radius: 999px;
  overflow: hidden;
  background: var(--color-surface-alt);
}

.bar-segment {
  display: block;
  height: 100%;
  background: var(--row-cat, var(--cat-4));
}

.legend {
  display: grid;
  gap: var(--space-2);
  margin: var(--space-3) 0 0;
  padding: 0;
  list-style: none;
}

.legend li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  gap: var(--space-2);
  align-items: center;
  font-size: var(--text-sm);
}

.dot {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 999px;
  background: var(--row-cat, var(--cat-4));
}

.legend-name {
  overflow-wrap: anywhere;
}

.legend-percent {
  color: var(--color-muted);
}

.legend-amount {
  font-variant-numeric: tabular-nums;
}

.upcoming-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.upcoming-card {
  display: grid;
  gap: 2px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.upcoming-card.warning {
  border-color: var(--color-warning);
  background: var(--color-warning-bg);
}

.upcoming-when {
  color: var(--color-muted);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: 0.05em;
}

.upcoming-card.warning .upcoming-when {
  color: var(--color-warning);
}

.upcoming-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.upcoming-price {
  font-weight: 600;
}

.upcoming-kind {
  color: var(--color-muted);
  font-size: var(--text-xs);
}

.empty {
  color: var(--color-muted);
}

.footer-note {
  margin-top: var(--space-5);
  color: var(--color-muted);
  font-size: var(--text-xs);
}

form {
  display: grid;
  gap: var(--space-3);
  max-width: 32rem;
  margin-bottom: var(--space-5);
}

form label {
  display: grid;
  gap: var(--space-1);
  font-weight: 600;
}

form input,
form select,
form textarea {
  font: inherit;
  padding: var(--space-2);
  border: 1px solid var(--color-input-border);
  border-radius: var(--space-1);
  background: var(--color-surface);
  color: inherit;
}

form button {
  font: inherit;
  cursor: pointer;
}

.actions {
  display: flex;
  gap: var(--space-3);
  align-items: center;
}

.actions form {
  margin: 0;
}

.error {
  color: var(--color-danger);
  margin: 0;
  font-weight: 400;
}

.card {
  max-width: 36rem;
  margin: 0 auto;
  padding: var(--space-5);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.card form {
  max-width: none;
  margin-bottom: 0;
}

.field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-1);
}

.field label {
  font-weight: 600;
}

.field-hint {
  margin: 0;
  color: var(--color-muted);
  font-size: var(--text-sm);
}

.field-error {
  display: inline-flex;
  gap: var(--space-1);
  align-items: center;
  margin: 0;
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.field-error-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  border-radius: 999px;
  background: var(--color-danger);
  color: var(--color-surface);
  font-size: var(--text-xs);
  font-weight: 700;
  line-height: 1;
}

[aria-invalid='true'] {
  border-color: var(--color-danger);
}

label.checkbox {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  font-weight: 600;
}

label.checkbox input[type='checkbox'] {
  width: auto;
}

.danger,
button.secondary.danger {
  color: var(--color-danger);
  border-color: var(--color-danger);
}

@media (max-width: 60rem) {
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dashboard-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
`;
