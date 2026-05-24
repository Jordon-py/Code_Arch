"""
Seed script: inserts 3 demo JS snippets + 1 loop snippet into the Code_Archive database.
Run with: uv run python seed.py
"""
import sqlite3
from datetime import datetime

DB_PATH = "database.db"

snippets = [
    {
        "title": "Pulsing Gold Sphere",
        "code": """const scale = 1 + Math.sin(time * 2) * 0.3;
return {
  rotation: [time * 0.5, time * 0.3, 0],
  scale: [scale, scale, scale],
  color: "#FFC000"
}""",
        "language": "javascript",
    },
    {
        "title": "RGB Color Cycle",
        "code": """const r = Math.floor(127 + 128 * Math.sin(time));
const g = Math.floor(127 + 128 * Math.sin(time + 2));
const b = Math.floor(127 + 128 * Math.sin(time + 4));
const hex = "#" + [r,g,b].map(c => c.toString(16).padStart(2,"0")).join("");
return {
  rotation: [0, time, time * 0.5],
  scale: [1.2, 1.2, 1.2],
  color: hex
}""",
        "language": "javascript",
    },
    {
        "title": "Breathing Effect",
        "code": """const breath = 1 + Math.sin(time * 1.5) * 0.4;
const twist = Math.cos(time * 0.8) * Math.PI;
return {
  rotation: [twist, time * 0.2, 0],
  scale: [breath, breath * 0.8, breath],
  color: "#007bff"
}""",
        "language": "javascript",
    },
    {
        "title": "Infinite Loop Counter",
        "code": """let count = 0;
const iterations = 50;
for (let i = 0; i < iterations; i++) {
  count += Math.sin(time + i * 0.1);
}
const norm = count / iterations;
const s = 1 + norm * 0.5;
return {
  rotation: [time, norm * Math.PI, 0],
  scale: [s, s, s],
  color: norm > 0 ? "#FFC000" : "#007bff"
}""",
        "language": "javascript",
    },
]


def seed():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Ensure table exists
    cur.execute("""
        CREATE TABLE IF NOT EXISTS snippet (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            code TEXT NOT NULL,
            language TEXT NOT NULL,
            description TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    now = datetime.utcnow().isoformat()
    for s in snippets:
        cur.execute(
            "INSERT INTO snippet (title, code, language, description, created_at) VALUES (?, ?, ?, ?, ?)",
            (s["title"], s["code"], s["language"], None, now),
        )

    conn.commit()
    conn.close()
    print(f"Seeded {len(snippets)} snippets into {DB_PATH}")


if __name__ == "__main__":
    seed()
