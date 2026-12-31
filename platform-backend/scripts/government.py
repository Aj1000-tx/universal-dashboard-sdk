"""Bounded saved questions for the two local government presentations."""
import psycopg

from app.queries.model import Query


def records(source):
    # Freeze just the first 40 authorized demo cases for the local REST feed.
    with psycopg.connect(host=source.host, port=source.port, dbname=source.database,
                          user=source.username, password=source.password.get_secret_value(),
                          connect_timeout=5, row_factory=psycopg.rows.dict_row) as db:
        db.execute("SET LOCAL statement_timeout = 3000")
        return db.execute("""SELECT id, month, district, department, sanctioned, utilized,
                          total, completed, pending FROM government_cases ORDER BY id LIMIT 40""").fetchall()


def questions(uid):
    result = {}
    def add(key, name, measures, dimension=None):
        result["gov-" + key] = (name, Query(
            source_id=uid("government"), schema_name="public", table="government_cases",
            group_by=[dimension] if dimension else [],
            sort=[dict(column=dimension)] if dimension else [],
            aggregates=[dict(column=field, function="avg" if field == "rate" else "sum")
                        for field in measures]))
    for key, name in zip(("total", "completed", "pending", "rate", "sanctioned", "utilized"),
                         ("Applications", "Completed", "Pending", "Completion %", "Sanctioned INR", "Utilized INR")):
        add(key, name, [key])
    add("district", "District performance", ["total"], "district")
    add("month", "Monthly intake", ["total"], "month")
    add("department", "Department spend", ["utilized"], "department")
    add("allocation", "Scheme comparison", ["sanctioned", "utilized"], "department")
    add("region", "Regional backlog", ["pending"], "region")
    add("backlog", "SLA trend", ["pending"], "month")
    for key, name, fields in [
        ("services", "Applications snapshot", ["district", "month", "total", "completed", "pending"]),
        ("audit", "Budget audit", ["month", "district", "department", "sanctioned", "utilized"]),
        ("cases", "Pending cases", ["district", "month", "total", "completed", "pending"]),
    ]:
        result["gov-" + key] = (name, Query(source_id=uid("feed"), columns=fields,
            filters=[dict(column="pending", op="eq", value="1")] if key == "cases" else []))
    return result
