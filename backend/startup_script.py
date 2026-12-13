#!/usr/bin/env python3
"""
Startup script for Render deployment.
Creates tables if they don't exist before starting the server.
"""
import os
import sys
from database.db import create_tables, engine
from sqlalchemy import inspect

def check_and_create_tables():
    """
    Create any MISSING tables (safe to run on every start: create_all never
    touches tables that already exist). This is what adds the new per-user RL
    tables (user_rl_params, rl_experience_log) to an existing database.
    """
    try:
        inspector = inspect(engine)
        before = set(inspector.get_table_names())

        create_tables()

        after = set(inspect(engine).get_table_names())
        created = sorted(after - before)

        if created:
            print(f"Created missing tables: {created}")
        else:
            print(f"All tables present: {sorted(after)}")

    except Exception as e:
        print(f"Table creation failed: {e}")
        sys.exit(1)

if __name__ == "__main__":
    check_and_create_tables()
    
    # Start the server
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port)