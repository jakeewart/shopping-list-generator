import os
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base

DATA_DIR = os.environ.get("DATA_DIR", "data")
os.makedirs(DATA_DIR, exist_ok=True)

DATABASE_URL = os.environ.get(
    "DATABASE_URL", f"sqlite:///{os.path.join(DATA_DIR, 'shopping_list.db')}"
)

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def run_migrations():
    if not DATABASE_URL.startswith("sqlite"):
        return
    with engine.connect() as conn:
        columns = conn.execute(text("PRAGMA table_info(ingredients)")).fetchall()
        col_names = {c[1] for c in columns}
        if "shop_item_id" not in col_names:
            conn.execute(text("ALTER TABLE ingredients ADD COLUMN shop_item_id INTEGER"))
        if "restock" not in col_names:
            conn.execute(text("ALTER TABLE ingredients ADD COLUMN restock VARCHAR DEFAULT 'always'"))
        conn.commit()
