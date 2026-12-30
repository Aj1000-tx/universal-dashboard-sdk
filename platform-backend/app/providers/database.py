from contextlib import contextmanager
from datetime import date
from decimal import Decimal

from sqlalchemy import URL, column, create_engine, inspect, select, table
from sqlalchemy.pool import NullPool

from app.providers.base import ProviderDescriptor
from app.providers.source import Source, SourceError, address, redact


@contextmanager
def connection(source: Source):
    pg = source.kind == "postgresql"
    url = URL.create(
        "postgresql+psycopg" if pg else "mysql+pymysql",
        username=source.username, password=source.password.get_secret_value(),
        host=address(source.host), port=source.port, database=source.database,
    )
    args = {"connect_timeout": source.timeout}
    if pg:
        args["options"] = f"-c default_transaction_read_only=on -c statement_timeout={source.timeout * 1000}"
    else:
        args.update(read_timeout=source.timeout, write_timeout=source.timeout, local_infile=False)
    engine = create_engine(url, poolclass=NullPool, connect_args=args, hide_parameters=True)
    try:
        with engine.connect() as conn:
            if not pg:
                if source.kind == "mariadb":
                    conn.exec_driver_sql("SET SESSION max_statement_time = %s", (source.timeout,))
                else:
                    conn.exec_driver_sql("SET SESSION max_execution_time = %s", (source.timeout * 1000,))
                conn.exec_driver_sql("START TRANSACTION READ ONLY")
            yield conn
    finally:
        engine.dispose()


def cell(value):
    if value is None or isinstance(value, (int, bool)):
        return value
    if isinstance(value, bytes):
        return "[binary]"
    if isinstance(value, (date, Decimal)):
        return str(value)
    if isinstance(value, float) and -float("inf") < value < float("inf"):
        return value
    return str(value)[:500]


class DatabaseProvider:
    def describe(self):
        return ProviderDescriptor(id="native-sql", name="Native SQL", status="implemented", operational=True)

    def run(self, source: Source, action: str, schema: str, table_name: str):
        with connection(source) as conn:
            if action == "test":
                conn.execute(select(1)).scalar_one()
                return {}
            catalog = inspect(conn)
            schemas = ([s for s in catalog.get_schema_names() if s != "information_schema" and not s.startswith("pg_")]
                       if source.kind == "postgresql" else [source.database])
            if action == "schemas":
                return {"schemas": schemas}
            if schema not in schemas:
                raise SourceError("Choose a discovered schema.")
            tables = catalog.get_table_names(schema=schema)
            if action == "tables":
                return {"tables": tables}
            if table_name not in tables:
                raise SourceError("Choose a discovered table.")
            fields = catalog.get_columns(table_name, schema=schema)
            columns = [{"name": f["name"], "type": str(f["type"])} for f in fields]
            if action == "columns":
                return {"columns": columns}
            if len(columns) > 200:
                raise SourceError("This table is too wide for a local preview.")
            target = table(table_name, *(column(f["name"]) for f in fields), schema=schema)
            results = conn.execute(select(target).limit(50))
            rows = [{k: cell(v) for k, v in row.items()} for row in results.mappings()]
            password = source.password.get_secret_value()
            return {"columns": columns, "rows": redact(rows, {password} if password else set())}
