"""Start the server: python -m hubx.main"""

import uvicorn
from fastapi import FastAPI

from hubx.api import calendar, layout, tasks
from hubx.settings import settings

app = FastAPI(title="HubX")
# Every route starts with /api, the prefix the interface uses to reach the server.
app.include_router(tasks.router, prefix="/api")
app.include_router(calendar.router, prefix="/api")
app.include_router(layout.router, prefix="/api")

if __name__ == "__main__":
    uvicorn.run(app, host=settings.host, port=settings.port)
