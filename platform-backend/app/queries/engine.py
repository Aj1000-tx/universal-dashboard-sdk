from datetime import date, datetime
from decimal import Decimal
from math import isfinite
from operator import eq, ge, gt, le, lt, ne

import sqlalchemy as sa
from sqlalchemy.sql import quoted_name

from app.providers.database import connection
from app.providers.registry import REGISTRY
from app.providers.rest import extract
from app.providers.source import Source, SourceError, redact
from app.queries.model import Query


def kind(t):
    if isinstance(t, (sa.Integer, sa.Numeric, sa.Float)):
        return "number"
    if isinstance(t, sa.DateTime):
        return "datetime"
    if isinstance(t, sa.Date):
        return "date"
    if isinstance(t, sa.Boolean):
        return "boolean"
    if isinstance(t, sa.String):
        return "text"
    return "unsupported"


def typed(raw, datatype):
    if raw is None:
        raise SourceError("Enter a filter value.")
    try:
        if datatype == "number":
            value = Decimal(raw)
            if value.is_finite() and (not value or abs(value.adjusted()) < 309):
                return value
        elif datatype == "boolean":
            return {"true": True, "false": False}[raw.lower()]
        elif datatype == "date":
            return date.fromisoformat(raw)
        elif datatype == "datetime":
            return datetime.fromisoformat(raw)
        elif datatype == "text":
            return raw
    except (ValueError, ArithmeticError, KeyError):
        pass
    raise SourceError("Filter value does not match the field type.")


def serialize(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value) if value.is_finite() else None
    if isinstance(value, float) and not isfinite(value):
        return None
    return value


def execute(conn, target, fields, query: Query, local=False):
    # External field names never become SQL expressions or result aliases.
    def field(name):
        if name not in fields or kind(fields[name].type) == "unsupported":
            raise SourceError("Choose a supported field from the current data source.")
        return fields[name]

    dimensions = query.group_by or query.columns
    output = {key: (field(key), kind(field(key).type)) for key in dimensions}
    functions = {"count": sa.func.count, "sum": sa.func.sum, "avg": sa.func.avg,
                 "min": sa.func.min, "max": sa.func.max}
    for agg in query.aggregates:
        fn = agg.function
        col = field(agg.column) if agg.column else None
        dtype = kind(col.type) if col is not None else "number"
        if fn in ("avg", "sum") and dtype != "number":
            raise SourceError("SUM and AVG require a numeric field.")
        if fn in ("min", "max") and dtype == "boolean":
            raise SourceError("MIN and MAX do not accept boolean fields.")
        key = f"{fn}_{agg.column}" if agg.column else "count"
        if key in output:
            raise SourceError("Choose distinct result columns.")
        expr = functions[fn](col) if col is not None else sa.func.count()
        output[key] = (expr, "number" if fn == "count" else dtype)

    expressions = [expr.label(f"result_{i}") for i, (expr, _) in enumerate(output.values())]
    stmt = sa.select(*expressions).select_from(target)
    for condition in query.filters:
        col = field(condition.column)
        dtype = kind(col.type)
        op = condition.op
        if op == "is_null":
            predicate = col.is_(None)
        elif op == "not_null":
            predicate = col.is_not(None)
        else:
            value = typed(condition.value, dtype)
            if dtype == "datetime" and op == "lte" and len(condition.value or "") == 10:
                value = value.replace(hour=23, minute=59, second=59, microsecond=999999)
            if dtype == "boolean" and op not in ("eq", "ne"):
                raise SourceError("Choose equality or a null check for boolean fields.")
            if op == "contains":
                if dtype != "text":
                    raise SourceError("Contains requires a text field.")
                predicate = col.contains(value, autoescape=True)
            else:
                predicate = {"eq": eq, "ne": ne, "gt": gt, "gte": ge, "lt": lt, "lte": le}[op](col, value)
        stmt = stmt.where(predicate)
    if query.group_by:
        stmt = stmt.group_by(*(field(key) for key in query.group_by))
    for sort in query.sort:
        if sort.column not in output:
            raise SourceError("Sort by a result column.")
        expr = output[sort.column][0]
        stmt = stmt.order_by(expr.desc() if sort.direction == "desc" else expr.asc())
    stmt = stmt.limit(min(query.limit, 200) if query.sql_mode else query.limit)
    result = conn.execute(stmt)
    rows = [{name: serialize(value) for name, value in zip(output, row)} for row in result]
    return {
        "columns": [{"name": name, "type": dtype} for name, (_, dtype) in output.items()],
        "rows": rows, "scope": "bounded-api" if local else "database",
        "sql": None if local else str(stmt.compile(dialect=conn.dialect)),
    }


