"""Translate a single-table SELECT into a validated visual query, never raw SQL."""
import re

from pydantic import Field, ValidationError

from app.providers.source import SourceError
from app.queries.model import Query, StrictModel

IDENT = r"[A-Za-z_][A-Za-z_0-9]{0,127}"
TOKEN = re.compile(rf"{IDENT}|-?\d+(?:\.\d+)?|'(?:''|[^'])*'|<>|!=|>=|<=|[=><*.,()]")
FORBIDDEN = re.compile(r";|--|/\*|\*/|\b(?:insert|update|delete|drop|alter|truncate|create|into|merge|copy|call|grant|revoke|execute|set|recursive|union)\b", re.I)
OPS = {"=": "eq", "!=": "ne", "<>": "ne", ">": "gt", "<": "lt", ">=": "gte", "<=": "lte"}


class SqlPreview(StrictModel):
    source_id: str = Field(pattern="^[a-f0-9]{32}$")
    schema_name: str = Field(default="public", max_length=128)
    sqlQuery: str = Field(min_length=1, max_length=4000)


def parse_sql(request: SqlPreview) -> Query:
    invalid = SourceError("Use one read-only SELECT over a discovered table. Check columns, grouping and LIMIT.")
    text = request.sqlQuery.strip()
    if FORBIDDEN.search(text):
        raise invalid
    tokens = []
    pos = 0
    for match in TOKEN.finditer(text):
        if text[pos:match.start()].strip():
            raise invalid
        tokens.append(match.group())
        pos = match.end()
    if pos != len(text):
        raise invalid
    cursor = 0

    def take():
        nonlocal cursor
        if cursor >= len(tokens):
            raise invalid
        cursor += 1
        return tokens[cursor - 1]

    def accept(word):
        if cursor < len(tokens) and tokens[cursor].lower() == word:
            take()
            return True
        return False

    def expect(word):
        if not accept(word):
            raise invalid

    def name():
        token = take()
        if not re.fullmatch(IDENT, token):
            raise invalid
        return token

    def table():
        first = name()
        return (first, name()) if accept(".") else (request.schema_name, first)

    filters = []

    def conditions():
        if not accept("where"):
            return
        while True:
            key, op, literal = name(), take(), take()
            if op not in OPS:
                raise invalid
            if literal.startswith("'"):
                literal = literal[1:-1].replace("''", "'")
            elif not re.fullmatch(r"-?\d+(?:\.\d+)?", literal):
                raise invalid
            filters.append(dict(column=key, op=OPS[op], value=literal))
            if not accept("and"):
                break

    # A single projection-free CTE can be safely flattened into the same table.
    alias = None
    if accept("with"):
        alias = name()
        for word in ("as", "(", "select", "*", "from"):
            expect(word)
        schema, dataset = table()
        conditions()
        expect(")")
    expect("select")
    columns, aggregates, groups, sort = [], [], [], []
    if accept("*"):
        columns.append("*")
    else:
        while True:
            key = name()
            if accept("("):
                field = None if accept("*") else name()
                expect(")")
                aggregates.append(dict(function=key.lower(), column=field))
            elif aggregates:
                raise invalid
            else:
                columns.append(key)
            if not accept(","):
                break
    expect("from")
    if alias:
        expect(alias.lower())
    else:
        schema, dataset = table()
    conditions()
    if accept("group"):
        expect("by")
        groups.append(name())
        while accept(","):
            groups.append(name())
        if columns != groups:
            raise invalid
    if accept("order"):
        expect("by")
        column = name()
        direction = "desc" if accept("desc") else "asc"
        if direction == "asc":
            accept("asc")
        sort.append(dict(column=column, direction=direction))
    limit = 200
    if accept("limit"):
        value = take()
        if not re.fullmatch(r"\d{1,9}", value):
            raise invalid
        limit = min(200, int(value))
    if cursor != len(tokens):
        raise invalid
    try:
        return Query(source_id=request.source_id, schema_name=schema, table=dataset,
                     columns=columns, aggregates=aggregates, filters=filters, group_by=groups,
                     sort=sort, limit=limit, sql_mode=True)
    except ValidationError:
        raise invalid from None
