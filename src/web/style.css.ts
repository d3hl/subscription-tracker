export const css = `
:root {
  color-scheme: light dark;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0 auto;
  max-width: 60rem;
  padding: 1.5rem;
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  line-height: 1.5;
  color: #1c1c1c;
  background: #ffffff;
}

a {
  color: #0b5cad;
}

nav {
  display: flex;
  gap: 1rem;
  align-items: baseline;
  border-bottom: 1px solid #d5d5d5;
  padding-bottom: 0.75rem;
  margin-bottom: 1.5rem;
}

nav .brand {
  font-weight: 700;
  margin-right: auto;
}

h1,
h2 {
  line-height: 1.2;
}

.total {
  font-size: 1.25rem;
}

table {
  width: 100%;
  border-collapse: collapse;
  margin: 1rem 0;
}

th,
td {
  text-align: left;
  padding: 0.4rem 0.5rem;
  border-bottom: 1px solid #e2e2e2;
}

th {
  font-size: 0.85rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.inactive {
  color: #767676;
  opacity: 0.55;
}

.upcoming {
  padding-left: 1.1rem;
}

.upcoming .warning {
  font-weight: 600;
}

.categories {
  padding-left: 1.1rem;
}

form {
  display: grid;
  gap: 0.75rem;
  max-width: 32rem;
  margin-bottom: 1.5rem;
}

form label {
  display: grid;
  gap: 0.25rem;
  font-weight: 600;
}

form input,
form select,
form textarea {
  font: inherit;
  padding: 0.4rem;
  border: 1px solid #b9b9b9;
  border-radius: 4px;
  background: #ffffff;
  color: inherit;
}

form button {
  font: inherit;
  padding: 0.45rem 0.9rem;
  border: 1px solid #0b5cad;
  border-radius: 4px;
  background: #0b5cad;
  color: #ffffff;
  cursor: pointer;
}

.actions {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.actions form {
  margin: 0;
}

.actions form button {
  background: #ffffff;
  color: #1c1c1c;
  border-color: #b9b9b9;
}

.error {
  color: #b3261e;
  margin: 0;
  font-weight: 400;
}

@media (prefers-color-scheme: dark) {
  body {
    color: #e8e8e8;
    background: #17191c;
  }

  a {
    color: #7cb7ff;
  }

  nav {
    border-bottom-color: #3a3f45;
  }

  th,
  td {
    border-bottom-color: #3a3f45;
  }

  .inactive {
    color: #9a9a9a;
  }

  form input,
  form select,
  form textarea {
    background: #22262b;
    border-color: #4a5058;
  }

  .actions form button {
    background: #22262b;
    color: #e8e8e8;
    border-color: #4a5058;
  }

  .error {
    color: #ff8a80;
  }
}
`;
