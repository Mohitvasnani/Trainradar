import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent.absolute()
APP_DIR = BASE_DIR / "app"

sys.path.insert(0, str(BASE_DIR))
sys.path.insert(0, str(APP_DIR))

# Tests must never write to the real database. An empty value also stops
# load_dotenv from filling it in from .env
os.environ["DATABASE_URL"] = ""
# Tests choose their own source, whatever .env says
os.environ["SCHEDULE_SOURCE"] = "rtt"

