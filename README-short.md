# Recipe Shopping List Generator

Self-hosted web app for picking recipes and generating an aggregated Markdown shopping list.

## Quick start

### Local development

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
./run.sh
```

Then open http://localhost:8000.

### Docker Compose

```bash
docker compose up --build -d
```

Data is persisted in `./data/`. Seed recipes are loaded from `./recipes/` on first startup.

## Features

- Recipe management (create via UI or seed JSON files)
- Select recipes and aggregate ingredients by unit
- Manual/custom shopping list items
- Toggle acquired/optional status
- Export shopping list as Markdown

## Project structure

```
.
├── app/                  # FastAPI backend + Jinja2 templates
├── static/               # CSS + JS
├── recipes/              # Seed recipe JSON files
├── data/                 # SQLite database (created at runtime)
├── Dockerfile
├── docker-compose.yml
└── requirements.txt
```