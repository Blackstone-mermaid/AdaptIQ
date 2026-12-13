from database.db import create_tables, engine
import models.models  # noqa: F401

def create_all_tables():
    """Create all tables + performance indexes"""
    try:
        print("Creating tables...")
        create_tables()
        print("Tables created successfully!")
        
        # List all tables
        from sqlalchemy import inspect
        inspector = inspect(engine)
        tables = inspector.get_table_names()
        print(f"Created tables: {tables}")
        
    except Exception as e:
        print(f"Error creating tables: {e}")
        raise

if __name__ == "__main__":
    create_all_tables()