def database_query(source: Source, query: Query, *, describe=False):
    if query.path:
        raise SourceError("Response paths apply only to APIs.")
    with connection(source) as conn:
        catalog = sa.inspect(conn)
        schemas = (catalog.get_schema_names() if source.kind == "postgresql" else [source.database])
        schema = query.schema_name
        if schema not in schemas or schema == "information_schema" or schema.startswith("pg_"):
            raise SourceError("Choose a discovered schema.")
        if query.table not in catalog.get_table_names(schema=schema):
            raise SourceError("Choose a discovered table.")
        columns = catalog.get_columns(query.table, schema=schema)
        fields = {f["name"]: sa.column(quoted_name(f["name"], True), f["type"]) for f in columns}
        if describe:
            return {name: kind(col.type) for name, col in fields.items() if kind(col.type) != "unsupported"}
        target = sa.table(quoted_name(query.table, True), *fields.values(), schema=quoted_name(schema, True))
        result = execute(conn, target, fields, query)
        return redact(result, {source.password.get_secret_value()})


def iso_dates(values):
    try:
        return bool(values) and all(len(v) == 10 and date.fromisoformat(v).isoformat() == v for v in values)
    except ValueError:
        return False


def api_query(source: Source, query: Query, *, describe=False, parameters=None):
    if query.schema_name or query.table:
        raise SourceError("Choose a response path instead of a table.")
    extra = {"public_params": parameters} if parameters else {}
    response = REGISTRY["rest"].run(source.model_copy(update={"path": query.path}), "preview", "", "", **extra)
    rows = extract(response["json"], query.path)
    if isinstance(rows, dict):
        rows = [rows]
    if rows == []:
        if describe:
            return {}
        return {"columns": [], "rows": [], "scope": "bounded-api", "input_rows": 0, "sql": None}
    if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
        raise SourceError("Select a response path containing records.")
    if describe:
        samples = {}
        for row in rows:
            for key, value in row.items():
                if value is not None and 0 < len(key) <= 128:
                    samples.setdefault(key, []).append(value)
        output = {}
        for key, values in sorted(samples.items()):
            types = {type(x) for x in values}
            if types == {str}:
                output[key] = "date" if iso_dates(values) else "text"
            elif types <= {float, int}:
                output[key] = "number"
            elif types == {bool}:
                output[key] = "boolean"
        return output
    keys = set(query.columns + query.group_by + [f.column for f in query.filters])
    keys.update(a.column for a in query.aggregates if a.column)
    # Use the same SELECT compiler against a request-local in-memory snapshot.
    metadata = sa.MetaData()
    target = sa.Table("snapshot", metadata, sa.Column("ordinal", sa.Integer))
    fields = {}
    for i, key in enumerate(sorted(keys)):
        if not any(key in row for row in rows):
            raise SourceError("Field is missing from the current API response.")
        types = {type(r[key]) for r in rows if r.get(key) is not None}
        if types == {bool}:
            datatype = sa.Boolean
        elif types and types <= {int, float}:
            datatype = sa.Float
        elif types <= {str}:
            if iso_dates([r[key] for r in rows if r.get(key) is not None]):
                for condition in query.filters:
                    if condition.column == key and condition.op not in ("is_null", "not_null"):
                        if not condition.value or not iso_dates([condition.value]):
                            raise SourceError("Choose a valid ISO date.")
            datatype = sa.String
        else:
            raise SourceError("Select scalar fields with consistent types.")
        fields[key] = sa.Column(f"c{i}", datatype)
        target.append_column(fields[key])
    engine = sa.create_engine("sqlite://")
    try:
        with engine.begin() as conn:
            metadata.create_all(conn)
            conn.execute(target.insert(), [
                {"ordinal": index, **{col.name: row.get(key) for key, col in fields.items()}}
                for index, row in enumerate(rows)
            ])
            result = execute(conn, target, fields, query, local=True)
            result["input_rows"] = len(rows)
            return result
    finally:
        engine.dispose()
