"""Seed default districts (idempotent).

Run from the backend directory:
    python -m app.scripts.seed_districts
"""
import sys

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models import District

DISTRICTS = [
    ("Yunusabad", "YUN"),
    ("Mirzo Ulug'bek", "MIR"),
    ("Shayxontohur", "SHAY"),
    ("Olmazor", "OLM"),
    ("Chilonzor", "CHIL"),
    ("Sergeli", "SER"),
]


def main() -> int:
    db = SessionLocal()
    try:
        created = 0
        for name, code in DISTRICTS:
            exists = db.execute(select(District).where(District.code == code)).scalar_one_or_none()
            if not exists:
                db.add(District(name=name, code=code))
                created += 1
        db.commit()
        print(f"Districts seeded: {created} created, {len(DISTRICTS) - created} already existed")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())
