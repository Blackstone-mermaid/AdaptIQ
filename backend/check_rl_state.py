from database.db import engine
from sqlalchemy import text

with engine.connect() as conn:
    result = conn.execute(text('SELECT * FROM rl_states WHERE user_id = 1'))
    rows = result.fetchall()
    print(f"RLState rows: {rows}")
    if rows:
        print(f"Columns: {result.keys()}")