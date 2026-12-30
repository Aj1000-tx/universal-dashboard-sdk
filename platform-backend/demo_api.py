"""Loopback-only synthetic read endpoints for the presentation."""
from fastapi import FastAPI
import uvicorn

app = FastAPI()


def records(district):
    rows = [{"district": name, "sales": value} for name, value in
            zip(("North", "South", "East", "West"), (640, 480, 320, 510))
            if not district or name == district]
    return {"data": {"records": rows}}


@app.get("/districts")
def districts(district: str = ""):
    return records(district)


@app.post("/query")
def query(body: dict | None = None):
    return records((body or {}).get("district"))


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8011, access_log=False)
