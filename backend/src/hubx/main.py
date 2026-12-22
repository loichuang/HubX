"""Start the server: python -m hubx.main (HUBX_RELOAD=1 to restart on every change)"""

from pathlib import Path

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from hubx.api import calendar, layout, mail, tasks
from hubx.settings import settings

app = FastAPI(title="HubX")
# Answer only requests addressed to this Mac by name. A web page that tricks the browser
# into reaching 127.0.0.1 under another name (DNS rebinding) gets a 400, not your data.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
# Every route starts with /api, the prefix the interface uses to reach the server.
app.include_router(tasks.router, prefix="/api")
app.include_router(calendar.router, prefix="/api")
app.include_router(layout.router, prefix="/api")
app.include_router(mail.router, prefix="/api")

if __name__ == "__main__":
    uvicorn.run(
        # The app by its address, not the object: on each restart, the new server
        # imports the code again, so it sees the changes.
        "hubx.main:app",
        host=settings.host,
        port=settings.port,
        reload=settings.reload,
        # Watch the code of HubX only: this folder, src/hubx.
        reload_dirs=[str(Path(__file__).parent)],
    )
