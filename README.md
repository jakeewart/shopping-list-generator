# Recipe Shopping List Generator

## Overview

A self-hosted app for selecting recipes from a personal collection and automatically generating an aggregated shopping list. When finished, the list can be exported as Markdown (or another custom format). Saved lists are stored per account so they can be looked back on later.

---

## Key Decisions

### Language: Python

- Faster to build and has a strong ecosystem for text/Markdown export
- The app is I/O-bound and simple, so Rust's performance isn't needed
- Rust would only make sense if the goal is specifically to learn it

### Platform: Web app (PWA)

| Factor | Web App | iOS App |
|---|---|---|
| Use on phone | Yes, via browser | Yes, native |
| Use on desktop | Yes | Only via Mac ecosystem |
| Build speed | Much faster | Slower |
| Distribution | Just a link | App Store / TestFlight / sideload |
| Offline use | Possible with PWA | Native support |
| Effort | Low | Higher |

- Works on phone and desktop, can be installed to the home screen, and can work offline
- No App Store gatekeeping
- Can be wrapped or rebuilt natively later if needed

### Suggested Stack

| Component | Choice |
|---|---|
| Backend | Python + FastAPI (or Flask) |
| Frontend | Simple HTML/JS or HTMX |
| Database | SQLite (PostgreSQL if user accounts and concurrency grow) |
| Auth | Cloudflare Access in front of the app |
| Reverse proxy | Nginx Proxy Manager or Caddy |
| Deployment | Docker Compose on Unraid |
| Export | Markdown generated in Python, downloaded as `.md` |

> Fastest prototype option: Streamlit handles the UI for you, at the cost of less UI control.

---

## Security and Hosting (to sort later)

### Access control

- **Cloudflare Tunnel + Cloudflare Access** is the ideal setup for a self-hosted app
  - No open ports on the router
  - Login via Google, GitHub, email OTP, etc.
  - Free tier supports up to 50 users
  - WAF, DDoS protection and automatic TLS at the proxy level
- Alternative: app-level auth (HTTP Basic Auth, or OAuth via `authlib`)

### Threat model

- Recipes and shopping lists are low-value data
- Bigger real-world risks: exposed admin interfaces, default credentials, unpatched dependencies

### Segregating the data on Unraid

```
Unraid
├── App container (Python web app)
│   └── Only talks to the database container
│   └── No direct access to the Array
├── Database container (PostgreSQL, SQLite, or MariaDB)
│   └── Data volume on a dedicated Unraid share
│   └── Isolated from everything except the app container
└── Reverse proxy container (Nginx Proxy Manager / Traefik / Caddy)
    └── Handles HTTPS and Cloudflare Access
```

Key tactics:

- Dedicated database container (or a SQLite file in the app's own volume)
- Dedicated Unraid share for the data, e.g. `appdata-recipes`, separate from personal data
- Dedicated Docker network, with the database not on host networking and its port not exposed publicly
- App container mounts only what it needs, read-only where possible
- Credentials passed via environment variables, not hardcoded

Blast radius if the app is compromised:

| Scenario | Outcome |
|---|---|
| Web app exploited | Attacker can read/alter shopping lists and recipes |
| Database credentials leaked | Attacker can read/modify that database only |
| Container escape | Limited by Docker hardening, and they still need to get past Unraid share permissions |

Extra hardening:

- Don't run the app as root inside the container
- Keep images updated
- Disable unused features in the app and database
- Back up the database share independently

---

## Build Plan

### Phase 1: Project Setup

- [ ] Choose stack and scaffold the project
  - Python + FastAPI backend
  - Simple HTML/JS frontend
  - SQLite database
  - Docker / Docker Compose for later Unraid deployment
- [ ] Create repository and basic structure

```
recipe-shopping-list/
├── app/
│   ├── main.py
│   ├── models.py
│   ├── crud.py
│   ├── database.py
│   └── templates/
│       ├── index.html
│       └── list.html
├── static/
│   ├── style.css
│   └── app.js
├── recipes/
│   └── (initial recipe JSON/YAML files)
├── data/
│   └── shopping_list.db
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
└── README.md
```

- [ ] Set up virtual environment and dependencies
  - FastAPI, Uvicorn, Jinja2, SQLAlchemy, Pydantic

### Phase 2: Backend Core

- [ ] Create database layer
  - Models: `Recipe`, `Ingredient`, `ShoppingList`, `ShoppingListItem`
  - SQLite connection and migrations
- [ ] Build CRUD for recipes
  - Add, edit, delete, list
  - Seed initial recipes from JSON/YAML files
- [ ] Build shopping list logic
  - Create a shopping list session
  - Select recipes and aggregate ingredients
  - Combine duplicate ingredients by unit
  - Mark items as acquired / optional / manual
- [ ] Build export logic
  - Generate Markdown shopping list in the chosen format
  - Provide a download endpoint

### Phase 3: Frontend UI

- [ ] Build main page
  - Recipe list with checkboxes
  - Selected recipes preview
  - "Create shopping list" button
- [ ] Build shopping list page
  - Show aggregated ingredients
  - Editable quantities and notes
  - Add custom items
  - Export / Done button
- [ ] Add simple styling
  - Clean, mobile-friendly layout
  - No framework unless wanted

### Phase 4: Deployment

- [ ] Containerise the app
  - Dockerfile
  - `docker-compose.yml` with a volume for SQLite
- [ ] Run on Unraid
  - Map the data directory to a dedicated share
  - Set up reverse proxy for HTTPS
  - Add Cloudflare Access login gate

### Phase 5: Polish

- [ ] Add tests and validation
- [ ] Add backup notes for the database share
- [ ] Write final README